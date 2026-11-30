# CAPABLE — Software Requirements Specification

Nov 30, 2026 · Prepared by

> Reverse-engineered from the CAPABLE product film. CAPABLE is a verified-capability infrastructure that compiles real work into provable skills and connects capable people to the employers who need them.

## 1. Introduction

### 1.1 Purpose

This Software Requirements Specification (SRS) defines the functional and non-functional requirements for **CAPABLE**, a verified-capability infrastructure for hiring, learning, and workforce development. CAPABLE compiles real employer demand into a structured map of capabilities, routes each person along the shortest credible path to close their gaps, and awards each capability only after it is proven on work the person has never seen — verified by code and human judgement, never by an AI's opinion. The verified result travels with the person as a tamper-evident **Signed Receipt** that employers can trust.

This document is reverse-engineered from the CAPABLE product film and is intended to be the baseline for design, implementation, and acceptance testing.

### 1.2 Product Scope

CAPABLE is a closed-loop system of eight cooperating capabilities:

1. **Work Compiler** — converts a role, in the employer's own words, into work tasks, capabilities, and the evidence each one requires.
2. **Shared Capability Graph** — deduplicates capabilities across employers into a shared foundation plus per-employer branches.
3. **Career GPS** — computes each learner's shortest credible path from current skills to a target role, skipping what is already proven.
4. **Revision Reels / Labs** — practice on real work, with spaced re-surfacing of each learner's exact mistakes; offline-first labs for non-software fields.
5. **Unseen Proof** — runs a learner's work in a locked sandbox against hidden checks for deterministic, repeatable verification.
6. **AI Pair** — measures AI fluency: the learner must brief, catch, and correct a confident AI that is sometimes wrong, graded by code.
7. **Signed Receipt** — issues a verifiable record of what the learner actually did, backed by hidden checks and human review.
8. **Market Delta** — when demand shifts, recompiles the role and asks the learner to prove only the delta, not start over.

**In scope:** capability compilation, graph deduplication, path planning, practice and revision, sandboxed verification, AI-fluency assessment, credential issuance, market-change recompilation, and the multi-segment delivery surfaces (web, voice-first, basic-phone/offline).

**Out of scope (this revision):** payroll, full applicant-tracking replacement, and content-authoring tools for third-party course creators.

### 1.3 Intended Audience

Product and engineering teams (requirements baseline and design input); QA and verification engineers (acceptance criteria); employers, enterprises, colleges/ITIs, and partners (capabilities and integration surfaces); and reviewers assessing feasibility and completeness.

### 1.4 Definitions, Acronyms, and Abbreviations

| Term | Meaning |
| --- | --- |
| Capability | A discrete, provable unit of work skill (e.g., *payment idempotency*, *API debugging*) with defined required evidence. |
| Work task | A concrete job activity (e.g., *investigate failed payment transactions*) that decomposes into capabilities. |
| Shared foundation | The capabilities common to multiple roles/employers, found and stored once. |
| Employer branch | The capabilities and evidence specific to one employer's version of a role. |
| Unseen proof | Verification performed on work/inputs the learner has not practised on. |
| Hidden checks | Automated assertions, not revealed to the learner, run against a submission in isolation. |
| Locked sandbox | An isolated execution environment: separate process, no network, no code generation, bounded run time. |
| Signed Receipt | A tamper-evident, verifiable record of a completed, verified capability or task. |
| AI Pair | An assessment where the learner supervises a fluent but fallible AI assistant. |
| Market Delta | The incremental set of new capabilities introduced when market demand changes. |
| ITI | Industrial Training Institute (India). |
| ATS | Applicant Tracking System. |

### 1.5 References

Statistics and claims below are cited as they appear in the source product film:

- Economic Times / India Today — graduate-output reporting, 2025 (\~15 lakh engineering graduates per year).
- ILO–IHD *India Employment Report 2024* (2022 data) — youth unemployment by education (graduates 29.1% vs. 3.4% for those who cannot read or write).
- World Economic Forum, *Future of Jobs Report 2025* — 39% of core skills change by 2030.
- Staffing fee benchmarks 2024 — permanent placement at 15–30% of first-year salary.
- US staffing average: 4.75 hires per seat per year.

### 1.6 Document Overview

