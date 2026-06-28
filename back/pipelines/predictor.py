"""
Singleton predictor — model and MediaPipe loaded once when the server starts.
No subprocess, no stdin/stdout bridge. Direct call from WebSocket handler.
"""
import os, json, base64
import numpy as np
import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision
import tensorflow as tf
import joblib
from pathlib import Path

_MODEL_DIR  = Path(os.getenv("MODEL_DIR",  r"C:\Users\hp\Desktop\Ml-Hand-Sign\model"))
_TASK_PATH  = Path(os.getenv("TASK_PATH",  r"C:\Users\hp\Desktop\Ml-Hand-Sign\hand_landmarker.task"))

# (tip_idx, pip_idx) pairs for index→pinky fingers
_FINGER_PAIRS = ((8, 6), (12, 10), (16, 14), (20, 18))

def _extended_fingers(lm) -> int:
    """Count how many of the 4 main fingers are extended (tip above PIP in y)."""
    return sum(1 for tip, pip in _FINGER_PAIRS if lm[tip].y < lm[pip].y)

def _both_hands_open(lm0, lm1, threshold: int = 3) -> bool:
    """True when both hands have >= threshold fingers extended — open/wave gesture."""
    return _extended_fingers(lm0) >= threshold and _extended_fingers(lm1) >= threshold


class _Predictor:
    def __init__(self):
        print("[Predictor] Loading Keras model...", flush=True)
        # Auto-detect best available model (v4 > v3 > v2 > v1)
        if   (_MODEL_DIR / "lsm_mlp_v4.keras").exists():
            model_file, scaler_file = "lsm_mlp_v4.keras", "scaler_v4.pkl"
        elif (_MODEL_DIR / "lsm_mlp_v3.keras").exists():
            model_file, scaler_file = "lsm_mlp_v3.keras", "scaler_v3.pkl"
        elif (_MODEL_DIR / "lsm_mlp_v2.keras").exists():
            model_file, scaler_file = "lsm_mlp_v2.keras", "scaler_v2.pkl"
        else:
            model_file, scaler_file = "lsm_mlp.keras",    "scaler.pkl"
        print(f"[Predictor] Model  -> {model_file}", flush=True)
        print(f"[Predictor] Scaler -> {scaler_file}", flush=True)
        self.keras_model = tf.keras.models.load_model(_MODEL_DIR / model_file)
        self.scaler      = joblib.load(_MODEL_DIR / scaler_file)
        self.letter_map  = json.loads((_MODEL_DIR / "letter_map.json").read_text(encoding="utf-8"))

        base_opts = mp_python.BaseOptions(model_asset_path=str(_TASK_PATH))
        opts = vision.HandLandmarkerOptions(
            base_options=base_opts,
            running_mode=vision.RunningMode.IMAGE,
            num_hands=2,
            min_hand_detection_confidence=0.4,
            min_hand_presence_confidence=0.4,
        )
        self.landmarker = vision.HandLandmarker.create_from_options(opts)

        print("[Predictor] Ready OK", flush=True)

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

        frame  = cv2.flip(frame, 1)                        # mirror — matches training pipeline
        rgb    = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self.landmarker.detect(mp_img)

        if not result.hand_landmarks:
            print("[Det] NO HAND", flush=True)
            return None

        # Two hands detected — only treat as SPACE when BOTH hands are fully open
        # (all 4 finger-tips above their PIP joints = open/wave hand).
        # Two-hand letter signs (e.g. sign #30: one index finger each) fall through
        # to normal single-hand classification using the first detected hand.
        if len(result.hand_landmarks) >= 2:
            lm0, lm1 = result.hand_landmarks[0], result.hand_landmarks[1]
            if _both_hands_open(lm0, lm1):
                print("[Det] TWO HANDS OPEN -- word space", flush=True)
                return {"letter": "__SPACE__", "arabic": "___", "confidence": 1.0, "is_space": True}
            print("[Det] TWO HANDS (not open) -- classify first hand", flush=True)

        lm = result.hand_landmarks[0]

        # Raw landmark coordinates for the frontend overlay (flipped-frame space, [0,1])
        vis_landmarks = [{"x": float(p.x), "y": float(p.y)} for p in lm]

        xs = np.array([p.x for p in lm])
        ys = np.array([p.y for p in lm])
        zs = np.array([p.z for p in lm])
        xs = (xs - xs.min()) / (xs.max() - xs.min() + 1e-8)
        ys = (ys - ys.min()) / (ys.max() - ys.min() + 1e-8)

        # 63 features for v4 (x,y,z), 42 for v1-v3 (x,y only)
        if self.scaler.n_features_in_ == 63:
            vec = np.concatenate([xs, ys, zs]).reshape(1, -1)
        else:
            vec = np.concatenate([xs, ys]).reshape(1, -1)
        scaled = self.scaler.transform(vec)
        probs  = self.keras_model.predict(scaled, verbose=0)[0]
        idx    = int(np.argmax(probs))
        conf   = float(probs[idx])
        entry  = self.letter_map[str(idx)]

        print(f"[Det] {entry['letter']} ({entry['arabic']}) conf={conf:.3f}", flush=True)
        return {
            "letter": entry["letter"], "arabic": entry["arabic"],
            "confidence": conf, "folder": entry.get("folder", str(idx)),
            "landmarks": vis_landmarks,
        }


# Single instance — imported by camera route
predictor = _Predictor()
