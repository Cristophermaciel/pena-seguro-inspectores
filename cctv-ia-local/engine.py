"""
Motor de Analítica de Video IA en Tiempo Real (RTSP) y Offline (MP4)
Peña Seguro 1410 — YOLO + ByteTrack + Color + LPR Chile + Watchlist.
"""

from __future__ import annotations

import base64
import os
import queue
import socket
import threading
import time
import uuid
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import urlparse

# Configurar opciones FFmpeg/RTSP UNA SOLA VEZ antes de importar cv2 (thread-safe):
# rtsp_transport;tcp evita pérdida de paquetes UDP y permite abrir HD (1280x720) con keyframe completo
os.environ.setdefault(
    "OPENCV_FFMPEG_CAPTURE_OPTIONS",
    "rtsp_transport;tcp|probesize;300000|analyzeduration;1500000|max_delay;500000",
)
os.environ.setdefault("OPENCV_FFMPEG_READ_ATTEMPTS", "2048")

import cv2
import numpy as np
import requests

import database as db
from chile_lpr import LPREngine, PlateConsensusTracker
from color_classifier import ColorClassifier
from dahua_p2p import is_p2p_url, p2p_manager

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

# Clases COCO relevantes para seguridad vial y municipal
COCO_TO_VEHICLE = {
    0: "persona",
    2: "auto",
    3: "moto",
    5: "bus",
    7: "camion",
}
TRACKED_CLASSES = list(COCO_TO_VEHICLE.keys())

VEHICLE_COLORS_BGR = {
    "auto": (245, 190, 50),
    "moto": (0, 215, 255),
    "camion": (255, 120, 40),
    "bus": (220, 90, 230),
    "persona": (80, 230, 120),
}


def _prepare_frame_for_ai(frame: np.ndarray, rotate_deg: float = 0.0) -> np.ndarray:
    """
    Normaliza relación de aspecto anamórfica (ej. CIF 352x240/352x288 o 1080N 960x1080 de XVR Dahua)
    a 16:9 limpio y aplica rotación opcional de nivelación (rotate_deg en sentido antihorario)
    dentro de un lienzo 16:9 para que YOLO, LPR y la línea de conteo operen con objetos verticales.
    """
    h, w = frame.shape[:2]
    # Corregir sub-streams CIF/D1 muy pequeños y comprimidos (ej. 352x240 -> 640x360)
    if w <= 420 and h <= 288:
        frame = cv2.resize(frame, (640, 360), interpolation=cv2.INTER_CUBIC)
        h, w = frame.shape[:2]
    # Corregir 1080N anamórfico (960x1080 -> 1280x720)
    elif w == 960 and h == 1080:
        frame = cv2.resize(frame, (1280, 720), interpolation=cv2.INTER_AREA)
        h, w = frame.shape[:2]

    ang = float(rotate_deg or 0.0) % 360.0
    if ang > 180.0:
        ang -= 360.0
    if abs(ang) < 1.0:
        return frame

    cx, cy = w / 2.0, h / 2.0
    M = cv2.getRotationMatrix2D((cx, cy), ang, 1.0)
    cos = abs(M[0, 0])
    sin = abs(M[0, 1])
    nw = max(1, int(np.ceil(h * sin + w * cos)))
    nh = max(1, int(np.ceil(h * cos + w * sin)))

    # Encajar el frame rotado completo dentro de un lienzo 16:9 (sin recortar calzada ni desfasar el canvas UI)
    canvas_h = max(480, min(720, h))
    canvas_w = int(round(canvas_h * 16.0 / 9.0))
    scale = min(canvas_w / float(nw), canvas_h / float(nh))
    M_fit = cv2.getRotationMatrix2D((cx, cy), ang, scale)
    M_fit[0, 2] += (canvas_w / 2.0) - cx
    M_fit[1, 2] += (canvas_h / 2.0) - cy
    return cv2.warpAffine(
        frame,
        M_fit,
        (canvas_w, canvas_h),
        flags=cv2.INTER_LINEAR,
        borderValue=(15, 23, 42),
    )


def _side_of_line(px: float, py: float, x1: float, y1: float, x2: float, y2: float) -> float:
    return (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)


def _segments_intersect(
    ax: float, ay: float, bx: float, by: float, cx: float, cy: float, dx: float, dy: float
) -> bool:
    def ccw(p1x, p1y, p2x, p2y, p3x, p3y):
        return (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x)

    return (ccw(ax, ay, cx, cy, dx, dy) != ccw(bx, by, cx, cy, dx, dy)) and (
        ccw(ax, ay, bx, by, cx, cy) != ccw(ax, ay, bx, by, dx, dy)
    )


