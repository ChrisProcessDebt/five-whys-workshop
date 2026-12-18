# Cloud Firestore Data Model & Security Rules

Database: **`five-whys-db`** (Cloud Firestore Enterprise Edition, region `nam5`, project `five-whys-workshop`).

---

## Part 1: Company Living Process Collections

### 1. `companies/{companyId}`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `name` | `string` | Company display name (1–100 chars). |
| `domain` | `string` | Primary email domain (immutable after create). |
| `ownerUid` | `string` | Firebase Auth UID of the company owner (immutable). |
| `createdAt` | `string` | ISO timestamp (immutable). |
| `memberEmails` | `string[]` | Lowercased email list used for `allow list` queries and membership checks. |
| `members` | `CompanyMember[]` | `{ id?, email, displayName, role: "owner" \| "member" \| "collaborator" \| "placeholder", domain, status? }`. |
| `tools` | `string[]` *(optional)* | Company tool/software catalog. |
| `toolLinks` | `Record<string, string>` *(optional)* | Map of tool name → normalized URL (`https://...`). |

### 2. `companies/{companyId}/processes/{processId}`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `name` | `string` | Process blueprint title. |
| `description` | `string` | Executive summary of the process. |
| `ownerName` | `string` | Primary process owner. |
| `cadence` | `string` | Human-readable schedule summary (e.g., `"Every weekday (Mon–Fri)"`). |
| `schedule` | `ProcessSchedule` *(optional)* | `{ frequency: "on-demand" \| "daily" \| "weekdays" \| "weekly" \| "monthly" \| "quarterly", interval, dayOfWeek?, monthlyRule?, dayOfMonth?, recurrenceAnchor?: "calendar" \| "completion" }`. Absent `recurrenceAnchor` defaults to `"calendar"`. |
| `status` | `"Active" \| "Draft" \| "Needs Improvement" \| "Archived"` | Deleting a process soft-archives it (`"Archived"`). |
| `streams` | `ProcessStreamTemplate[]` | Parallel recurring workstreams (workstreams and tasks support optional `recurrenceAnchor?: "inherit" \| "calendar" \| "completion"`, plus `addedAt` local `YYYY-MM-DD` and `sourceWorkshopId`). |
| `oneTimeTasks` | `OneTimeTask[]` *(optional)* | Process-level one-time improvement tasks (`id`, `title`, `ownerName`, `tool?`, `streamTag?`, `completed`, `completedBy?`, `completedAt?`, `createdAt`, `sourceWorkshopId?`). Never copied into recurring runs. |
| `oneTimeStreams` | `OneTimeStream[]` *(optional)* | Process-level one-time initiatives (`id`, `name`, `color`, `ownerName`, `startDate`, `targetDate`, `status`, `completedAt?`, `sourceWorkshopId?`, `tasks[]`). Run once; plotted once on `CompanyOverviewGraphSvg`. |
| `linkedWorkshopId` / `linkedWorkshopIds` | `string \| null` / `string[]` | Linked 5-Whys workshop session IDs. |
| `createdAt` / `updatedAt` | `string` | ISO timestamps. |

### 3. `companies/{companyId}/runs/{runId}`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `processId` | `string` | Parent blueprint ID (immutable). |
| `processName` | `string` | Snapshot of blueprint name. |
| `title` | `string` | Run title (e.g., `"Podcast Delivery Process — Dec 14"`). |
| `launchDate` | `string` | `YYYY-MM-DD` (Launch Day `T0`). |
| `status` | `"In Progress" \| "Awaiting Approval" \| "Completed"` | Derived from `streamStates`. |
| `completedAt` | `string` *(optional)* | Local `YYYY-MM-DD` when all streams completed (omitted if reopened). |
| `recurrenceAnchor` | `"calendar" \| "completion"` *(optional)* | Snapshot of process recurrence anchor at launch. |
| `spawnedNextRunId` | `string` *(optional)* | Deterministic ID (`run_${processId}_${launchDate}`) of the auto-spawned next run (idempotency guard). |
| `streamStates` | `Record<string, StreamRunState>` | Per-stream `{ status, approvedBy?, completedAt?, dueDate?, nextDueDate?, anchor?, note?, tasks: Record<taskId, { completed, completedBy?, completedAt?, dueDate?, nextDueDate?, anchor?, checklistDone? }> }`. |
| `createdAt` / `updatedAt` | `string` | ISO timestamps. |

