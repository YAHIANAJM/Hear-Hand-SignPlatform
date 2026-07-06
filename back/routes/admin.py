from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from db import get_db
from routes.auth import require_admin

router = APIRouter()


@router.get("/analytics/summary")
async def summary(payload: dict = Depends(require_admin)):
    db  = get_db()
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    total_users    = await db.users.count_documents({})
    new_users_7d   = await db.users.count_documents({"created_at": {"$gte": now - timedelta(days=7)}})
    total_sessions = await db.sessions.count_documents({})
    active_sessions = await db.sessions.count_documents({"logout_at": None})
    logins_today    = await db.sessions.count_documents({"login_at": {"$gte": today_start}})

    durations = []
    async for s in db.sessions.find({"logout_at": {"$ne": None}}):
        durations.append((s["logout_at"] - s["login_at"]).total_seconds())
    avg_session_seconds = round(sum(durations) / len(durations)) if durations else 0

    return {
        "total_users":         total_users,
        "new_users_7d":        new_users_7d,
        "total_sessions":      total_sessions,
        "active_sessions":     active_sessions,
        "logins_today":        logins_today,
        "avg_session_seconds": avg_session_seconds,
    }


@router.get("/analytics/logins-timeseries")
async def logins_timeseries(days: int = 14, payload: dict = Depends(require_admin)):
    db    = get_db()
    now   = datetime.now(timezone.utc)
    start = (now - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)

    pipeline = [
        {"$match": {"login_at": {"$gte": start}}},
        {"$group": {
            "_id":   {"$dateToString": {"format": "%Y-%m-%d", "date": "$login_at"}},
            "count": {"$sum": 1},
        }},
    ]
    rows   = await db.sessions.aggregate(pipeline).to_list(length=None)
    counts = {r["_id"]: r["count"] for r in rows}

    series = []
    for i in range(days):
        d = (start + timedelta(days=i)).strftime("%Y-%m-%d")
        series.append({"date": d, "count": counts.get(d, 0)})

    return {"series": series}