Section 2 describes the product context, the problem, the closed-loop architecture, user classes, and constraints. Section 3 states the core design rule that governs who may award a capability. Section 4 specifies the functional requirements module by module. Sections 5 and 6 cover external interfaces and non-functional requirements. Section 7 covers deployment and the business model. Section 8 is an appendix with a glossary, the illustrative scenario, and supporting evidence.

## 2. Overall Description

### 2.1 Product Perspective

Today, hiring and learning run as a chain of separate businesses: a college teaches from a syllabus written years ago, the student turns it into a résumé, screening software turns the résumé into keywords, and an interview guesses the rest. Every handoff is a different company, and every handoff loses signal — none of them ever looks at the work. Education starts with content; hiring starts with the résumé; neither starts with the work.

CAPABLE is a new, self-contained infrastructure that inverts this: it **starts with the work**. Verified capability, tied to real work, becomes the unit of exchange between learning and jobs. Where every other actor *verifies what people claim*, CAPABLE *generates the work and lets the work speak*. No existing system is a prerequisite; CAPABLE interoperates with employers and institutions through its own surfaces and APIs.

### 2.2 Problem Statement

The failure is not a talent shortage but a **signal collapse**: both sides work harder while neither learns anything true. As cited in the source material:

- AI now does the preparation — it solves the puzzle in seconds and writes the résumé; \~8 in 10 candidates use it on coding tests, even where banned.
- Every minute, \~11,000 job applications are sent on LinkedIn; 97 of every 100 never reach an interview.
- Mass fresher hiring in India fell \~80% in three years.
- \~9 in 10 employers believe they have rejected real people because an application looked fake.
- 85% of employers say they hire for skills, yet when Harvard checked real hiring records it changed fewer than 1 hire in 700.
- Young graduates in India were nearly 9× more likely to be unemployed than youth who cannot read or write.
- 39% of core skills will change by 2030, so any static curriculum decays.

**Illustrative mismatch.** Aarav (final-year engineering student) has applied to 214 jobs; Maya leads payments engineering at a fast-growing fintech and has 1,100 applications for a single junior role. On paper a perfect match — they never meet.

### 2.3 System Architecture — the closed loop

CAPABLE is one closed loop: compile the demand → map it to a shared graph → find each person's gap → practise on real work → prove it on work never seen → carry the proof to opportunity → and, when the work changes, update only what changed. The diagram below shows the eight cooperating modules and the single direction of flow.

[embedded content: The CAPABLE closed loop · 8 modules]

The loop runs in one direction; module 8 (Market Delta) feeds demand changes back into module 1 (Work Compiler), so a market shift updates only what changed rather than restarting the learner.

### 2.4 Product Functions (summary)

- Compile employer demand into work tasks, capabilities, and required evidence — including unstated prerequisites.
- Deduplicate capabilities across employers into a shared graph; every new employer sharpens it for all.
- Plan the shortest credible path per learner, skipping already-proven capabilities.
- Deliver practice on real incidents, with spaced revision of each learner's own mistakes.
- Verify submissions deterministically in a locked sandbox against hidden checks.
- Assess AI fluency: brief, catch, and correct a confident but fallible AI.
- Issue a learner-owned, revocable Signed Receipt of what was actually done.
- Recompile roles on market change and require only the delta; mark unvalidated capabilities as *awaiting validation*.

### 2.5 User Classes and Characteristics

| User class | Needs / characteristics |
| --- | --- |
| Learner (e.g., student, career-changer) | Wants the shortest credible route to a job; proves capability once and applies everywhere; owns and controls the receipt. |
| Employer / hiring manager (e.g., Maya) | Describes the role in plain words; wants to see which requirements are proven vs. missing, with evidence — no opaque score. |
| Enterprise | Needs auditable, name-blind verification at scale and AI-Pair seats to upskill existing teams. |
| Small business | Needs "hiring in a box" with no HR function. |
| Frontline worker (trades) | Needs voice-first proof in their own language, on a basic phone, offline-first. |
| College / ITI | Needs curricula synced to live demand and outcome data it can show. |

### 2.6 Operating Environment

CAPABLE runs across web and mobile, a voice-first interface, and an offline-first mode for basic phones. Verification runs server-side in isolated sandboxes (separate process, no network, no code generation, bounded run time). Labs exist for software and for non-software fields (data analysts, solar technicians, electricians).

