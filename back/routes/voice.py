import os
from fastapi import APIRouter
from pydantic import BaseModel
from groq import AsyncGroq

router      = APIRouter()
groq_client = AsyncGroq(api_key=os.getenv("GROQ_API_KEY"))


class VoiceRequest(BaseModel):
    text: str


@router.post("/process")
async def process_voice(body: VoiceRequest):
    tokens = body.text.strip().split()
    signs  = [{"word": t, "arabic": t, "video_url": None} for t in tokens]
    return {"signs": signs, "transcript": body.text}
