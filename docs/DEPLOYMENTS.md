# Deployment & Release Log

Append a new entry at the top of this file every time a release is built and deployed to **https://five-whys-workshop.web.app**.

---

## Release History

### 2026-12-18 — Two-Level Recurrence Anchoring (Fixed Schedule vs. After Completion)
- **Targets:** `firestore:rules`, `hosting`, GitHub `main`
- **Summary:**
  - Added two-level `recurrenceAnchor` (`"calendar"` / `"completion"` at process level; `"inherit"` / `"calendar"` / `"completion"` at workstream & task level) with `dueDate`, `nextDueDate`, `anchor`, `recurrenceAnchor`, and `spawnedNextRunId` snapshot fields (`src/types/process.ts`, `firestore.rules`).
  - Added `advanceFromDueDate`, `computeNextDueDate`, `getNextScheduledDatesFrom` (fixing phase-reset for `interval > 1` and month-end drift), `resolveTaskInstance` / `resolveStreamInstance` (single open instance for completion-anchored items), `buildInitialRunState`, and idempotent `advanceAfterRunCompleted` (`src/utils/schedule.ts`, `src/utils/recurrence.ts`, `src/services/companyService.ts`) with 14 new Vitest tests (`20/20` passing).
  - Added Recurrence Anchor controls & helper copy in `ProcessBuilderModal.tsx`, `Overdue` / `Open until completed` badges in `CompanyHub.tsx` and `ProcessRunView.tsx`, and resolved visibility/due dates in `ProcessRunGraphSvg.tsx`.

### 2026-12-18 — Collapsible All-Processes My Tasks & Key Rotation
- **Targets:** `hosting`, GitHub `main`
- **Summary:**
  - Updated **My Tasks** (`CompanyHub.tsx`) to include **all** active processes (including caught-up processes and standalone one-time initiatives), nested each process's one-time items under its own Parent Process header, and made every process collapsible with **Collapse All / Expand All** and quick **Start Next Run** actions.
  - Moved Firebase Web API key into gitignored `.env.local` (`74655dc`) and rotated to a restricted key.

### 2026-12-18 — Merging 5-Whys Workshop into Company Process System
- **Targets:** `firestore:rules`, `hosting`, GitHub `main`
- **Summary:**
  - Implemented `docs/superpowers/specs/2026-12-18-five-whys-company-merge-design.md`:
    - Added **one-time vs. recurring** distinction at both workstream (`oneTimeStreams`) and task (`oneTimeTasks`) level, plus `addedAt` filtering on recurring tasks so past/in-progress runs never change (`src/utils/processMerge.ts` + Vitest suite).
    - Added top-of-process **One-time** panel (`OneTimePanel.tsx`), **ProcessBuilderModal** one-time editors, Improvement Flag `+ One-time List` / `Analyse with 5-Whys` actions, and one-time workstream plotting on `CompanyOverviewGraphSvg.tsx`.
    - Added company-scoped **Solo ("Just Me") vs. Team** 5-Whys launch from Company Hub ("New Problem (5-Whys)" and process cards) and **Send to Plan** hand-off (`CompanyHandoffStage.tsx`) supporting Path 1 (one initiative under a parent process or Standalone On-Demand process) and Path 2 (per-action one-time task or recurring step).
    - Restricted Firestore read/write of company-linked `workspaces` and their subcollections strictly to members of `companyId` (`firestore.rules`), and surfaced open one-time items in **My Tasks** + open count badges on process cards.

### 2026-12-17 — Documentation Suite (`docs/`)
- **Targets:** Repository (`docs/`)
- **Summary:** Created `docs/` folder with `README.md`, `ARCHITECTURE.md`, `DATA_MODEL.md`, `BUILD_AND_DEPLOY.md`, and `DEPLOYMENTS.md` to document codebase structure, Firestore schema, and deployment workflow.

