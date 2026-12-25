"""
Base de datos SQLite para el Motor IA Local — Peña Seguro 1410.
Almacena cámaras RTSP, líneas de conteo, eventos detectados (vehículo, color, patente)
y lista de patentes de interés (Watchlist / Encargo por Robo).
"""

from __future__ import annotations

import csv
import gc
import io
import json
import os
import shutil
import sqlite3
import tempfile
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
CAPTURES_DIR = DATA_DIR / "captures"
CSV_HISTORY_DIR = DATA_DIR / "historial_csv"
LOGS_DIR = DATA_DIR / "logs"
DB_PATH = DATA_DIR / "analitica_ia.db"

DATA_DIR.mkdir(parents=True, exist_ok=True)
CAPTURES_DIR.mkdir(parents=True, exist_ok=True)
CSV_HISTORY_DIR.mkdir(parents=True, exist_ok=True)
LOGS_DIR.mkdir(parents=True, exist_ok=True)

_csv_lock = threading.Lock()
_maintenance_lock = threading.Lock()
_last_vacuum_ts: float = 0.0
_last_maintenance_report: Dict[str, Any] = {}

CSV_HEADERS = [
    "ID",
    "Fecha_Hora",
    "Camara_ID",
    "Camara_Nombre",
    "Tipo_Vehiculo",
    "Confianza_Vehiculo",
    "Direccion",
    "Velocidad_kmh",
    "Color",
    "Confianza_Color",
    "Patente",
    "Patente_Formateada",
    "Confianza_Patente",
    "Formato_CL_Valido",
    "Alerta_Lista_Negra",
    "Motivo_Alerta",
    "Origen",
]

DEFAULT_RETENTION_SETTINGS: Dict[str, str] = {
    "retention_images_days": "2",
    "retention_frames_hours": "24",
    "retention_max_captures_mb": "1500",
    "retention_min_free_gb": "10",
    "retention_db_days": "30",
    "retention_protect_watchlist": "1",
    "ia_frame_max_width": "960",
}


def now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


