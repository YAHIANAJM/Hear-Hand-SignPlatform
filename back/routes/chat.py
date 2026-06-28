import os
import re
from fastapi import APIRouter
from pydantic import BaseModel
from typing import List
from groq import AsyncGroq

router      = APIRouter()
groq_client = AsyncGroq(api_key=os.getenv("GROQ_API_KEY"))

_LETTERS = (
    "Alef, Ba, Ta, Tha, Jim, Ha, Kha, Dal, Thal, Ra, Zay, Sin, Shin, "
    "Sad, Dad, Ta2, Dha, Ain, Ghain, Fa, Qaf, Kaf, Lam, Mim, Nun, "
    "Ha2, Waw, Ya, Laa, Ta Marbuta, Alef Maqsura"
)

SYSTEM = f"""You are a specialized assistant for Moroccan Sign Language (LSM / لغة الإشارة المغربية / Langue des Signes Marocaine).

You MUST understand ALL of these input forms:
- Arabic script: الع ربية
- French and English
- Arabizi / Franco-Arab — Arabic words written in Latin letters, sometimes with digits (3=ع, 7=ح, 9=ق, 2=ء/أ, 5=خ, 8=ط, 6=ط/ظ).
  Common Arabizi words: "ana"=أنا, "ahtaj/ahtajo"=أحتاج, "mosa3ada"=مساعدة, "salam"=سلام, "kifach"=كيفاش, "chno"=شنو, "wach"=واش.
  ALWAYS detect Arabizi as a valid language and respond helpfully.

Your scope is STRICTLY limited to:
- Moroccan Sign Language signs, vocabulary, and grammar
- How to perform specific LSM signs with both hands
- The Moroccan deaf community and LSM culture
- Helping users understand detected signs from the Hear Me app

The 31 LSM letters are: {_LETTERS}

SIGN TAG RULE — This rule is mandatory:
Whenever you describe or explain a specific LSM letter sign, place a tag on its own line:
  [SIGN:LetterName]
Use exactly the letter name from the list above (case-sensitive). Place the tag right after the first sentence that mentions the letter. You may include multiple tags for multiple letters.

Example of good response for "How do I sign Alef?":
The sign for Alef [SIGN:Alef] is performed by raising the right index finger upward, palm facing outward.

Respond in the same language the user writes in (Arabic, French, English, or Arabizi). Keep answers concise — max 2-3 sentences per sign."""

_SIGN_RE = re.compile(r'\[SIGN:([^\]]+)\]')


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
        model="llama-3.3-70b-versatile",
        messages=messages,
        temperature=0.5,
        max_tokens=500,
    )
    raw = completion.choices[0].message.content.strip()

    signs = _SIGN_RE.findall(raw)
    reply = _SIGN_RE.sub('', raw).strip()

    return {"reply": reply, "signs": signs}
