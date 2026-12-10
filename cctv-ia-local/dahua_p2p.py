"""
Gestor de túneles Dahua P2P (Easy4ip Relay + Auth V2 + PTCP) -> RTSP local
para el motor de analítica Peña Seguro 1410.

Formato de URL soportado:
    p2p://usuario:clave@SERIAL/cam/realmonitor?channel=1&subtype=1
"""

from __future__ import annotations

import atexit
import os
import socket
import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Optional, Tuple
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
BRIDGE_SCRIPT = BASE_DIR / "p2p-bridge" / "bridge.js"


def is_p2p_url(url: str) -> bool:
    return str(url or "").strip().lower().startswith("p2p://")


def parse_p2p_url(url: str) -> Tuple[str, str, str, str]:
    """Devuelve (serial, user, password, path_and_query)."""
    parsed = urlparse(url.strip())
    serial = (parsed.hostname or "").strip().upper()
    user = unquote(parsed.username or "")
    password = unquote(parsed.password or "")
    path = parsed.path or "/cam/realmonitor"
    if parsed.query:
        path = f"{path}?{parsed.query}"
    elif path == "/cam/realmonitor":
        path = "/cam/realmonitor?channel=1&subtype=1"
    return serial, user, password, path


def _find_free_port(start: int = 18550, end: int = 18699) -> int:
    for port in range(start, end + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


IDLE_GRACE_SECONDS = 45.0


@dataclass
class _TunnelEntry:
    serial: str
    port: int
    proc: subprocess.Popen
    ready_event: threading.Event
    ready_error: str = ""
    refcount: int = 1
    started_at: float = 0.0
    idle_timer: Optional[threading.Timer] = None


class DahuaP2PManager:
    """Administra procesos node bridge.js (1 túnel por número de serie)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._tunnels: Dict[str, _TunnelEntry] = {}

    def ensure_tunnel(
        self, serial: str, user: str, password: str, timeout_s: float = 42.0
    ) -> int:
        serial = serial.strip().upper()
        if not serial:
            raise ValueError("Número de serie P2P vacío")
        if not BRIDGE_SCRIPT.exists():
            raise FileNotFoundError(f"No se encontró el puente P2P en {BRIDGE_SCRIPT}")

        existing_to_wait: Optional[_TunnelEntry] = None
        with self._lock:
            existing = self._tunnels.get(serial)
            if existing and existing.proc.poll() is None:
                # Si el túnel estaba en periodo de gracia (idle), cancelar el apagado y reutilizarlo al instante
                if existing.idle_timer is not None:
                    try:
                        existing.idle_timer.cancel()
                    except Exception:
                        pass
                    existing.idle_timer = None
                existing.refcount += 1
                existing_to_wait = existing
            else:
                if existing:
                    self._tunnels.pop(serial, None)
                port = _find_free_port()
                creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
                proc = subprocess.Popen(
                    [
                        "node",
                        str(BRIDGE_SCRIPT),
                        "--serial",
                        serial,
                        "--user",
                        user,
                        "--pass",
                        password,
                        "--port",
                        str(port),
                    ],
                    cwd=str(BRIDGE_SCRIPT.parent),
                    stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    creationflags=creationflags,
                )
                entry = _TunnelEntry(
                    serial=serial,
                    port=port,
                    proc=proc,
                    ready_event=threading.Event(),
                    refcount=1,
                    started_at=time.time(),
                )
                self._tunnels[serial] = entry

        # Si otro canal del mismo NVR ya estaba abriendo el túnel, esperar a que termine P2P_READY
        if existing_to_wait is not None:
            if not existing_to_wait.ready_event.wait(timeout=timeout_s):
                self.release_tunnel(serial)
                raise TimeoutError(f"Timeout esperando túnel compartido P2P para {serial}")
            if existing_to_wait.ready_error or existing_to_wait.proc.poll() is not None:
                err_msg = existing_to_wait.ready_error or f"Túnel P2P {serial} cerrado"
                self.release_tunnel(serial)
                raise RuntimeError(err_msg)
            return existing_to_wait.port

        # Esperar P2P_READY fuera del lock global para no bloquear otras cámaras
        deadline = time.time() + timeout_s
        last_line = ""
        try:
            while time.time() < deadline:
                if proc.poll() is not None:
                    rem = proc.stdout.read() if proc.stdout else ""
                    raise RuntimeError(f"Puente P2P {serial} finalizó: {(last_line + ' ' + rem).strip()}")
                line = proc.stdout.readline() if proc.stdout else ""
                if not line:
                    time.sleep(0.1)
                    continue
                last_line = line.strip()
                if last_line.startswith("P2P_READY"):
                    entry.ready_event.set()
                    # Hilo daemon para drenar stdout y evitar bloqueo de pipe
                    threading.Thread(
                        target=self._drain_stdout, args=(proc,), daemon=True, name=f"p2p-log-{serial}"
                    ).start()
                    return port
                if last_line.startswith("P2P_ERROR"):
                    raise RuntimeError(last_line)
            raise TimeoutError(f"Timeout ({int(timeout_s)}s) esperando P2P_READY para {serial}. Último: {last_line}")
        except Exception as exc:
            entry.ready_error = str(exc)
            entry.ready_event.set()
            self.release_tunnel(serial, force=True)
            raise

    @staticmethod
    def _drain_stdout(proc: subprocess.Popen) -> None:
        try:
            if not proc.stdout:
                return
            for _ in proc.stdout:
                pass
        except Exception:
            pass

    def resolve_url(self, p2p_url: str, timeout_s: float = 42.0) -> Tuple[str, str]:
        """Abre/reutiliza el túnel P2P y devuelve (rtsp_local_url, serial)."""
        serial, user, password, path = parse_p2p_url(p2p_url)
        port = self.ensure_tunnel(serial, user, password, timeout_s=timeout_s)
        auth = f"{user}:{password}@" if user else ""
        return f"rtsp://{auth}127.0.0.1:{port}{path}", serial

    def release_tunnel(self, serial: str, force: bool = False) -> None:
        serial = serial.strip().upper()
        proc_to_stop: Optional[subprocess.Popen] = None
        with self._lock:
            entry = self._tunnels.get(serial)
            if not entry:
                return
            if entry.idle_timer is not None:
                try:
                    entry.idle_timer.cancel()
                except Exception:
                    pass
                entry.idle_timer = None
            entry.refcount = max(0, entry.refcount - 1)
            if force:
                self._tunnels.pop(serial, None)
                proc_to_stop = entry.proc
            elif entry.refcount <= 0:
                # Mantener el túnel P2P vivo 45s en reposo: si el operador cambia de CH01 a CH02
                # en el mismo grabador, conecta al instante sin sufrir el cooldown de 20s de Dahua.
                timer = threading.Timer(IDLE_GRACE_SECONDS, self._expire_idle_tunnel, args=(serial, entry))
                timer.daemon = True
                entry.idle_timer = timer
                timer.start()
        if proc_to_stop is not None:
            self._terminate_proc(proc_to_stop)

    def _expire_idle_tunnel(self, serial: str, expected_entry: _TunnelEntry) -> None:
        proc_to_stop: Optional[subprocess.Popen] = None
        with self._lock:
            cur = self._tunnels.get(serial)
            if cur is expected_entry and cur.refcount <= 0:
                self._tunnels.pop(serial, None)
                proc_to_stop = cur.proc
        if proc_to_stop is not None:
            self._terminate_proc(proc_to_stop)

    @staticmethod
    def _terminate_proc(proc: subprocess.Popen) -> None:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass

    def stop_all(self) -> None:
        with self._lock:
            serials = list(self._tunnels.keys())
        for s in serials:
            self.release_tunnel(s, force=True)


p2p_manager = DahuaP2PManager()
atexit.register(p2p_manager.stop_all)
