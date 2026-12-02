"""
Módulo de Lectura de Patentes Chilenas (LPR / ANPR) — Peña Seguro 1410.

Soporta:
- Formato vigente Chile (desde 2007): 4 consonantes + 2 dígitos (ej. ABCD12 -> ABCD·12)
- Formato antiguo Chile: 2 letras + 4 dígitos (ej. AB1234 -> AB·1234)
- Formato motocicletas Chile: 3 letras + 2 dígitos (BBB12) o 2 letras + 3 dígitos (BB123)
- Consenso multi-frame por track_id de ByteTrack para máxima precisión.
- Motor OCR modular: fast-plate-ocr (ONNX rápido) -> fallback EasyOCR -> modo seguro sin OCR.
"""

from __future__ import annotations

import re
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

# Consonantes válidas en patentes chilenas modernas (sin vocales ni M, N, Ñ, Q)
CL_CONSONANTS = set("BCDFGHJKLPRSTVWXYZ")

RE_NEW_AUTO = re.compile(r"^[BCDFGHJKLPRSTVWXYZ]{4}\d{2}$")
RE_OLD_AUTO = re.compile(r"^[A-Z]{2}\d{4}$")
RE_MOTO_3L2D = re.compile(r"^[BCDFGHJKLPRSTVWXYZ]{3}\d{2}$")
RE_MOTO_2L3D = re.compile(r"^[A-Z]{2}\d{3}$")

TO_DIGIT = {"O": "0", "Q": "0", "D": "0", "I": "1", "L": "1", "Z": "2", "S": "5", "G": "6", "B": "8"}
TO_LETTER = {"0": "D", "1": "L", "2": "Z", "4": "A", "5": "S", "6": "G", "8": "B"}


def normalize_chilean_plate(raw_text: str) -> Tuple[str, str, bool]:
    """
    Limpia una lectura OCR cruda, intenta corregir confusiones típicas dígito/letra
    y devuelve (patente_limpia, patente_formateada, es_formato_cl_valido).
    """
    clean = re.sub(r"[^A-Z0-9]", "", (raw_text or "").upper())
    if len(clean) < 5 or len(clean) > 7:
        return clean, clean, False

    # Si tiene 7 caracteres (ej. prefijo/sufijo espurio por borde del marco), probar subcadenas de 6
    candidates = [clean] if len(clean) <= 6 else [clean[:6], clean[1:7]]

    for cand in candidates:
        if len(cand) == 6:
            # 1) Probar formato nuevo BBBB12
            p_letters = "".join(TO_LETTER.get(c, c) for c in cand[:4])
            p_digits = "".join(TO_DIGIT.get(c, c) for c in cand[4:])
            cand_new = p_letters + p_digits
            if RE_NEW_AUTO.match(cand_new):
                return cand_new, f"{cand_new[:4]}·{cand_new[4:]}", True

            # 2) Probar formato antiguo AA1234
            p_l2 = "".join(TO_LETTER.get(c, c) for c in cand[:2])
            p_d4 = "".join(TO_DIGIT.get(c, c) for c in cand[2:])
            cand_old = p_l2 + p_d4
            if RE_OLD_AUTO.match(cand_old):
                return cand_old, f"{cand_old[:2]}·{cand_old[2:]}", True

        elif len(cand) == 5:
            # Motos BBB12
            m_l3 = "".join(TO_LETTER.get(c, c) for c in cand[:3])
            m_d2 = "".join(TO_DIGIT.get(c, c) for c in cand[3:])
            if RE_MOTO_3L2D.match(m_l3 + m_d2):
                c5 = m_l3 + m_d2
                return c5, f"{c5[:3]}·{c5[3:]}", True

            # Motos BB123
            m_l2 = "".join(TO_LETTER.get(c, c) for c in cand[:2])
            m_d3 = "".join(TO_DIGIT.get(c, c) for c in cand[2:])
            if RE_MOTO_2L3D.match(m_l2 + m_d3):
                c5 = m_l2 + m_d3
                return c5, f"{c5[:2]}·{c5[2:]}", True

    return clean, clean, False


