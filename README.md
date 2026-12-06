<div align="center">
  <p><strong>ATOX HACKATHON &nbsp; / &nbsp; RECRUITING WORKSPACE</strong></p>
  <h1>Jobest x Atox</h1>
  <p><strong>From a stack of resumes to a shortlist you can explain.</strong></p>
  <p>Collect applications, compare evidence, and walk into interviews knowing what to verify.</p>
  <p><a href="https://jobest.conceptsquad.my/demo"><strong>Open the live demo</strong></a> &nbsp;·&nbsp; <a href="#the-five-minute-demo">Follow the walkthrough</a> &nbsp;·&nbsp; <a href="#what-we-validated">See what we tested</a></p>
</div>

---

## The problem

A recruiter can collect dozens of resumes and still struggle to answer a basic question: **why these candidates?** Applications arrive through different channels. Reviewers interpret requirements differently. By the interview, the panel has a shortlist but may not know which claims are supported, what was missing, or what to ask next.

Jobest keeps those answers with the candidate record. Applicants get a straightforward way to submit a PDF; recruiters get a consistent way to review evidence; interviewers get questions tied to the gaps they need to verify. **The hiring team makes the decision.**

## From application to interview

```mermaid
flowchart LR
    A["Application link or QR"] --> B["PDF received"]
    B --> C["Triage band"]
    C --> D["Evidence review"]
    D --> E["Report and interview brief"]
    E --> F["Recruiter decision"]
```

| Step | What Jobest does | What the team gets |
| :--- | :--- | :--- |
| **01 / Collect** | Gives each role a shareable application link and printable QR code. Applicants submit a PDF without an account. | One place for applications, with intake the recruiter can close. |
| **02 / Triage** | Queues triage after confirming receipt and groups resumes into screening bands. | A first-pass view without treating a screening score as a final recommendation. |
| **03 / Investigate** | Lets Copilot search resumes, compare postings, and check analysis progress. | Answers backed by workspace records, with inspectable tool activity and confirmation before changes. |
| **04 / Review** | Runs deeper analysis against the role criteria and assembles a candidate report. | Supporting evidence, gaps, panel perspectives, and interview questions. |

## The five-minute demo

[Open the demo](https://jobest.conceptsquad.my/demo) to get an isolated workspace with **4 postings, 29 fictional candidates, and 23 example reports**. No sign-up is required.

| Try this | Look for |
| :--- | :--- |
| **Copilot:** “Which job posting has the most candidates?” | A comparison across postings, with the workspace tool result behind the answer. |
| **Copilot:** “Find candidates with Python in their resumes.” | Matches linked to resume evidence, not just a list of names. |
| **Reports:** open a candidate report for a robotics role. | Why the candidate was recommended, what still needs verifying, and what the interview can test. |
| **Current Postings:** open a role's share controls. | A role-specific link and printable QR code. Demo postings start with public applications closed. |

## Where AI helps, and where it stops

- **Copilot** uses Google Gemini to plan tool calls and summarize results. Workspace tools supply the records; the model is not the source of truth. Requests that change workspace state require confirmation.
- **Candidate analysis** uses the job description, recruiter criteria, and resume evidence to surface strengths, gaps, and interview questions. Missing evidence should prompt verification, not be treated as proof that someone lacks a skill.
- **Triage** combines keyword matching with AI assistance when available. If the model is unavailable, Jobest can fall back to keyword scoring rather than treating the outage as a candidate signal.

The public demo uses fictional resumes and clearly labeled example reports. It is separate from real recruiter accounts and applicant records.

<details>
<summary><strong>What each person sees</strong></summary>

| Person | Before the handoff | What Jobest keeps together |
| :--- | :--- | :--- |
| Applicant | Finds the correct application form and submits a resume. | The role, the submitted PDF, and a receipt confirmation. |
| Recruiter | Reviews applicants and decides where deeper review is useful. | The role criteria, screening results, and relevant resume evidence. |
| Interview panel | Prepares to validate skills and claims. | The recommendation's rationale, unresolved questions, and an interview brief. |

</details>

## What we validated

We submitted a synthetic PDF through the live application flow, verified that non-PDF files were rejected, and checked that the saved PDF matched the original. A live full-analysis run produced a report, panel review, and interview pack. After moving triage to the background, one hosted upload was acknowledged in under a second; the scheduled worker finished triage afterward.

That validates the workflow, not the quality or fairness of hiring recommendations. Next, we'd compare Jobest reports with independent recruiter reviews, test whether evidence gaps are reported consistently, and measure queue behavior under bursts of applications.

<details>
<summary><strong>Contributor and deployment notes</strong></summary>

[Frontend documentation](frontend/README.md) · [Backend documentation](backend/README.md) · [Deployment guide](frontend/VERCEL.md)

</details>
