# Design: Merging the 5-Whys Workshop into the Company Process System

Date: 2026-12-18
Status: Approved in conversation (pending final read of this document)

## 1. Intent

The app grew as two halves that barely talk to each other:

- **Company process system** (`CompanyHub` → `ProcessRunView`): recurring processes made of parallel workstreams and tasks, run on a cadence (the weekly podcast is the reference example), with owners, approvals, dependencies, My Tasks and timeline graphs.
- **5-Whys workshop** (`WorkshopBoard`, Stages 1–4): a team room (room code + PIN) that takes a problem down to a root cause, brainstorms and ranks actions, and then tracks those actions as "tracks" with drift, check-ins and a simulated SMS loop.

Today the only bridge is one-way: "Fix with 5-Whys" on a process creates a workshop pre-seeded with the process and stores `linkedWorkshopId` (`CompanyHub.tsx` `handleFixWithWorkshop`). Nothing comes back. "Adopted into Process" in Stage 4 is only a status label; the company never sees the actions, owners or progress.

**The goal:** the 5-Whys analysis becomes the front door for *changing the company plan*. You enter a problem, analyse it solo or as a team, and the outcome **branches into the company's processes**, where it is tracked over time alongside the day-to-day work.

## 2. Core concept: one-time vs recurring

The company model needs a distinction it does not have today. Both **workstreams** and **tasks** can be either:

| | Recurring (default, most common) | One-time |
|---|---|---|
| **Workstream** | Repeats every run on the process cadence (today's behaviour). | Runs exactly once: a single start and stop. Never restarts, never generates another run. Example: "Update homepage to align with our ICP." |
| **Task** | A step inside a workstream that repeats every run ("chop wood, carry water"). | Belongs to the **parent process**, not to any run. Has no start/stop dates. It sits in the process's **one-time list** until done, then is checked off once. Example: "Set up the workflow for publishing the podcast to YouTube." |

### 2.1 The process one-time list ("improvement list")

- Every process has a list of open one-time tasks shown **at the top of the process view, above the week-to-week run**, on every run you open.
- It is the process's backlog of improvements: an item may wait a month or two on a weekly process; that's expected.
- Each item has an owner (one or more company members) and can optionally name the workstream it improves (a tag only; the item still lives at process level).
- When completed it leaves the open list and moves to a collapsed "Completed" section on the process. It never appears inside, or affects the progress of, any individual run.
- One-time **workstreams** inside a recurring process also live in this top area (not inside the weekly runs), each with its own tasks, start date and target date.

### 2.2 Why runs need care

Runs do not snapshot the template. `ProcessRunView` renders `process.streams` live and the run only stores check-state keyed by stream/task id (`ProcessRunView.tsx` ~L805, `companyService.launchProcessRun`). Consequences this design must handle:

1. One-time items must **not** be part of `process.streams`' per-run rendering or progress math; they get their own storage and their own panel.
2. When a **recurring** task is added to a workstream (e.g., from a 5-Whys outcome), it must not make already-launched runs look incomplete. Recurring task templates get an `addedAt` date; a run only shows/counts tasks whose `addedAt` is on or before the run's `launchDate` (tasks without `addedAt` are treated as always present, for backwards compatibility). *(Builder's call on exact rule; the requirement is that past runs do not change.)*

## 3. The two branching paths

### Path 1: New problem → one initiative

- Started from the hub ("New problem") — not tied to an existing process.
- The 5-Whys result becomes **one initiative**: a **one-time workstream**, with each chosen action as a task assigned to an individual. Not one initiative per action.
- **Where it lives (my call, confirm when reading):** at hand-off you pick a parent process (e.g., "Increase viewership" goes under Podcast as a one-time workstream in its top area), or choose **Standalone**, which creates a new process containing only that one-time workstream with the existing `On Demand` cadence (no recurring runs).

### Path 2: Improve an existing process/workstream