def _save_jpeg(img: np.ndarray, rel_prefix: str, quality: int = 85, max_width: int = 0) -> str:
    day = datetime.now().strftime("%Y-%m-%d")
    folder = db.CAPTURES_DIR / day
    folder.mkdir(parents=True, exist_ok=True)
    out = img
    if max_width > 0 and img is not None and img.size > 0:
        h, w = img.shape[:2]
        if w > max_width:
            out = cv2.resize(img, (max_width, max(1, int(h * (max_width / float(w))))), interpolation=cv2.INTER_AREA)
    fname = f"{rel_prefix}_{uuid.uuid4().hex[:8]}.jpg"
    full_path = folder / fname
    cv2.imwrite(str(full_path), out, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    return f"{day}/{fname}"


DEFAULT_CLOUD_SCRIPT_URL = (
    "https://script.google.com/macros/s/"
    "AKfycbzA-qJkVTWhnL_0YKPb3uA3k_-Pr7Wlp-gQUZXxQJjBacM5eHTJ7PiCh7eeTKN2LjxroA/exec"
)

CLOUD_SYNC_WORKERS = 3
CLOUD_QUEUE_MAX = 250
_cloud_deque: "deque[Tuple[Dict[str, Any], Optional[np.ndarray], Optional[np.ndarray]]]" = deque()
_cloud_cond = threading.Condition()
_cloud_workers_started = False
_cloud_stats_lock = threading.Lock()
_cloud_stats: Dict[str, Any] = {
    "sent_ok": 0,
    "sent_err": 0,
    "dropped": 0,
    "last_latency_ms": 0,
    "last_sent_ts": 0.0,
}


def get_cloud_sync_stats() -> Dict[str, Any]:
    with _cloud_cond:
        pending = len(_cloud_deque)
    with _cloud_stats_lock:
        out = dict(_cloud_stats)
    out["pending"] = pending
    return out


def _encode_jpg_b64(img: Optional[np.ndarray], max_w: int = 340, quality: int = 66) -> str:
    if img is None or img.size == 0:
        return ""
    h, w = img.shape[:2]
    if w > max_w:
        img = cv2.resize(img, (max_w, max(1, int(h * (max_w / float(w))))), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ""
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def _cloud_sync_worker(worker_idx: int) -> None:
    session = requests.Session()
    while True:
        with _cloud_cond:
            while not _cloud_deque:
                _cloud_cond.wait()
            ev, crop_img, plate_img = _cloud_deque.popleft()
        try:
            url = db.get_setting("cenco_apps_script_url", "").strip() or DEFAULT_CLOUD_SCRIPT_URL
            if not url:
                continue
            has_plate = bool(ev.get("plate"))
            payload = {
                "action": "IA_SAVE_EVENT",
                "event": ev,
                "crop_base64": _encode_jpg_b64(crop_img, max_w=340, quality=66),
                "plate_crop_base64": _encode_jpg_b64(plate_img, max_w=200, quality=78) if has_plate else "",
            }
            t0 = time.time()
            resp = session.post(url, json=payload, timeout=32)
            dt_ms = int((time.time() - t0) * 1000)
            with _cloud_stats_lock:
                if resp.ok:
                    _cloud_stats["sent_ok"] += 1
                    _cloud_stats["last_latency_ms"] = dt_ms
                    _cloud_stats["last_sent_ts"] = time.time()
                else:
                    _cloud_stats["sent_err"] += 1
        except Exception:
            with _cloud_stats_lock:
                _cloud_stats["sent_err"] += 1


def enqueue_cloud_sync(ev: Dict[str, Any], crop_img: Optional[np.ndarray], plate_img: Optional[np.ndarray]) -> None:
    global _cloud_workers_started
    if not _cloud_workers_started:
        _cloud_workers_started = True
        for i in range(CLOUD_SYNC_WORKERS):
            threading.Thread(
                target=_cloud_sync_worker,
                args=(i + 1,),
                daemon=True,
                name=f"cloud-sync-{i + 1}",
            ).start()
    item = (
        dict(ev),
        crop_img.copy() if crop_img is not None and crop_img.size > 0 else None,
        plate_img.copy() if plate_img is not None and plate_img.size > 0 else None,
    )
    is_priority = bool(ev.get("watchlist_hit") or ev.get("plate_valid_cl"))
    with _cloud_cond:
        if len(_cloud_deque) >= CLOUD_QUEUE_MAX:
            # Descartar el evento más antiguo sin alerta/patente para que lo reciente llegue sin demora
            dropped = False
            for idx in range(len(_cloud_deque)):
                old_ev = _cloud_deque[idx][0]
                if not old_ev.get("watchlist_hit") and not old_ev.get("plate"):
                    del _cloud_deque[idx]
                    dropped = True
                    break
            if not dropped:
                _cloud_deque.popleft()
            with _cloud_stats_lock:
                _cloud_stats["dropped"] += 1
        if is_priority and ev.get("watchlist_hit"):
            _cloud_deque.appendleft(item)
        else:
            _cloud_deque.append(item)
        _cloud_cond.notify()


def sync_watchlist_from_intel_cloud() -> Dict[str, Any]:
    """
    Sincroniza la Lista Negra local (SQLite watchlist) con la hoja oficial
    Intel_Vehiculos_Robados (Inteligencia Operativa / LPR) en Google Sheets.
    """
    url = db.get_setting("cenco_apps_script_url", "").strip() or DEFAULT_CLOUD_SCRIPT_URL
    if not url:
        return {"ok": False, "synced": 0, "error": "Sin URL nube"}
    try:
        r = requests.get(url, params={"action": "lprWatchlist"}, timeout=15)
        data = r.json()
        robados = data.get("intelRobados") if isinstance(data, dict) else None
        if not isinstance(robados, list):
            r = requests.get(url, params={"action": "bootstrap"}, timeout=20)
            data = r.json()
            robados = data.get("intelRobados") if isinstance(data, dict) else None
        if not isinstance(robados, list):
            return {"ok": False, "synced": 0, "error": "Sin intelRobados en respuesta"}

        synced = 0
        for item in robados:
            if not isinstance(item, dict):
                continue
            plate = "".join(ch for ch in str(item.get("patente") or "").upper() if ch.isalnum())
            if len(plate) < 4:
                continue
            estado = str(item.get("estado") or "ENCARGO VIGENTE").upper()
            if "RECUPERADO" in estado or "INACTIVO" in estado or "SIN EFECTO" in estado:
                continue
            tipo = str(item.get("tipoEncargo") or "ENCARGO VIGENTE").strip()
            veh = " ".join(x for x in [str(item.get("marcaModelo") or "").strip(), str(item.get("color") or "").strip()] if x)
            reason = f"[Inteligencia/LPR] {tipo}" + (f" — {veh}" if veh else "")
            notes = str(item.get("observaciones") or "").strip()
            prio = "ALTA" if ("ROBO" in tipo.upper() or "ENCARGO" in estado or "ALTA" in estado) else "MEDIA"
            db.add_watchlist_item(plate=plate, reason=reason, priority=prio, notes=notes)
            synced += 1
        return {"ok": True, "synced": synced, "total_watchlist": len(db.list_watchlist())}
    except Exception as exc:
        return {"ok": False, "synced": 0, "error": str(exc)}


def push_watchlist_plate_to_intel_cloud(plate: str, reason: str, priority: str = "ALTA", notes: str = "") -> None:
    """
    Envía una patente agregada manualmente en Analítica IA hacia la hoja oficial
    Intel_Vehiculos_Robados para que también aparezca en Inteligencia Operativa / LPR.
    """
    url = db.get_setting("cenco_apps_script_url", "").strip() or DEFAULT_CLOUD_SCRIPT_URL
    if not url:
        return
    clean = "".join(ch for ch in (plate or "").upper() if ch.isalnum())
    if len(clean) < 4:
        return
    try:
        payload = {
            "action": "INTEL_SAVE_ROBADO",
            "id": f"ROB-IA-{clean}",
            "patente": clean,
            "marcaModelo": "Registrado desde Analítica IA",
            "color": "-",
            "tipoEncargo": reason or "VEHÍCULO DE INTERÉS LPR",
            "cuadrante": "COMUNA",
            "estado": "ENCARGO VIGENTE" if priority.upper() == "ALTA" else "INTERÉS POLICIAL",
            "observaciones": notes or reason,
            "registradoPor": "Analítica IA CCTV / LPR",
        }
        requests.post(url, json=payload, timeout=12)
    except Exception:
        pass


_intel_sync_thread_started = False


def start_intel_watchlist_sync_thread(interval_sec: int = 60) -> None:
    global _intel_sync_thread_started
    if _intel_sync_thread_started:
        return
    _intel_sync_thread_started = True

    def _loop():
        while True:
            try:
                sync_watchlist_from_intel_cloud()
            except Exception:
                pass
            time.sleep(max(20, interval_sec))

    threading.Thread(target=_loop, daemon=True, name="intel-watchlist-sync").start()


def _is_rtsp_reachable(rtsp_url: str, timeout: float = 1.5) -> bool:
    """Comprobación TCP rápida (1.5s) para evitar que OpenCV/FFmpeg bloquee 30s en IPs caídas."""
    try:
        parsed = urlparse(rtsp_url)
        host = parsed.hostname
        port = parsed.port or 554
        if not host:
            return False
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except Exception:
        return False


class SharedModels:
    """Carga perezosa de modelos compartidos (Color + LPR) e info de GPU."""

    def __init__(self):
        self._lock = threading.Lock()
        self.color_classifier = ColorClassifier(MODELS_DIR)
        self.lpr_engine = LPREngine(MODELS_DIR)
        self.device = self._detect_device()
        if self.device == "cpu":
            try:
                import torch

                torch.set_num_threads(2)
            except Exception:
                pass

    def _detect_device(self) -> str:
        try:
            import torch

            if torch.cuda.is_available():
                return f"cuda:0 ({torch.cuda.get_device_name(0)})"
        except Exception:
            pass
        return "cpu"

    def create_yolo(self):
        from ultralytics import YOLO

        custom_pt = MODELS_DIR / "yolo11n.pt"
        model_ref = str(custom_pt) if custom_pt.exists() else "yolo11n.pt"
        return YOLO(model_ref)


class RTSPFrameGrabber(threading.Thread):
    """
    Hilo lector liviano que drena continuamente el socket RTSP con cap.grab()
    y decodifica con cap.retrieve() a ritmo controlado para mantener SIEMPRE
    el último frame limpio sin lag, sin backlog HEVC/H.264 ni timeouts de 30s.
    """

    def __init__(self, stream_url: str, stop_flag: threading.Event, target_decode_fps: float = 12.0, timeout_ms: int = 10000):
        super().__init__(daemon=True)
        self.stream_url = stream_url
        self.stop_flag = stop_flag
        self.timeout_ms = int(timeout_ms)
        self.min_retrieve_interval = 1.0 / max(2.0, float(target_decode_fps))
        self._lock = threading.Lock()
        self._frame: Optional[np.ndarray] = None
        self._frame_id = 0
        self._frame_ts = 0.0
        self.connected = False
        self.last_frame_ts = 0.0
        self.last_error = ""

    def get_latest(self, last_seen_id: int) -> Tuple[Optional[np.ndarray], int, float]:
        with self._lock:
            if self._frame is None or self._frame_id == last_seen_id:
                return None, last_seen_id, 0.0
            return self._frame.copy(), self._frame_id, self._frame_ts

    def _open_capture(self) -> cv2.VideoCapture:
        # Pasar SOLO los timeouts nativos soportados por VideoCapture.open() en OpenCV 5.1
        # (CAP_PROP_BUFFERSIZE NO es aceptado en params y provoca Bailout; se configura después con cap.set)
        params: List[int] = []
        if hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
            params.extend([cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, self.timeout_ms])
        if hasattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC"):
            params.extend([cv2.CAP_PROP_READ_TIMEOUT_MSEC, self.timeout_ms])
        cap = cv2.VideoCapture(self.stream_url, cv2.CAP_FFMPEG, params) if params else cv2.VideoCapture(self.stream_url, cv2.CAP_FFMPEG)
        if not cap.isOpened() and params:
            # Respaldo sin params si alguna cámara/backend no los acepta
            cap = cv2.VideoCapture(self.stream_url, cv2.CAP_FFMPEG)
        if cap.isOpened():
            try:
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            except Exception:
                pass
        return cap

    def run(self) -> None:
        cap = self._open_capture()
        try:
            if not cap.isOpened():
                self.connected = False
                self.last_error = "No se pudo abrir stream RTSP"
                return
            self.connected = True
            fail_streak = 0
            last_retrieve_ts = 0.0
            while not self.stop_flag.is_set():
                # Drenar el socket TCP con grab() (muy bajo costo CPU, evita acumulación de buffer HEVC)
                grabbed = cap.grab()
                if not grabbed:
                    fail_streak += 1
                    if fail_streak >= 8:
                        self.last_error = "Corte o timeout en stream RTSP"
                        break
                    time.sleep(0.05)
                    continue

                now = time.time()
                # Decodificar a BGR solo al ritmo necesario para la IA + vista previa
                if (now - last_retrieve_ts) < self.min_retrieve_interval and self._frame_id > 0:
                    continue

                ok, frame = cap.retrieve()
                if not ok or frame is None or frame.size == 0:
                    fail_streak += 1
                    if fail_streak >= 8:
                        self.last_error = "Frame corrupto/vacío en stream RTSP"
                        break
                    continue

                fail_streak = 0
                last_retrieve_ts = now
                with self._lock:
                    self._frame = frame
                    self._frame_id += 1
                    self._frame_ts = now
                    self.last_frame_ts = now
        finally:
            try:
                cap.release()
            except Exception:
                pass
            self.connected = False


def compute_speed_zone(
    line: Dict[str, Any], w: int, h: int
) -> Tuple[Tuple[float, float, float, float], Tuple[float, float, float, float], Tuple[float, float], float, float]:
    """
    Calcula la geometría de la zona radar de 2 líneas:
    - Línea A (Conteo IN/OUT): (lx1, ly1, lx2, ly2)
    - Línea B (Referencia velocidad paralela): (bx1, by1, bx2, by2)
    - Vector unitario normal (nx, ny) apuntando desde A hacia B
    - Distancia perpendicular en píxeles (zone_px) entre A y B
    - Distancia real calibrada en metros (cal_meters) entre A y B
    """
    lx1 = float(line.get("x1", 0.15)) * w
    ly1 = float(line.get("y1", 0.62)) * h
    lx2 = float(line.get("x2", 0.85)) * w
    ly2 = float(line.get("y2", 0.62)) * h

    dx, dy = lx2 - lx1, ly2 - ly1
    llen = float(np.hypot(dx, dy))
    if llen < 1e-3:
        dx, dy, llen = float(w) * 0.7, 0.0, float(w) * 0.7

    # Normal unitaria (preferimos apuntar hacia arriba en la imagen, ny <= 0, para consistencia)
    nx, ny = -dy / llen, dx / llen
    if ny > 0 or (abs(ny) < 1e-6 and nx < 0):
        nx, ny = -nx, -ny

    # Si la línea A está muy arriba en la imagen, proyectar la línea B hacia abajo
    mid_y = (ly1 + ly2) * 0.5
    zone_offset = float(line.get("zone_offset") or 0.22)
    zone_offset = max(0.06, min(0.45, zone_offset))
    sign_dir = 1.0 if mid_y >= h * 0.32 else -1.0

    # Si el usuario definió explícitamente sx1/sy1/sx2/sy2, usar su separación real
    has_explicit_b = all(k in line and line[k] is not None for k in ("sx1", "sy1", "sx2", "sy2"))
    if has_explicit_b:
        bx1 = float(line["sx1"]) * w
        by1 = float(line["sy1"]) * h
        bx2 = float(line["sx2"]) * w
        by2 = float(line["sy2"]) * h
        bmid_x, bmid_y = (bx1 + bx2) * 0.5, (by1 + by2) * 0.5
        proj = (bmid_x - lx1) * nx + (bmid_y - ly1) * ny
        if proj < 0:
            nx, ny = -nx, -ny
            proj = -proj
        zone_px = max(24.0, float(proj))
    else:
        nx *= sign_dir
        ny *= sign_dir
        zone_px = max(24.0, zone_offset * float(h))
        bx1, by1 = lx1 + nx * zone_px, ly1 + ny * zone_px
        bx2, by2 = lx2 + nx * zone_px, ly2 + ny * zone_px

    # Default 12m para tramos radar urbanos con zoom LPR (si no fue configurado)
    raw_cal = line.get("cal_meters")
    cal_meters = float(raw_cal) if (raw_cal is not None and float(raw_cal) > 0) else 12.0
    cal_meters = max(3.0, min(120.0, cal_meters))
    return (lx1, ly1, lx2, ly2), (bx1, by1, bx2, by2), (nx, ny), zone_px, cal_meters


class TrackSpeedEstimator:
    """
    Estimador de velocidad vehicular en km/h por zona calibrada de 2 líneas (radar óptico).
    1) Método exacto (preferido): interpolación sub-frame del tiempo exacto al cruzar
       Línea A (u=0) y Línea B (u=1) separadas por `cal_meters` reales -> v = (D / dt) * 3.6.
       Es 100% independiente del zoom, tamaño del auto o compresión frontal.
    2) Método instantáneo calibrado (mientras avanza por la calzada): usa desplazamiento
       proyectivo en coordenada normalizada `u` sobre el tramo calibrado con timestamps
       reales de captura RTSP y mediana móvil de las últimas muestras válidas.
    """

    def __init__(self):
        # tid -> lista de (ts, u_norm, p_par_px)
        self._history: Dict[int, List[Tuple[float, float, float]]] = {}
        # tid -> tiempos interpolados de cruce de línea A (u=0) y línea B (u=1)
        self._cross_a: Dict[int, float] = {}
        self._cross_b: Dict[int, float] = {}
        # tid -> velocidad exacta bloqueada al completar tramo A <-> B
        self._locked_speed: Dict[int, float] = {}
        # tid -> últimas lecturas instantáneas (> 0) para mediana móvil estable
        self._recent_speeds: Dict[int, List[float]] = {}
        self._smoothed: Dict[int, float] = {}
        self._still_streak: Dict[int, int] = {}

    @staticmethod
    def _u_to_meters(u: float, cal_meters: float, k_persp: float = 1.25) -> float:
        """
        Mapeo proyectivo 1D desde coordenada normalizada u (0 en Línea A, 1 en Línea B)
        a metros reales s(u) con s(0)=0 y s(1)=cal_meters.
        Usa proyección suave dentro de [0, 1] y extrapolación lineal controlada fuera del tramo.
        """
        if u <= 0.0:
            # Pendiente en u=0 es 1/k_persp (zona cercana a cámara: más px por metro)
            return cal_meters * (u / k_persp)
        if u >= 1.0:
            # Pendiente en u=1 es k_persp (zona más lejana: menos px por metro)
            return cal_meters * (1.0 + (u - 1.0) * k_persp)
        denom = u + k_persp * (1.0 - u)
        return cal_meters * (u / denom)

    def sample_count(self, tid: int) -> int:
        return len(self._history.get(tid, ()))

    def has_exact_speed(self, tid: int) -> bool:
        return tid in self._locked_speed

    def update(
        self,
        tid: int,
        ts: float,
        cx: float,
        cy: float,
        line_a: Tuple[float, float, float, float],
        normal_ab: Tuple[float, float],
        zone_px: float,
        cal_meters: float = 12.0,
    ) -> float:
        if tid <= 0 or zone_px < 10.0:
            return 0.0

        lx1, ly1, lx2, ly2 = line_a
        nx, ny = normal_ab
        # Vector tangente unitario a lo largo de Línea A
        tx, ty = -ny, nx

        rx, ry = cx - lx1, cy - ly1
        u_now = (rx * nx + ry * ny) / zone_px
        p_par = rx * tx + ry * ty

        hist = self._history.setdefault(tid, [])
        # Evitar duplicar muestras con mismo timestamp (ej. frame repetido)
        if hist and (ts - hist[-1][0]) < 0.02:
            return self._locked_speed.get(tid, self._smoothed.get(tid, 0.0))

        # Detectar cruces sub-frame exactos de Línea A (u=0) y Línea B (u=1)
        if hist:
            t_prev, u_prev, _ = hist[-1]
            du = u_now - u_prev
            if abs(du) > 1e-5:
                # Cruce de u = 0 (Línea A)
                if tid not in self._cross_a and ((u_prev <= 0.0 <= u_now) or (u_now <= 0.0 <= u_prev)):
                    alpha = (0.0 - u_prev) / du
                    self._cross_a[tid] = t_prev + max(0.0, min(1.0, alpha)) * (ts - t_prev)
                # Cruce de u = 1 (Línea B)
                if tid not in self._cross_b and ((u_prev <= 1.0 <= u_now) or (u_now <= 1.0 <= u_prev)):
                    alpha = (1.0 - u_prev) / du
                    self._cross_b[tid] = t_prev + max(0.0, min(1.0, alpha)) * (ts - t_prev)

            # Si ya cruzó ambas líneas, calcular velocidad exacta del tramo completo
            if tid in self._cross_a and tid in self._cross_b and tid not in self._locked_speed:
                dt_zone = abs(self._cross_b[tid] - self._cross_a[tid])
                if 0.08 <= dt_zone <= 25.0:
                    exact_kmh = (cal_meters / dt_zone) * 3.6
                    if 4.0 <= exact_kmh <= 190.0:
                        exact_kmh = round(exact_kmh, 1)
                        self._locked_speed[tid] = exact_kmh
                        self._smoothed[tid] = exact_kmh

        hist.append((ts, u_now, p_par))
        if len(hist) > 14:
            del hist[:-14]

        # Si ya tenemos velocidad exacta de tramo completo A <-> B, priorizarla siempre
        if tid in self._locked_speed:
            return self._locked_speed[tid]

        # Buscar muestra previa óptima mirando desde la más reciente hacia atrás (0.22s .. 1.4s, ideal ~0.55s)
        ref_pt = None
        best_score = 999.0
        for pt in reversed(hist[:-1]):
            dt_cand = ts - pt[0]
            if dt_cand < 0.22:
                continue
            if dt_cand > 1.5:
                break
            score = abs(dt_cand - 0.55)
            if score < best_score:
                best_score = score
                ref_pt = pt
        if ref_pt is None:
            # Si todavía no alcanza 0.22s pero hay al menos 1 muestra anterior > 0.10s, usarla como estimación inicial
            if len(hist) >= 2 and (ts - hist[0][0]) >= 0.10:
                ref_pt = hist[0]
            else:
                return self._smoothed.get(tid, 0.0)

        dt = ts - ref_pt[0]
        if dt <= 0.06:
            return self._smoothed.get(tid, 0.0)

        s_now = self._u_to_meters(u_now, cal_meters)
        s_ref = self._u_to_meters(ref_pt[1], cal_meters)
        ds_perp = s_now - s_ref
        # Componente lateral con escala reducida por relación de aspecto típica frontal
        ds_par = ((p_par - ref_pt[2]) / zone_px) * cal_meters * 0.45
        dist_m = float(np.hypot(ds_perp, ds_par))

        raw_kmh = (dist_m / dt) * 3.6
        if raw_kmh < 4.0:
            streak = self._still_streak.get(tid, 0) + 1
            self._still_streak[tid] = streak
            if streak >= 2:
                self._smoothed[tid] = 0.0
                return 0.0
            return self._smoothed.get(tid, 0.0)

        self._still_streak[tid] = 0
        raw_kmh = min(185.0, raw_kmh)
        buf = self._recent_speeds.setdefault(tid, [])
        buf.append(raw_kmh)
        if len(buf) > 5:
            del buf[:-5]

        sm = round(float(np.median(buf)), 1)
        self._smoothed[tid] = sm
        return sm

    def get(self, tid: int) -> float:
        return self._locked_speed.get(tid, self._smoothed.get(tid, 0.0))

    def prune(self, now_ts: float, max_age: float = 20.0) -> None:
        for tid in list(self._history.keys()):
            pts = self._history[tid]
            if not pts or (now_ts - pts[-1][0]) > max_age:
                self._history.pop(tid, None)
                self._cross_a.pop(tid, None)
                self._cross_b.pop(tid, None)
                self._locked_speed.pop(tid, None)
                self._recent_speeds.pop(tid, None)
                self._smoothed.pop(tid, None)
                self._still_streak.pop(tid, None)


class CameraWorker(threading.Thread):
    """Hilo dedicado de analítica para una cámara RTSP."""

    def __init__(
        self,
        camera_id: str,
        shared: SharedModels,
        on_event: Optional[Callable[[Dict[str, Any]], None]] = None,
    ):
        super().__init__(daemon=True, name=f"worker-{camera_id}")
        self.camera_id = camera_id
        self.shared = shared
        self.on_event = on_event
        self.stop_flag = threading.Event()
        self.latest_jpeg: Optional[bytes] = None
        self.latest_jpeg_seq: int = 0
        self.latest_lock = threading.Lock()
        self.status = "starting"
        self.last_error = ""
        self.fps_measured = 0.0
        self._recent_plates: Dict[str, float] = {}
        self._last_lpr_ts: Dict[int, float] = {}
        self._prev_centers_ts: Dict[int, float] = {}
        self._crossed_event_ids: Dict[int, Tuple[int, float]] = {}
        self._cam_cache_ts: float = 0.0
        self._cam_dirty = threading.Event()
        self._frames_processed: int = 0
        self.speed_estimator = TrackSpeedEstimator()

    def get_latest_jpeg(self) -> Optional[bytes]:
        with self.latest_lock:
            return self.latest_jpeg

    def get_latest_jpeg_with_seq(self) -> Tuple[Optional[bytes], int]:
        with self.latest_lock:
            return self.latest_jpeg, self.latest_jpeg_seq

    def invalidate_camera_cache(self) -> None:
        self._cam_dirty.set()

    def stop(self) -> None:
        self.stop_flag.set()

    def run(self) -> None:
        cam = db.get_camera(self.camera_id)
        if not cam:
            self.status = "error"
            self.last_error = "Cámara no encontrada"
            return

        # Stream principal (HD si LPR habilitado) + fallback automático a stream normal para cero brechas
        hd_url = (cam.get("hd_rtsp_url") or "").strip()
        sd_url = (cam.get("rtsp_url") or "").strip()
        prefer_hd = bool(cam.get("lpr_enabled") and hd_url and hd_url != sd_url)
        use_fallback_sd = False
        fallback_since_ts = 0.0
        hd_fail_streak = 0

        try:
            model = self.shared.create_yolo()
        except Exception as exc:
            self.status = "error"
            self.last_error = f"No se pudo cargar YOLO: {exc}"
            return

        plate_tracker = PlateConsensusTracker(max_tracks=120)
        prev_centers: Dict[int, Tuple[float, float]] = {}
        crossed_ids: Dict[int, float] = {}
        active_p2p_serial: Optional[str] = None
        active_p2p_local_url: Optional[str] = None
        active_p2p_source_url: Optional[str] = None

        try:
            while not self.stop_flag.is_set():
                # Si estamos en fallback SD por inestabilidad del HD, reintentar HD cada 5 minutos
                if use_fallback_sd and prefer_hd and (time.time() - fallback_since_ts) >= 300.0:
                    use_fallback_sd = False
                    hd_fail_streak = 0

                stream_url = sd_url if (use_fallback_sd or not prefer_hd) else hd_url
                if not stream_url:
                    stream_url = hd_url or sd_url

                self.status = "connecting"
                p2p_mode = is_p2p_url(stream_url)
                if p2p_mode:
                    tunnel_ok = bool(
                        active_p2p_local_url
                        and active_p2p_source_url == stream_url
                        and active_p2p_serial
                        and p2p_manager.is_tunnel_alive(active_p2p_serial)
                    )
                    if tunnel_ok:
                        effective_url = active_p2p_local_url
                    else:
                        if active_p2p_serial:
                            p2p_manager.release_tunnel(active_p2p_serial, force=True)
                            active_p2p_serial = None
                            active_p2p_local_url = None
                            active_p2p_source_url = None
                        try:
                            self.last_error = f"Conectando túnel Dahua P2P ({self.camera_id})..."
                            effective_url, active_p2p_serial = p2p_manager.resolve_url(stream_url, timeout_s=30.0)
                            active_p2p_local_url = effective_url
                            active_p2p_source_url = stream_url
                        except Exception as p2p_exc:
                            self.status = "reconnecting"
                            self.last_error = f"Error P2P ({self.camera_id}): {p2p_exc}"
                            time.sleep(5.0)
                            continue
                else:
                    effective_url = stream_url
                    if not _is_rtsp_reachable(effective_url, timeout=1.5):
                        self.status = "reconnecting"
                        self.last_error = f"Sin conexión RTSP ({self.camera_id})"
                        time.sleep(3.0)
                        continue

                grab_stop = threading.Event()
                # En CPU decodificar al ritmo útil (~5 FPS) para no saturar decodificando 1080p a 12 FPS
                decode_fps = 5.0 if self.shared.device == "cpu" else 12.0
                grabber = RTSPFrameGrabber(
                    effective_url,
                    grab_stop,
                    target_decode_fps=decode_fps,
                    timeout_ms=22000 if p2p_mode else 10000,
                )
                grabber.start()

                # Esperar el primer keyframe limpio (12s en LAN/HD, 25s en relay P2P)
                wait_limit = 25.0 if p2p_mode else 12.0
                wait_t0 = time.time()
                last_fid = 0
                first_frame = None
                while not self.stop_flag.is_set() and (time.time() - wait_t0) < wait_limit:
                    first_frame, last_fid, _ = grabber.get_latest(last_fid)
                    if first_frame is not None:
                        break
                    if not grabber.is_alive():
                        break
                    time.sleep(0.1)

                if first_frame is None:
                    grab_stop.set()
                    # Esperar siempre a que cierre el socket anterior para NO acumular sesiones RTSP huérfanas
                    grabber.join(timeout=7.5)
                    if p2p_mode and active_p2p_serial:
                        p2p_manager.release_tunnel(active_p2p_serial, force=True)
                        active_p2p_serial = None
                        active_p2p_local_url = None
                        active_p2p_source_url = None
                    if prefer_hd and not use_fallback_sd:
                        hd_fail_streak += 1
                        if hd_fail_streak >= 2 and sd_url:
                            use_fallback_sd = True
                            fallback_since_ts = time.time()
                            self.last_error = f"HD inestable en {self.camera_id}; usando respaldo continuo"
                            continue
                    self.status = "reconnecting"
                    self.last_error = grabber.last_error or f"Sin frames RTSP ({self.camera_id})"
                    time.sleep(3.0 if p2p_mode else 2.0)
                    continue

                session_started_ts = time.time()
                self.status = "running"
                self.last_error = ""
                last_infer_ts = 0.0
                frame_count = 0
                fps_t0 = time.time()
                freeze_limit = 15.0 if p2p_mode else 7.0
                self._cam_cache_ts = time.time()

                while not self.stop_flag.is_set() and grabber.is_alive():
                    frame, last_fid, captured_ts = grabber.get_latest(last_fid)
                    if frame is None:
                        if grabber.last_frame_ts and (time.time() - grabber.last_frame_ts) > freeze_limit:
                            self.status = "reconnecting"
                            self.last_error = f"Stream congelado >{int(freeze_limit)}s ({self.camera_id}), reconectando..."
                            break
                        time.sleep(0.03)
                        continue

                    now = time.time()
                    # Refrescar configuración de cámara cada 2.5s (o al editar línea) en vez de abrir SQLite en cada frame
                    if self._cam_dirty.is_set() or (now - self._cam_cache_ts) >= 2.5:
                        self._cam_dirty.clear()
                        cam = db.get_camera(self.camera_id) or cam
                        self._cam_cache_ts = now

                    raw_fps = max(1.0, float(cam.get("fps_limit") or 6.0))
                    fps_limit = min(raw_fps, 4.0) if self.shared.device == "cpu" else raw_fps
                    if now - last_infer_ts < (1.0 / fps_limit):
                        continue
                    last_infer_ts = now

                    try:
                        annotated = self._process_frame(
                            frame=frame,
                            cam=cam,
                            model=model,
                            plate_tracker=plate_tracker,
                            prev_centers=prev_centers,
                            crossed_ids=crossed_ids,
                            source_type="rtsp",
                            frame_ts=captured_ts or now,
                        )
                    except Exception as exc:
                        self.last_error = f"Error inferencia: {exc}"
                        continue

                    ph, pw = annotated.shape[:2]
                    preview = cv2.resize(annotated, (960, int(ph * (960.0 / pw))), interpolation=cv2.INTER_AREA) if pw > 960 else annotated
                    ok_jpg, buf = cv2.imencode(".jpg", preview, [int(cv2.IMWRITE_JPEG_QUALITY), 70])
                    if ok_jpg:
                        with self.latest_lock:
                            self.latest_jpeg = buf.tobytes()
                            self.latest_jpeg_seq += 1

                    frame_count += 1
                    if now - fps_t0 >= 2.0:
                        self.fps_measured = round(frame_count / (now - fps_t0), 1)
                        frame_count = 0
                        fps_t0 = now

                grab_stop.set()
                grabber.join(timeout=7.5)
                if p2p_mode and active_p2p_serial and not p2p_manager.is_tunnel_alive(active_p2p_serial):
                    p2p_manager.release_tunnel(active_p2p_serial, force=True)
                    active_p2p_serial = None
                    active_p2p_local_url = None
                    active_p2p_source_url = None
                # Si el stream HD se cortó en menos de 25s repetidamente, activar respaldo SD temporal
                if prefer_hd and not use_fallback_sd and not self.stop_flag.is_set():
                    if (time.time() - session_started_ts) < 25.0:
                        hd_fail_streak += 1
                        if hd_fail_streak >= 2 and sd_url:
                            use_fallback_sd = True
                            fallback_since_ts = time.time()
                    else:
                        hd_fail_streak = 0
                if not self.stop_flag.is_set():
                    time.sleep(2.0 if p2p_mode else 1.5)
        finally:
            if active_p2p_serial:
                p2p_manager.release_tunnel(active_p2p_serial)
            self.status = "stopped"

    def _process_frame(
        self,
        frame: np.ndarray,
        cam: Dict[str, Any],
        model: Any,
        plate_tracker: PlateConsensusTracker,
        prev_centers: Dict[int, Tuple[float, float]],
        crossed_ids: Dict[int, float],
        source_type: str = "rtsp",
        frame_ts: Optional[float] = None,
    ) -> np.ndarray:
        line = cam.get("line") or {"x1": 0.15, "y1": 0.62, "x2": 0.85, "y2": 0.62, "mode": "both"}
        rotate_deg = float(line.get("rotate_deg") or 0.0)
        frame = _prepare_frame_for_ai(frame, rotate_deg=rotate_deg)
        h, w = frame.shape[:2]
        line_a, line_b, normal_ab, zone_px, cal_meters = compute_speed_zone(line, w, h)
        lx1, ly1, lx2, ly2 = line_a
        bx1, by1, bx2, by2 = line_b
        line_mode = str(line.get("mode", "both"))
        speed_limit = float(line.get("speed_limit") or 50.0)

        annotated = frame.copy()
        # Dibujar Línea A (Conteo IN/OUT, amarilla) y Línea B (Referencia Radar, naranja)
        cv2.line(annotated, (int(bx1), int(by1)), (int(bx2), int(by2)), (0, 150, 255), 1, cv2.LINE_AA)
        cv2.line(annotated, (int(lx1), int(ly1)), (int(lx2), int(ly2)), (0, 230, 255), 2, cv2.LINE_AA)
        # HUD superior izquierdo con límite y tramo radar calibrado
        hud_txt = f"{cam.get('id', 'CAM')} | RADAR: {cal_meters:.0f}m | LIM: {int(speed_limit)} km/h"
        cv2.rectangle(annotated, (8, 8), (8 + len(hud_txt) * 9 + 14, 32), (15, 23, 42), -1)
        cv2.putText(annotated, hud_txt, (14, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (56, 189, 248), 1, cv2.LINE_AA)

        results = model.track(
            frame,
            persist=True,
            tracker="bytetrack.yaml",
            classes=TRACKED_CLASSES,
            imgsz=640,
            conf=0.25,
            verbose=False,
        )

        if not results or results[0].boxes is None or len(results[0].boxes) == 0:
            return annotated

        boxes = results[0].boxes
        ids = boxes.id.int().cpu().tolist() if boxes.id is not None else [0] * len(boxes)
        clss = boxes.cls.int().cpu().tolist()
        confs = boxes.conf.float().cpu().tolist()
        xyxys = boxes.xyxy.cpu().tolist()

        now = float(frame_ts) if frame_ts is not None else time.time()
        self._frames_processed += 1
        self.speed_estimator.prune(now, max_age=20.0)
        # Limpiar cruces antiguos (> 45s) para permitir re-detección
        for tid in list(crossed_ids.keys()):
            if now - crossed_ids[tid] > 45.0:
                crossed_ids.pop(tid, None)
                self._crossed_event_ids.pop(tid, None)
                self._last_lpr_ts.pop(tid, None)
                plate_tracker.clear_track(cam["id"], tid)

        # Evitar fuga de RAM en operación 24/7: purgar cachés de tracks inactivos y ByteTrack removed_stracks
        if self._frames_processed % 150 == 0:
            for tid in list(self._prev_centers_ts.keys()):
                if now - self._prev_centers_ts[tid] > 60.0:
                    self._prev_centers_ts.pop(tid, None)
                    prev_centers.pop(tid, None)
                    self._last_lpr_ts.pop(tid, None)
                    plate_tracker.clear_track(cam["id"], tid)
            for tid in list(self._last_lpr_ts.keys()):
                if now - self._last_lpr_ts[tid] > 60.0:
                    self._last_lpr_ts.pop(tid, None)
            try:
                predictor = getattr(model, "predictor", None)
                trackers = getattr(predictor, "trackers", None) if predictor is not None else None
                if trackers:
                    for tr in trackers:
                        rem = getattr(tr, "removed_stracks", None)
                        if isinstance(rem, list) and len(rem) > 200:
                            rem.clear()
            except Exception:
                pass

        # Limitar lecturas LPR simultáneas por frame en CPU para evitar congelar el stream
        lpr_budget = 2 if self.shared.device == "cpu" else 6
        lpr_used = 0

        for tid, cls_id, conf, (x1, y1, x2, y2) in zip(ids, clss, confs, xyxys):
            vehicle_type = COCO_TO_VEHICLE.get(cls_id, "auto")
            ix1, iy1, ix2, iy2 = max(0, int(x1)), max(0, int(y1)), min(w, int(x2)), min(h, int(y2))
            # Punto de contacto con el pavimento (base inferior central) para máxima precisión en perspectiva
            cx, cy = (ix1 + ix2) / 2.0, iy2 - (iy2 - iy1) * 0.05
            had_exact_before = self.speed_estimator.has_exact_speed(tid)
            speed_kmh = self.speed_estimator.update(
                tid=tid,
                ts=now,
                cx=cx,
                cy=cy,
                line_a=line_a,
                normal_ab=normal_ab,
                zone_px=zone_px,
                cal_meters=cal_meters,
            )
            # Si el track ya había generado evento al cruzar Línea A y acaba de completar Línea B,
            # actualizar el registro en BD con la velocidad exacta medida en el tramo completo.
            if (
                not had_exact_before
                and self.speed_estimator.has_exact_speed(tid)
                and tid in self._crossed_event_ids
                and speed_kmh >= 4.0
            ):
                ev_id_prev, _ = self._crossed_event_ids[tid]
                try:
                    db.update_event_speed(ev_id_prev, speed_kmh)
                except Exception:
                    pass

            is_speeding = speed_kmh > speed_limit and vehicle_type != "persona"

            crop = frame[iy1:iy2, ix1:ix2]

            # Lectura continua de patente mientras el vehículo se acerca (con presupuesto en CPU)
            if (
                lpr_used < lpr_budget
                and cam.get("lpr_enabled")
                and vehicle_type in ("auto", "camion", "bus", "moto")
                and tid > 0
                and not plate_tracker.is_locked(cam["id"], tid)
                and (now - self._last_lpr_ts.get(tid, 0.0)) >= (0.30 if self.shared.device == "cpu" else 0.0)
            ):
                if (ix2 - ix1) >= 75 and (iy2 - iy1) >= 55:
                    self._last_lpr_ts[tid] = now
                    lpr_used += 1
                    p_clean, p_fmt, p_conf, p_valid, p_crop = self.shared.lpr_engine.read_plate(crop)
                    if p_clean:
                        plate_tracker.add_reading(cam["id"], tid, p_clean, p_fmt, p_conf, p_valid, p_crop)

            best_plate, best_fmt, best_pconf, best_valid, best_pcrop = (
                plate_tracker.get_best(cam["id"], tid) if tid > 0 else ("", "", 0.0, False, None)
            )

            # Dibujar caja en el preview en vivo (rojo si excede límite de velocidad)
            box_color = (40, 40, 240) if is_speeding else VEHICLE_COLORS_BGR.get(vehicle_type, (245, 190, 50))
            cv2.rectangle(annotated, (ix1, iy1), (ix2, iy2), box_color, 2 if not is_speeding else 3)
            spd_tag = f" | {int(round(speed_kmh))} km/h" if speed_kmh >= 4.0 else ""
            label = f"#{tid} {vehicle_type.upper()}{spd_tag}"
            cv2.putText(annotated, label, (ix1, max(18, iy1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.52, box_color, 2)
            if speed_kmh >= 4.0 and vehicle_type != "persona":
                stxt = f"{int(round(speed_kmh))} km/h" + (" !" if is_speeding else "")
                (stw, sth), _ = cv2.getTextSize(stxt, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 2)
                sy_bot = min(h - 4, iy2 - 4)
                sy_top = max(0, sy_bot - sth - 8)
                bg_col = (20, 20, 210) if is_speeding else (15, 23, 42)
                fg_col = (255, 255, 255) if is_speeding else (52, 211, 153)
                cv2.rectangle(annotated, (ix1 + 2, sy_top), (min(w - 2, ix1 + stw + 12), sy_bot), bg_col, -1)
                cv2.putText(annotated, stxt, (ix1 + 6, sy_bot - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, fg_col, 2)
            if best_fmt:
                # Etiqueta destacada estilo placa patente blanca sobre el vehículo
                ptxt = f"{best_fmt} ({int(best_pconf * 100)}%)"
                (tw, th), _ = cv2.getTextSize(ptxt, cv2.FONT_HERSHEY_SIMPLEX, 0.58, 2)
                py_top = max(0, iy1 - th - 28)
                cv2.rectangle(annotated, (ix1, py_top), (ix1 + tw + 12, py_top + th + 10), (245, 248, 250), -1)
                cv2.rectangle(annotated, (ix1, py_top), (ix1 + tw + 12, py_top + th + 10), (20, 28, 40), 2)
                cv2.putText(annotated, ptxt, (ix1 + 6, py_top + th + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.58, (15, 23, 42), 2)

            # Verificar cruce de línea O captura directa de patente chilena válida de alta confianza
            prev = prev_centers.get(tid)
            prev_centers[tid] = (cx, cy)
            self._prev_centers_ts[tid] = now

            crossed = False
            direction = "IN"
            if prev is not None and tid > 0 and tid not in crossed_ids:
                if _segments_intersect(prev[0], prev[1], cx, cy, lx1, ly1, lx2, ly2):
                    side_before = _side_of_line(prev[0], prev[1], lx1, ly1, lx2, ly2)
                    direction = "IN" if side_before < 0 else "OUT"
                    if not (line_mode == "in" and direction != "IN") and not (line_mode == "out" and direction != "OUT"):
                        crossed = True
                elif (
                    best_valid
                    and best_pconf >= 0.78
                    and vehicle_type != "persona"
                    and (speed_kmh >= 4.0 or self.speed_estimator.sample_count(tid) >= 3)
                ):
                    # Captura automática LPR esperando al menos 2-3 muestras para llevar velocidad medida
                    side_now = _side_of_line(cx, cy, lx1, ly1, lx2, ly2)
                    direction = "IN" if side_now < 0 else "OUT"
                    crossed = True

            if crossed:
                # Evitar duplicados de la misma patente en los últimos 30s (ej. si ByteTrack reinicia el ID)
                if best_plate:
                    last_seen = self._recent_plates.get(best_plate, 0.0)
                    if (now - last_seen) < 30.0:
                        crossed_ids[tid] = now
                        continue
                    self._recent_plates[best_plate] = now
                    for old_p in list(self._recent_plates.keys()):
                        if (now - self._recent_plates[old_p]) > 120.0:
                            self._recent_plates.pop(old_p, None)

                crossed_ids[tid] = now

                # Clasificar color
                color_name, color_conf = ("desconocido", 0.0)
                if cam.get("color_enabled"):
                    color_name, color_conf = self.shared.color_classifier.classify(crop)

                # Intentar una última lectura de patente al cruzar si aún no hay una
                if not best_plate and cam.get("lpr_enabled") and vehicle_type != "persona":
                    best_plate, best_fmt, best_pconf, best_valid, best_pcrop = self.shared.lpr_engine.read_plate(crop)

                # Guardar evidencia fotográfica comprimida (reduce ~75% el uso de disco sin perder legibilidad)
                crop_path = _save_jpeg(crop, f"{cam['id']}_crop", quality=78, max_width=480) if crop.size > 0 else ""
                frame_path = _save_jpeg(annotated, f"{cam['id']}_frame", quality=72, max_width=960)
                plate_crop_path = (
                    _save_jpeg(best_pcrop, f"{cam['id']}_plate", quality=88, max_width=260)
                    if best_pcrop is not None and best_pcrop.size > 0
                    else ""
                )

                # Verificar Watchlist (Lista Negra)
                wl = db.check_watchlist(best_plate) if best_plate else None
                ev_payload = {
                    "camera_id": cam["id"],
                    "camera_name": cam["name"],
                    "track_id": tid,
                    "vehicle_type": vehicle_type,
                    "confidence": round(conf, 3),
                    "direction": direction,
                    "color": color_name,
                    "color_conf": color_conf,
                    "plate": best_plate,
                    "plate_formatted": best_fmt,
                    "plate_conf": best_pconf,
                    "plate_valid_cl": best_valid,
                    "watchlist_hit": bool(wl),
                    "watchlist_note": f"{wl['priority']}: {wl['reason']}" if wl else "",
                    "crop_path": crop_path,
                    "frame_path": frame_path,
                    "plate_crop_path": plate_crop_path,
                    "source_type": source_type,
                    "speed_kmh": round(float(speed_kmh or 0.0), 1),
                }
                saved = db.insert_event(ev_payload)
                self._crossed_event_ids[tid] = (int(saved["id"]), now)
                if self.on_event:
                    self.on_event(saved)
                # Sincronizar automáticamente hacia la web (Google Sheets + Drive) en segundo plano
                enqueue_cloud_sync(saved, crop, best_pcrop)

        return annotated


class AnalyticsManager:
    """Coordina workers RTSP en vivo y análisis de videos MP4 cargados."""

    def __init__(self, on_event: Optional[Callable[[Dict[str, Any]], None]] = None):
        self.shared = SharedModels()
        self.on_event = on_event
        self.workers: Dict[str, CameraWorker] = {}
        self.jobs: Dict[str, Dict[str, Any]] = {}
        self._lock = threading.Lock()

    def start_camera(self, camera_id: str) -> Dict[str, Any]:
        with self._lock:
            existing = self.workers.get(camera_id)
            if existing and existing.is_alive():
                return {"camera_id": camera_id, "status": existing.status}
            worker = CameraWorker(camera_id, self.shared, on_event=self.on_event)
            self.workers[camera_id] = worker
            db.set_camera_active(camera_id, True)
            worker.start()
            return {"camera_id": camera_id, "status": "starting"}

    def stop_camera(self, camera_id: str) -> Dict[str, Any]:
        with self._lock:
            worker = self.workers.pop(camera_id, None)
            if worker:
                worker.stop()
            db.set_camera_active(camera_id, False)
            return {"camera_id": camera_id, "status": "stopped"}

    def start_cameras_batch(self, camera_ids: List[str], max_concurrent: int = 9) -> Dict[str, Any]:
        started = []
        skipped = []
        for cid in camera_ids[:max_concurrent]:
            if db.get_camera(cid):
                res = self.start_camera(cid)
                started.append(res)
            else:
                skipped.append(cid)
        return {"started": started, "skipped": skipped, "active_total": sum(1 for w in self.workers.values() if w.is_alive())}

    def stop_all_cameras(self) -> Dict[str, Any]:
        with self._lock:
            ids = list(self.workers.keys())
        for cid in ids:
            self.stop_camera(cid)
        p2p_manager.stop_all()
        return {"stopped": ids, "count": len(ids)}

    def get_worker_status(self, camera_id: str) -> Dict[str, Any]:
        w = self.workers.get(camera_id)
        if not w or not w.is_alive():
            return {"running": False, "status": "stopped", "fps": 0.0, "error": ""}
        return {"running": True, "status": w.status, "fps": w.fps_measured, "error": w.last_error}

    def invalidate_camera_cache(self, camera_id: str) -> None:
        w = self.workers.get(camera_id)
        if w:
            w.invalidate_camera_cache()

    def get_snapshot(self, camera_id: str) -> Optional[bytes]:
        w = self.workers.get(camera_id)
        if w:
            return w.get_latest_jpeg()
        # Si está detenida, comprobar conectividad TCP en 1.5s antes de abrir OpenCV
        cam = db.get_camera(camera_id)
        if not cam or is_p2p_url(cam["rtsp_url"]) or not _is_rtsp_reachable(cam["rtsp_url"], timeout=1.5):
            return None
        params: List[int] = []
        if hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
            params.extend([cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 5000])
        if hasattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC"):
            params.extend([cv2.CAP_PROP_READ_TIMEOUT_MSEC, 5000])
        cap = cv2.VideoCapture(cam["rtsp_url"], cv2.CAP_FFMPEG, params) if params else cv2.VideoCapture(cam["rtsp_url"], cv2.CAP_FFMPEG)
        ok, frame = cap.read()
        cap.release()
        if not ok or frame is None:
            return None
        ph, pw = frame.shape[:2]
        if pw > 960:
            frame = cv2.resize(frame, (960, int(ph * (960.0 / pw))), interpolation=cv2.INTER_AREA)
        ok_jpg, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 75])
        return buf.tobytes() if ok_jpg else None

    def start_video_job(
        self,
        video_path: Path,
        camera_name: str,
        line: Dict[str, Any],
        lpr_enabled: bool = True,
        color_enabled: bool = True,
        frame_stride: int = 2,
    ) -> str:
        job_id = uuid.uuid4().hex[:10]
        self.jobs[job_id] = {
            "job_id": job_id,
            "status": "running",
            "progress": 0,
            "events_found": 0,
            "camera_name": camera_name,
            "error": "",
        }
        t = threading.Thread(
            target=self._run_video_job,
            args=(job_id, video_path, camera_name, line, lpr_enabled, color_enabled, frame_stride),
            daemon=True,
        )
        t.start()
        return job_id

    def _run_video_job(
        self,
        job_id: str,
        video_path: Path,
        camera_name: str,
        line: Dict[str, Any],
        lpr_enabled: bool,
        color_enabled: bool,
        frame_stride: int,
    ) -> None:
        job = self.jobs[job_id]
        try:
            model = self.shared.create_yolo()
            cap = cv2.VideoCapture(str(video_path))
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
            vid_fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
            if vid_fps <= 1.0 or vid_fps > 120.0:
                vid_fps = 25.0

            pseudo_cam = {
                "id": f"VIDEO-{job_id[:4].upper()}",
                "name": camera_name,
                "line": line,
                "lpr_enabled": lpr_enabled,
                "color_enabled": color_enabled,
            }
            helper = CameraWorker(pseudo_cam["id"], self.shared, on_event=self._wrap_job_event(job_id))
            plate_tracker = PlateConsensusTracker()
            prev_centers: Dict[int, Tuple[float, float]] = {}
            crossed_ids: Dict[int, float] = {}

            idx = 0
            while True:
                ok, frame = cap.read()
                if not ok or frame is None:
                    break
                idx += 1
                if idx % max(1, frame_stride) != 0:
                    continue

                helper._process_frame(
                    frame=frame,
                    cam=pseudo_cam,
                    model=model,
                    plate_tracker=plate_tracker,
                    prev_centers=prev_centers,
                    crossed_ids=crossed_ids,
                    source_type="video",
                    frame_ts=(idx / vid_fps),
                )
                job["progress"] = min(99, int((idx / total_frames) * 100))

            cap.release()
            job["progress"] = 100
            job["status"] = "completed"
        except Exception as exc:
            job["status"] = "error"
            job["error"] = str(exc)
        finally:
            try:
                video_path.unlink(missing_ok=True)
            except Exception:
                pass

    def _wrap_job_event(self, job_id: str):
        def _cb(ev: Dict[str, Any]):
            if job_id in self.jobs:
                self.jobs[job_id]["events_found"] += 1
            if self.on_event:
                self.on_event(ev)

        return _cb
