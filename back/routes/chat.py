import os
from fastapi import APIRouter
from pydantic import BaseModel
from typing import List
from groq import AsyncGroq

router     = APIRouter()
groq_client = AsyncGroq(api_key=os.getenv("GROQ_API_KEY"))

SYSTEM = """You are a specialized assistant for Moroccan Sign Language (LSM / لغة الإشارة المغربية / Langue des Signes Marocaine).

Your scope is STRICTLY limited to:
- Moroccan Sign Language signs, vocabulary, and grammar
- How to perform specific LSM signs
- The Moroccan deaf community and LSM culture
- Helping users understand detected signs from the Hear Me app

If the user asks about ANYTHING outside this scope, respond:
"أنا متخصص فقط في لغة الإشارة المغربية. / Je suis spécialisé uniquement en LSM."

Answer in the same language the user writes in (Arabic, French, or English). Keep answers concise."""


class Msg(BaseModel):
    role: str
    text: str


class ChatRequest(BaseModel):
    message: str
    history: List[Msg] = []


@router.post("/")
async def chat(body: ChatRequest):
    messages = [{"role": "system", "content": SYSTEM}]
    for m in body.history[-8:]:
        messages.append({"role": m.role, "content": m.text})
    messages.append({"role": "user", "content": body.message})

    completion = await groq_client.chat.completions.create(
        model="llama-3.1-8b-instant",
        messages=messages,
        temperature=0.6,
        max_tokens=400,
    )
    reply = completion.choices[0].message.content.strip()
    return {"reply": reply}
