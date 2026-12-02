"""
Motor de Analítica de Video IA en Tiempo Real (RTSP) y Offline (MP4)
Peña Seguro 1410 — YOLO + ByteTrack + Color + LPR Chile + Watchlist.
"""

from __future__ import annotations

import os
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import cv2
import numpy as np
import requests

import database as db
from chile_lpr import LPREngine, PlateConsensusTracker
from color_classifier import ColorClassifier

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


def _notify_cenco_watchlist(event: Dict[str, Any]) -> None:
    """Si está configurada la URL de Apps Script de Peña Seguro 1410, envía alerta Watchlist."""
    url = db.get_setting("cenco_apps_script_url", "").strip()
    if not url:
        return
    try:
        payload = {
            "action": "cenco_alerta_cctv",
            "camara": event.get("camera_name", event.get("camera_id")),
            "descripcion": (
                f"🚨 ALERTA PATENTE BUSCADA [{event.get('plate_formatted') or event.get('plate')}] "
                f"— {event.get('watchlist_note')} | Vehículo: {event.get('vehicle_type')} {event.get('color')} "
                f"({event.get('direction')})"
            ),
            "prioridad": "P1",
            "origen": "IA_LPR_LOCAL",
        }
        requests.post(url, json=payload, timeout=5)
    except Exception:
        pass


