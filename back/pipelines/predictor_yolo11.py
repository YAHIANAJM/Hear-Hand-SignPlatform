"""
YOLO11 predictor — replaces MLP predictor after training on Lightning.ai.
No landmark extraction needed — YOLO classifies the cropped hand image directly.
Place best.pt at: back/model_yolo11/best.pt
Place class_map.json at: back/model_yolo11/class_map.json
"""
import os, json, base64
import numpy as np
import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision
from ultralytics import YOLO
from pathlib import Path

_BASE      = Path(__file__).resolve().parent.parent
_MODEL_DIR = Path(os.getenv("YOLO_MODEL_DIR", str(_BASE / "model_yolo11")))
_TASK_PATH = Path(os.getenv("TASK_PATH",      str(_BASE / "hand_landmarker.task")))

_FINGER_PAIRS = ((8, 6), (12, 10), (16, 14), (20, 18))

def _extended_fingers(lm) -> int:
    return sum(1 for tip, pip in _FINGER_PAIRS if lm[tip].y < lm[pip].y)

def _both_hands_open(lm0, lm1, threshold: int = 3) -> bool:
    return _extended_fingers(lm0) >= threshold and _extended_fingers(lm1) >= threshold


class _Predictor:
    def __init__(self):
        model_path = _MODEL_DIR / "best.pt"
        map_path   = _MODEL_DIR / "class_map.json"

        print(f"[Predictor] Loading YOLO11 from {model_path}", flush=True)
        self.yolo      = YOLO(str(model_path))
        self.class_map = json.loads(map_path.read_text(encoding="utf-8"))

        # MediaPipe — still used for hand bbox crop + two-hand space detection
        base_opts = mp_python.BaseOptions(model_asset_path=str(_TASK_PATH))
        opts = vision.HandLandmarkerOptions(
            base_options=base_opts,
            running_mode=vision.RunningMode.IMAGE,
            num_hands=2,
            min_hand_detection_confidence=0.4,
            min_hand_presence_confidence=0.4,
        )
        self.landmarker = vision.HandLandmarker.create_from_options(opts)
        print("[Predictor] YOLO11 Ready OK", flush=True)

    def process_frame_bytes(self, data: bytes) -> dict | None:
        arr   = np.frombuffer(data, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        return self._predict(frame)

    def process_frame(self, b64: str) -> dict | None:
        raw   = base64.b64decode(b64)
        arr   = np.frombuffer(raw, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        return self._predict(frame)

    def _predict(self, frame) -> dict | None:
        if frame is None:
            return None

        frame  = cv2.flip(frame, 1)
        rgb    = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self.landmarker.detect(mp_img)

        if not result.hand_landmarks:
            print("[Det] NO HAND", flush=True)
            return None

        if len(result.hand_landmarks) >= 2:
            lm0, lm1 = result.hand_landmarks[0], result.hand_landmarks[1]
            if _both_hands_open(lm0, lm1):
                print("[Det] TWO HANDS OPEN -- word space", flush=True)
                return {"letter": "__SPACE__", "arabic": "___", "confidence": 1.0, "is_space": True}

        lm = result.hand_landmarks[0]
        vis_landmarks = [{"x": float(p.x), "y": float(p.y)} for p in lm]

        # Crop hand region with padding
        h, w = frame.shape[:2]
        xs = [p.x for p in lm]
        ys = [p.y for p in lm]
        pad = 0.15
        x1 = max(0, int((min(xs) - pad) * w))
        y1 = max(0, int((min(ys) - pad) * h))
        x2 = min(w,  int((max(xs) + pad) * w))
        y2 = min(h,  int((max(ys) + pad) * h))

        crop = frame[y1:y2, x1:x2]
        if crop.size == 0:
            return None

        # YOLO11 classify
        results = self.yolo(crop, imgsz=224, verbose=False)
        probs   = results[0].probs
        idx     = int(probs.top1)
        conf    = float(probs.top1conf)

        # class_map keys are strings "0"-"30"
        # YOLO names order matches training folder order (0,1,...,30)
        entry = self.class_map.get(str(idx), {"letter": f"cls{idx}", "arabic": "?"})

        print(f"[Det] {entry['letter']} ({entry['arabic']}) conf={conf:.3f}", flush=True)
        return {
            "letter":     entry["letter"],
            "arabic":     entry["arabic"],
            "confidence": conf,
            "folder":     str(idx),
            "landmarks":  vis_landmarks,
        }


predictor = _Predictor()
