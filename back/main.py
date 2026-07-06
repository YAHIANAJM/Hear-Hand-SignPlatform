import os
from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from routes.camera  import router as camera_router
from routes.letters import router as letters_router
from routes.voice   import router as voice_router
from routes.chat    import router as chat_router
from routes.auth    import router as auth_router
from routes.admin   import router as admin_router

app = FastAPI(title="Hear Me API")

_ORIGINS = [
    "http://localhost:5173",
    "http://localhost:3000",
    "https://hear-hand-sign-platform.vercel.app",
    *([o] if (o := os.getenv("FRONTEND_URL", "")) else []),
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(camera_router)
app.include_router(letters_router, prefix="/api/letters")
app.include_router(voice_router,   prefix="/api/voice")
app.include_router(chat_router,    prefix="/api/chat")
app.include_router(auth_router,    prefix="/api/auth")
app.include_router(admin_router,   prefix="/api/admin")

@app.get("/health")
async def health():
    return {"status": "ok"}

if __name__ == "__main__":
    port = int(os.getenv("PORT", 3001))
    print(f"Hear Me backend -> http://localhost:{port}")
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
