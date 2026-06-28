import json
import asyncio
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pipelines.predictor_yolo11 import predictor

router = APIRouter()


@router.websocket("/ws/camera")
async def camera_ws(ws: WebSocket):
    await ws.accept()
    print("[Camera] Client connected")
    loop = asyncio.get_event_loop()
    try:
        while True:
            msg = await ws.receive()
            # Binary frame (raw JPEG bytes) — no base64 overhead
            if msg["type"] == "websocket.receive" and msg.get("bytes"):
                result = await loop.run_in_executor(
                    None, predictor.process_frame_bytes, msg["bytes"]
                )
                await ws.send_text(json.dumps({"type": "detection", "result": result}))
    except WebSocketDisconnect:
        print("[Camera] Client disconnected")
    except Exception as e:
        print(f"[Camera] Error: {e}")