### 2.7 Design Constraints

- **AI is never the judge** (see Section 3); capabilities are awarded only by code-measurable checks or human review.
- Verification must be **deterministic and repeatable**: same submission, same result, every time.
- Enterprise verification must be **name-blind and auditable**.
- Non-software and low-connectivity surfaces must work **offline-first on a basic phone** and support **voice in the user's own language**.
- The system must never assert a capability it has not validated; unknown capabilities are explicitly **awaiting validation**.

### 2.8 Assumptions and Dependencies

- Employers are willing to describe roles in their own words and join the shared graph.
- AI models are available and cheap enough to compile demand and generate fresh work, but are used only to teach/explain and to generate tasks — never to award capability.
- A library of real or realistic incidents and hidden checks exists per capability.
- Learners have at least intermittent access to a phone; richer surfaces assume a browser.

## 3. Guiding Principle — who may award a capability

The entire design is governed by one rule that separates three roles. It is a hard constraint, not a preference, and every functional requirement in Section 4 must comply with it.

| Role | What it does | What it must never do |
| --- | --- | --- |
| **AI** | Teaches, explains, generates tasks, and assists the learner. | Never the judge. It never awards a capability. |
| **Code** | Verifies what can be measured, via deterministic hidden checks. | The only lane that may award a measurable capability; it must not pass anything the checks do not. |
| **Humans** | Judge what needs judgement — e.g., incident reports, hazardous practicals. | Must not be bypassed where human judgement is required. |

**Governing requirement (GP-1).** No capability shall ever be awarded because an AI judged the answer to look good. A capability is awarded only by (a) passing code-measurable hidden checks, or (b) explicit human review where judgement is required.

**GP-2.** AI may generate curricula, incidents, explanations, and the AI-Pair assistant's responses, but its output is never treated as proof of competence.

**GP-3.** The system must never invent competence. Where no validated check or review exists for a required capability, the system must mark it *awaiting validation* rather than award or deny it (see FR-8.4).

**Rationale.** AI made faking a signal almost free, but it also made compiling demand and generating fresh work cheap. The technology that broke the hiring signal can rebuild it — but only if it is never the judge.

## 4. System Features & Functional Requirements

Each subsection is one module of the closed loop. Requirements are labelled FR-\<module>.\<n> for traceability. A worked scenario (Aarav the learner; Maya, who leads payments engineering at a fintech) illustrates each module.

### 4.1 Work Compiler (Module 1)

**Description.** The employer describes the work in their own words instead of writing a job post. The Work Compiler converts that description into work tasks, capabilities, and the evidence each one requires — turning a job description into a curriculum. *Example: Maya's role compiles into 4 work tasks and 8 capabilities, including a prerequisite she never wrote down (reading logs).*

- **FR-1.1** Accept a free-text or spoken description of the work from an employer; do not require a job title or keyword list.
- **FR-1.2** Decompose the description into discrete work tasks (e.g., *investigate failed payment transactions*).
- **FR-1.3** Map each task to a set of capabilities, and attach to each capability the specific evidence required to prove it.
- **FR-1.4** Infer and add unstated prerequisite capabilities implied by the work (e.g., *reading logs*).
- **FR-1.5** Output a structured, work-tied curriculum that downstream modules consume.

### 4.2 Shared Capability Graph (Module 2)

**Description.** As more employers describe roles with different titles and words, the underlying capabilities overlap. *Example: across three roles, seven capabilities are identical.* CAPABLE finds the shared foundation once and keeps each employer's own branch; every employer who joins sharpens the graph for everyone.

- **FR-2.1** Represent all capabilities in a shared graph spanning employers.
- **FR-2.2** Detect capabilities common to multiple roles and store that shared foundation once.
- **FR-2.3** Maintain a per-employer branch for the capabilities and evidence unique to that employer's role.
- **FR-2.4** Merge each newly described role into the graph so coverage improves for all users.
- **FR-2.5** Ensure one proven capability satisfies that requirement at every employer that needs it (*prove once, apply everywhere*).

### 4.3 Career GPS (Module 3)

