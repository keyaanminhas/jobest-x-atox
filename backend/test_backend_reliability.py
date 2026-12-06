import asyncio
import unittest
from io import BytesIO
from unittest.mock import AsyncMock, patch

import fitz
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from starlette.datastructures import UploadFile

from app.api import ai_routes, org_routes
from app.db import Base
from app.models import AgentChatSession, Candidate, CandidateAnalysisRun, CandidateTriage, JobPosting, User
from app.schemas.agent_chat import AgentChatMessageRequest
from app.services.triage_service import score_candidate_triage


class BackendReliabilityTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with self.engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)

    async def asyncTearDown(self):
        await self.engine.dispose()

    async def test_queued_triage_is_only_processed_once(self):
        async with self.sessions.begin() as db:
            user = User(email="triage@example.com", password_hash="test")
            db.add(user)
            await db.flush()
            posting = JobPosting(user_id=user.id, title="Python role", job_description="", hiring_context="")
            db.add(posting)
            await db.flush()
            candidate = Candidate(job_posting_id=posting.id, uploaded_by_user_id=user.id,
                                  display_name="Sample", resume_file_path="", resume_sha256="",
                                  resume_text="Python")
            db.add(candidate)
            await db.flush()
            db.add(CandidateTriage(candidate_id=candidate.id, triage_status="queued"))
        scorer = AsyncMock(return_value={"triage_status": "completed", "triage_score": 60})
        with patch.object(org_routes, "SessionLocal", self.sessions), patch.object(org_routes, "score_candidate_triage", scorer):
            self.assertTrue(await org_routes._drain_public_triage_job())
            self.assertFalse(await org_routes._drain_public_triage_job())
            scorer.assert_awaited_once()
        async with self.sessions() as db:
            self.assertEqual((await db.get(CandidateTriage, candidate.id)).triage_score, 60)

    async def test_public_application_acknowledges_before_scoring(self):
        async with self.sessions() as db:
            user = User(email="owner@example.com", password_hash="test")
            db.add(user)
            await db.flush()
            posting = JobPosting(user_id=user.id, title="Python role", job_description="", hiring_context="")
            db.add(posting)
            await db.commit()
            with fitz.open() as pdf:
                pdf.new_page().insert_text((60, 60), "Synthetic applicant with Python experience.")
                upload = UploadFile(BytesIO(pdf.tobytes()), filename="sample.pdf")
            with (
                patch.object(org_routes, "store_resume", new=AsyncMock(return_value="private.pdf")),
                patch.object(org_routes, "score_candidate_triage", new=AsyncMock()) as scorer,
            ):
                response = await org_routes.apply_to_public_job(
                    posting.public_application_token, "Test", "Applicant", "5550101",
                    "sample@example.com", None, upload, db,
                )
                scorer.assert_not_awaited()
            await upload.close()
            self.assertEqual(response.status_code, 200)
            from sqlalchemy import select
            candidate = await db.scalar(select(Candidate).where(Candidate.job_posting_id == posting.id))
            self.assertEqual((await db.get(CandidateTriage, candidate.id)).triage_status, "queued")

    async def test_triage_timeout_preserves_keyword_score(self):
        client = AsyncMock()
        client.router.llm_mode = "live"
        client.call_agent.side_effect = asyncio.TimeoutError
        result = await score_candidate_triage(
            llm_client=client, candidate_name="Sample", resume_text="Python",
            title="Python role", job_description="Python",
            must_have_skills=["Python"], nice_to_have_skills=[],
        )
        self.assertEqual(result["triage_status"], "fallback_code_only")
        self.assertAlmostEqual(result["triage_score"], result["keyword_match_score"] * 0.8, places=2)

    async def test_slow_planner_keeps_completed_read_and_reply(self):
        async def plan(*args, **kwargs):
            if kwargs["tool_results"]:
                await asyncio.sleep(1)
            return {"tool_name": "list_job_postings", "arguments": {}, "planner": "test"}

        async with self.sessions() as db:
            user = User(email="test@example.com", password_hash="test")
            db.add(user)
            await db.flush()
            chat = AgentChatSession(user_id=user.id)
            db.add(chat)
            await db.commit()
            with (
                patch.object(ai_routes, "COPILOT_PLANNER_STEP_SECONDS", 0.03),
                patch.object(ai_routes.runtime, "plan", side_effect=plan),
                patch.object(ai_routes.runtime, "execute", new=AsyncMock(
                    return_value={"postings": [{"title": "Test Role", "id": "example"}]},
                )),
            ):
                reply = await ai_routes.send_message(
                    chat.id, AgentChatMessageRequest(content="List my job postings"), db, user,
                )
            self.assertIn("Test Role", reply.assistant_message.content)
            self.assertEqual(len(reply.session.traces), 1)
            self.assertEqual(reply.session.traces[0].status, "completed")

    async def test_worker_failure_persists_and_does_not_overwrite_completed_run(self):
        async with self.sessions.begin() as db:
            user = User(email="worker@example.com", password_hash="test")
            db.add(user)
            await db.flush()
            posting = JobPosting(user_id=user.id, title="Test", job_description="", hiring_context="")
            db.add(posting)
            await db.flush()
            candidate = Candidate(job_posting_id=posting.id, uploaded_by_user_id=user.id,
                                  display_name="Sample", resume_file_path="", resume_sha256="",
                                  resume_text="", analysis_status="processing")
            db.add(candidate)
            await db.flush()
            run = CandidateAnalysisRun(candidate_id=candidate.id, status="processing")
            completed = CandidateAnalysisRun(candidate_id=candidate.id, status="completed")
            db.add_all([run, completed])
            await db.flush()

        with patch.object(org_routes, "SessionLocal", self.sessions):
            await org_routes._record_hosted_analysis_failure(run.id, candidate.id, "Budget exceeded")
            await org_routes._record_hosted_analysis_failure(completed.id, candidate.id, "Should not change")
        async with self.sessions() as db:
            saved = await db.get(CandidateAnalysisRun, run.id)
            self.assertEqual(saved.status, "error")
            self.assertEqual(saved.report_summary, "Budget exceeded")
            self.assertIsNotNone(saved.completed_at)
            self.assertEqual((await db.get(Candidate, candidate.id)).analysis_status, "error")
            self.assertEqual((await db.get(CandidateAnalysisRun, completed.id)).status, "completed")

    async def test_slow_finalizer_falls_back_without_second_model_call(self):
        async def slow_finalizer(**kwargs):
            await asyncio.sleep(1)

        async with self.sessions() as db:
            user = User(email="finalizer@example.com", password_hash="test")
            db.add(user)
            await db.flush()
            chat = AgentChatSession(user_id=user.id)
            db.add(chat)
            await db.commit()
            plan = [
                {"tool_name": "list_job_postings", "arguments": {}, "planner": "test"},
                {"tool_name": None, "planner": "test"},
            ]
            with (
                patch.object(ai_routes, "COPILOT_FINALIZER_SECONDS", 0.03),
                patch.object(ai_routes.runtime, "plan", side_effect=plan),
                patch.object(ai_routes.runtime, "execute", new=AsyncMock(
                    return_value={"postings": [{"title": "Test Role", "id": "example"}]},
                )),
                patch.object(ai_routes.runtime, "answer_from_tool_results", side_effect=slow_finalizer) as finalizer,
            ):
                reply = await ai_routes.send_message(
                    chat.id, AgentChatMessageRequest(content="List my job postings"), db, user,
                )
                finalizer.assert_awaited_once()
            self.assertIn("Test Role", reply.assistant_message.content)