class SharedModels:
    """Carga perezosa de modelos compartidos (Color + LPR) e info de GPU."""

    def __init__(self):
        self._lock = threading.Lock()
        self.color_classifier = ColorClassifier(MODELS_DIR)
        self.lpr_engine = LPREngine(MODELS_DIR)
        self.device = self._detect_device()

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

        # Usar HD stream si LPR está habilitado y existe URL HD; si no, stream normal
        stream_url = (cam.get("hd_rtsp_url") or cam["rtsp_url"]) if cam.get("lpr_enabled") else cam["rtsp_url"]
        os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp"

        try:
            model = self.shared.create_yolo()
        except Exception as exc:
            self.status = "error"
            self.last_error = f"No se pudo cargar YOLO: {exc}"
            return

        plate_tracker = PlateConsensusTracker()
        prev_centers: Dict[int, Tuple[float, float]] = {}
        crossed_ids: Dict[int, float] = {}

        while not self.stop_flag.is_set():
            self.status = "connecting"
            cap = cv2.VideoCapture(stream_url, cv2.CAP_FFMPEG)
            cap.set(cv2.CAP_PROP_BUFFERSIZE, 2)

            if not cap.isOpened():
                self.status = "reconnecting"
                self.last_error = f"Sin conexión RTSP ({self.camera_id})"
                time.sleep(3.0)
                continue

            self.status = "running"
            self.last_error = ""
            last_infer_ts = 0.0
            frame_count = 0
            fps_t0 = time.time()

            while not self.stop_flag.is_set():
                ok, frame = cap.read()
                if not ok or frame is None:
                    self.status = "reconnecting"
                    break

                cam = db.get_camera(self.camera_id) or cam
                fps_limit = max(1.0, float(cam.get("fps_limit") or 6.0))
                now = time.time()
                if now - last_infer_ts < (1.0 / fps_limit):
                    continue
                last_infer_ts = now

                annotated = self._process_frame(
                    frame=frame,
                    cam=cam,
                    model=model,
                    plate_tracker=plate_tracker,
                    prev_centers=prev_centers,
                    crossed_ids=crossed_ids,
                    source_type="rtsp",
                )

                ok_jpg, buf = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 75])
                if ok_jpg:
                    with self.latest_lock:
                        self.latest_jpeg = buf.tobytes()

                frame_count += 1
                if now - fps_t0 >= 2.0:
                    self.fps_measured = round(frame_count / (now - fps_t0), 1)
                    frame_count = 0
                    fps_t0 = now

            cap.release()
            if not self.stop_flag.is_set():
                time.sleep(2.0)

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
    ) -> np.ndarray:
        h, w = frame.shape[:2]
        line = cam.get("line") or {"x1": 0.15, "y1": 0.62, "x2": 0.85, "y2": 0.62, "mode": "both"}
        lx1, ly1 = float(line.get("x1", 0.15)) * w, float(line.get("y1", 0.62)) * h
        lx2, ly2 = float(line.get("x2", 0.85)) * w, float(line.get("y2", 0.62)) * h
        line_mode = str(line.get("mode", "both"))

        annotated = frame.copy()
        cv2.line(annotated, (int(lx1), int(ly1)), (int(lx2), int(ly2)), (0, 230, 255), 2)

        results = model.track(
            frame,
            persist=True,
            tracker="bytetrack.yaml",
            classes=TRACKED_CLASSES,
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

        now = time.time()
        # Limpiar cruces antiguos (> 45s) para permitir re-detección
        for tid in list(crossed_ids.keys()):
            if now - crossed_ids[tid] > 45.0:
                crossed_ids.pop(tid, None)
                plate_tracker.clear_track(cam["id"], tid)

        for tid, cls_id, conf, (x1, y1, x2, y2) in zip(ids, clss, confs, xyxys):
            vehicle_type = COCO_TO_VEHICLE.get(cls_id, "auto")
            ix1, iy1, ix2, iy2 = max(0, int(x1)), max(0, int(y1)), min(w, int(x2)), min(h, int(y2))
            cx, cy = (ix1 + ix2) / 2.0, iy2 - (iy2 - iy1) * 0.15  # Punto inferior-central

            crop = frame[iy1:iy2, ix1:ix2]

            # Lectura continua de patente mientras el vehículo se acerca a la línea (consenso multi-frame)
            if cam.get("lpr_enabled") and vehicle_type in ("auto", "camion", "bus", "moto") and tid > 0:
                if (ix2 - ix1) >= 75 and (iy2 - iy1) >= 55:
                    p_clean, p_fmt, p_conf, p_valid, p_crop = self.shared.lpr_engine.read_plate(crop)
                    if p_clean:
                        plate_tracker.add_reading(cam["id"], tid, p_clean, p_fmt, p_conf, p_valid, p_crop)

            best_plate, best_fmt, best_pconf, best_valid, best_pcrop = (
                plate_tracker.get_best(cam["id"], tid) if tid > 0 else ("", "", 0.0, False, None)
            )

            # Dibujar caja en el preview en vivo
            box_color = VEHICLE_COLORS_BGR.get(vehicle_type, (245, 190, 50))
            cv2.rectangle(annotated, (ix1, iy1), (ix2, iy2), box_color, 2)
            label = f"#{tid} {vehicle_type.upper()} {int(conf * 100)}%"
            if best_fmt:
                label += f" [{best_fmt}]"
            cv2.putText(annotated, label, (ix1, max(18, iy1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.52, box_color, 2)

            # Verificar cruce de línea
            prev = prev_centers.get(tid)
            prev_centers[tid] = (cx, cy)

            if prev is not None and tid > 0 and tid not in crossed_ids:
                if _segments_intersect(prev[0], prev[1], cx, cy, lx1, ly1, lx2, ly2):
                    side_before = _side_of_line(prev[0], prev[1], lx1, ly1, lx2, ly2)
                    direction = "IN" if side_before < 0 else "OUT"
                    if line_mode == "in" and direction != "IN":
                        continue
                    if line_mode == "out" and direction != "OUT":
                        continue

                    crossed_ids[tid] = now

                    # Clasificar color
                    color_name, color_conf = ("desconocido", 0.0)
                    if cam.get("color_enabled"):
                        color_name, color_conf = self.shared.color_classifier.classify(crop)

                    # Intentar una última lectura de patente al cruzar si aún no hay una
                    if not best_plate and cam.get("lpr_enabled") and vehicle_type != "persona":
                        best_plate, best_fmt, best_pconf, best_valid, best_pcrop = self.shared.lpr_engine.read_plate(crop)

                    # Guardar evidencia fotográfica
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
                    }
                    saved = db.insert_event(ev_payload)
                    if self.on_event:
                        self.on_event(saved)
                    if wl:
                        threading.Thread(target=_notify_cenco_watchlist, args=(saved,), daemon=True).start()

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

    def get_worker_status(self, camera_id: str) -> Dict[str, Any]:
        w = self.workers.get(camera_id)
        if not w or not w.is_alive():
            return {"running": False, "status": "stopped", "fps": 0.0, "error": ""}
        return {"running": True, "status": w.status, "fps": w.fps_measured, "error": w.last_error}

    def get_snapshot(self, camera_id: str) -> Optional[bytes]:
        w = self.workers.get(camera_id)
        if w:
            jpg = w.get_latest_jpeg()
            if jpg:
                return jpg
        # Si no está corriendo, intentar capturar un frame directo para configurar la línea
        cam = db.get_camera(camera_id)
        if not cam:
            return None
        os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp"
        cap = cv2.VideoCapture(cam["rtsp_url"], cv2.CAP_FFMPEG)
        ok, frame = cap.read()
        cap.release()
        if not ok or frame is None:
            return None
        ok_jpg, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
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
