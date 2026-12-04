"""
Base de datos SQLite para el Motor IA Local — Peña Seguro 1410.
Almacena cámaras RTSP, líneas de conteo, eventos detectados (vehículo, color, patente)
y lista de patentes de interés (Watchlist / Encargo por Robo).
"""

from __future__ import annotations

import csv
import io
import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
CAPTURES_DIR = DATA_DIR / "captures"
DB_PATH = DATA_DIR / "analitica_ia.db"

DATA_DIR.mkdir(parents=True, exist_ok=True)
CAPTURES_DIR.mkdir(parents=True, exist_ok=True)


def now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


@contextmanager
def get_conn():
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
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
        return _row_to_event(row)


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


def export_events_csv(**filters) -> str:
    res = query_events(**filters, limit=10000, offset=0)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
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
    )
    for ev in res["items"]:
        writer.writerow(
            [
                ev["id"],
                ev["created_at"],
                ev["camera_id"],
                ev["camera_name"],
                ev["vehicle_type"],
                f"{ev['confidence']:.2f}",
                ev["direction"],
                f"{float(ev.get('speed_kmh') or 0.0):.1f}",
                ev["color"],
                f"{ev['color_conf']:.2f}",
                ev["plate"],
                ev["plate_formatted"],
                f"{ev['plate_conf']:.2f}",
                "SI" if ev["plate_valid_cl"] else "NO",
                "SI" if ev["watchlist_hit"] else "NO",
                ev["watchlist_note"],
                ev["source_type"],
            ]
        )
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