### 2026-12-15 — Commit `6a9091e` *(Pending Hosting Deploy after CLI Re-auth)*
- **Targets:** GitHub `main` (Hosting deploy pending `firebase login --reauth`)
- **Summary:**
  - Updated `generateFollowUpWhys` (`src/services/geminiService.ts`) so both Gemini and the local fallback synthesize **all** team responses from the current round (and prior `whyChain` answers) instead of fixating on the first response.
  - Updated `Stage2WhyLoop.tsx` so the **Facilitator Override** field starts blank by default and only overrides the winning voted question when text is explicitly entered.

### 2026-12-13 — Commit `55552c4`
- **Targets:** `firestore:rules`, `hosting`, GitHub `main`
- **Summary:**
  - Added `completedAt` to `isValidProcessRun` and `toolLinks` to `isValidCompany` in `firestore.rules` (fixes same-day single-stream completion writes and tool link saving).
  - Updated standalone 0-task workstreams to display workstream progress (`0/1 workstreams` / `In Progress`) instead of `0/0 tasks`.

### 2026-12-13 — Commit `7a7e122`
- **Targets:** `hosting`, GitHub `main`
- **Summary:**
  - Distinguished **self-blocked** (muted gray) vs. **waiting on others** (muted blue) in **My Tasks** (`CompanyHub.tsx`); both states remain clickable to inspect the full upstream lineage.

### 2026-12-13 — Commit `6671aae`
- **Targets:** `hosting`, GitHub `main`
- **Summary:**
  - Added **Upstream Lineage & Approval Modal** (`UpstreamApprovalModal.tsx`) showing the full prerequisite chain with permission-checked task toggles and named Approver / peer-review enforcement.
  - Highlighted ready-for-approval items in solid blue on `CompanyHub.tsx`.

### 2026-12-13 — Commit `fc5b9eb`
- **Targets:** `hosting`, GitHub `main`
- **Summary:**
  - Added **Weekdays (Mon–Fri)** calendar cadence (`src/utils/schedule.ts`, `ProcessBuilderModal.tsx`).
  - Added **Tools & Links** catalog drawer on `CompanyHub.tsx`, inline URL editing in `ToolPicker`, and clickable `ToolBadgeList` links everywhere tools are displayed.

### 2026-12-13 — Commit `314d325`
- **Targets:** `hosting`, GitHub `main`
- **Summary:**
  - Switched `todayISO()` to local calendar dates and recorded `completedAt` on tasks, streams, and runs.
  - Updated `ProcessRunGraphSvg.tsx` and `CompanyOverviewGraphSvg.tsx` to plot completed task dots and rejoin curves on their **actual completion date** instead of their scheduled due date.

### 2026-12-13 — Commit `02879ef`
- **Targets:** `hosting`, GitHub `main`
- **Summary:**
  - Included zero-subtask standalone workstreams in **My Tasks** and nested all items under **Parent Process → Workstream → Sub-tasks**.
  - Added 1-click completion toggle for standalone workstreams in `ProcessRunView.tsx`.

### 2026-12-13 — Initial Foundation (`0c9122e` and earlier)
- **Targets:** `firestore:rules`, `hosting`, GitHub `main`
- **Summary:**
  - Provisioned Firebase project `five-whys-workshop` (Auth: Google Sign-In, Email/Password, Anonymous; Firestore Enterprise DB `five-whys-db`; Hosting SPA).
  - Built full V5 5-Whys Workshop (Stages 1–5, Gemini `gemini-2.5-flash` structured JSON, Borda ranking, Horizontal Calendar Drift SVG, Selective Approval model, SMS Simulator, 1-click Demo).
  - Built Company Living Process System (`CompanyHub`, `CompanyOverviewGraphSvg`, `ProcessBuilderModal`, `ProcessRunView`, `ProcessRunGraphSvg`, Podcast Delivery Blueprint, Improvement Flags, Batch by Tool, deduplicated My Tasks).

---

## Entry Template (Copy for Next Deploy)

```markdown
### YYYY-MM-DD — Commit `<short-hash>`
- **Targets:** `hosting` | `firestore:rules` | GitHub `main`
- **Summary:**
  - Bullet 1
  - Bullet 2
```