class PlateConsensusTracker:
    """
    Acumula múltiples lecturas de patente para un mismo track_id de ByteTrack
    y selecciona la lectura más estable y confiable (consenso por votos + confianza,
    priorizando patentes con formato chileno válido).
    """

    def __init__(self, max_tracks: int = 500):
        self.max_tracks = max_tracks
        self._scores: Dict[Tuple[str, int], Dict[str, float]] = defaultdict(lambda: defaultdict(float))
        self._counts: Dict[Tuple[str, int], Dict[str, int]] = defaultdict(lambda: defaultdict(int))
        self._best_conf: Dict[Tuple[str, int], Dict[str, float]] = defaultdict(lambda: defaultdict(float))
        self._meta: Dict[Tuple[str, int], Dict[str, Tuple[str, bool, Optional[np.ndarray]]]] = defaultdict(dict)

    def add_reading(
        self,
        camera_id: str,
        track_id: int,
        plate: str,
        formatted: str,
        conf: float,
        valid_cl: bool,
        plate_crop: Optional[np.ndarray] = None,
    ) -> None:
        if not plate:
            return
        key = (camera_id, track_id)
        weight = conf * (2.0 if valid_cl else 0.65)
        self._scores[key][plate] += weight
        self._counts[key][plate] += 1
        if conf >= self._best_conf[key][plate]:
            self._best_conf[key][plate] = conf
            self._meta[key][plate] = (formatted, valid_cl, plate_crop)
        elif plate not in self._meta[key]:
            self._meta[key][plate] = (formatted, valid_cl, plate_crop)

        if len(self._scores) > self.max_tracks:
            oldest = next(iter(self._scores))
            self._scores.pop(oldest, None)
            self._counts.pop(oldest, None)
            self._best_conf.pop(oldest, None)
            self._meta.pop(oldest, None)

    def is_locked(self, camera_id: str, track_id: int) -> bool:
        """True cuando la patente ya está confirmada (2+ lecturas iguales o >=92% válida CL)."""
        key = (camera_id, track_id)
        scores = self._scores.get(key)
        if not scores:
            return False
        best_plate = max(scores, key=lambda p: scores[p])
        _, valid_cl, _ = self._meta[key][best_plate]
        if not valid_cl:
            return False
        return self._counts[key][best_plate] >= 2 or self._best_conf[key][best_plate] >= 0.92

    def get_best(self, camera_id: str, track_id: int) -> Tuple[str, str, float, bool, Optional[np.ndarray]]:
        key = (camera_id, track_id)
        scores = self._scores.get(key)
        if not scores:
            return "", "", 0.0, False, None
        best_plate = max(scores, key=lambda p: scores[p])
        formatted, valid_cl, crop = self._meta[key][best_plate]
        conf = self._best_conf[key][best_plate]
        if self._counts[key][best_plate] >= 2:
            conf = min(0.99, conf + 0.04)
        return best_plate, formatted, round(conf, 3), valid_cl, crop

    def clear_track(self, camera_id: str, track_id: int) -> None:
        key = (camera_id, track_id)
        self._scores.pop(key, None)
        self._counts.pop(key, None)
        self._best_conf.pop(key, None)
        self._meta.pop(key, None)