**Description.** CAPABLE compares role demand with what the learner has already proven, skips the proven parts, finds the real gap, and lays the shortest credible route from where the learner is to where the work is. *Example: Aarav already programs, so he never repeats "Intro to programming"; his real gap is debugging a live payment system, so his path begins there.*

- **FR-3.1** Compare the target role's required capabilities against the learner's already-proven capabilities.
- **FR-3.2** Exclude already-proven capabilities from the path and mark them *skipped · proven*.
- **FR-3.3** Compute the shortest credible ordered path from the learner's current state to the target role.
- **FR-3.4** Begin the path at the learner's real gap.
- **FR-3.5** Deliver the path as real work (e.g., the incident *duplicate payment webhooks are crediting orders twice*), not as videos.

### 4.4 Revision Reels / Labs (Module 4)

**Description.** The learner practises on real work — reads the logs, runs the tests, ships the fix. When the learner gets something wrong, CAPABLE remembers the exact mistake and resurfaces it, turning the learner's scroll habit into revision. *Example: a mistake returns as a 30-second reel on days 1, 3, 7, and 21 until it sticks.*

- **FR-4.1** Present practice as real work: read logs, run tests, ship a fix.
- **FR-4.2** Capture each specific mistake a learner makes.
- **FR-4.3** Resurface each mistake as a \~30-second revision reel on a spaced schedule (days 1, 3, 7, 21) until mastered.
- **FR-4.4** Provide labs for non-software fields (e.g., data analysts, solar technicians, electricians), built offline-first for a basic phone.

### 4.5 Unseen Proof — locked sandbox (Module 5)

**Description.** The real test draws an incident the learner has never seen; the reference answer never leaves the server. The learner's fix runs in a locked sandbox against hidden checks, producing the same result every time. *Example: the fix runs against six hidden checks — valid refund accepted; over-refund rejected (422); partial refunds add up; capture still credited once; retries stay idempotent; nothing else regressed.*

- **FR-5.1** Generate or draw an incident the learner has not practised on for the verification test.
- **FR-5.2** Keep the reference answer server-side; it must never leave the server.
- **FR-5.3** Execute the submission in a locked sandbox: separate process, no network access, no code generation, and a bounded run time (e.g., 4-second kill).
- **FR-5.4** Evaluate the submission against hidden checks (e.g., six) that are not revealed to the learner.
- **FR-5.5** Guarantee deterministic verification: the same submission yields the same result every time.
- **FR-5.6** Record each check's pass/fail outcome for the receipt (FR-7.1).

### 4.6 AI Pair (Module 6)

**Description.** Because AI is always in the room, CAPABLE tests what still matters when it is: reading an unfamiliar system, fixing it without breaking anything, and explaining it to a human. In AI-Pair mode the learner supervises a confident but fallible assistant and is graded on judgement, not typing. *Example: the assistant offers two patches that both pass every visible test; one silently swallows refunds. The learner must ship the correct one and name the test that proves it.*

- **FR-6.1** Provide an AI-Pair mode in every capability app, for software and the trades.
- **FR-6.2** Grade the learner on judgement (catching and correcting), not on typing or throughput.
- **FR-6.3** Let the learner brief the assistant with logs, code, or a photo, and **forbid** sharing credentials/keys or customer data.
- **FR-6.4** Have the assistant respond fluently and confidently, with at least one incorrect call per trial.
- **FR-6.5** Require the learner to detect the wrong answer, choose the correct action, and name the test or measurement that proves it.
- **FR-6.6** Record the AI-fluency result as code-graded evidence on the signed receipt.

### 4.7 Signed Receipt (Module 7)

**Description.** The output is a signed capability receipt showing what actually happened. The learner owns it and controls it; the employer sees proven vs. missing requirements with evidence, never an opaque score. *"The résumé said Aarav could debug; this shows what happened when he actually had to."*

- **FR-7.1** Issue a signed capability receipt containing: the exact task version, the learner's submission, every check that passed or failed, and the conditions it ran under.
- **FR-7.2** Make the learner the owner of the receipt.
- **FR-7.3** Let the learner choose who can see the receipt and revoke access in one tap.
- **FR-7.4** Make the receipt verifiable and tamper-evident.
- **FR-7.5** Give the employer a view of which requirements are proven, which are missing, and the evidence behind each one — with no aggregate "mystery score".
- **FR-7.6** Because the graph is shared, one receipt satisfies the same requirement at every employer that needs it.

