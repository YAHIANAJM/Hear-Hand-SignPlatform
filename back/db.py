import os
import certifi
from motor.motor_asyncio import AsyncIOMotorClient

_client: AsyncIOMotorClient | None = None

def get_db():
    global _client
    if _client is None:
        uri = os.getenv("MONGO_URI")
        if not uri:
            raise RuntimeError("MONGO_URI not set in .env")
        _client = AsyncIOMotorClient(uri, tlsCAFile=certifi.where())
    return _client["hear_me"]
