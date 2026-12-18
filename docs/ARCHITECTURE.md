# Codebase & Architecture Guide

The application combines two tightly integrated workspaces built on React + TypeScript + Firebase:

1. **Company Living Process System (`CompanyHub` → `ProcessRunView`):** Domain-anchored company processes with recurring calendar cadences, parallel workstreams, upstream dependency/approval lineage, tool links, and interactive SVG timeline graphs.
2. **Collaborative 5-Whys / 5-Hows / 5-Whos Workshop (`WorkshopBoard`):** Real-time multiplayer root-cause and action-track workshop powered by Gemini (`gemini-2.5-flash`) structured JSON, Borda stack ranking, horizontal calendar drift visualization, and a two-way SMS simulator.

---

## Directory Map

### Entry & Styling
| File | Responsibility |
| :--- | :--- |
| `src/main.tsx` | React root mount. |
| `src/App.tsx` | Top-level mode switching between Company Hub and 5-Whys Workshop, URL routing (`/workspace/:workspaceId`), Gemini API key modal, and auth state wiring. |
| `src/styles.css` | Tailwind CSS v4 entrypoint and global styles. |
| `src/lib/firebase.ts` | Firebase App, Auth, and named Firestore (`five-whys-db`) initialization. |

### Company Process Components (`src/components/`)
| File | Responsibility |
| :--- | :--- |
| `CompanyAuthGate.tsx` | Google Sign-In + Email/Password login gate and initial company domain provisioning. |
| `CompanyHub.tsx` | Main company dashboard: Company Main Line overview graph, **Tools & Links** catalog drawer, **Invite Collaborator** drawer, **My Tasks** (nested `Parent Process → Workstream → Sub-tasks`, zero-subtask workstreams, deduplicated run-date pills, muted-blue vs. self-blocked lineage states), **Existing Company Processes**, and collapsible file-tree **Live Process Runs** (showing only the single next open scheduled run). |
| `CompanyOverviewGraphSvg.tsx` | High-level horizontal SVG timeline above the hub showing all company processes, progress fill, and completion rejoins on actual `completedAt` dates (hover readout + click to open). |
| `ProcessBuilderModal.tsx` | Create/edit Process Blueprints: Calendar Cadence (`On Demand`, `Daily`, `Weekdays (Mon–Fri)`, `Weekly`, `Monthly`, `Quarterly`), Workstream & Task reordering, SOP instructions, links, checklists, dependencies, and named Approvers. |
| `ProcessPickers.tsx` | Reusable `ColorSwatchPicker`, multi-select `OwnerPicker` (members, collaborators, placeholders), multi-select `ToolPicker` (with inline URL editing), and clickable `ToolBadgeList`. |
| `ProcessRunView.tsx` | Single-column live process execution view with Prev/Next calendar run navigation, `Show My Tasks Only`, `By Workstream` / `Batch by Tool` toggle, inline step editor, Improvement Flag bookmarks, standalone workstream completion toggle, and 5-Whys launch hook. |
| `ProcessRunGraphSvg.tsx` | Interactive 3-level SVG graph (`Company Main Line → Process Run → Parallel Workstreams`) plotting completed tasks and rejoin curves on actual local `completedAt` dates and filtering recurring tasks by `addedAt`. |
| `OneTimePanel.tsx` | Top-of-process **One-time** panel displaying open one-time tasks (`oneTimeTasks`) and one-time workstreams (`oneTimeStreams`) with source 5-Whys links, inline add form, and collapsed Completed section. |
| `CompanyHandoffStage.tsx` | **Send to Plan** hand-off step replacing Stage 4 for company-linked workshops (Path 1: one initiative `OneTimeStream` under a parent process or Standalone On-Demand process; Path 2: per-action choice of one-time task or recurring step with `addedAt`). |
| `UpstreamApprovalModal.tsx` | Modal displaying the full upstream dependency chain (`Upstream Step 1 → Step 2 → Selected Item`) with permission-checked task toggles, named Approver & peer-review enforcement, and quick approval/unlock controls. |

