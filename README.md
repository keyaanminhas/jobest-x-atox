# Jobest x Atox

Jobest is a recruiting workspace for job postings, resume triage, candidate analysis, and evidence-backed reports. It includes a recruiting Copilot, public PDF application links, and an isolated synthetic judge demo.

## Project layout

- `frontend/`: Next.js workspace and applicant pages.
- `backend/`: FastAPI, agent orchestration, database models, and regression tests.

See [deployment notes](frontend/VERCEL.md) for Vercel and Postgres setup. Use the included example environment files as templates and provide your own secrets. Applicant PDFs, databases, backups, and deployment credentials are not included.

The live judge demo is available at [jobest.conceptsquad.my/demo](https://jobest.conceptsquad.my/demo).
