import hashlib
from datetime import datetime
from uuid import uuid4

import fitz
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Candidate, CandidateAnalysisRun, CandidateFinalOutput, CandidateStageOutput,
    CandidateTriage, JobPosting, JobPostingSkill, ResumeDocument, User,
)
from app.services.resume_storage import DATABASE_PREFIX, resume_object_key


ROLES = (
    ("Senior SaaS Engineer", 9, 4, ("Python", "FastAPI", "PostgreSQL"),
     "Build Python APIs and reliable PostgreSQL data workflows."),
    ("Junior Robotics Software Engineer", 7, 6, ("Python", "ROS 2", "Linux"),
     "Build and test ROS 2 software for mobile robots."),
    ("Cyber Security Professional", 1, 1, ("Security monitoring", "Incident response", "Linux"),
     "Monitor security events and improve defensive incident response."),
    ("Robotics and Mechatronics Engineer", 12, 12, ("Control systems", "CAD", "Sensor integration"),
     "Prototype electromechanical systems and validate sensors and controls."),
)
SAMPLE_NAMES = (
    "Keyaan (Synthetic Demo)", "Jordan Vale", "Amira Sol", "Sam Arden",
    "Leena Holt", "Ravi Finch", "Morgan Lee", "Nora Wren",
    "Tara Bell", "Dev Lin", "Alex Park", "Riley Moss",
)
DEMO_PREFIX = "judge-demo-"


def _resume_pdf(name: str, evidence: str) -> bytes:
    with fitz.open() as pdf:
        pdf.set_metadata({"title": f"{name} - Jobest demo resume"})
        pdf.new_page().insert_text((55, 75), f"{name}\nSynthetic resume for the Jobest judge demo.\n\n{evidence}", fontsize=11)
        return pdf.tobytes()


async def seed_judge_demo(db: AsyncSession, user: User) -> None:
    for role_index, (title, count, completed, skills, description) in enumerate(ROLES):
        posting = JobPosting(
            id=str(uuid4()), owner=user, title=title, job_description=description,
            hiring_context="Synthetic demonstration posting. Review evidence of role-specific skills.",
            company_priority="Evidence quality and reliable delivery.", public_applications_enabled=False,
            skills=[JobPostingSkill(skill_name=skill, skill_type="must_have") for skill in skills],
        )
        db.add(posting)
        for i in range(count):
            name = SAMPLE_NAMES[(i + role_index * 3) % len(SAMPLE_NAMES)]
            matched = skills[:3 - i % 3]
            evidence = f"Project: {', '.join(matched)}.\nDocumented test results and paired with a teammate on a release."
            content = _resume_pdf(name, evidence)
            done = i < completed
            candidate_id = str(uuid4())
            key = resume_object_key(user.id, candidate_id)
            candidate = Candidate(
                id=candidate_id,
                job_posting=posting, uploaded_by_user_id=user.id, display_name=name,
                resume_file_path=DATABASE_PREFIX + key, resume_sha256=hashlib.sha256(content).hexdigest(),
                resume_text=evidence, analysis_status="completed" if done else "not_started",
            )
            db.add(candidate)
            db.add(ResumeDocument(object_key=key, content=content))
            triage = round((len(matched) / len(skills)) * 80 - (i % 4) * 2)
            db.add(CandidateTriage(
                candidate=candidate, triage_score=triage,
                keyword_match_score=len(matched) / len(skills) * 100,
                triage_summary="Synthetic seed score based on skills listed in the example resume.",
            ))
            if done:
                _add_sample_report(db, candidate, user.id, skills, matched, triage)


def _add_sample_report(db, candidate, user_id, skills, matched, triage) -> None:
    score = min(94, triage + 14)
    label = "Shortlist" if score >= 75 else "Maybe" if score >= 50 else "Do Not Shortlist"
    missing = [skill for skill in skills if skill not in matched]
    summary = f"Synthetic example report. Resume evidence covers {', '.join(matched)}."
    now = datetime.utcnow()
    run = CandidateAnalysisRun(
        id=str(uuid4()), candidate=candidate, requested_by_user_id=user_id, status="completed",
        started_at=now, completed_at=now, progress_percent=100, final_score=score,
        recommendation=label, report_summary=summary,
    )
    db.add(run)
    db.add_all([
        CandidateFinalOutput(
            candidate=candidate, analysis_run=run,
            score_json={"final_score": score, "recommendation": label, "score_explanation": summary},
            report_json={"summary": summary, "risks_to_verify": [f"Verify experience with {skill}." for skill in missing]},
            panel_review_json={
                "technical_lead_view": f"Review the candidate's example of {matched[0]}.",
                "hr_recruiter_view": "Ask for a concrete example of collaboration on a release.",
                "hiring_manager_view": "Validate delivery scope and independent contribution.",
                "risk_auditor_view": "The synthetic resume includes no external verification.",
                "final_panel_recommendation": label,
            },
            interview_pack_json={
                "technical_questions": [f"How did you test your work with {matched[0]}?"],
                "behavioral_questions": ["What changed after teammate feedback?"],
                "risk_validation_questions": ["What did you own independently on the release?"],
            },
        ),
        CandidateStageOutput(
            analysis_run=run, stage_name="Candidate Evidence Agent", status="completed",
            summary=summary, raw_output_json={"synthetic": True, "matched_skills": list(matched)},
        ),
    ])
