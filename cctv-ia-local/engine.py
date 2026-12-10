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


def _save_jpeg(img: np.ndarray, rel_prefix: str, quality: int = 85) -> str:
    day = datetime.now().strftime("%Y-%m-%d")
    folder = db.CAPTURES_DIR / day
    folder.mkdir(parents=True, exist_ok=True)
    fname = f"{rel_prefix}_{uuid.uuid4().hex[:8]}.jpg"
    full_path = folder / fname
    cv2.imwrite(str(full_path), img, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    return f"{day}/{fname}"


DEFAULT_CLOUD_SCRIPT_URL = (
    "https://script.google.com/macros/s/"
    "AKfycbzA-qJkVTWhnL_0YKPb3uA3k_-Pr7Wlp-gQUZXxQJjBacM5eHTJ7PiCh7eeTKN2LjxroA/exec"
)

_cloud_queue: "queue.Queue[Tuple[Dict[str, Any], Optional[np.ndarray], Optional[np.ndarray]]]" = queue.Queue(maxsize=200)
_cloud_worker_started = False


def _encode_jpg_b64(img: Optional[np.ndarray], max_w: int = 420, quality: int = 72) -> str:
    if img is None or img.size == 0:
        return ""
    h, w = img.shape[:2]
    if w > max_w:
        img = cv2.resize(img, (max_w, max(1, int(h * (max_w / float(w))))))
    ok, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return ""
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def _cloud_sync_loop() -> None:
    while True:
        ev, crop_img, plate_img = _cloud_queue.get()
        try:
            url = db.get_setting("cenco_apps_script_url", "").strip() or DEFAULT_CLOUD_SCRIPT_URL
            if not url:
                continue
            payload = {
                "action": "IA_SAVE_EVENT",
                "event": ev,
                "crop_base64": _encode_jpg_b64(crop_img, max_w=420, quality=72),
                "plate_crop_base64": _encode_jpg_b64(plate_img, max_w=240, quality=85),
            }
            requests.post(url, json=payload, timeout=18)
        except Exception:
            pass
        finally:
            _cloud_queue.task_done()


def enqueue_cloud_sync(ev: Dict[str, Any], crop_img: Optional[np.ndarray], plate_img: Optional[np.ndarray]) -> None:
    global _cloud_worker_started
    if not _cloud_worker_started:
        _cloud_worker_started = True
        threading.Thread(target=_cloud_sync_loop, daemon=True, name="cloud-sync").start()
    try:
        _cloud_queue.put_nowait(
            (
                ev,
                crop_img.copy() if crop_img is not None and crop_img.size > 0 else None,
                plate_img.copy() if plate_img is not None and plate_img.size > 0 else None,
            )
        )
    except queue.Full:
        pass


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
        self.connected = False
        self.last_frame_ts = 0.0
        self.last_error = ""

    def get_latest(self, last_seen_id: int) -> Tuple[Optional[np.ndarray], int]:
        with self._lock:
            if self._frame is None or self._frame_id == last_seen_id:
                return None, last_seen_id
            return self._frame.copy(), self._frame_id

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
                    self.last_frame_ts = now
        finally:
            try:
                cap.release()
            except Exception:
                pass
            self.connected = False


class TrackSpeedEstimator:
    """
    Estimador de velocidad vehicular en km/h compensado por perspectiva.
    Usa el desplazamiento del track en el tiempo y la escala local del vehículo
    ajustada por la calibración de distancia visible de la cámara (cal_meters).
    """

    REF_DIAG_METERS = {
        "auto": 3.8,
        "moto": 2.0,
        "camion": 6.8,
        "bus": 8.5,
        "persona": 1.6,
    }

    def __init__(self):
        self._history: Dict[int, List[Tuple[float, float, float, float]]] = {}
        self._smoothed: Dict[int, float] = {}

    def update(
        self,
        tid: int,
        ts: float,
        cx: float,
        cy: float,
        box_w: float,
        box_h: float,
        vehicle_type: str,
        cal_meters: float = 25.0,
    ) -> float:
        if tid <= 0:
            return 0.0
        diag_px = float(np.hypot(max(1.0, box_w), max(1.0, box_h)))
        hist = self._history.setdefault(tid, [])
        hist.append((ts, cx, cy, diag_px))
        # Conservar últimas 10 muestras (~1.5 a 3 segundos)
        if len(hist) > 10:
            del hist[:-10]

        # Buscar muestra previa separada al menos 0.28s (máx 2.0s)
        ref_pt = None
        for pt in hist[:-1]:
            dt_cand = ts - pt[0]
            if 0.28 <= dt_cand <= 2.0:
                ref_pt = pt
                break
        if ref_pt is None:
            return self._smoothed.get(tid, 0.0)

        dt = ts - ref_pt[0]
        if dt <= 0.05:
            return self._smoothed.get(tid, 0.0)

        dist_px = float(np.hypot(cx - ref_pt[1], cy - ref_pt[2]))
        avg_diag = (diag_px + ref_pt[3]) * 0.5
        ref_m = self.REF_DIAG_METERS.get(vehicle_type, 3.8)
        cal_factor = max(0.25, min(4.0, float(cal_meters or 25.0) / 25.0))
        meters_per_px = (ref_m / max(24.0, avg_diag)) * cal_factor
        raw_kmh = (dist_px * meters_per_px / dt) * 3.6

        if raw_kmh < 3.5:
            raw_kmh = 0.0
        elif raw_kmh > 210.0:
            raw_kmh = 210.0

        prev_sm = self._smoothed.get(tid)
        sm = raw_kmh if prev_sm is None else (0.45 * raw_kmh + 0.55 * prev_sm)
        sm = round(sm, 1)
        self._smoothed[tid] = sm
        return sm

    def get(self, tid: int) -> float:
        return self._smoothed.get(tid, 0.0)

    def prune(self, now_ts: float, max_age: float = 20.0) -> None:
        for tid in list(self._history.keys()):
            pts = self._history[tid]
            if not pts or (now_ts - pts[-1][0]) > max_age:
                self._history.pop(tid, None)
                self._smoothed.pop(tid, None)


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
        self.latest_lock = threading.Lock()
        self.status = "starting"
        self.last_error = ""
        self.fps_measured = 0.0
        self._recent_plates: Dict[str, float] = {}
        self.speed_estimator = TrackSpeedEstimator()

    def get_latest_jpeg(self) -> Optional[bytes]:
        with self.latest_lock:
            return self.latest_jpeg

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

        plate_tracker = PlateConsensusTracker()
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
                    if active_p2p_local_url and active_p2p_source_url == stream_url:
                        effective_url = active_p2p_local_url
                    else:
                        if active_p2p_serial:
                            p2p_manager.release_tunnel(active_p2p_serial)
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
                grabber = RTSPFrameGrabber(
                    effective_url,
                    grab_stop,
                    target_decode_fps=12.0,
                    timeout_ms=22000 if p2p_mode else 10000,
                )
                grabber.start()

                # Esperar el primer keyframe limpio (12s en LAN/HD, 25s en relay P2P)
                wait_limit = 25.0 if p2p_mode else 12.0
                wait_t0 = time.time()
                last_fid = 0
                first_frame = None
                while not self.stop_flag.is_set() and (time.time() - wait_t0) < wait_limit:
                    first_frame, last_fid = grabber.get_latest(last_fid)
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
                        p2p_manager.release_tunnel(active_p2p_serial)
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

                while not self.stop_flag.is_set() and grabber.is_alive():
                    frame, last_fid = grabber.get_latest(last_fid)
                    if frame is None:
                        if grabber.last_frame_ts and (time.time() - grabber.last_frame_ts) > freeze_limit:
                            self.status = "reconnecting"
                            self.last_error = f"Stream congelado >{int(freeze_limit)}s ({self.camera_id}), reconectando..."
                            break
                        time.sleep(0.03)
                        continue

                    cam = db.get_camera(self.camera_id) or cam
                    raw_fps = max(1.0, float(cam.get("fps_limit") or 6.0))
                    fps_limit = min(raw_fps, 3.0) if self.shared.device == "cpu" else raw_fps
                    now = time.time()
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
                        )
                    except Exception as exc:
                        self.last_error = f"Error inferencia: {exc}"
                        continue

                    ph, pw = annotated.shape[:2]
                    preview = cv2.resize(annotated, (960, int(ph * (960.0 / pw)))) if pw > 960 else annotated
                    ok_jpg, buf = cv2.imencode(".jpg", preview, [int(cv2.IMWRITE_JPEG_QUALITY), 72])
                    if ok_jpg:
                        with self.latest_lock:
                            self.latest_jpeg = buf.tobytes()

                    frame_count += 1
                    if now - fps_t0 >= 2.0:
                        self.fps_measured = round(frame_count / (now - fps_t0), 1)
                        frame_count = 0
                        fps_t0 = now

                grab_stop.set()
                grabber.join(timeout=7.5)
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
        h, w = frame.shape[:2]
        line = cam.get("line") or {"x1": 0.15, "y1": 0.62, "x2": 0.85, "y2": 0.62, "mode": "both"}
        lx1, ly1 = float(line.get("x1", 0.15)) * w, float(line.get("y1", 0.62)) * h
        lx2, ly2 = float(line.get("x2", 0.85)) * w, float(line.get("y2", 0.62)) * h
        line_mode = str(line.get("mode", "both"))
        cal_meters = float(line.get("cal_meters") or 25.0)
        speed_limit = float(line.get("speed_limit") or 50.0)

        annotated = frame.copy()
        cv2.line(annotated, (int(lx1), int(ly1)), (int(lx2), int(ly2)), (0, 230, 255), 2)
        # HUD superior izquierdo con límite de velocidad calibrado
        hud_txt = f"{cam.get('id', 'CAM')} | LIM: {int(speed_limit)} km/h"
        cv2.rectangle(annotated, (8, 8), (8 + len(hud_txt) * 9 + 14, 32), (15, 23, 42), -1)
        cv2.putText(annotated, hud_txt, (14, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (56, 189, 248), 1, cv2.LINE_AA)

        results = model.track(
            frame,
            persist=True,
            tracker="bytetrack.yaml",
            classes=TRACKED_CLASSES,
            imgsz=640,
            conf=0.35,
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
        self.speed_estimator.prune(now, max_age=20.0)
        # Limpiar cruces antiguos (> 45s) para permitir re-detección
        for tid in list(crossed_ids.keys()):
            if now - crossed_ids[tid] > 45.0:
                crossed_ids.pop(tid, None)
                plate_tracker.clear_track(cam["id"], tid)

        for tid, cls_id, conf, (x1, y1, x2, y2) in zip(ids, clss, confs, xyxys):
            vehicle_type = COCO_TO_VEHICLE.get(cls_id, "auto")
            ix1, iy1, ix2, iy2 = max(0, int(x1)), max(0, int(y1)), min(w, int(x2)), min(h, int(y2))
            cx, cy = (ix1 + ix2) / 2.0, iy2 - (iy2 - iy1) * 0.15  # Punto inferior-central
            speed_kmh = self.speed_estimator.update(
                tid=tid,
                ts=now,
                cx=cx,
                cy=cy,
                box_w=float(ix2 - ix1),
                box_h=float(iy2 - iy1),
                vehicle_type=vehicle_type,
                cal_meters=cal_meters,
            )
            is_speeding = speed_kmh > speed_limit and vehicle_type != "persona"

            crop = frame[iy1:iy2, ix1:ix2]

            # Lectura continua de patente mientras el vehículo se acerca (saltar si ya está confirmada)
            if (
                cam.get("lpr_enabled")
                and vehicle_type in ("auto", "camion", "bus", "moto")
                and tid > 0
                and not plate_tracker.is_locked(cam["id"], tid)
            ):
                if (ix2 - ix1) >= 75 and (iy2 - iy1) >= 55:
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

            crossed = False
            direction = "IN"
            if prev is not None and tid > 0 and tid not in crossed_ids:
                if _segments_intersect(prev[0], prev[1], cx, cy, lx1, ly1, lx2, ly2):
                    side_before = _side_of_line(prev[0], prev[1], lx1, ly1, lx2, ly2)
                    direction = "IN" if side_before < 0 else "OUT"
                    if not (line_mode == "in" and direction != "IN") and not (line_mode == "out" and direction != "OUT"):
                        crossed = True
                elif best_valid and best_pconf >= 0.78 and vehicle_type != "persona":
                    # Captura automática LPR si se leyó una patente chilena válida de alta precisión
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

                # Guardar evidencia fotográfica (recorte vehículo + frame + recorte exacto de patente)
                crop_path = _save_jpeg(crop, f"{cam['id']}_crop") if crop.size > 0 else ""
                frame_path = _save_jpeg(annotated, f"{cam['id']}_frame", quality=80)
                plate_crop_path = (
                    _save_jpeg(best_pcrop, f"{cam['id']}_plate", quality=92)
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

    def get_snapshot(self, camera_id: str) -> Optional[bytes]:
        w = self.workers.get(camera_id)
        if w:
            return w.get_latest_jpeg()
        # Si está detenida, comprobar conectividad TCP en 1.5s antes de abrir OpenCV
        cam = db.get_camera(camera_id)
        if not cam or not _is_rtsp_reachable(cam["rtsp_url"], timeout=1.5):
            return None
        os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp"
        cap = cv2.VideoCapture(cam["rtsp_url"], cv2.CAP_FFMPEG)
        ok, frame = cap.read()
        cap.release()
        if not ok or frame is None:
            return None
        ph, pw = frame.shape[:2]
        if pw > 960:
            frame = cv2.resize(frame, (960, int(ph * (960.0 / pw))))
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
