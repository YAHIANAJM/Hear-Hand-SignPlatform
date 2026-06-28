import os
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import bcrypt as _bcrypt
from pydantic import BaseModel, EmailStr
from jose import JWTError, jwt
from db import get_db

router = APIRouter()
bearer = HTTPBearer()

def hash_pw(password: str) -> str:
    return _bcrypt.hashpw(password.encode(), _bcrypt.gensalt()).decode()

def verify_pw(password: str, hashed: str) -> bool:
    return _bcrypt.checkpw(password.encode(), hashed.encode())

SECRET    = os.getenv("JWT_SECRET")
ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
EXP_MIN   = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", 60))

if not SECRET:
    raise RuntimeError("JWT_SECRET not set in .env")


# ── Schemas ────────────────────────────────────────────────────────────────────
class LoginBody(BaseModel):
    email: EmailStr
    password: str

class RegisterBody(BaseModel):
    email: EmailStr
    password: str
    first_name: str
    last_name: str
    phone:       str | None = None
    gender:      str | None = None
    description: str | None = None
    why_join:    str | None = None


# ── Helpers ────────────────────────────────────────────────────────────────────
def make_token(user_id: str, email: str, name: str = "") -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=EXP_MIN)
    return jwt.encode({"sub": user_id, "email": email, "name": name, "exp": exp}, SECRET, algorithm=ALGORITHM)


async def current_user(creds: HTTPAuthorizationCredentials = Depends(bearer)):
    try:
        payload = jwt.decode(creds.credentials, SECRET, algorithms=[ALGORITHM])
        return payload
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


# ── Register ───────────────────────────────────────────────────────────────────
@router.post("/register")
async def register(body: RegisterBody):
    db = get_db()
    if await db.users.find_one({"email": body.email}):
        raise HTTPException(status_code=409, detail="Email already registered")

    result = await db.users.insert_one({
        "email":       body.email,
        "password":    hash_pw(body.password),
        "first_name":  body.first_name,
        "last_name":   body.last_name,
        "phone":       body.phone,
        "gender":      body.gender,
        "description": body.description,
        "why_join":    body.why_join,
        "created_at":  datetime.now(timezone.utc),
    })
    token = make_token(str(result.inserted_id), body.email, body.first_name)
    return {"access_token": token, "token_type": "bearer"}


# ── Login ──────────────────────────────────────────────────────────────────────
@router.post("/login")
async def login(body: LoginBody):
    db   = get_db()
    user = await db.users.find_one({"email": body.email})
    if not user or not verify_pw(body.password, user["password"]):
        raise HTTPException(status_code=401, detail="Wrong email or password")

    token = make_token(str(user["_id"]), body.email, user.get("first_name", ""))
    return {"access_token": token, "token_type": "bearer"}


# ── Me (verify token) ──────────────────────────────────────────────────────────
@router.get("/me")
async def me(payload: dict = Depends(current_user)):
    return {"user_id": payload["sub"], "email": payload["email"]}