---

## Part 2: 5-Whys Workshop Collections

1. **`workspaces/{workspaceId}`** — Root workshop doc (`roomCode`, `stage`, `simulatedToday`, `anonymousMode`, `rawProblems`, `clusteredProblems`, `coreProblem`, `whyChain`, `primaryThemeVotes`, `currentWhyQuestion`, `currentWhyResponses`, `candidateWhyQuestions`, plus company-scoped fields `companyId?`, `origin?`, `mode?: "solo" | "team"`, `handedOffAt?`, `handoffResults?`). **Privacy:** when `companyId` is present, `firestore.rules` restricts read/write on the workspace and its `participants`/`tracks` subcollections strictly to members of that company.
2. **`workspaces/{workspaceId}/participants/{participantId}`** — Team members (`displayName`, `phoneNumber`, `pin`, `role: "facilitator" | "member"`, `activeTrackId` enforcing strict `1/1` WIP capacity).
3. **`workspaces/{workspaceId}/tracks/{trackId}`** — Action tracks (`theme`, `title`, `expectedImpact`, `rankings`, `bordaScore`, `firstPlaceVotes`, `status`, `ownerId`, `startDate`, `targetDate`, `driftScore`, `laneDirection`, `requiresApproval`, `dependsOnTrackId`, `approvalRequest`, `lessonLearnedNote`, `checkIns[]`).
4. **`sms_queue/{jobId}`** — Top-level SMS check-in queue (`workspaceId`, `trackId`, `ownerId`, `phoneNumber`, `cadence`, `nextCheckInDate`, `status`, `lastMessage`) with IDs scoped as `sms_${workspaceId}_${trackId}`.

---

## Approval & Upstream Lineage Rules (UI + Permissions)

- **When does a workstream require Approval?**
  - Explicitly toggled (`stream.requiresApproval === true`), **OR**
  - Any other workstream depends on it (`other.dependsOnStreamId === stream.id`).
- **Who can approve a workstream in `UpstreamApprovalModal`?**
  - If `stream.approverName` is set: that named Approver (or Company Owner with an explicit *Owner Override* label).
  - If `stream.approverName` is not set: any independent team member who is not the sole owner of the stream, or the Process Owner / Company Owner.
- **My Tasks Pill States (`CompanyHub.tsx`):**
  - **Green:** Completed (click to reopen).
  - **Bright Sky Blue:** Unblocked & ready (click to toggle complete).
  - **Solid Blue (Shield):** Ready & *only* waiting on Approval (click → opens Lineage & Approval modal).
  - **Muted Blue:** Blocked upstream by **someone else** (click → opens Lineage & Approval modal).
  - **Muted Gray:** Blocked upstream by **your own** incomplete task/stream (still clickable → opens Lineage modal).

---

## Security Rules Maintenance Checklist (`firestore.rules`)

Whenever you add a new field to `CompanyDoc`, `ProcessDoc`, `ProcessRunDoc`, or any Workshop doc:
1. Add the field name to the matching `hasOnlyAllowedFields([...])` list in `firestore.rules`.
2. Add a type/length guard (e.g., `(!('myField' in data) || ...)` for optional fields).
3. Deploy rules **before or alongside** hosting:
   ```powershell
   npx -y firebase-tools@latest deploy --only firestore:rules --project five-whys-workshop --config C:\dev\five-whys-workshop\firebase.json
   ```
4. Never omit `resource == null` handling on `allow get` for `companies/{companyId}` (required for first-time Google Sign-In bootstrap).
