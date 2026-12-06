"""Copy Jobest records into an empty Postgres schema without changing the source."""

import argparse
import asyncio
import hashlib
import json
import os
import sqlite3
from datetime import datetime
from pathlib import Path

from sqlalchemy import Boolean, DateTime, JSON, func, select, text


def convert(column, value):
    if value is None:
        return None
    if isinstance(column.type, JSON):
        return json.loads(value)
    if isinstance(column.type, DateTime):
        return datetime.fromisoformat(value)
    if isinstance(column.type, Boolean):
        return bool(value)
    return value


async def migrate(source_path):
    if not os.environ.get("DATABASE_URL", "").startswith(("postgresql://", "postgresql+asyncpg://", "postgres://")):
        raise SystemExit("Set DATABASE_URL to the Postgres migration connection before running.")
    from app import models  # noqa: F401
    from app.db import Base, engine
    from app.services.resume_storage import DATABASE_PREFIX, resume_object_key, store_resume

    store_in_database = os.environ.get("JOBEST_RESUME_STORAGE") == "postgres"
    if not store_in_database and not all(os.environ.get(key) for key in ("SUPABASE_URL", "SUPABASE_STORAGE_KEY")):
        raise SystemExit("Configure private PDF storage before migrating.")

    try:
        with sqlite3.connect(source_path.resolve().as_uri() + "?mode=ro", uri=True) as source:
            source.row_factory = sqlite3.Row
            source.execute("BEGIN")
            existing = {row[0] for row in source.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if not {"users", "job_postings", "candidates"}.issubset(existing):
                raise SystemExit("The source is missing required Jobest tables.")
            for row in source.execute("SELECT id, resume_file_path, resume_sha256 FROM candidates"):
                path = Path(row["resume_file_path"])
                if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != row["resume_sha256"]:
                    raise SystemExit(f"Missing PDF or checksum mismatch for candidate {row['id']}.")
            async with engine.begin() as target:
                await target.run_sync(Base.metadata.create_all)
                for table in Base.metadata.sorted_tables:
                    if await target.scalar(select(func.count()).select_from(table)):
                        raise SystemExit(f"Destination table {table.name} already contains data.")
                    qualified = engine.dialect.identifier_preparer.format_table(table)
                    await target.execute(text(f"ALTER TABLE {qualified} ENABLE ROW LEVEL SECURITY"))
                    await target.execute(text(f"REVOKE ALL ON TABLE {qualified} FROM anon, authenticated"))
                await target.execute(text("CREATE TABLE IF NOT EXISTS jobest_orphan_stage_archive (id text PRIMARY KEY, source_row jsonb NOT NULL)"))
                await target.execute(text("ALTER TABLE jobest_orphan_stage_archive ENABLE ROW LEVEL SECURITY"))
                await target.execute(text("REVOKE ALL ON TABLE jobest_orphan_stage_archive FROM anon, authenticated"))
                if await target.scalar(text("SELECT count(*) FROM jobest_orphan_stage_archive")):
                    raise SystemExit("Destination orphan archive already contains data.")
                orphans = list(source.execute(
                    "SELECT s.* FROM candidate_stage_outputs s LEFT JOIN candidate_analysis_runs r "
                    "ON s.analysis_run_id = r.id WHERE r.id IS NULL"
                )) if "candidate_stage_outputs" in existing else []
                for row in orphans:
                    await target.execute(
                        text("INSERT INTO jobest_orphan_stage_archive (id, source_row) VALUES (:id, CAST(:payload AS jsonb))"),
                        {"id": row["id"], "payload": json.dumps(dict(row))},
                    )
                orphan_ids = {row["id"] for row in orphans}
                counts = {}
                for table in Base.metadata.sorted_tables:
                    if table.name not in existing:
                        continue
                    rows = source.execute(f'SELECT * FROM "{table.name}"')
                    counts[table.name] = 0
                    while batch := rows.fetchmany(200):
                        values = [
                            {column.name: convert(column, row[column.name]) for column in table.columns if column.name in row.keys()}
                            for row in batch
                            if table.name != "candidate_stage_outputs" or row["id"] not in orphan_ids
                        ]
                        if not values:
                            continue
                        if table.name == "candidates":
                            for value in values:
                                content = Path(value["resume_file_path"]).read_bytes()
                                if store_in_database:
                                    key = resume_object_key(value["uploaded_by_user_id"], value["id"])
                                    await target.execute(models.ResumeDocument.__table__.insert(), {"object_key": key, "content": content})
                                    value["resume_file_path"] = DATABASE_PREFIX + key
                                else:
                                    value["resume_file_path"] = await store_resume(
                                        value["uploaded_by_user_id"], value["job_posting_id"], value["id"], content
                                    )
                        await target.execute(table.insert(), values)
                        counts[table.name] += len(values)
                    if await target.scalar(select(func.count()).select_from(table)) != counts[table.name]:
                        raise RuntimeError(f"Row count mismatch for {table.name}")
            for name, count in counts.items():
                print(f"{name}: {count}")
            print(f"orphan stage outputs archived: {len(orphans)}")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Existing Jobest SQLite database")
    asyncio.run(migrate(parser.parse_args().source))
