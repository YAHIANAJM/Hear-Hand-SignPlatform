import os, json
from fastapi import APIRouter
from pydantic import BaseModel
from groq import AsyncGroq

router = APIRouter()
groq   = AsyncGroq(api_key=os.getenv("GROQ_API_KEY"))

# Strict LSM-only system prompt for word completion
WORD_SYSTEM = """أنت مساعد متخصص حصريًا في لغة الإشارة المغربية (LSM).
مهمتك الوحيدة: عندما تُعطى تسلسلاً من الحروف العربية التي أشار إليها المستخدم باليد، تنبأ بالكلمة العربية الأكثر احتمالاً.

قواعد صارمة:
- أجب فقط بكلمة عربية موجودة فعلاً في اللغة العربية
- لا تخترع كلمات
- لا تتكلم عن أي موضوع خارج لغة الإشارة المغربية والعربية
- إذا لم تتطابق الحروف مع أي كلمة منطقية، أعد الحروف كما هي
- أجب فقط بـ JSON خام بدون markdown: {"word": "<الكلمة>", "meaning": "<english meaning>"}"""

# Strict LSM-only system prompt for sentence correction
SENTENCE_SYSTEM = """أنت مساعد متخصص حصريًا في لغة الإشارة المغربية (LSM).
مهمتك الوحيدة: عندما تُعطى مجموعة كلمات عربية تم تهجئتها بلغة الإشارة المغربية، صحح الجملة تصحيحاً طفيفاً إذا لزم الأمر.

قواعد صارمة:
- لا تضف كلمات جديدة لم يشر إليها المستخدم
- لا تغير المعنى الأساسي
- فقط أصلح الترتيب النحوي البسيط إذا كان غير منطقي
- لا تتكلم عن أي موضوع خارج ما أُعطي لك
- إذا كانت الجملة منطقية، أعدها كما هي
- أجب فقط بـ JSON خام: {"sentence": "<الجملة المصححة>", "changed": true/false}"""


class LettersRequest(BaseModel):
    letters: str


class SentenceRequest(BaseModel):
    words: list[str]


@router.post("/complete")
async def complete_word(body: LettersRequest):
    if not body.letters or len(body.letters) < 2:
        return {"word": body.letters, "meaning": ""}

    completion = await groq.chat.completions.create(
        model="llama-3.1-8b-instant",
        messages=[
            {"role": "system", "content": WORD_SYSTEM},
            {"role": "user",   "content": f"الحروف المُشار إليها: {body.letters} — ما الكلمة العربية الأكثر احتمالاً؟"},
        ],
        temperature=0.1,
        max_tokens=60,
    )
    try:
        raw = completion.choices[0].message.content.strip()
        # Strip markdown fences if model added them
        raw = raw.strip("`").replace("json", "").strip()
        return json.loads(raw)
    except Exception:
        return {"word": body.letters, "meaning": ""}


@router.post("/fix-sentence")
async def fix_sentence(body: SentenceRequest):
    if not body.words or len(body.words) < 2:
        return {"sentence": " ".join(body.words), "changed": False}

    joined = " ".join(body.words)
    completion = await groq.chat.completions.create(
        model="llama-3.1-8b-instant",
        messages=[
            {"role": "system", "content": SENTENCE_SYSTEM},
            {"role": "user",   "content": f"الكلمات المُشار إليها بالترتيب: {joined}"},
        ],
        temperature=0.1,
        max_tokens=80,
    )
    try:
        raw = completion.choices[0].message.content.strip()
        raw = raw.strip("`").replace("json", "").strip()
        return json.loads(raw)
    except Exception:
        return {"sentence": joined, "changed": False}