@contextmanager
def get_conn():
    conn = sqlite3.connect(str(DB_PATH), timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=15000;")
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS cameras (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                rtsp_url TEXT NOT NULL,
                hd_rtsp_url TEXT DEFAULT '',
                line_json TEXT DEFAULT '{"x1":0.15,"y1":0.62,"x2":0.85,"y2":0.62,"mode":"both"}',
                lpr_enabled INTEGER DEFAULT 1,
                color_enabled INTEGER DEFAULT 1,
                fps_limit REAL DEFAULT 6.0,
                active INTEGER DEFAULT 0,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                camera_id TEXT NOT NULL,
                camera_name TEXT NOT NULL,
                track_id INTEGER DEFAULT 0,
                vehicle_type TEXT NOT NULL,
                confidence REAL DEFAULT 0.0,
                direction TEXT DEFAULT 'IN',
                color TEXT DEFAULT 'desconocido',
                color_conf REAL DEFAULT 0.0,
                plate TEXT DEFAULT '',
                plate_formatted TEXT DEFAULT '',
                plate_conf REAL DEFAULT 0.0,
                plate_valid_cl INTEGER DEFAULT 0,
                watchlist_hit INTEGER DEFAULT 0,
                watchlist_note TEXT DEFAULT '',
                crop_path TEXT DEFAULT '',
                frame_path TEXT DEFAULT '',
                plate_crop_path TEXT DEFAULT '',
                source_type TEXT DEFAULT 'rtsp',
                speed_kmh REAL DEFAULT 0.0,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_events_camera ON events(camera_id);
            CREATE INDEX IF NOT EXISTS idx_events_plate ON events(plate);
            CREATE INDEX IF NOT EXISTS idx_events_color ON events(color);
            CREATE INDEX IF NOT EXISTS idx_events_vehicle ON events(vehicle_type);
            CREATE INDEX IF NOT EXISTS idx_events_watchlist ON events(watchlist_hit);

            CREATE TABLE IF NOT EXISTS watchlist (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                plate TEXT NOT NULL UNIQUE,
                reason TEXT NOT NULL,
                priority TEXT DEFAULT 'ALTA',
                notes TEXT DEFAULT '',
                active INTEGER DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            """
        )
        # Migración automática segura para bases de datos existentes
        cols = {r[1] for r in conn.execute("PRAGMA table_info(events)").fetchall()}
        if "speed_kmh" not in cols:
            conn.execute("ALTER TABLE events ADD COLUMN speed_kmh REAL DEFAULT 0.0")


# ---------------------------------------------------------------------------
# Cámaras
# ---------------------------------------------------------------------------

def _row_to_camera(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    try:
        d["line"] = json.loads(d.get("line_json") or "{}")
    except Exception:
        d["line"] = {"x1": 0.15, "y1": 0.62, "x2": 0.85, "y2": 0.62, "mode": "both"}
    d["lpr_enabled"] = bool(d.get("lpr_enabled", 1))
    d["color_enabled"] = bool(d.get("color_enabled", 1))
    d["active"] = bool(d.get("active", 0))
    return d


def list_cameras() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM cameras ORDER BY id ASC").fetchall()
        return [_row_to_camera(r) for r in rows]


def get_camera(camera_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM cameras WHERE id = ?", (camera_id,)).fetchone()
        return _row_to_camera(row) if row else None


def upsert_camera(
    camera_id: str,
    name: str,
    rtsp_url: str,
    hd_rtsp_url: str = "",
    line: Optional[Dict[str, Any]] = None,
    lpr_enabled: bool = True,
    color_enabled: bool = True,
    fps_limit: float = 6.0,
) -> Dict[str, Any]:
    existing = get_camera(camera_id)
    line_json = json.dumps(
        line or (existing["line"] if existing else {"x1": 0.15, "y1": 0.62, "x2": 0.85, "y2": 0.62, "mode": "both"})
    )
    active = int(existing["active"]) if existing else 0
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO cameras (id, name, rtsp_url, hd_rtsp_url, line_json, lpr_enabled, color_enabled, fps_limit, active, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                rtsp_url = excluded.rtsp_url,
                hd_rtsp_url = excluded.hd_rtsp_url,
                line_json = excluded.line_json,
                lpr_enabled = excluded.lpr_enabled,
                color_enabled = excluded.color_enabled,
                fps_limit = excluded.fps_limit,
                updated_at = excluded.updated_at
            """,
            (
                camera_id.strip(),
                name.strip() or camera_id.strip(),
                rtsp_url.strip(),
                hd_rtsp_url.strip(),
                line_json,
                int(lpr_enabled),
                int(color_enabled),
                float(fps_limit),
                active,
                now_iso(),
            ),
        )
    return get_camera(camera_id)  # type: ignore


def update_camera_line(camera_id: str, line: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        conn.execute(
            "UPDATE cameras SET line_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(line), now_iso(), camera_id),
        )
    return get_camera(camera_id)


def set_camera_active(camera_id: str, active: bool) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE cameras SET active = ?, updated_at = ? WHERE id = ?",
            (int(active), now_iso(), camera_id),
        )


def delete_camera(camera_id: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM cameras WHERE id = ?", (camera_id,))


def import_cameras_from_go2rtc(go2rtc_yaml_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    """
    Lee el archivo cctv-go2rtc-local/go2rtc.yaml y registra las cámaras automáticamente,
    derivando también la URL HD (subtype=0) para cámaras Dahua con subtype=1.
    """
    import re
    import yaml

    path = go2rtc_yaml_path or (BASE_DIR.parent / "cctv-go2rtc-local" / "go2rtc.yaml")
    if not path.exists():
        return []

    raw_text = path.read_text(encoding="utf-8", errors="ignore")
    # Extraer comentarios por línea para rescatar el nombre de cada intersección
    comments_by_cam: Dict[str, str] = {}
    current_cam = None
    for line in raw_text.splitlines():
        m_cam = re.match(r"^\s{2}([A-Za-z0-9_\-]+)\s*:\s*$", line)
        if m_cam:
            current_cam = m_cam.group(1)
            continue
        if current_cam and "#" in line:
            comment = line.split("#", 1)[1].strip()
            if comment:
                comments_by_cam[current_cam] = comment

    data = yaml.safe_load(raw_text) or {}
    streams = data.get("streams") or {}
    imported: List[Dict[str, Any]] = []

    for cam_id, urls in streams.items():
        if isinstance(urls, list) and urls:
            rtsp = str(urls[0]).strip()
        elif isinstance(urls, str):
            rtsp = urls.strip()
        else:
            continue

        # Si es Dahua subtype=1 (substream), generar automáticamente la URL HD subtype=0 para LPR
        hd_rtsp = rtsp.replace("subtype=1", "subtype=0") if "subtype=1" in rtsp else rtsp
        cam_name = comments_by_cam.get(cam_id, cam_id)
        cam = upsert_camera(
            camera_id=cam_id,
            name=f"{cam_id} — {cam_name}" if cam_name != cam_id else cam_id,
            rtsp_url=rtsp,
            hd_rtsp_url=hd_rtsp,
            lpr_enabled=True,
            color_enabled=True,
            fps_limit=6.0,
        )
        imported.append(cam)

    return imported


# ---------------------------------------------------------------------------
# Watchlist (Patentes buscadas / Encargo por robo)
# ---------------------------------------------------------------------------

def list_watchlist() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM watchlist ORDER BY active DESC, created_at DESC").fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["active"] = bool(d.get("active", 1))
            out.append(d)
        return out


def add_watchlist_item(plate: str, reason: str, priority: str = "ALTA", notes: str = "") -> Dict[str, Any]:
    clean = "".join(ch for ch in plate.upper() if ch.isalnum())
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO watchlist (plate, reason, priority, notes, active, created_at)
            VALUES (?, ?, ?, ?, 1, ?)
            ON CONFLICT(plate) DO UPDATE SET
                reason = excluded.reason,
                priority = excluded.priority,
                notes = excluded.notes,
                active = 1
            """,
            (clean, reason.strip() or "Vehículo de interés", priority.upper(), notes.strip(), now_iso()),
        )
        row = conn.execute("SELECT * FROM watchlist WHERE plate = ?", (clean,)).fetchone()
        d = dict(row)
        d["active"] = bool(d["active"])
        return d


def delete_watchlist_item(item_id: int) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM watchlist WHERE id = ?", (item_id,))


def check_watchlist(plate: str) -> Optional[Dict[str, Any]]:
    clean = "".join(ch for ch in (plate or "").upper() if ch.isalnum())
    if not clean:
        return None
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM watchlist WHERE plate = ? AND active = 1",
            (clean,),
        ).fetchone()
        return dict(row) if row else None


# ---------------------------------------------------------------------------
# Eventos Forenses
# ---------------------------------------------------------------------------

def insert_event(event: Dict[str, Any]) -> Dict[str, Any]:
    created_at = event.get("created_at") or now_iso()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO events (
                camera_id, camera_name, track_id, vehicle_type, confidence, direction,
                color, color_conf, plate, plate_formatted, plate_conf, plate_valid_cl,
                watchlist_hit, watchlist_note, crop_path, frame_path, plate_crop_path,
                source_type, speed_kmh, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event.get("camera_id", ""),
                event.get("camera_name", ""),
                int(event.get("track_id", 0)),
                event.get("vehicle_type", "auto"),
                float(event.get("confidence", 0.0)),
                event.get("direction", "IN"),
                event.get("color", "desconocido"),
                float(event.get("color_conf", 0.0)),
                event.get("plate", ""),
                event.get("plate_formatted", ""),
                float(event.get("plate_conf", 0.0)),
                int(bool(event.get("plate_valid_cl", False))),
                int(bool(event.get("watchlist_hit", False))),
                event.get("watchlist_note", ""),
                event.get("crop_path", ""),
                event.get("frame_path", ""),
                event.get("plate_crop_path", ""),
                event.get("source_type", "rtsp"),
                round(float(event.get("speed_kmh", 0.0) or 0.0), 1),
                created_at,
            ),
        )
        row = conn.execute("SELECT * FROM events WHERE id = ?", (cur.lastrowid,)).fetchone()
        saved = _row_to_event(row)
    # Respaldar automáticamente el registro en el archivo CSV histórico mensual (sin imágenes)
    try:
        append_event_to_csv(saved)
    except Exception:
        pass
    return saved


def update_event_speed(event_id: int, speed_kmh: float) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE events SET speed_kmh = ? WHERE id = ?",
            (round(float(speed_kmh or 0.0), 1), int(event_id)),
        )


def _row_to_event(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["plate_valid_cl"] = bool(d.get("plate_valid_cl", 0))
    d["watchlist_hit"] = bool(d.get("watchlist_hit", 0))
    d["speed_kmh"] = round(float(d.get("speed_kmh") or 0.0), 1)
    return d


def query_events(
    camera_id: Optional[str] = None,
    vehicle_type: Optional[str] = None,
    color: Optional[str] = None,
    direction: Optional[str] = None,
    plate: Optional[str] = None,
    watchlist_only: bool = False,
    with_plate_only: bool = False,
    min_speed: float = 0.0,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    limit: int = 120,
    offset: int = 0,
) -> Dict[str, Any]:
    where = []
    params: List[Any] = []

    if camera_id and camera_id != "ALL":
        where.append("camera_id = ?")
        params.append(camera_id)
    if vehicle_type and vehicle_type != "ALL":
        where.append("vehicle_type = ?")
        params.append(vehicle_type)
    if color and color != "ALL":
        where.append("color = ?")
        params.append(color)
    if direction and direction != "ALL":
        where.append("direction = ?")
        params.append(direction)
    if plate:
        clean = "".join(ch for ch in plate.upper() if ch.isalnum())
        where.append("plate LIKE ?")
        params.append(f"%{clean}%")
    if watchlist_only:
        where.append("watchlist_hit = 1")
    if with_plate_only:
        where.append("plate != ''")
    if min_speed and float(min_speed) > 0:
        where.append("COALESCE(speed_kmh, 0) >= ?")
        params.append(float(min_speed))
    if date_from:
        where.append("created_at >= ?")
        params.append(date_from)
    if date_to:
        where.append("created_at <= ?")
        params.append(date_to)

    clause = ("WHERE " + " AND ".join(where)) if where else ""
    with get_conn() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM events {clause}", params).fetchone()[0]
        rows = conn.execute(
            f"SELECT * FROM events {clause} ORDER BY id DESC LIMIT ? OFFSET ?",
            params + [limit, offset],
        ).fetchall()
    return {"total": total, "items": [_row_to_event(r) for r in rows]}


def get_stats_summary(camera_id: Optional[str] = None, date_from: Optional[str] = None) -> Dict[str, Any]:
    where = []
    params: List[Any] = []
    if camera_id and camera_id != "ALL":
        where.append("camera_id = ?")
        params.append(camera_id)
    if date_from:
        where.append("created_at >= ?")
        params.append(date_from)
    clause = ("WHERE " + " AND ".join(where)) if where else ""

    with get_conn() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM events {clause}", params).fetchone()[0]
        total_plates = conn.execute(
            f"SELECT COUNT(*) FROM events {clause} {'AND' if clause else 'WHERE'} plate != ''",
            params,
        ).fetchone()[0]
        total_watchlist = conn.execute(
            f"SELECT COUNT(*) FROM events {clause} {'AND' if clause else 'WHERE'} watchlist_hit = 1",
            params,
        ).fetchone()[0]

        by_vehicle = {
            r[0]: r[1]
            for r in conn.execute(
                f"SELECT vehicle_type, COUNT(*) FROM events {clause} GROUP BY vehicle_type",
                params,
            ).fetchall()
        }
        by_color = {
            r[0]: r[1]
            for r in conn.execute(
                f"SELECT color, COUNT(*) FROM events {clause} GROUP BY color ORDER BY COUNT(*) DESC",
                params,
            ).fetchall()
        }
        by_direction = {
            r[0]: r[1]
            for r in conn.execute(
                f"SELECT direction, COUNT(*) FROM events {clause} GROUP BY direction",
                params,
            ).fetchall()
        }
        hourly_rows = conn.execute(
            f"SELECT substr(created_at, 12, 2) AS hh, COUNT(*) FROM events {clause} GROUP BY hh ORDER BY hh ASC",
            params,
        ).fetchall()
        hourly = {f"{h:02d}": 0 for h in range(24)}
        for hh, cnt in hourly_rows:
            if hh in hourly:
                hourly[hh] = cnt

        spd_row = conn.execute(
            f"SELECT AVG(speed_kmh), MAX(speed_kmh), SUM(CASE WHEN speed_kmh >= 60 THEN 1 ELSE 0 END) FROM events {clause} {'AND' if clause else 'WHERE'} COALESCE(speed_kmh, 0) > 0",
            params,
        ).fetchone()
        avg_speed = round(float(spd_row[0] or 0.0), 1) if spd_row else 0.0
        max_speed = round(float(spd_row[1] or 0.0), 1) if spd_row else 0.0
        speeding_count = int(spd_row[2] or 0) if spd_row else 0

    return {
        "total": total,
        "total_plates": total_plates,
        "total_watchlist": total_watchlist,
        "avg_speed_kmh": avg_speed,
        "max_speed_kmh": max_speed,
        "speeding_count": speeding_count,
        "by_vehicle": by_vehicle,
        "by_color": by_color,
        "by_direction": by_direction,
        "hourly": [{"hour": k, "count": v} for k, v in hourly.items()],
    }


def _event_to_csv_row(ev: Dict[str, Any]) -> List[Any]:
    return [
        ev["id"],
        ev["created_at"],
        ev["camera_id"],
        ev["camera_name"],
        ev["vehicle_type"],
        f"{float(ev.get('confidence') or 0.0):.2f}",
        ev["direction"],
        f"{float(ev.get('speed_kmh') or 0.0):.1f}",
        ev["color"],
        f"{float(ev.get('color_conf') or 0.0):.2f}",
        ev["plate"],
        ev["plate_formatted"],
        f"{float(ev.get('plate_conf') or 0.0):.2f}",
        "SI" if ev.get("plate_valid_cl") else "NO",
        "SI" if ev.get("watchlist_hit") else "NO",
        ev.get("watchlist_note", ""),
        ev.get("source_type", "rtsp"),
    ]


def _csv_path_for_timestamp(created_at: str) -> Path:
    ym = (created_at or "")[:7]
    if len(ym) != 7 or ym[4] != "-":
        ym = datetime.now().strftime("%Y-%m")
    return CSV_HISTORY_DIR / f"analitica_{ym}.csv"


def append_event_to_csv(ev: Dict[str, Any]) -> str:
    """Agrega un evento inmediatamente al CSV histórico mensual (UTF-8 con BOM para Excel)."""
    CSV_HISTORY_DIR.mkdir(parents=True, exist_ok=True)
    path = _csv_path_for_timestamp(str(ev.get("created_at") or ""))
    with _csv_lock:
        is_new = not path.exists() or path.stat().st_size == 0
        with path.open("a", encoding="utf-8-sig" if is_new else "utf-8", newline="") as f:
            writer = csv.writer(f)
            if is_new:
                writer.writerow(CSV_HEADERS)
            writer.writerow(_event_to_csv_row(ev))
            f.flush()
    return str(path)


def _read_existing_csv_ids(path: Path) -> Set[str]:
    ids: Set[str] = set()
    if not path.exists() or path.stat().st_size == 0:
        return ids
    try:
        with path.open("r", encoding="utf-8-sig", errors="ignore", newline="") as f:
            reader = csv.reader(f)
            first = True
            for row in reader:
                if first:
                    first = False
                    continue
                if row and row[0]:
                    ids.add(str(row[0]).strip())
    except Exception:
        pass
    return ids


def backfill_csv_history(before_iso: Optional[str] = None) -> Dict[str, Any]:
    """
    Exporta de forma idempotente (sin duplicar IDs) los eventos de SQLite hacia
    data/historial_csv/analitica_YYYY-MM.csv para asegurar respaldo histórico completo.
    """
    CSV_HISTORY_DIR.mkdir(parents=True, exist_ok=True)
    written = 0
    files_touched: Set[str] = set()
    batch_size = 5000
    last_id = 0

    with _csv_lock:
        ids_cache: Dict[Path, Set[str]] = {}
        while True:
            with get_conn() as conn:
                if before_iso:
                    rows = conn.execute(
                        "SELECT * FROM events WHERE id > ? AND created_at < ? ORDER BY id ASC LIMIT ?",
                        (last_id, before_iso, batch_size),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        "SELECT * FROM events WHERE id > ? ORDER BY id ASC LIMIT ?",
                        (last_id, batch_size),
                    ).fetchall()
            if not rows:
                break

            by_file: Dict[Path, List[Dict[str, Any]]] = {}
            for r in rows:
                ev = _row_to_event(r)
                last_id = int(ev["id"])
                p = _csv_path_for_timestamp(str(ev.get("created_at") or ""))
                by_file.setdefault(p, []).append(ev)

            for path, evs in by_file.items():
                if path not in ids_cache:
                    ids_cache[path] = _read_existing_csv_ids(path)
                existing = ids_cache[path]
                pending = [ev for ev in evs if str(ev["id"]) not in existing]
                if not pending:
                    continue
                is_new = not path.exists() or path.stat().st_size == 0
                with path.open("a", encoding="utf-8-sig" if is_new else "utf-8", newline="") as f:
                    writer = csv.writer(f)
                    if is_new:
                        writer.writerow(CSV_HEADERS)
                    for ev in pending:
                        writer.writerow(_event_to_csv_row(ev))
                        existing.add(str(ev["id"]))
                        written += 1
                    f.flush()
                files_touched.add(path.name)

    return {"ok": True, "written": written, "files": sorted(files_touched)}


def export_events_csv(**filters) -> str:
    res = query_events(**filters, limit=250000, offset=0)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(CSV_HEADERS)
    for ev in res["items"]:
        writer.writerow(_event_to_csv_row(ev))
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Settings (ej. URL de Apps Script CENCO para derivar alertas Watchlist)
# ---------------------------------------------------------------------------

def get_setting(key: str, default: str = "") -> str:
    with get_conn() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return row[0] if row else default


def set_setting(key: str, value: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )


# ---------------------------------------------------------------------------
# Retención Automática de Almacenamiento (FIFO + Antigüedad + Respaldo CSV)
# ---------------------------------------------------------------------------

def get_retention_settings() -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for k, default_val in DEFAULT_RETENTION_SETTINGS.items():
        raw = get_setting(k, default_val)
        out[k] = raw if str(raw).strip() != "" else default_val
    return {
        "retention_images_days": max(0.25, float(out["retention_images_days"])),
        "retention_frames_hours": max(1.0, float(out["retention_frames_hours"])),
        "retention_max_captures_mb": max(100.0, float(out["retention_max_captures_mb"])),
        "retention_min_free_gb": max(2.0, float(out["retention_min_free_gb"])),
        "retention_db_days": max(1, int(float(out["retention_db_days"]))),
        "retention_protect_watchlist": str(out["retention_protect_watchlist"]) not in ("0", "false", "False"),
        "ia_frame_max_width": max(480, min(1920, int(float(out["ia_frame_max_width"])))),
    }


def update_retention_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    for k in DEFAULT_RETENTION_SETTINGS:
        if k in updates and updates[k] is not None:
            val = updates[k]
            if isinstance(val, bool):
                val = "1" if val else "0"
            set_setting(k, str(val))
    return get_retention_settings()


def _dir_stats(folder: Path) -> Tuple[int, int]:
    count = 0
    total_bytes = 0
    if not folder.exists():
        return 0, 0
    for root, _, files in os.walk(folder):
        for fn in files:
            try:
                st = os.stat(os.path.join(root, fn))
                count += 1
                total_bytes += st.st_size
            except OSError:
                pass
    return count, total_bytes


def get_storage_status() -> Dict[str, Any]:
    cap_files, cap_bytes = _dir_stats(CAPTURES_DIR)
    csv_files, csv_bytes = _dir_stats(CSV_HISTORY_DIR)
    db_bytes = DB_PATH.stat().st_size if DB_PATH.exists() else 0
    for suffix in ("-wal", "-shm"):
        p = Path(str(DB_PATH) + suffix)
        if p.exists():
            try:
                db_bytes += p.stat().st_size
            except OSError:
                pass

    usage = shutil.disk_usage(DATA_DIR)
    with get_conn() as conn:
        row = conn.execute("SELECT COUNT(*), MIN(created_at), MAX(created_at) FROM events").fetchone()
    events_in_db = int(row[0] or 0) if row else 0
    oldest_event = str(row[1] or "") if row else ""
    newest_event = str(row[2] or "") if row else ""

    last_maint = _last_maintenance_report
    if not last_maint:
        raw_last = get_setting("last_maintenance_json", "")
        if raw_last:
            try:
                last_maint = json.loads(raw_last)
            except Exception:
                last_maint = {}

    csv_list = []
    if CSV_HISTORY_DIR.exists():
        for p in sorted(CSV_HISTORY_DIR.glob("*.csv"), reverse=True):
            try:
                csv_list.append({"name": p.name, "size_mb": round(p.stat().st_size / (1024 * 1024), 2)})
            except OSError:
                pass

    return {
        "captures_dir": str(CAPTURES_DIR),
        "captures_files": cap_files,
        "captures_mb": round(cap_bytes / (1024 * 1024), 2),
        "db_mb": round(db_bytes / (1024 * 1024), 2),
        "events_in_db": events_in_db,
        "oldest_event": oldest_event,
        "newest_event": newest_event,
        "csv_dir": str(CSV_HISTORY_DIR),
        "csv_files_count": csv_files,
        "csv_mb": round(csv_bytes / (1024 * 1024), 2),
        "csv_files": csv_list[:24],
        "disk_total_gb": round(usage.total / (1024 ** 3), 2),
        "disk_used_gb": round(usage.used / (1024 ** 3), 2),
        "disk_free_gb": round(usage.free / (1024 ** 3), 2),
        "disk_free_pct": round((usage.free / max(1, usage.total)) * 100.0, 1),
        "settings": get_retention_settings(),
        "last_maintenance": last_maint,
    }


def _collect_protected_capture_paths(days: int = 30) -> Set[str]:
    cutoff = (datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d %H:%M:%S")
    protected: Set[str] = set()
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT crop_path, frame_path, plate_crop_path FROM events WHERE watchlist_hit = 1 AND created_at >= ?",
            (cutoff,),
        ).fetchall()
    for r in rows:
        for col in ("crop_path", "frame_path", "plate_crop_path"):
            v = str(r[col] or "").strip().replace("\\", "/")
            if v:
                protected.add(v)
    return protected


def run_storage_maintenance(force_vacuum: bool = False) -> Dict[str, Any]:
    """
    Mantenimiento automático del sistema de Analítica IA:
    1) Garantiza respaldo en CSV mensual (data/historial_csv/) antes de purgar registros viejos.
    2) Borra primero capturas completas (_frame_) antiguas y luego archivos más viejos (FIFO)
       por antigüedad, tope de carpeta y mínimo libre en disco.
    3) Limpia referencias en SQLite para evitar enlaces rotos y purga eventos viejos ya respaldados en CSV.
    4) Limpia archivos temporales de videos analizados y libera memoria Python.
    """
    global _last_vacuum_ts, _last_maintenance_report

    if not _maintenance_lock.acquire(blocking=False):
        return {"ok": True, "skipped": True, "reason": "Mantenimiento ya en ejecución"}

    try:
        t0 = time.time()
        cfg = get_retention_settings()
        now_ts = time.time()
        now_dt = datetime.now()
        today_str = now_dt.strftime("%Y-%m-%d")

        deleted_files = 0
        deleted_bytes = 0
        deleted_rel_paths: List[str] = []
        archived_csv_rows = 0
        purged_db_rows = 0
        deleted_temp_files = 0

        # 1) Respaldar a CSV los registros más antiguos que retention_db_days antes de tocar SQLite
        db_cutoff_iso = (now_dt - timedelta(days=cfg["retention_db_days"])).strftime("%Y-%m-%d %H:%M:%S")
        csv_ok = False
        try:
            bf = backfill_csv_history(before_iso=db_cutoff_iso)
            archived_csv_rows = int(bf.get("written", 0))
            csv_ok = bool(bf.get("ok"))
        except Exception:
            csv_ok = False

        # 2) Recolectar rutas protegidas (alertas de Lista Negra)
        protected = _collect_protected_capture_paths(days=30) if cfg["retention_protect_watchlist"] else set()

        # 3) Inventariar todos los archivos dentro de data/captures/
        entries: List[Tuple[float, bool, int, Path, str]] = []
        total_cap_bytes = 0
        if CAPTURES_DIR.exists():
            for root, _, files in os.walk(CAPTURES_DIR):
                for fn in files:
                    if fn.lower().endswith(".csv"):
                        continue
                    fp = Path(root) / fn
                    try:
                        st = fp.stat()
                    except OSError:
                        continue
                    rel = fp.relative_to(CAPTURES_DIR).as_posix()
                    is_frame = "_frame_" in fn.lower()
                    total_cap_bytes += st.st_size
                    entries.append((st.st_mtime, is_frame, st.st_size, fp, rel))

        frame_cutoff_ts = now_ts - (cfg["retention_frames_hours"] * 3600.0)
        img_cutoff_ts = now_ts - (cfg["retention_images_days"] * 86400.0)
        survivors: List[Tuple[float, bool, int, Path, str]] = []

        # Fase A y B: Borrado por antigüedad (primero frames pesados > 24h, luego recortes > N días)
        for mtime, is_frame, sz, fp, rel in entries:
            if rel in protected:
                survivors.append((mtime, is_frame, sz, fp, rel))
                continue
            should_delete = (is_frame and mtime < frame_cutoff_ts) or (mtime < img_cutoff_ts)
            if should_delete:
                try:
                    fp.unlink()
                    deleted_files += 1
                    deleted_bytes += sz
                    total_cap_bytes -= sz
                    deleted_rel_paths.append(rel)
                except OSError:
                    survivors.append((mtime, is_frame, sz, fp, rel))
            else:
                survivors.append((mtime, is_frame, sz, fp, rel))

        # Fase C: Tope de espacio FIFO (por límite MB de captures o disco libre bajo)
        max_cap_bytes = int(cfg["retention_max_captures_mb"] * 1024 * 1024)
        target_cap_bytes = int(max_cap_bytes * 0.85)
        min_free_bytes = int(cfg["retention_min_free_gb"] * (1024 ** 3))
        target_free_bytes = int((cfg["retention_min_free_gb"] + 1.0) * (1024 ** 3))

        free_bytes = shutil.disk_usage(DATA_DIR).free
        need_fifo = (total_cap_bytes > max_cap_bytes) or (free_bytes < min_free_bytes)
        if need_fifo and survivors:
            # Priorizar borrado de _frame_ más antiguos primero, luego recortes más antiguos
            fifo_candidates = [e for e in survivors if e[4] not in protected]
            fifo_candidates.sort(key=lambda e: (0 if e[1] else 1, e[0]))
            for mtime, is_frame, sz, fp, rel in fifo_candidates:
                if total_cap_bytes <= target_cap_bytes and free_bytes >= target_free_bytes:
                    break
                try:
                    fp.unlink()
                    deleted_files += 1
                    deleted_bytes += sz
                    total_cap_bytes -= sz
                    free_bytes += sz
                    deleted_rel_paths.append(rel)
                except OSError:
                    pass

        # 4) Eliminar subcarpetas diarias vacías en data/captures/
        if CAPTURES_DIR.exists():
            for sub in list(CAPTURES_DIR.iterdir()):
                if sub.is_dir() and sub.name != today_str:
                    try:
                        if not any(sub.iterdir()):
                            sub.rmdir()
                    except OSError:
                        pass

        # 5) Limpiar rutas borradas en SQLite acotando por fecha (usa idx_events_created, ultra-rápido)
        if deleted_rel_paths:
            days_touched = sorted({p.split("/", 1)[0] for p in deleted_rel_paths if "/" in p})
            date_clause = ""
            date_params: List[Any] = []
            if days_touched:
                date_clause = " AND created_at >= ? AND created_at <= ?"
                date_params = [f"{days_touched[0]} 00:00:00", f"{days_touched[-1]} 23:59:59"]
            chunk = 300
            for i in range(0, len(deleted_rel_paths), chunk):
                batch = deleted_rel_paths[i : i + chunk]
                placeholders = ",".join("?" for _ in batch)
                try:
                    with get_conn() as conn:
                        conn.execute(
                            f"UPDATE events SET frame_path = '' WHERE frame_path IN ({placeholders}){date_clause}",
                            batch + date_params,
                        )
                        conn.execute(
                            f"UPDATE events SET crop_path = '' WHERE crop_path IN ({placeholders}){date_clause}",
                            batch + date_params,
                        )
                        conn.execute(
                            f"UPDATE events SET plate_crop_path = '' WHERE plate_crop_path IN ({placeholders}){date_clause}",
                            batch + date_params,
                        )
                except Exception:
                    pass

        # 6) Purgar de SQLite eventos antiguos YA respaldados en CSV (conservando alertas watchlist 90 días)
        if csv_ok:
            wl_cutoff_iso = (now_dt - timedelta(days=90)).strftime("%Y-%m-%d %H:%M:%S")
            with get_conn() as conn:
                cur = conn.execute(
                    "DELETE FROM events WHERE created_at < ? AND (watchlist_hit = 0 OR created_at < ?)",
                    (db_cutoff_iso, wl_cutoff_iso),
                )
                purged_db_rows = int(cur.rowcount or 0)

            try:
                conn_cp = sqlite3.connect(str(DB_PATH), timeout=10.0)
                conn_cp.execute("PRAGMA wal_checkpoint(PASSIVE);")
                conn_cp.close()
            except Exception:
                pass

            if (purged_db_rows > 0 or force_vacuum) and (now_ts - _last_vacuum_ts) >= 43200:
                try:
                    conn_v = sqlite3.connect(str(DB_PATH), timeout=15.0)
                    conn_v.execute("VACUUM;")
                    conn_v.close()
                    _last_vacuum_ts = now_ts
                except Exception:
                    pass

        # 7) Borrar videos temporales de análisis forense en %TEMP% (> 24h)
        try:
            tmp_dir = Path(tempfile.gettempdir())
            for tmp_f in tmp_dir.glob("pena_ia_*"):
                if tmp_f.is_file() and (now_ts - tmp_f.stat().st_mtime) > 86400:
                    try:
                        tmp_f.unlink()
                        deleted_temp_files += 1
                    except OSError:
                        pass
        except Exception:
            pass

        gc.collect()
        elapsed_ms = int((time.time() - t0) * 1000)
        report = {
            "ok": True,
            "ran_at": now_iso(),
            "elapsed_ms": elapsed_ms,
            "deleted_files": deleted_files,
            "deleted_mb": round(deleted_bytes / (1024 * 1024), 2),
            "archived_csv_rows": archived_csv_rows,
            "purged_db_rows": purged_db_rows,
            "deleted_temp_files": deleted_temp_files,
            "captures_remaining_mb": round(max(0, total_cap_bytes) / (1024 * 1024), 2),
            "disk_free_gb": round(shutil.disk_usage(DATA_DIR).free / (1024 ** 3), 2),
        }
        _last_maintenance_report = report
        try:
            set_setting("last_maintenance_json", json.dumps(report, ensure_ascii=False))
        except Exception:
            pass
        return report
    finally:
        _maintenance_lock.release()
