import os
from datetime import datetime, timedelta, timezone
from bson import ObjectId
from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import bcrypt as _bcrypt
from pydantic import BaseModel, EmailStr
from jose import JWTError, jwt
from db import get_db

router = APIRouter()
bearer = HTTPBearer()

_SUPER_ADMINS = {e.strip().lower() for e in os.getenv("SUPER_ADMIN_EMAILS", "").split(",") if e.strip()}

def resolve_role(email: str, existing_role: str | None) -> str:
    if email.lower() in _SUPER_ADMINS:
        return "super_admin"
    return existing_role or "user"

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
def make_token(user_id: str, email: str, name: str = "", role: str = "user") -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=EXP_MIN)
    return jwt.encode({"sub": user_id, "email": email, "name": name, "role": role, "exp": exp}, SECRET, algorithm=ALGORITHM)


async def current_user(creds: HTTPAuthorizationCredentials = Depends(bearer)):
    try:
        payload = jwt.decode(creds.credentials, SECRET, algorithms=[ALGORITHM])
        return payload
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


async def require_admin(payload: dict = Depends(current_user)):
    if payload.get("role") != "super_admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return payload


# ── Register ───────────────────────────────────────────────────────────────────
@router.post("/register")
async def register(body: RegisterBody):
    db = get_db()
    if await db.users.find_one({"email": body.email}):
        raise HTTPException(status_code=409, detail="Email already registered")

    role = resolve_role(body.email, None)
    result = await db.users.insert_one({
        "email":       body.email,
        "password":    hash_pw(body.password),
        "first_name":  body.first_name,
        "last_name":   body.last_name,
        "phone":       body.phone,
        "gender":      body.gender,
        "description": body.description,
        "why_join":    body.why_join,
        "role":        role,
        "created_at":  datetime.now(timezone.utc),
    })
    user_id = str(result.inserted_id)
    await db.sessions.insert_one({
        "user_id": user_id, "email": body.email,
        "login_at": datetime.now(timezone.utc), "logout_at": None,
    })
    token = make_token(user_id, body.email, body.first_name, role)
    return {"access_token": token, "token_type": "bearer"}


# ── Login ──────────────────────────────────────────────────────────────────────
@router.post("/login")
async def login(body: LoginBody):
    db   = get_db()
    user = await db.users.find_one({"email": body.email})
    if not user or not verify_pw(body.password, user["password"]):
        raise HTTPException(status_code=401, detail="Wrong email or password")

    role = resolve_role(body.email, user.get("role"))
    if role != user.get("role"):
        await db.users.update_one({"_id": user["_id"]}, {"$set": {"role": role}})

    user_id = str(user["_id"])
    await db.sessions.insert_one({
        "user_id": user_id, "email": body.email,
        "login_at": datetime.now(timezone.utc), "logout_at": None,
    })
    token = make_token(user_id, body.email, user.get("first_name", ""), role)
    return {"access_token": token, "token_type": "bearer"}


# ── Logout (closes the open session for KPI/session-duration tracking) ─────────
@router.post("/logout")
async def logout(payload: dict = Depends(current_user)):
    db   = get_db()
    sess = await db.sessions.find_one({"user_id": payload["sub"], "logout_at": None}, sort=[("login_at", -1)])
    if sess:
        await db.sessions.update_one({"_id": sess["_id"]}, {"$set": {"logout_at": datetime.now(timezone.utc)}})
    return {"ok": True}


# ── Me (verify token) ──────────────────────────────────────────────────────────
@router.get("/me")
async def me(payload: dict = Depends(current_user)):
    db   = get_db()
    user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
    role = resolve_role(payload["email"], user.get("role") if user else None)
    return {
        "user_id":    payload["sub"],
        "email":      payload["email"],
        "first_name": user.get("first_name", "") if user else "",
        "last_name":  user.get("last_name", "")  if user else "",
        "role":       role,
    }
