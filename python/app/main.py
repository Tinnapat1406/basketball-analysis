"""FastAPI backend — the real analysis service behind the Next.js frontend.

Run it (from python/):

    .venv/bin/uvicorn app.main:app --reload --port 8000

The Next.js route /api/analyze proxies here when BACKEND_URL is set, so the
frontend consumes exactly one contract whether the analysis is mocked or real.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="basketball-analysis", version="0.1.0")

# The dev frontend calls from localhost:3000; the proxy route calls server-side.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {"ok": True, "service": "basketball-analysis", "version": "0.1.0"}
