"""
Clasificador de Color Vehicular (12 colores) — Peña Seguro 1410.
Inspirado en el flujo del Video 2 ("From HSV Rules to AI"):
- Si existe una CNN entrenada en `models/vehicle_color_cnn.onnx`, ejecuta inferencia
  con softmax sobre 12 colores (máxima robustez en lluvia, reflejos y noche).
- Como respaldo inmediato out-of-the-box, usa un clasificador híbrido CIELAB + HSV
  sobre la banda central del chasis, filtrando reflejos especulares, asfalto y sombras.
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional, Tuple

import cv2
import numpy as np

COLOR_CLASSES = [
    "blanco",
    "negro",
    "gris",
    "plata",
    "rojo",
    "azul",
    "celeste",
    "verde",
    "amarillo",
    "naranjo",
    "cafe",
    "morado",
]


class ColorClassifier:
    def __init__(self, models_dir: Path):
        self.models_dir = models_dir
        self.cnn_net = None
        self.backend = "hybrid-lab-hsv"
        onnx_path = models_dir / "vehicle_color_cnn.onnx"
        if onnx_path.exists():
            try:
                self.cnn_net = cv2.dnn.readNetFromONNX(str(onnx_path))
                self.backend = "cnn-onnx"
            except Exception:
                self.cnn_net = None

    def classify(self, vehicle_crop: np.ndarray) -> Tuple[str, float]:
        if vehicle_crop is None or vehicle_crop.size == 0:
            return "desconocido", 0.0

        if self.cnn_net is not None:
            try:
                return self._classify_cnn(vehicle_crop)
            except Exception:
                pass

        return self._classify_hybrid(vehicle_crop)

    def _classify_cnn(self, crop: np.ndarray) -> Tuple[str, float]:
        blob = cv2.dnn.blobFromImage(crop, scalefactor=1.0 / 255.0, size=(128, 128), swapRB=True, crop=False)
        self.cnn_net.setInput(blob)
        logits = self.cnn_net.forward().flatten()
        exp = np.exp(logits - np.max(logits))
        probs = exp / np.sum(exp)
        idx = int(np.argmax(probs))
        label = COLOR_CLASSES[idx] if idx < len(COLOR_CLASSES) else "desconocido"
        return label, round(float(probs[idx]), 3)

    def _classify_hybrid(self, crop: np.ndarray) -> Tuple[str, float]:
        h, w = crop.shape[:2]
        if h < 16 or w < 16:
            return "desconocido", 0.0

        # Recortar banda central del chasis (descarta cielo/parabrisas superior y ruedas/asfalto inferior)
        y1, y2 = int(h * 0.25), int(h * 0.78)
        x1, x2 = int(w * 0.18), int(w * 0.82)
        roi = crop[y1:y2, x1:x2]
        if roi.size == 0:
            roi = crop

        small = cv2.resize(roi, (48, 48), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        h_ch = hsv[:, :, 0].astype(np.float32)  # 0..179
        s_ch = hsv[:, :, 1].astype(np.float32)  # 0..255
        v_ch = hsv[:, :, 2].astype(np.float32)  # 0..255

        # Filtrar reflejos especulares puros y sombras extremas
        valid_mask = (v_ch > 25) & ~((v_ch > 245) & (s_ch < 15))
        if np.count_nonzero(valid_mask) < 50:
            valid_mask = np.ones_like(v_ch, dtype=bool)

        s_val = s_ch[valid_mask]
        v_val = v_ch[valid_mask]
        h_val = h_ch[valid_mask]

        # Separar píxeles cromáticos vs acromáticos (blanco/negro/gris/plata)
        chromatic_mask = (s_val >= 52) & (v_val >= 45)
        chromatic_ratio = float(np.mean(chromatic_mask))

        if chromatic_ratio >= 0.28:
            ch_h = h_val[chromatic_mask]
            ch_s = s_val[chromatic_mask]
            ch_v = v_val[chromatic_mask]

            # Clasificación por rangos de tono OpenCV (0..179)
            bins = {
                "rojo": np.sum((ch_h <= 8) | (ch_h >= 170)),
                "naranjo": np.sum((ch_h > 8) & (ch_h <= 20) & (ch_v >= 95)),
                "cafe": np.sum((ch_h > 8) & (ch_h <= 24) & (ch_v < 95)),
                "amarillo": np.sum((ch_h > 20) & (ch_h <= 34) & (ch_v >= 95)),
                "verde": np.sum((ch_h > 34) & (ch_h <= 85)),
                "celeste": np.sum((ch_h > 85) & (ch_h <= 104)),
                "azul": np.sum((ch_h > 104) & (ch_h <= 134)),
                "morado": np.sum((ch_h > 134) & (ch_h < 170)),
            }
            best_color = max(bins, key=lambda k: bins[k])
            ratio = float(bins[best_color]) / max(len(ch_h), 1)
            conf = min(0.95, 0.55 + ratio * 0.42)
            return best_color, round(conf, 3)

        # Acromático: distinguir negro, gris, plata y blanco por percentiles de brillo
        v_med = float(np.median(v_val))
        v_p75 = float(np.percentile(v_val, 75))
        if v_med < 68:
            return "negro", round(min(0.92, 0.65 + (68 - v_med) / 140.0), 3)
        if v_med > 188 or (v_med > 165 and v_p75 > 215):
            return "blanco", round(min(0.93, 0.65 + (v_med - 150) / 220.0), 3)
        if v_med >= 135:
            return "plata", 0.76
        return "gris", 0.78