### 4.8 Market Delta (Module 8)

**Description.** When the market changes, most systems send the learner back to the start. CAPABLE recompiles the role and asks the learner to prove only the delta; everything already proven still counts. *Example: a role newly requires Docker and CI/CD; CAPABLE adds only containers, CI/CD, and the Linux they depend on. Where no lab can yet validate a new capability, it is marked* awaiting validation.

- **FR-8.1** Detect or accept changes to a role's required capabilities (a market update).
- **FR-8.2** Recompile the role and compute only the incremental new capabilities (the delta).
- **FR-8.3** Preserve every previously proven capability; do not restart the learner.
- **FR-8.4** Add dependencies implied by the delta (e.g., the Linux that containers depend on).
- **FR-8.5** Where no validated lab or check exists for a new capability, mark it *awaiting validation*; never award or fabricate competence (see GP-3).

## 5. External Interface Requirements

### 5.1 User Interfaces

- **Learner app (web/mobile):** path view (Career GPS), real-work practice, revision reels, AI-Pair mode, and the owned receipt with share/revoke controls.
- **Employer console:** describe-the-work input for the Work Compiler; a shortlist view showing, per requirement, *proven / missing* and the evidence behind each — no aggregate score.
- **Voice-first interface:** for frontline workers, operable by voice in the user's own language.
- **Basic-phone / offline-first interface:** labs and verification usable on a basic phone with intermittent connectivity.

### 5.2 Hardware Interfaces

- **Basic mobile devices:** full support, not only smartphones.
- **Camera:** capture a photo to brief the AI-Pair assistant (e.g., a trades circuit).
- **On-site measurement input:** allow the learner to enter real measurements (e.g., a meter reading) as evidence in the trades.

### 5.3 Software Interfaces

- **Verification API:** name-blind, auditable capability verification for enterprise integration.
- **AI-Pair seats:** licensable interface for enterprises to upskill their own teams.
- **Sandbox execution service:** isolated runner (separate process, no network, no code generation, bounded time) invoked by Unseen Proof.
- **AI model interface:** used only to teach, explain, generate tasks/incidents, and drive the AI-Pair assistant — never to award a capability (GP-1).
- **Receipt verification endpoint:** lets an authorized third party verify a Signed Receipt's authenticity and contents.

### 5.4 Communications Interfaces

- **Receipt sharing:** shareable by access-controlled link; revocation must propagate so a revoked receipt can no longer be viewed.
- **Offline sync:** labs and submissions queue locally and synchronize when connectivity returns.

## 6. Non-Functional Requirements

- **NFR-1 Determinism.** Verification must be repeatable: identical submissions produce identical results every time (supports FR-5.5).
- **NFR-2 Isolation & security.** Submissions run in a sandbox with a separate process, no network, and no code generation. Reference answers never leave the server. The AI-Pair assistant must never receive credentials/keys or customer data.
- **NFR-3 Performance.** The sandbox enforces a bounded run time (e.g., 4-second kill). Demand compilation and path planning return promptly; revision reels are \~30 seconds each.
- **NFR-4 Auditability & name-blindness.** Enterprise verification must be auditable and name-blind (decisions traceable to evidence, not identity).
- **NFR-5 Scalability.** The shared graph must scale and improve as employers join; the system must handle high applicant volume (e.g., 1,100 applications for a single role).
- **NFR-6 Integrity / no fabricated competence.** Receipts are tamper-evident; any capability without a validated check or review is marked *awaiting validation*, never awarded or invented (supports GP-3, FR-8.5).
- **NFR-7 Privacy & ownership.** The learner owns the receipt, controls who sees it, and can revoke access in one tap (supports FR-7.2–FR-7.3).
- **NFR-8 Localization.** Voice-first surfaces must support the user's own language.
- **NFR-9 Portability / offline-first.** Core learning and verification must work offline-first on a basic phone.
- **NFR-10 Portability of proof.** A single receipt must be reusable across every employer that requires the same capability (*prove once, apply everywhere*).

## 7. Deployment & Business Model Requirements