class LPREngine:
    """
    Detector de placa patente (YOLOv9 ONNX) + OCR (fast-plate-ocr ONNX).
    - Prioridad 1: `open-image-models` (`yolo-v9-t-384-license-plate-end2end`, ONNX rápido y preciso).
    - Prioridad 2: `models/license_plate_detector.pt` (YOLO custom si existe).
    - Prioridad 3: Búsqueda geométrica en la zona inferior del vehículo.
    - OCR: `fast-plate-ocr` (`cct-xs-v1-global-model`) con extracción de `PlatePrediction.plate`
      y confianza real por carácter (`char_probs`), con respaldo en `EasyOCR`.
    """

    def __init__(self, models_dir: Path):
        self.models_dir = models_dir
        self.onnx_plate_detector = None
        self.plate_detector = None
        self.detector_backend = "geometric-roi"
        self.ocr_backend = "none"
        self._fast_ocr = None
        self._easy_ocr = None
        self._init_models()

    def _init_models(self) -> None:
        # 1A) Detector ONNX especializado YOLOv9 para placas patentes
        try:
            from open_image_models import LicensePlateDetector

            self.onnx_plate_detector = LicensePlateDetector(
                detection_model="yolo-v9-t-384-license-plate-end2end",
                conf_thresh=0.35,
            )
            self.detector_backend = "yolov9-onnx"
        except Exception:
            self.onnx_plate_detector = None

        # 1B) Detector opcional YOLO .pt custom si no se cargó ONNX
        if self.onnx_plate_detector is None:
            plate_pt = self.models_dir / "license_plate_detector.pt"
            if plate_pt.exists():
                try:
                    from ultralytics import YOLO

                    self.plate_detector = YOLO(str(plate_pt))
                    self.detector_backend = "yolo-custom"
                except Exception:
                    self.plate_detector = None

        # 2) OCR rápido ONNX (fast-plate-ocr)
        try:
            from fast_plate_ocr import LicensePlateRecognizer

            self._fast_ocr = LicensePlateRecognizer("cct-xs-v1-global-model")
            self.ocr_backend = "fast-plate-ocr"
            return
        except Exception:
            self._fast_ocr = None

        # 3) Respaldo EasyOCR
        try:
            import easyocr

            self._easy_ocr = easyocr.Reader(["en"], gpu=False, verbose=False)
            self.ocr_backend = "easyocr"
        except Exception:
            self._easy_ocr = None
            self.ocr_backend = "none"

    def _locate_plate_candidates(self, vehicle_crop: np.ndarray) -> List[np.ndarray]:
        h, w = vehicle_crop.shape[:2]
        if h < 32 or w < 44:
            return []

        candidates: List[np.ndarray] = []

        # Opción A: Detector YOLOv9 ONNX especializado en patentes
        if self.onnx_plate_detector is not None:
            try:
                dets = self.onnx_plate_detector.predict(vehicle_crop)
                dets_sorted = sorted(dets, key=lambda d: float(d.confidence), reverse=True)
                for d in dets_sorted[:2]:
                    bb = d.bounding_box
                    x1, y1, x2, y2 = int(bb.x1), int(bb.y1), int(bb.x2), int(bb.y2)
                    pad_x = max(3, int((x2 - x1) * 0.08))
                    pad_y = max(3, int((y2 - y1) * 0.12))
                    crop = vehicle_crop[
                        max(0, y1 - pad_y) : min(h, y2 + pad_y),
                        max(0, x1 - pad_x) : min(w, x2 + pad_x),
                    ]
                    if crop.size > 0 and crop.shape[1] >= 24 and crop.shape[0] >= 10:
                        candidates.append(crop)
            except Exception:
                pass
            if candidates:
                return candidates

        # Opción B: Modelo YOLO .pt dedicado para patentes
        if self.plate_detector is not None:
            try:
                res = self.plate_detector.predict(vehicle_crop, conf=0.25, verbose=False)
                if res and len(res[0].boxes) > 0:
                    for box in res[0].boxes:
                        x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
                        pad_x = max(2, int((x2 - x1) * 0.06))
                        pad_y = max(2, int((y2 - y1) * 0.08))
                        crop = vehicle_crop[max(0, y1 - pad_y) : min(h, y2 + pad_y), max(0, x1 - pad_x) : min(w, x2 + pad_x)]
                        if crop.size > 0:
                            candidates.append(crop)
            except Exception:
                pass
            if candidates:
                return candidates

        # Opción C: Detección geométrica en la mitad inferior del vehículo (parachoques)
        roi_y1 = int(h * 0.42)
        roi = vehicle_crop[roi_y1:h, :]
        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        gray = cv2.bilateralFilter(gray, 7, 50, 50)
        edges = cv2.Canny(gray, 60, 180)
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (13, 3))
        closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel)

        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        scored = []
        for cnt in contours:
            x, y, bw, bh = cv2.boundingRect(cnt)
            if bh < 10 or bw < 28:
                continue
            aspect = bw / float(bh)
            if 1.4 <= aspect <= 5.2 and bw <= w * 0.65:
                scored.append((bw * bh, x, y, bw, bh))

        scored.sort(key=lambda t: t[0], reverse=True)
        for _, x, y, bw, bh in scored[:2]:
            crop = roi[max(0, y - 3) : min(roi.shape[0], y + bh + 3), max(0, x - 4) : min(roi.shape[1], x + bw + 4)]
            if crop.size > 0:
                candidates.append(crop)

        return candidates

    def _enhance_plate_crop(self, plate_crop: np.ndarray) -> np.ndarray:
        """Mejora contraste local (CLAHE) y nitidez suave para patentes en sombra o movimiento."""
        proc = plate_crop
        if proc.shape[1] < 130:
            scale = 150.0 / max(proc.shape[1], 1)
            proc = cv2.resize(proc, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        try:
            lab = cv2.cvtColor(proc, cv2.COLOR_BGR2LAB)
            l_ch, a_ch, b_ch = cv2.split(lab)
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(4, 4))
            l_ch = clahe.apply(l_ch)
            enhanced = cv2.cvtColor(cv2.merge((l_ch, a_ch, b_ch)), cv2.COLOR_LAB2BGR)
            blur = cv2.GaussianBlur(enhanced, (0, 0), 1.0)
            return cv2.addWeighted(enhanced, 1.35, blur, -0.35, 0)
        except Exception:
            return proc

    def _run_ocr(self, plate_crop: np.ndarray) -> Tuple[str, float]:
        if self._fast_ocr is not None:
            try:
                proc = self._enhance_plate_crop(plate_crop)
                res = self._fast_ocr.run(proc, return_confidence=True)
                if isinstance(res, list) and res:
                    pred = res[0]
                    text = str(getattr(pred, "plate", pred)).replace("_", "").strip().upper()
                    probs = getattr(pred, "char_probs", None)
                    if probs is not None and len(text) > 0:
                        char_slice = probs[: len(text)]
                        conf = float(np.mean(char_slice)) if len(char_slice) > 0 else 0.0
                    else:
                        conf = 0.80 if len(text) >= 5 else 0.40
                    return text, round(min(0.99, max(0.0, conf)), 3)
            except Exception:
                pass

        if self._easy_ocr is not None:
            try:
                up = cv2.resize(plate_crop, None, fx=2.0, fy=2.0, interpolation=cv2.INTER_CUBIC)
                results = self._easy_ocr.readtext(up, allowlist="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
                if results:
                    best = max(results, key=lambda r: r[2])
                    return str(best[1]), float(best[2])
            except Exception:
                pass

        return "", 0.0

    def read_plate(self, vehicle_crop: np.ndarray) -> Tuple[str, str, float, bool, Optional[np.ndarray]]:
        """
        Devuelve (plate_clean, plate_formatted, confidence, valid_chile, best_plate_crop).
        Filtra lecturas de baja confianza para garantizar un registro preciso.
        """
        if self.ocr_backend == "none":
            return "", "", 0.0, False, None

        candidates = self._locate_plate_candidates(vehicle_crop)
        best_result = ("", "", 0.0, False, None)
        best_rank = -1.0

        for cand in candidates:
            raw_text, raw_conf = self._run_ocr(cand)
            if not raw_text:
                continue
            plate, formatted, valid_cl = normalize_chilean_plate(raw_text)
            if not plate:
                continue
            # Umbral de precisión: exigir >=0.65 para formato chileno válido, >=0.85 para otros
            min_req = 0.65 if valid_cl else 0.85
            if raw_conf < min_req:
                continue
            rank = raw_conf + (1.0 if valid_cl else 0.0)
            if rank > best_rank:
                best_rank = rank
                best_result = (plate, formatted, round(min(0.99, raw_conf), 3), valid_cl, cand)
                if valid_cl and raw_conf >= 0.85:
                    break

        return best_result
