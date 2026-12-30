from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from database import init_db
from routes.chat import router as chat_router
from routes.compare import router as compare_router
from routes.memories import router as memories_router
from routes.providers import router as providers_router
from routes.threads import router as threads_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()  # creates the database file and tables if missing
    yield


app = FastAPI(title="ContextBridge API", lifespan=lifespan)

# Allows the React (Vite) frontend to call this server
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000",
        "http://localhost:3000",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(threads_router)
app.include_router(providers_router)
app.include_router(chat_router)
app.include_router(memories_router)
app.include_router(compare_router)


@app.get("/health")
def health():
    return {"status": "ok"}