- Started from an existing process or workstream (replaces today's "Fix with 5-Whys" / "Run 5-Whys Workshop" buttons, and available from an Improvement Flag).
- At hand-off, each chosen action goes into that process as either:
  - a **one-time task** on the process one-time list (the common case: "fix it once"), optionally tagged to the workstream it improves; or
  - a **recurring task** added to a chosen workstream, applying from the next run onward ("change how we always do it").
- Choice is per action at hand-off.

### Future (not in this build): promote a task

Lift a task up a level: a task becomes its own workstream (recurring or one-time) or its own initiative. The design should not block this — one-time vs recurring at both levels and stable ids make it a move operation later.

## 4. The analysis itself

### 4.1 Company-scoped

- Workshops started from the company side carry `companyId` and an `origin`:
  - `{ type: "new-problem" }`, or
  - `{ type: "process", processId, streamId? }`.
- The originating process keeps `linkedWorkshopId` (existing field); a process may accumulate several over time — builder may change it to a list if useful.
- Each item handed into the company plan records `sourceWorkshopId` so the plan links back to the analysis that produced it.

### 4.2 Solo or team

Chosen when starting the analysis:

- **Just me:** one participant (the signed-in user). Skip voting, the countdown timer and the "X of Y responded" counter. The user writes problems/answers directly; Gemini clustering/synthesis still suggests the next why and distils actions. Ranking collapses to the user ordering the actions.
- **Team:** today's flow (Stages 1–3: intake + vote, why loop with synthesis and candidate voting, brainstorm + theme vote + Borda ranking). Participants are **company members** joining while signed in, not PIN guests.

### 4.3 Hand-off replaces Stage 4 for company workshops

After Stage 3 ranking, company-linked workshops go to a **"Send to plan"** step instead of the Stage 4 Execution Board:

1. Show the ranked actions; the facilitator (or solo user) keeps/drops each.
2. Assign each kept action to one or more company members (`OwnerPicker`).
3. Choose the destination per §3 (Path 1: parent process or Standalone; Path 2: one-time list vs recurring step in a chosen workstream).
4. Confirm → items are written into the company process docs; the workshop is marked handed off and shows links to where each action landed.

Tracking from then on happens in the company system (process view, My Tasks, graphs), on real dates.

### 4.4 What stays for guest/demo workshops

Room-code/PIN guest workshops, the Stage 4 Execution Board, drift timeline, simulated clock and SMS simulator remain available for workshops **not** linked to a company (demos, the sample loader). They are not ported into the company side in this build.

## 5. Where it shows up in the UI

- **Process view (`ProcessRunView`)**: new top panel "One-time" listing open one-time tasks and one-time workstreams (owner, tag, source analysis link, complete toggle), with a collapsed Completed section. Weekly run content below is unchanged.
- **Process builder (`ProcessBuilderModal`)**: recurring/one-time toggle per workstream; one-time workstreams get start and target dates. A way to add/edit one-time tasks on the process directly (not only via 5-Whys).
- **Hub (`CompanyHub`)**: "New problem" entry (solo/team choice). My Tasks includes the user's open one-time tasks and one-time workstream tasks, grouped under their process. Process cards show a count of open one-time items.
- **Improvement Flags**: a flagged step offers "Add to one-time list" and "Analyse with 5-Whys" (Path 2 with `streamId` set).
- **Overview graphs**: one-time workstreams plot once between their start and target/completed dates. Exact rendering is the builder's call.

## 6. Constraints

- **Firestore rules** use strict field allowlists (`isValidProcess`, `isValidWorkspace`, etc.). Every new top-level field (e.g., process one-time list, workspace `companyId`/`origin`/`mode`/hand-off state) must be added to `firestore.rules` and deployed with hosting.
- **Privacy:** `workspaces` are currently readable by any authenticated user (including anonymous). Company-linked workshops contain internal problems, so rules must restrict read/write of a workshop with a `companyId` to members of that company. Guest workshops keep current rules.
- **Never write `undefined`** to Firestore; omit optional fields (existing invariant).
- **Local calendar dates** via `todayISO()` / `toDateOnlyISO()` for all new completion dates.
- **Terminology:** "Approval", never "Sign-Off". User-facing names: "one-time" and "recurring"; "One-time" panel title on the process. Builder may refine copy.
- **Backwards compatibility:** existing processes/streams/tasks without the new fields are recurring and behave exactly as today. Existing workshops keep working.
- **No test framework exists** today (`package.json` has only `tsc` + Vite). Pure logic introduced here (run task filtering, hand-off conversion, one-time list ops) should be testable; adding Vitest is the builder's call and is recommended.

## 7. Goals, non-goals, anti-goals

**Goals**
- One-time vs recurring at workstream and task level, with the process one-time list.
- 5-Whys analysis scoped to a company, solo or team, with company members as participants.
- Hand-off that turns analysis output into Path 1 or Path 2 items, assigned to people, with links back.
- One-time items visible in the process view and My Tasks.

**Non-goals (this build)**
- Promoting a task to a workstream/initiative (future; don't block it).
- Porting drift scores, check-ins, SMS check-ins or "ruled out / lesson learned" onto company tasks.
- Removing guest workshops or the demo.

**Anti-goals (it fails even if it works if…)**
- Past or in-progress runs change their contents or progress because a one-time or new recurring item was added.
- One-time tasks get copied into every weekly run.
- An analysis produces many separate initiatives instead of one initiative with assigned tasks (Path 1).
- Company problems become readable by people outside the company.

## 8. Approaches considered

1. **Separate "Initiative" entity** next to processes, holding the workshop's tracks with their own tracking UI (drift, check-ins). Rejected: duplicates owners/approvals/My Tasks and splits tracking into a third place; doesn't serve Path 2 at all.
2. **Every initiative is its own On-Demand process with a single run.** Simple, reuses runs, but can't express one-time work *inside* a recurring process (the YouTube workflow setup on the podcast), which is the common Path 2 case.
3. **Chosen: one-time vs recurring at workstream and task level, plus a process-level one-time list.** Path 1 becomes a one-time workstream (under a chosen process or a standalone On-Demand process); Path 2 lands on the process one-time list or as recurring steps. Reuses the existing process model and sets up "promote a task" later.

## 9. Decided vs left to the builder

**Decided in conversation**
- Path 1 = one initiative with tasks assigned to individuals.
- Path 2 = items go into the existing process/workstream.
- One-time workstreams run once (start/stop), no restart.
- One-time tasks belong to the parent process, have no dates, show at the top of the process on every run until done.
- Recurring is the default and most common.
- Promote-a-task is future.

**My calls (flagged for review)**
- Path 1 location: pick a parent process, or Standalone (new On-Demand process).
- One-time tasks may carry an optional workstream tag.
- Per-action choice of one-time vs recurring at hand-off in Path 2.
- `addedAt` on recurring task templates so past runs don't change.
- Hand-off replaces Stage 4 for company-linked workshops; Stage 4/SMS/drift stay for guest workshops only.
- Company-linked workshops are readable only by company members.

**Left to the builder**
- Exact Firestore shape for one-time tasks and one-time workstream state (on the process doc vs a subcollection), within the anti-goals above.
- Whether `linkedWorkshopId` becomes a list.
- Solo-mode UI details and how much of Stages 1–3 is reused vs simplified.
- Graph rendering for one-time workstreams.
- Test framework choice.