**Principle.** Learners never pay to prove what they can do; the demand side funds the loop, and every employer who joins makes every receipt worth more.

### 7.1 Monetization by segment

| Segment | What they get | What they pay |
| --- | --- | --- |
| Learners | Path, practice, verification, owned receipt | Free, forever |
| Employers | Per verified shortlist | A fraction of the 15–30% of first-year salary a recruiter charges per hire |
| Enterprises | Verification API + AI-Pair seats to upskill their own teams | License |
| Colleges / ITIs | Outcome data they can finally show | Subscription for outcome data |

- **DR-1** Learners must never be charged to prove a capability.
- **DR-2** Employers are billed per verified shortlist.
- **DR-3** Enterprises license the verification API and AI-Pair seats.
- **DR-4** Colleges/ITIs purchase outcome data.
- **DR-5** Receipt value compounds as employers join (network effect); the system must support this growth.

### 7.2 Delivery surfaces and rollout

The same graph and receipts already run labs beyond software (data analysts, solar technicians, electricians), built offline-first for a basic phone. Planned expansion surfaces ("next on the rail"):

- **Enterprises:** auditable, name-blind verification.
- **Small businesses:** "hiring in a box", no HR function needed.
- **Frontline workers:** voice-first proof in their own language.
- **Colleges & ITIs:** curricula synced to live demand.
- **DR-6** Each capability must be deliverable across the surfaces its target segment requires (web, voice-first, offline basic-phone).

## 8. Appendix

### 8.1 Illustrative end-to-end scenario

1. **Compile.** Maya describes a junior payments role in her own words; the Work Compiler produces 4 work tasks and 8 capabilities with required evidence, adding the unstated prerequisite *reading logs*.
2. **Graph.** Two more employers describe roles; seven capabilities are identical, so CAPABLE stores the shared foundation once and keeps each employer's branch.
3. **Plan.** Career GPS sees Aarav already programs, skips it, and starts him at his real gap — debugging a live payment system.
4. **Practise.** Aarav works a real incident (duplicate webhooks crediting orders twice); a mistake returns as reels on days 1, 3, 7, 21.
5. **Prove.** An unseen incident runs in a locked sandbox against six hidden checks; results are deterministic.
6. **AI Pair.** Given two patches that both pass visible tests, Aarav ships the one that doesn't swallow refunds and names the test that proves it.
7. **Receipt.** A signed receipt records the task version, submission, every check, and run conditions; Aarav owns it and controls who sees it.
8. **Delta.** The role later needs Docker and CI/CD; CAPABLE adds only that delta, keeps everything already proven, and marks the new items *awaiting validation* until a lab exists.

### 8.2 Supporting evidence cited

| Claim | Figure | Source (as cited in the film) |
| --- | --- | --- |
| Engineering graduates per year (India) | \~15 lakh | Economic Times / India Today, 2025 |
| Job applications sent per minute (LinkedIn) | \~11,000 | Film |
| Applications that never reach an interview | 97 in 100 | Film |
| Applications for Maya's single role | 1,100 | Film (scenario) |
| Graduate vs. illiterate youth unemployment | 29.1% vs. 3.4% (\~9×) | ILO–IHD India Employment Report 2024 (2022 data) |
| Core skills that change by 2030 | 39% | WEF Future of Jobs Report 2025 |
| Recruiter fee per hire | 15–30% of first-year salary | Staffing fee benchmarks 2024 |
| US staffing hires per seat per year | 4.75 | Film |

### 8.3 Traceability notes

- Every functional requirement in Section 4 is subordinate to the governing rule in Section 3 (GP-1–GP-3).
- FR-5.5 and NFR-1 jointly guarantee deterministic verification.
- GP-3, FR-8.5, and NFR-6 jointly enforce the *awaiting validation* state so the system never invents competence.
- FR-2.5, FR-7.6, and NFR-10 jointly implement *prove once, apply everywhere*.

### 8.4 Open questions for stakeholders

- Exact sandbox limits (run time, memory) and the per-capability count of hidden checks are illustrative (4s, six checks) and need engineering confirmation.
- The revision schedule (days 1/3/7/21) and receipt-revocation semantics should be validated against product and compliance requirements.

### 8.5 Glossary

See Section 1.4 for definitions of all key terms and acronyms.
