import os
import json
import sqlite3
import mimetypes
import urllib.parse
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "procedimientos_governa.db"
PORT = int(os.environ.get("RESPALDO_PORT", "8765"))


def get_conn():
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


class RespaldoHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _send_cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, obj, code=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if not DB_PATH.exists():
            return self._send_json({"ok": False, "error": "Base de datos SQLite aún no creada"}, 503)

        if path == "/api/stats":
            conn = get_conn()
            try:
                tot_p = conn.execute("SELECT COUNT(*) FROM procedimientos").fetchone()[0]
                tot_e = conn.execute("SELECT COUNT(*) FROM eventos").fetchone()[0]
                tot_a = conn.execute("SELECT COUNT(*) FROM archivos").fetchone()[0]
                dl_a = conn.execute("SELECT COUNT(*) FROM archivos WHERE downloaded = 1").fetchone()[0]
                cats = [r[0] for r in conn.execute("SELECT DISTINCT categoria_nombre FROM procedimientos WHERE categoria_nombre != '' ORDER BY categoria_nombre").fetchall()]
                zonas = [r[0] for r in conn.execute("SELECT DISTINCT zona_nombre FROM procedimientos WHERE zona_nombre != '' ORDER BY zona_nombre").fetchall()]
                estados = [r[0] for r in conn.execute("SELECT DISTINCT estado FROM procedimientos WHERE estado != '' ORDER BY estado").fetchall()]
                return self._send_json({
                    "ok": True,
                    "total_procedimientos": tot_p,
                    "total_eventos": tot_e,
                    "total_archivos": tot_a,
                    "archivos_descargados": dl_a,
                    "categorias": cats,
                    "zonas": zonas,
                    "estados": estados,
                })
            finally:
                conn.close()

        if path == "/api/procedimientos":
            q = (qs.get("q", [""])[0] or "").strip()
            estado = (qs.get("estado", ["ALL"])[0] or "ALL").strip()
            cat = (qs.get("categoria", ["ALL"])[0] or "ALL").strip()
            zona = (qs.get("zona", ["ALL"])[0] or "ALL").strip()
            desde = (qs.get("desde", [""])[0] or "").strip()
            hasta = (qs.get("hasta", [""])[0] or "").strip()
            con_fotos = (qs.get("con_fotos", ["0"])[0] or "0").strip() == "1"
            page = max(1, int(qs.get("page", ["1"])[0] or 1))
            limit = min(200, max(10, int(qs.get("limit", ["50"])[0] or 50)))
            offset = (page - 1) * limit

            where = ["1=1"]
            params = []
            if estado and estado != "ALL":
                where.append("estado = ?")
                params.append(estado)
            if cat and cat != "ALL":
                where.append("categoria_nombre = ?")
                params.append(cat)
            if zona and zona != "ALL":
                where.append("zona_nombre = ?")
                params.append(zona)
            if desde:
                where.append("fecha_inicio >= ?")
                params.append(desde)
            if hasta:
                where.append("fecha_inicio <= ?")
                params.append(hasta)
            if con_fotos:
                where.append("fotos_count > 0")
            if q:
                like = f"%{q}%"
                where.append("(numero LIKE ? OR direccion LIKE ? OR descripcion LIKE ? OR nombre_persona LIKE ? OR rut_persona LIKE ? OR moviles LIKE ? OR responsable_nombre LIKE ? OR categoria_nombre LIKE ? OR tipo_nombre LIKE ?)")
                params.extend([like] * 9)

            where_sql = " AND ".join(where)
            conn = get_conn()
            try:
                total = conn.execute(f"SELECT COUNT(*) FROM procedimientos WHERE {where_sql}", params).fetchone()[0]
                rows = conn.execute(f"""
                    SELECT id, numero, estado, fecha_inicio, hora_inicio, fecha_cierre, hora_cierre,
                           direccion, descripcion, nombre_persona, rut_persona, telefono_persona,
                           categoria_nombre, tipo_nombre, origen_nombre, zona_nombre, responsable_nombre,
                           moviles, lat, lon, es_importante, fotos_count, eventos_count
                    FROM procedimientos
                    WHERE {where_sql}
                    ORDER BY fecha_inicio DESC, id DESC
                    LIMIT ? OFFSET ?
                """, params + [limit, offset]).fetchall()
                return self._send_json({
                    "ok": True,
                    "total": total,
                    "page": page,
                    "limit": limit,
                    "items": [dict(r) for r in rows],
                })
            finally:
                conn.close()

        if path.startswith("/api/procedimientos/"):
            try:
                pid = int(path.split("/")[-1])
            except ValueError:
                return self._send_json({"ok": False, "error": "ID inválido"}, 400)
            conn = get_conn()
            try:
                row = conn.execute("SELECT * FROM procedimientos WHERE id = ?", (pid,)).fetchone()
                if not row:
                    return self._send_json({"ok": False, "error": "No encontrado"}, 404)
                eventos = [dict(r) for r in conn.execute(
                    "SELECT id, descripcion, tipo, usuario_nombre, date_created FROM eventos WHERE procedimiento_id = ? ORDER BY date_created ASC, id ASC",
                    (pid,),
                ).fetchall()]
                archivos = [dict(r) for r in conn.execute(
                    "SELECT id, evento_id, file_id, filename, mime_type, filesize, downloaded, local_path FROM archivos WHERE procedimiento_id = ? ORDER BY id ASC",
                    (pid,),
                ).fetchall()]
                vehiculos = [r[0] for r in conn.execute(
                    "SELECT vehiculo_nombre FROM proc_vehiculos WHERE procedimiento_id = ?",
                    (pid,),
                ).fetchall()]
                rec = dict(row)
                rec.pop("raw_json", None)
                return self._send_json({
                    "ok": True,
                    "procedimiento": rec,
                    "eventos": eventos,
                    "archivos": archivos,
                    "vehiculos": vehiculos,
                })
            finally:
                conn.close()

        if path.startswith("/api/imagen/"):
            fid = path.split("/")[-1].strip()
            conn = get_conn()
            try:
                row = conn.execute("SELECT local_path, filename, mime_type FROM archivos WHERE file_id = ? LIMIT 1", (fid,)).fetchone()
            finally:
                conn.close()
            if not row or not row["local_path"]:
                return self._send_json({"ok": False, "error": "Imagen aún en cola de descarga local"}, 404)
            fpath = BASE_DIR / row["local_path"]
            if not fpath.exists():
                return self._send_json({"ok": False, "error": "Archivo no encontrado en disco"}, 404)
            ctype = row["mime_type"] or mimetypes.guess_type(str(fpath))[0] or "application/octet-stream"
            raw = fpath.read_bytes()
            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            self.wfile.write(raw)
            return

        return self._send_json({"ok": True, "service": "Respaldo Histórico Procedimientos Governa 1410"})


if __name__ == "__main__":
    print(f"[RESPALDO] Servidor de Respaldo Histórico activo en http://127.0.0.1:{PORT}", flush=True)
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), RespaldoHandler)
    srv.serve_forever()
