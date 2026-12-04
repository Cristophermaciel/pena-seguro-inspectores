"""
Servidor API FastAPI para el Portal de Analítica IA + LPR — Peña Seguro 1410.
Se ejecuta localmente en el PC de la Central CCTV (puerto 8090) junto a go2rtc (:1984).
"""

from __future__ import annotations

import asyncio
import json
import shutil
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import database as db
from engine import (
    AnalyticsManager,
    push_watchlist_plate_to_intel_cloud,
    start_intel_watchlist_sync_thread,
    sync_watchlist_from_intel_cloud,
)

BASE_DIR = Path(__file__).resolve().parent
PORTAL_HTML = BASE_DIR.parent / "analitica-ia.html"

db.init_db()

app = FastAPI(title="Peña Seguro 1410 — Motor IA CCTV + LPR Chile", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/captures", StaticFiles(directory=str(db.CAPTURES_DIR)), name="captures")


# ---------------------------------------------------------------------------
# WebSocket broadcaster para alertas y eventos en tiempo real
# ---------------------------------------------------------------------------

class EventBroadcaster:
    def __init__(self):
        self.clients: List[WebSocket] = []
        self.loop: Optional[asyncio.AbstractEventLoop] = None

    def set_loop(self, loop: asyncio.AbstractEventLoop):
        self.loop = loop

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.clients.append(ws)

    def disconnect(self, ws: WebSocket):
        if ws in self.clients:
            self.clients.remove(ws)

    def publish_from_thread(self, event: Dict[str, Any]):
        if not self.loop or not self.clients:
            return
        msg = json.dumps({"type": "event", "data": event}, ensure_ascii=False)
        asyncio.run_coroutine_threadsafe(self._broadcast(msg), self.loop)

    async def _broadcast(self, msg: str):
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


broadcaster = EventBroadcaster()
manager = AnalyticsManager(on_event=broadcaster.publish_from_thread)


@app.on_event("startup")
async def on_startup():
    broadcaster.set_loop(asyncio.get_running_loop())
    # Si no hay cámaras registradas todavía, importar automáticamente desde cctv-go2rtc-local/go2rtc.yaml
    if not db.list_cameras():
        db.import_cameras_from_go2rtc()
    # Sincronizar automáticamente la Lista Negra con Inteligencia/LPR (Intel_Vehiculos_Robados) cada 60s
    start_intel_watchlist_sync_thread(interval_sec=60)


# ---------------------------------------------------------------------------
# Modelos Pydantic
# ---------------------------------------------------------------------------

class CameraCreate(BaseModel):
    id: str
    name: str
    rtsp_url: str
    hd_rtsp_url: str = ""
    lpr_enabled: bool = True
    color_enabled: bool = True
    fps_limit: float = 6.0


class LineUpdate(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float
    mode: str = "both"  # both | in | out
    cal_meters: float = 25.0
    speed_limit: float = 50.0


class BatchCamerasRequest(BaseModel):
    camera_ids: List[str]


class WatchlistCreate(BaseModel):
    plate: str
    reason: str
    priority: str = "ALTA"
    notes: str = ""


class SettingUpdate(BaseModel):
    key: str
    value: str


# ---------------------------------------------------------------------------
# Rutas principales
# ---------------------------------------------------------------------------

@app.get("/")
def serve_portal():
    if PORTAL_HTML.exists():
        return FileResponse(str(PORTAL_HTML))
    return {"service": "Peña Seguro 1410 — Motor IA CCTV + LPR", "docs": "/docs"}


@app.get("/api/health")
def api_health():
    cams = db.list_cameras()
    active_workers = sum(1 for c in cams if manager.get_worker_status(c["id"])["running"])
    return {
        "ok": True,
        "device": manager.shared.device,
        "color_backend": manager.shared.color_classifier.backend,
        "ocr_backend": manager.shared.lpr_engine.ocr_backend,
        "plate_detector": manager.shared.lpr_engine.detector_backend,
        "cameras_total": len(cams),
        "cameras_running": active_workers,
    }


# ---------------------------------------------------------------------------
# Cámaras RTSP y Líneas de Conteo
# ---------------------------------------------------------------------------

@app.get("/api/cameras")
def api_list_cameras():
    cams = db.list_cameras()
    for c in cams:
        c["runtime"] = manager.get_worker_status(c["id"])
    return {"items": cams}


@app.post("/api/cameras")
def api_upsert_camera(payload: CameraCreate):
    cam = db.upsert_camera(
        camera_id=payload.id,
        name=payload.name,
        rtsp_url=payload.rtsp_url,
        hd_rtsp_url=payload.hd_rtsp_url,
        lpr_enabled=payload.lpr_enabled,
        color_enabled=payload.color_enabled,
        fps_limit=payload.fps_limit,
    )
    cam["runtime"] = manager.get_worker_status(cam["id"])
    return cam


@app.post("/api/cameras/import-go2rtc")
def api_import_go2rtc():
    imported = db.import_cameras_from_go2rtc()
    return {"imported": len(imported), "items": imported}


@app.put("/api/cameras/{camera_id}/line")
def api_update_line(camera_id: str, payload: LineUpdate):
    cam = db.update_camera_line(camera_id, payload.model_dump())
    if not cam:
        raise HTTPException(status_code=404, detail="Cámara no encontrada")
    return cam


@app.post("/api/cameras/{camera_id}/start")
def api_start_camera(camera_id: str):
    if not db.get_camera(camera_id):
        raise HTTPException(status_code=404, detail="Cámara no encontrada")
    return manager.start_camera(camera_id)


@app.post("/api/cameras/{camera_id}/stop")
def api_stop_camera(camera_id: str):
    return manager.stop_camera(camera_id)


@app.post("/api/cameras/start-batch")
def api_start_cameras_batch(payload: BatchCamerasRequest):
    return manager.start_cameras_batch(payload.camera_ids)


@app.post("/api/cameras/stop-all")
def api_stop_all_cameras():
    return manager.stop_all_cameras()


@app.delete("/api/cameras/{camera_id}")
def api_delete_camera(camera_id: str):
    manager.stop_camera(camera_id)
    db.delete_camera(camera_id)
    return {"deleted": camera_id}


@app.get("/api/cameras/{camera_id}/snapshot")
def api_camera_snapshot(camera_id: str):
    jpg = manager.get_snapshot(camera_id)
    if not jpg:
        raise HTTPException(status_code=503, detail="No se pudo obtener imagen de la cámara")
    return Response(content=jpg, media_type="image/jpeg")


@app.get("/api/cameras/{camera_id}/mjpeg")
def api_camera_mjpeg(camera_id: str):
    def gen():
        while True:
            w = manager.workers.get(camera_id)
            if not w or not w.is_alive():
                break
            jpg = w.get_latest_jpeg()
            if jpg:
                yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpg + b"\r\n"
            time.sleep(0.15)

    return StreamingResponse(gen(), media_type="multipart/x-mixed-replace; boundary=frame")


# ---------------------------------------------------------------------------
# Análisis de Videos MP4 (Pruebas / Grabaciones Forenses)
# ---------------------------------------------------------------------------

@app.post("/api/videos/analyze")
async def api_analyze_video(
    file: UploadFile = File(...),
    camera_name: str = Form("Video Forense"),
    line_json: str = Form('{"x1":0.15,"y1":0.62,"x2":0.85,"y2":0.62,"mode":"both"}'),
    lpr_enabled: bool = Form(True),
    color_enabled: bool = Form(True),
    frame_stride: int = Form(2),
):
    suffix = Path(file.filename or "video.mp4").suffix or ".mp4"
    tmp = Path(tempfile.gettempdir()) / f"pena_ia_{int(time.time() * 1000)}{suffix}"
    with tmp.open("wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        line = json.loads(line_json)
    except Exception:
        line = {"x1": 0.15, "y1": 0.62, "x2": 0.85, "y2": 0.62, "mode": "both"}

    job_id = manager.start_video_job(
        video_path=tmp,
        camera_name=camera_name or (file.filename or "Video"),
        line=line,
        lpr_enabled=lpr_enabled,
        color_enabled=color_enabled,
        frame_stride=max(1, min(10, frame_stride)),
    )
    return {"job_id": job_id, "status": "running"}


@app.get("/api/jobs/{job_id}")
def api_job_status(job_id: str):
    job = manager.jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Trabajo no encontrado")
    return job


# ---------------------------------------------------------------------------
# Eventos Forenses, Estadísticas y Exportación CSV
# ---------------------------------------------------------------------------

@app.get("/api/events")
def api_events(
    camera_id: Optional[str] = Query(None),
    vehicle_type: Optional[str] = Query(None),
    color: Optional[str] = Query(None),
    direction: Optional[str] = Query(None),
    plate: Optional[str] = Query(None),
    watchlist_only: bool = Query(False),
    with_plate_only: bool = Query(False),
    min_speed: float = Query(0.0, ge=0.0),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    limit: int = Query(120, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    return db.query_events(
        camera_id=camera_id,
        vehicle_type=vehicle_type,
        color=color,
        direction=direction,
        plate=plate,
        watchlist_only=watchlist_only,
        with_plate_only=with_plate_only,
        min_speed=min_speed,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )


@app.get("/api/events/export.csv")
def api_export_csv(
    camera_id: Optional[str] = Query(None),
    vehicle_type: Optional[str] = Query(None),
    color: Optional[str] = Query(None),
    direction: Optional[str] = Query(None),
    plate: Optional[str] = Query(None),
    watchlist_only: bool = Query(False),
    min_speed: float = Query(0.0, ge=0.0),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
):
    csv_text = db.export_events_csv(
        camera_id=camera_id,
        vehicle_type=vehicle_type,
        color=color,
        direction=direction,
        plate=plate,
        watchlist_only=watchlist_only,
        min_speed=min_speed,
        date_from=date_from,
        date_to=date_to,
    )
    return PlainTextResponse(
        content="\ufeff" + csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="analitica_ia_pena_seguro.csv"'},
    )


@app.get("/api/stats")
def api_stats(camera_id: Optional[str] = Query(None), date_from: Optional[str] = Query(None)):
    return db.get_stats_summary(camera_id=camera_id, date_from=date_from)


# ---------------------------------------------------------------------------
# Watchlist (Patentes Buscadas / Encargo por Robo)
# ---------------------------------------------------------------------------

@app.get("/api/watchlist")
def api_watchlist_list():
    return {"items": db.list_watchlist()}


@app.post("/api/watchlist")
def api_watchlist_add(payload: WatchlistCreate):
    saved = db.add_watchlist_item(payload.plate, payload.reason, payload.priority, payload.notes)
    # Reflejar también en Inteligencia/LPR (Google Sheets Intel_Vehiculos_Robados) en segundo plano
    import threading
    threading.Thread(
        target=push_watchlist_plate_to_intel_cloud,
        args=(payload.plate, payload.reason, payload.priority, payload.notes),
        daemon=True,
    ).start()
    return saved


@app.post("/api/watchlist/sync-intel")
def api_watchlist_sync_intel():
    return sync_watchlist_from_intel_cloud()


@app.delete("/api/watchlist/{item_id}")
def api_watchlist_delete(item_id: int):
    db.delete_watchlist_item(item_id)
    return {"deleted": item_id}


# ---------------------------------------------------------------------------
# Configuración (ej. Webhook CENCO) y WebSocket
# ---------------------------------------------------------------------------

@app.get("/api/settings/{key}")
def api_get_setting(key: str):
    return {"key": key, "value": db.get_setting(key)}


@app.post("/api/settings")
def api_set_setting(payload: SettingUpdate):
    db.set_setting(payload.key, payload.value)
    return {"ok": True}


@app.websocket("/ws/events")
async def ws_events(ws: WebSocket):
    await broadcaster.connect(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        broadcaster.disconnect(ws)
    except Exception:
        broadcaster.disconnect(ws)
