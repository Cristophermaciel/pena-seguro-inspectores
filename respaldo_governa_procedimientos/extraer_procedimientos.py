import os
import sys
import json
import time
import sqlite3
import urllib.request
import urllib.parse
import urllib.error
import http.cookiejar
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed

BASE_URL = "https://penaseguro.governa.cl"
GOVERNA_USER = os.environ.get("GOVERNA_USER", "17154558-7")
GOVERNA_PASS = os.environ.get("GOVERNA_PASS", "")

OUT_DIR = Path(__file__).resolve().parent
DB_PATH = OUT_DIR / "procedimientos_governa.db"
IMG_DIR = OUT_DIR / "imagenes"
IMG_DIR.mkdir(parents=True, exist_ok=True)


def init_db():
    conn = sqlite3.connect(str(DB_PATH))
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS lookups (
            kind TEXT NOT NULL,
            id TEXT NOT NULL,
            nombre TEXT,
            extra_json TEXT,
            PRIMARY KEY (kind, id)
        );
        CREATE TABLE IF NOT EXISTS procedimientos (
            id INTEGER PRIMARY KEY,
            numero TEXT,
            estado TEXT,
            status TEXT,
            fecha_inicio TEXT,
            hora_inicio TEXT,
            fecha_cierre TEXT,
            hora_cierre TEXT,
            direccion TEXT,
            descripcion TEXT,
            nombre_persona TEXT,
            rut_persona TEXT,
            telefono_persona TEXT,
            categoria_id TEXT,
            categoria_nombre TEXT,
            tipo_id TEXT,
            tipo_nombre TEXT,
            origen_id TEXT,
            origen_nombre TEXT,
            solicitante_id TEXT,
            solicitante_nombre TEXT,
            zona_id TEXT,
            zona_nombre TEXT,
            responsable_id TEXT,
            responsable_nombre TEXT,
            moviles TEXT,
            lat REAL,
            lon REAL,
            es_importante INTEGER DEFAULT 0,
            fotos_count INTEGER DEFAULT 0,
            eventos_count INTEGER DEFAULT 0,
            date_created TEXT,
            date_updated TEXT,
            raw_json TEXT
        );
        CREATE TABLE IF NOT EXISTS eventos (
            id INTEGER PRIMARY KEY,
            procedimiento_id INTEGER,
            descripcion TEXT,
            tipo TEXT,
            usuario_id TEXT,
            usuario_nombre TEXT,
            date_created TEXT,
            raw_json TEXT
        );
        CREATE TABLE IF NOT EXISTS archivos (
            id INTEGER PRIMARY KEY,
            evento_id INTEGER,
            procedimiento_id INTEGER,
            file_id TEXT,
            filename TEXT,
            mime_type TEXT,
            filesize INTEGER,
            downloaded INTEGER DEFAULT 0,
            local_path TEXT
        );
        CREATE TABLE IF NOT EXISTS proc_vehiculos (
            id INTEGER PRIMARY KEY,
            procedimiento_id INTEGER,
            vehiculo_id TEXT,
            vehiculo_nombre TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_proc_numero ON procedimientos(numero);
        CREATE INDEX IF NOT EXISTS idx_proc_fecha ON procedimientos(fecha_inicio);
        CREATE INDEX IF NOT EXISTS idx_proc_estado ON procedimientos(estado);
        CREATE INDEX IF NOT EXISTS idx_proc_cat ON procedimientos(categoria_nombre);
        CREATE INDEX IF NOT EXISTS idx_proc_zona ON procedimientos(zona_nombre);
        CREATE INDEX IF NOT EXISTS idx_proc_fotos ON procedimientos(fotos_count);
        CREATE INDEX IF NOT EXISTS idx_ev_proc ON eventos(procedimiento_id);
        CREATE INDEX IF NOT EXISTS idx_arch_proc ON archivos(procedimiento_id);
        CREATE INDEX IF NOT EXISTS idx_arch_ev ON archivos(evento_id);
        CREATE INDEX IF NOT EXISTS idx_arch_file ON archivos(file_id);
        CREATE INDEX IF NOT EXISTS idx_pv_proc ON proc_vehiculos(procedimiento_id);
    """)
    conn.commit()
    return conn


def build_opener():
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [
        ("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"),
        ("Accept", "application/json, text/plain, */*"),
        ("Origin", BASE_URL),
    ]
    return opener


def login_governa(opener):
    if not GOVERNA_PASS:
        raise RuntimeError("Falta variable de entorno GOVERNA_PASS")
    email = GOVERNA_USER if "@" in GOVERNA_USER else f"{GOVERNA_USER}@governa.cl"
    data = json.dumps({"email": email, "password": GOVERNA_PASS}).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE_URL}/api/auth/login",
        data=data,
        headers={"Content-Type": "application/json", "Origin": BASE_URL, "Referer": f"{BASE_URL}/login"},
        method="POST",
    )
    with opener.open(req, timeout=25) as resp:
        resp.read()
        print(f"[LOGIN] OK como {email} (HTTP {resp.status})", flush=True)


def api_get_json(opener, path, params=None, retries=4):
    url = f"{BASE_URL}{path}"
    if params:
        url += "?" + urllib.parse.urlencode(params)
    for attempt in range(retries):
        try:
            with opener.open(url, timeout=60) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 401 and attempt == 0:
                login_governa(opener)
                continue
            if attempt == retries - 1:
                raise
            time.sleep(2 * (attempt + 1))
        except Exception:
            if attempt == retries - 1:
                raise
            time.sleep(2 * (attempt + 1))


def fetch_lookups(opener, conn):
    maps = {
        "categorias": ("/api/items/procedimientos_categorias", "id,nombre"),
        "tipos": ("/api/items/procedimientos_tipos", "id,nombre,categoria"),
        "origenes": ("/api/items/procedimientos_origenes", "id,nombre"),
        "solicitantes": ("/api/items/procedimientos_solicitantes", "id,nombre"),
        "zonas": ("/api/items/procedimientos_zonas", "id,nombre"),
        "vehiculos": ("/api/items/vehiculos", "id,nombre,patente,numero"),
        "usuarios": ("/api/users", "id,first_name,last_name"),
    }
    lookup_dict = {}
    for kind, (path, fields) in maps.items():
        lookup_dict[kind] = {}
        try:
            res = api_get_json(opener, path, {"fields": fields, "limit": -1})
            rows = res.get("data") or []
            for r in rows:
                rid = str(r.get("id", ""))
                if kind == "usuarios":
                    name = " ".join(x for x in [r.get("first_name"), r.get("last_name")] if x).strip()
                elif kind == "vehiculos":
                    name = str(r.get("nombre") or r.get("numero") or r.get("patente") or rid).strip()
                else:
                    name = str(r.get("nombre") or rid).strip()
                lookup_dict[kind][rid] = name
                conn.execute(
                    "INSERT OR REPLACE INTO lookups(kind, id, nombre, extra_json) VALUES (?, ?, ?, ?)",
                    (kind, rid, name, json.dumps(r, ensure_ascii=False)),
                )
            conn.commit()
            print(f"[LOOKUP] {kind}: {len(rows)} registros", flush=True)
        except Exception as e:
            print(f"[LOOKUP] {kind} aviso: {e}", flush=True)
    return lookup_dict


def extract_collection_by_id_cursor(opener, path, fields, batch_size=500, start_after_id=0, label="items"):
    last_id = start_after_id
    total = 0
    while True:
        flt = json.dumps({"id": {"_gt": last_id}})
        res = api_get_json(opener, path, {
            "fields": fields,
            "filter": flt,
            "sort": "id",
            "limit": batch_size,
        })
        batch = res.get("data") or []
        if not batch:
            break
        yield batch
        last_id = int(batch[-1]["id"])
        total += len(batch)
        if total % 5000 == 0 or len(batch) < batch_size:
            print(f"[{label}] Extraídos +{total} (último id={last_id})", flush=True)
        if len(batch) < batch_size:
            break


def run_extract_db():
    conn = init_db()
    opener = build_opener()
    login_governa(opener)
    lookups = fetch_lookups(opener, conn)

    # 1. Procedimientos (cursor por id > max_id existente -> 100% reanudable)
    max_proc_id = conn.execute("SELECT COALESCE(MAX(id), 0) FROM procedimientos").fetchone()[0]
    print(f"[PROC] Iniciando desde id > {max_proc_id}", flush=True)
    proc_fields = "id,status,date_created,date_updated,numero,estado,fecha_inicio,hora_inicio,fecha_cierre,hora_cierre,direccion,descripcion,nombre_persona,rut_persona,telefono_persona,categoria,tipo,origen,solicitante,zona,responsable,ubicacion,es_importante"
    for batch in extract_collection_by_id_cursor(opener, "/api/items/procedimientos", proc_fields, 500, max_proc_id, "PROC"):
        rows = []
        for p in batch:
            ub = p.get("ubicacion") or {}
            coords = ub.get("coordinates") if isinstance(ub, dict) else None
            lon = float(coords[0]) if isinstance(coords, list) and len(coords) >= 2 and coords[0] is not None else None
            lat = float(coords[1]) if isinstance(coords, list) and len(coords) >= 2 and coords[1] is not None else None
            cat_id = str(p.get("categoria") or "")
            tipo_id = str(p.get("tipo") or "")
            orig_id = str(p.get("origen") or "")
            sol_id = str(p.get("solicitante") or "")
            zona_id = str(p.get("zona") or "")
            resp_id = str(p.get("responsable") or "")
            rows.append((
                int(p["id"]),
                str(p.get("numero") or "").strip(),
                str(p.get("estado") or "").strip(),
                str(p.get("status") or "").strip(),
                str(p.get("fecha_inicio") or "").strip()[:10],
                str(p.get("hora_inicio") or "").strip()[:5],
                str(p.get("fecha_cierre") or "").strip()[:10],
                str(p.get("hora_cierre") or "").strip()[:5],
                str(p.get("direccion") or "").strip(),
                str(p.get("descripcion") or "").strip(),
                str(p.get("nombre_persona") or "").strip(),
                str(p.get("rut_persona") or "").strip(),
                str(p.get("telefono_persona") or "").strip(),
                cat_id, lookups["categorias"].get(cat_id, ""),
                tipo_id, lookups["tipos"].get(tipo_id, ""),
                orig_id, lookups["origenes"].get(orig_id, ""),
                sol_id, lookups["solicitantes"].get(sol_id, ""),
                zona_id, lookups["zonas"].get(zona_id, ""),
                resp_id, lookups["usuarios"].get(resp_id, ""),
                "",
                lat, lon,
                1 if p.get("es_importante") else 0,
                0, 0,
                str(p.get("date_created") or ""),
                str(p.get("date_updated") or ""),
                json.dumps(p, ensure_ascii=False),
            ))
        conn.executemany("""
            INSERT OR REPLACE INTO procedimientos (
                id, numero, estado, status, fecha_inicio, hora_inicio, fecha_cierre, hora_cierre,
                direccion, descripcion, nombre_persona, rut_persona, telefono_persona,
                categoria_id, categoria_nombre, tipo_id, tipo_nombre, origen_id, origen_nombre,
                solicitante_id, solicitante_nombre, zona_id, zona_nombre, responsable_id, responsable_nombre,
                moviles, lat, lon, es_importante, fotos_count, eventos_count, date_created, date_updated, raw_json
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        """, rows)
        conn.commit()

    # 2. Vehículos asignados a procedimientos
    max_pv_id = conn.execute("SELECT COALESCE(MAX(id), 0) FROM proc_vehiculos").fetchone()[0]
    print(f"[VEH] Iniciando desde id > {max_pv_id}", flush=True)
    for batch in extract_collection_by_id_cursor(opener, "/api/items/procedimientos_vehiculos", "id,procedimientos_id,vehiculos_id", 1000, max_pv_id, "VEH"):
        rows = []
        for pv in batch:
            vid = str(pv.get("vehiculos_id") or "")
            pid = pv.get("procedimientos_id")
            if pid is None:
                continue
            rows.append((int(pv["id"]), int(pid), vid, lookups["vehiculos"].get(vid, vid)))
        conn.executemany("INSERT OR REPLACE INTO proc_vehiculos(id, procedimiento_id, vehiculo_id, vehiculo_nombre) VALUES (?,?,?,?)", rows)
        conn.commit()

    # 3. Bitácora / Eventos de procedimientos
    max_ev_id = conn.execute("SELECT COALESCE(MAX(id), 0) FROM eventos").fetchone()[0]
    print(f"[EVENTOS] Iniciando desde id > {max_ev_id}", flush=True)
    for batch in extract_collection_by_id_cursor(opener, "/api/items/procedimientos_eventos", "id,procedimiento,descripcion,tipo,user_created,date_created", 1000, max_ev_id, "EVENTOS"):
        rows = []
        for ev in batch:
            pid = ev.get("procedimiento")
            uid = str(ev.get("user_created") or "")
            rows.append((
                int(ev["id"]),
                int(pid) if pid is not None else None,
                str(ev.get("descripcion") or "").strip(),
                str(ev.get("tipo") or "").strip(),
                uid,
                lookups["usuarios"].get(uid, ""),
                str(ev.get("date_created") or ""),
                json.dumps(ev, ensure_ascii=False),
            ))
        conn.executemany("INSERT OR REPLACE INTO eventos(id, procedimiento_id, descripcion, tipo, usuario_id, usuario_nombre, date_created, raw_json) VALUES (?,?,?,?,?,?,?,?)", rows)
        conn.commit()

    # 4. Archivos / Fotografías de eventos
    max_ar_id = conn.execute("SELECT COALESCE(MAX(id), 0) FROM archivos").fetchone()[0]
    print(f"[ARCHIVOS] Iniciando desde id > {max_ar_id}", flush=True)
    ev_to_proc = dict(conn.execute("SELECT id, procedimiento_id FROM eventos WHERE procedimiento_id IS NOT NULL").fetchall())
    ar_fields = "id,procedimientos_eventos_id,directus_files_id.id,directus_files_id.filename_download,directus_files_id.type,directus_files_id.filesize"
    for batch in extract_collection_by_id_cursor(opener, "/api/items/procedimientos_eventos_archivos", ar_fields, 1000, max_ar_id, "ARCHIVOS"):
        rows = []
        for ar in batch:
            eid = ar.get("procedimientos_eventos_id")
            fobj = ar.get("directus_files_id")
            if isinstance(fobj, dict):
                fid = str(fobj.get("id") or "")
                fname = str(fobj.get("filename_download") or f"{fid}.jpg")
                ftype = str(fobj.get("type") or "image/jpeg")
                fsize = int(fobj.get("filesize") or 0)
            else:
                fid = str(fobj or "")
                fname = f"{fid}.jpg"
                ftype = "image/jpeg"
                fsize = 0
            if not fid:
                continue
            pid = ev_to_proc.get(int(eid)) if eid is not None else None
            rows.append((int(ar["id"]), int(eid) if eid is not None else None, pid, fid, fname, ftype, fsize))
        conn.executemany("INSERT OR REPLACE INTO archivos(id, evento_id, procedimiento_id, file_id, filename, mime_type, filesize) VALUES (?,?,?,?,?,?,?)", rows)
        conn.commit()

    # 5. Actualizar contadores y móviles resumidos en tabla procedimientos
    print("[INDEX] Actualizando contadores de fotos, eventos y móviles...", flush=True)
    conn.execute("""
        UPDATE procedimientos SET moviles = COALESCE((
            SELECT GROUP_CONCAT(vehiculo_nombre, ', ')
            FROM proc_vehiculos WHERE proc_vehiculos.procedimiento_id = procedimientos.id
        ), '')
    """)
    conn.execute("""
        UPDATE procedimientos SET eventos_count = COALESCE((
            SELECT COUNT(*) FROM eventos WHERE eventos.procedimiento_id = procedimientos.id
        ), 0)
    """)
    conn.execute("""
        UPDATE procedimientos SET fotos_count = COALESCE((
            SELECT COUNT(*) FROM archivos WHERE archivos.procedimiento_id = procedimientos.id
        ), 0)
    """)
    conn.commit()

    tot_p = conn.execute("SELECT COUNT(*) FROM procedimientos").fetchone()[0]
    tot_e = conn.execute("SELECT COUNT(*) FROM eventos").fetchone()[0]
    tot_a = conn.execute("SELECT COUNT(*) FROM archivos").fetchone()[0]
    tot_v = conn.execute("SELECT COUNT(*) FROM proc_vehiculos").fetchone()[0]
    print(f"[RESUMEN SQLITE] Procedimientos={tot_p} | Eventos={tot_e} | Archivos/Fotos={tot_a} | Vehículos={tot_v}", flush=True)
    conn.close()


def run_download_images(workers=8, max_count=0):
    conn = init_db()
    opener = build_opener()
    login_governa(opener)

    q = "SELECT id, file_id, filename, procedimiento_id FROM archivos WHERE downloaded = 0"
    if max_count > 0:
        q += f" LIMIT {int(max_count)}"
    pending = conn.execute(q).fetchall()
    total = len(pending)
    print(f"[IMAGENES] Pendientes de descarga: {total}", flush=True)
    if total == 0:
        return

    def dl_one(row):
        aid, fid, fname, pid = row
        ext = Path(fname).suffix or ".jpg"
        sub = IMG_DIR / fid[:2]
        sub.mkdir(exist_ok=True)
        out_path = sub / f"{fid}{ext}"
        if out_path.exists() and out_path.stat().st_size > 0:
            return (aid, 1, str(out_path.relative_to(OUT_DIR)))
        url = f"{BASE_URL}/assets/{fid}?download"
        for attempt in range(3):
            try:
                with opener.open(url, timeout=45) as resp:
                    data = resp.read()
                    if data:
                        out_path.write_bytes(data)
                        return (aid, 1, str(out_path.relative_to(OUT_DIR)))
            except urllib.error.HTTPError as e:
                if e.code == 401:
                    try:
                        login_governa(opener)
                    except Exception:
                        pass
                elif e.code == 404:
                    return (aid, -1, "")
                time.sleep(1.5 * (attempt + 1))
            except Exception:
                time.sleep(1.5 * (attempt + 1))
        return (aid, 0, "")

    ok_cnt = 0
    err_cnt = 0
    updates = []
    with ThreadPoolExecutor(max_workers=workers) as ex:
        futs = [ex.submit(dl_one, r) for r in pending]
        for i, fut in enumerate(as_completed(futs), 1):
            aid, st, rel = fut.result()
            if st == 1:
                ok_cnt += 1
                updates.append((1, rel, aid))
            elif st == -1:
                err_cnt += 1
                updates.append((-1, "", aid))
            else:
                err_cnt += 1
            if len(updates) >= 100 or i == total:
                conn.executemany("UPDATE archivos SET downloaded=?, local_path=? WHERE id=?", updates)
                conn.commit()
                updates.clear()
                print(f"[IMAGENES] Progreso {i}/{total} | descargadas: {ok_cnt} | errores/404: {err_cnt}", flush=True)
    conn.close()


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "db"
    if cmd == "db":
        run_extract_db()
    elif cmd == "images":
        run_download_images(workers=8)
    elif cmd == "all":
        run_extract_db()
        run_download_images(workers=8)