### 5-Whys Workshop Components (`src/components/`)
| File | Responsibility |
| :--- | :--- |
| `LobbyView.tsx` | Create/join workshop sessions via 6-char Room Code + Display Name / Phone / 4-digit PIN. |
| `WorkshopBoard.tsx` | Orchestrates Stages 1–4, role switcher (`View As`), sample demo loader, SMS Simulator Drawer, and Markdown/CSV executive export. |
| `FacilitatorBar.tsx` | Live response counter (`X of Y responded`), countdown timer, Anonymous Mode toggle, and Facilitator advance control. |
| `Stage1Intake.tsx` | Problem submission (text/voice), Gemini clustering, and Core Business Problem voting. |
| `Stage2WhyLoop.tsx` | Unlimited-depth 5-Whys loop with collapsible Why Chain breadcrumb, Gemini synthesis across all team answers, candidate voting, and blank-by-default Facilitator Override. |
| `Stage3BrainstormRank.tsx` | Action brainstorm, primary theme vote (`Simplify` / `Scale` / `Boundary`), Gemini track distillation, and drag-and-drop Borda stack ranking. |
| `Stage4ExecutionBoard.tsx` | Atomic 1-track-per-person (`WIP = 1`) claiming, Horizontal Calendar Timeline, Approval Review Gate, Ruled-Out lessons learned, and Gemini Pivot Track generator. |
| `CalendarTimelineSvg.tsx` | Horizontal SVG drift timeline for Workshop tracks (X = calendar dates, Y = alignment/drift score). |
| `SmsSimulatorDrawer.tsx` | Time-skip (`+3 Days`), missed check-in detection, and simulated two-way SMS check-in replies. |
| `VoiceInput.tsx` | Web Speech API microphone button attached to text inputs. |
| `ThemeBadge.tsx` | Strategic theme color badges (`Simplify`, `Scale`, `Boundary`, `Pivot`). |
| `AuthPanel.tsx` | Session auth status helper panel. |

### Services, Types & Utilities
| File | Responsibility |
| :--- | :--- |
| `src/services/companyService.ts` | Firestore CRUD & real-time `onSnapshot` listeners for `companies`, `processes`, `runs`, collaborators, and tool links (`addCompanyTool`, `saveCompanyToolLink`). |
| `src/services/dataService.ts` | Resilient Workshop data adapter — uses Cloud Firestore when configured and automatically falls back to synced `localStorage` when unlinked. |
| `src/services/firestoreService.ts` | Low-level Firestore helpers for Workshop collections and atomic `runTransaction` track claiming. |
| `src/services/authService.ts` | Firebase Auth wrappers (Google Sign-In, Email/Password, Anonymous sign-in). |
| `src/services/geminiService.ts` | `@google/genai` (`gemini-2.5-flash`) calls with strict JSON `responseSchema` for problem clustering, 5-Whys synthesis, track distillation, sentiment scoring, and pivot generation (plus deterministic local fallbacks). |
| `src/types/process.ts` | TypeScript interfaces for `CompanyDoc`, `ProcessDoc`, `ProcessSchedule`, `ProcessRunDoc`, `StreamRunState`, `TaskRunState`. |
| `src/types/v5.ts` / `workshop.ts` | TypeScript interfaces for Workshop workspaces, participants, tracks, and `sms_queue`. |
| `src/utils/dates.ts` | Local-calendar `todayISO()`, `toDateOnlyISO()`, `addDaysISO()`, `diffDays()`, `formatShortDate()`, ID & room code generators. |
| `src/utils/schedule.ts` | Recurring date calculation (`on-demand`, `daily`, `weekdays`, `weekly`, `monthly`, `quarterly`), `resolveAnchor`, strictly-next `advanceFromDueDate` (preserving month-end anchor days and interval phase), `computeNextDueDate`, and `getNextScheduledDatesFrom`. |
| `src/utils/recurrence.ts` | Two-level recurrence instance resolver (`resolveTaskInstance`, `resolveStreamInstance`) enforcing the single-open-instance invariant for `"completion"` items, `buildInitialRunState`, and pure `planRunCompletionAdvance` (covered by `schedule.test.ts` and `recurrence.test.ts`). |
| `src/utils/processMerge.ts` | Pure logic for `addedAt` run-task filtering (`isTaskVisibleInRun`, `computeRecurringAddedAt`), Firestore-safe one-time list toggles, and Path 1 / Path 2 hand-off conversions (covered by `src/utils/processMerge.test.ts` via Vitest). |
| `src/utils/podcastTemplate.ts` | Pre-built Podcast Delivery Process blueprint seed. |
| `src/utils/sampleData.ts` | 1-click 3-week Workshop demo seed (`Alice`, `Bob`, `Charlie`, `Dana`). |
| `src/utils/exportReport.ts` | Executive summary export to Markdown and CSV. |

---

## Key Engineering Invariants

1. **Never write `undefined` to Firestore:** Cloud Firestore `setDoc` / `updateDoc` rejects any object containing `undefined` values. Always omit optional fields via object spreading (`...(val ? { field: val } : {})`) or destructuring when clearing fields (e.g., unchecking a task or reopening a run).
2. **Always update `firestore.rules` when adding top-level document fields:** Both `isValidCompany`, `isValidProcess`, and `isValidProcessRun` enforce strict `hasOnlyAllowedFields([...])` allowlists. Any new top-level field MUST be added to `firestore.rules` and deployed via `firebase deploy --only firestore:rules`.
3. **Local calendar dates for completion tracking:** Use `todayISO()` and `toDateOnlyISO()` from `src/utils/dates.ts` so evening completions in non-UTC timezones stay on the user's real local calendar day.
4. **Terminology consistency:** Always use **Approval** (never *Sign-Off*) and business-first vocabulary throughout the UI.
