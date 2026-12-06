import os
from pathlib import Path
from urllib.parse import quote

import httpx


UPLOADS_DIR = Path(__file__).resolve().parents[1] / "storage" / "uploads"
REMOTE_PREFIX = "supabase:"
DATABASE_PREFIX = "postgres:"


def resume_object_key(user_id: str, candidate_id: str) -> str:
    return f"{user_id}/{candidate_id}.pdf"


async def _storage_request(method: str, key: str, content: bytes | None = None) -> httpx.Response:
    origin = os.environ["SUPABASE_URL"].rstrip("/")
    secret = os.environ["SUPABASE_STORAGE_KEY"]
    bucket = quote(os.getenv("SUPABASE_RESUME_BUCKET", "jobest-resumes"), safe="")
    namespace = "object/authenticated" if method == "GET" else "object"
    url = f"{origin}/storage/v1/{namespace}/{bucket}/{quote(key, safe='/')}"
    headers = {"apikey": secret}
    if not secret.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {secret}"
    if content is not None:
        headers.update({"Content-Type": "application/pdf", "x-upsert": "true"})
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.request(method, url, headers=headers, content=content)
    return response


async def store_resume(user_id: str, posting_id: str, candidate_id: str, content: bytes) -> str:
    if os.getenv("SUPABASE_URL"):
        key = resume_object_key(user_id, candidate_id)
        response = await _storage_request("POST", key, content)
        response.raise_for_status()
        return REMOTE_PREFIX + key
    if os.getenv("JOBEST_RESUME_STORAGE") == "postgres":
        from sqlalchemy.dialects.postgresql import insert

        from app.db import SessionLocal
        from app.models import ResumeDocument

        key = resume_object_key(user_id, candidate_id)
        async with SessionLocal.begin() as db:
            statement = insert(ResumeDocument).values(object_key=key, content=content)
            await db.execute(statement.on_conflict_do_update(
                index_elements=[ResumeDocument.object_key], set_={"content": statement.excluded.content}
            ))
        return DATABASE_PREFIX + key
    if os.getenv("VERCEL") == "1":
        raise RuntimeError("Private resume storage must be configured on Vercel.")
    directory = UPLOADS_DIR / user_id / posting_id
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"{candidate_id}.pdf"
    path.write_bytes(content)
    return str(path)


async def read_resume(reference: str) -> bytes:
    if reference.startswith(DATABASE_PREFIX):
        from app.db import SessionLocal
        from app.models import ResumeDocument

        async with SessionLocal() as db:
            document = await db.get(ResumeDocument, reference[len(DATABASE_PREFIX):])
            if document is None:
                raise FileNotFoundError("Resume document not found")
            return document.content
    if reference.startswith(REMOTE_PREFIX):
        response = await _storage_request("GET", reference[len(REMOTE_PREFIX):])
        if response.status_code == 404:
            raise FileNotFoundError("Resume object not found")
        response.raise_for_status()
        return response.content
    if not reference or not Path(reference).is_file():
        raise FileNotFoundError("Resume file not found")
    return Path(reference).read_bytes()
