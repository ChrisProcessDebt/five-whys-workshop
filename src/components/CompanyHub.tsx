import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import {
  ArchiveRestore,
  Building2,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Edit3,
  ExternalLink,
  FolderOpen,
  GitBranch,
  Link2,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wrench,
} from "lucide-react";
import {
  addCompanyPerson,
  addCompanyTool,
  advanceAfterRunCompleted,
  archiveProcessDoc,
  DEFAULT_COMPANY_TOOLS,
  inviteCollaborator,
  launchProcessRun,
  restoreProcessDoc,
  saveCompanyToolLink,
  saveProcessDoc,
  subscribeCompanyWorkspace,
  updateProcessRun,
} from "../services/companyService";
import {
  createWorkspaceSession,
  ensureCompanyWorkshopParticipant,
  updateWorkspaceDoc,
} from "../services/dataService";
import type {
  CompanyDoc,
  ProcessDoc,
  ProcessRunDoc,
  ProcessSchedule,
} from "../types/process";
import type { WorkshopMode, WorkshopOrigin } from "../types/v5";
import { addDaysISO, formatShortDate, todayISO } from "../utils/dates";
import { createPodcastDeliveryTemplate } from "../utils/podcastTemplate";
import {
  countOpenOneTimeItems,
  getVisibleTasksForRun,
  toggleOneTimeStreamComplete,
  toggleOneTimeStreamTask,
  toggleOneTimeTask,
} from "../utils/processMerge";
import {
  hasLaterRunConsumedItem,
  resolveStreamInstance,
  resolveTaskInstance,
} from "../utils/recurrence";
import {
  computeNextDueDate,
  getNextScheduledDates,
  getNextScheduledDatesFrom,
} from "../utils/schedule";
import { CompanyOverviewGraphSvg } from "./CompanyOverviewGraphSvg";
import { ProcessBuilderModal } from "./ProcessBuilderModal";
import { resolveToolUrl, ToolBadgeList } from "./ProcessPickers";
import { ProcessRunView } from "./ProcessRunView";
import {
  getUpstreamStreams,
  UpstreamApprovalModal,
} from "./UpstreamApprovalModal";

interface CompanyHubProps {
  user: User;
  companies: CompanyDoc[];
  activeCompanyId: string;
  onSelectCompany: (companyId: string) => void;
  onOpenWorkshop: (workspaceId: string, participantId: string) => void;
}

export function CompanyHub({
  user,
  companies,
  activeCompanyId,
  onSelectCompany,
  onOpenWorkshop,
}: CompanyHubProps) {
  const [company, setCompany] = useState<CompanyDoc | null>(
    companies.find((c) => c.id === activeCompanyId) ?? null
  );
  const [processes, setProcesses] = useState<ProcessDoc[]>([]);
  const [runs, setRuns] = useState<ProcessRunDoc[]>([]);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingProcess, setEditingProcess] = useState<ProcessDoc | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const [launchingProcess, setLaunchingProcess] = useState<ProcessDoc | null>(
    null
  );
  const [runTitle, setRunTitle] = useState("");
  const [runLaunchDate, setRunLaunchDate] = useState(todayISO());

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [editingToolName, setEditingToolName] = useState<string | null>(null);
  const [draftToolUrl, setDraftToolUrl] = useState("");
  const [newToolName, setNewToolName] = useState("");
  const [newToolUrl, setNewToolUrl] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [showCompletedMyTasks, setShowCompletedMyTasks] = useState(false);
  const [analysisLaunchTarget, setAnalysisLaunchTarget] = useState<
    | { type: "new-problem" }
    | {
        type: "process";
        proc: ProcessDoc;
        streamId?: string;
        streamName?: string;
        seedNote?: string;
      }
    | null
  >(null);
  const [approvalModalTarget, setApprovalModalTarget] = useState<{
    runId: string;
    processId: string;
    streamId: string;
    taskId: string | null;
    title: string;
  } | null>(null);
  const [taskScope, setTaskScope] = useState<"mine" | "all">("mine");
  const [onlyMine, setOnlyMine] = useState(false);
  const [collapsedTrees, setCollapsedTrees] = useState<Record<string, boolean>>(
    {}
  );
  const [collapsedTaskProcesses, setCollapsedTaskProcesses] = useState<
    Record<string, boolean>
  >({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const userDisplayName =
    user.displayName || user.email?.split("@")[0] || "Team Member";

  useEffect(() => {
    const unsub = subscribeCompanyWorkspace(activeCompanyId, (data) => {
      if (data.company) setCompany(data.company);
      setProcesses(data.processes);
      setRuns(data.runs);
    });
    return unsub;
  }, [activeCompanyId]);

  async function handleSeedPodcastTemplate() {
    setBusy(true);
    setError(null);
    try {
      const template = createPodcastDeliveryTemplate(userDisplayName);
      await saveProcessDoc(activeCompanyId, template);
      setInfo(
        'Added "Podcast Delivery Process" blueprint with 6 streams (Record, Audio/rss.com, Blog, Social/Postiz, Link Backfill, and T+7 Viral Embed).'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not add template."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleStartRun(e: FormEvent) {
    e.preventDefault();
    if (!launchingProcess) return;
    setBusy(true);
    setError(null);
    try {
      const created = await launchProcessRun({
        companyId: activeCompanyId,
        process: launchingProcess,
        title: runTitle,
        launchDate: runLaunchDate,
      });
      setLaunchingProcess(null);
      setRunTitle("");
      setSelectedRunId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start run.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPersonInline(params: {
    displayName: string;
    email?: string;
    asCollaborator: boolean;
  }): Promise<string> {
    if (!company) return params.displayName;
    const member = await addCompanyPerson(company, params);
    return member.displayName;
  }

  async function handleAddToolInline(
    toolName: string,
    toolUrl?: string
  ): Promise<string> {
    if (!company) return toolName;
    return addCompanyTool(company, toolName, toolUrl);
  }

  async function handleSaveToolLinkInline(toolName: string) {
    if (!company) return;
    setBusy(true);
    setError(null);
    try {
      await saveCompanyToolLink(company, toolName, draftToolUrl);
      setEditingToolName(null);
      setDraftToolUrl("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save tool link."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCatalogToolForm(e: FormEvent) {
    e.preventDefault();
    if (!company || !newToolName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await addCompanyTool(company, newToolName.trim(), newToolUrl.trim());
      setNewToolName("");
      setNewToolUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add tool.");
    } finally {
      setBusy(false);
    }
  }

  async function handleInviteCollaborator(e: FormEvent) {
    e.preventDefault();
    if (!company) return;
    setBusy(true);
    setError(null);
    try {
      await inviteCollaborator(company, inviteEmail, inviteName);
      setInfo(
        `Invited ${inviteEmail.trim().toLowerCase()} to ${company.name}. They can sign in with Google or Email/Password from any domain.`
      );
      setInviteEmail("");
      setInviteName("");
      setInviteOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invite failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveProcess(proc: ProcessDoc) {
    if (
      !window.confirm(
        `Delete "${proc.name}" from active processes? (Historical runs are preserved in archive.)`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await archiveProcessDoc(activeCompanyId, proc);
      setInfo(`Deleted "${proc.name}" (archived safely under the hood).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete process.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreProcess(proc: ProcessDoc) {
    setBusy(true);
    try {
      await restoreProcessDoc(activeCompanyId, proc);
      setInfo(`Restored "${proc.name}" to active processes.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleBatchScheduleRuns(proc: ProcessDoc, count = 4) {
    if (proc.schedule?.recurrenceAnchor === "completion") return;
    setBusy(true);
    setError(null);
    try {
      const existingDates = runs
        .filter((r) => r.processId === proc.id)
        .map((r) => r.launchDate)
        .sort();
      const dates =
        existingDates.length > 0
          ? getNextScheduledDatesFrom(
              proc.schedule,
              existingDates[existingDates.length - 1],
              count
            )
          : getNextScheduledDates(proc.schedule, todayISO(), count);
      const runningList = [...runs];
      for (const dt of dates) {
        const created = await launchProcessRun({
          companyId: activeCompanyId,
          process: proc,
          title: `${proc.name} — ${formatShortDate(dt)}`,
          launchDate: dt,
          existingRuns: runningList,
        });
        runningList.push(created);
      }
      setInfo(
        `Scheduled ${dates.length} upcoming runs for "${proc.name}" (${dates.map(formatShortDate).join(", ")}). Open any future run to start recording or check off workstreams early!`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not batch-schedule runs."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleLaunchCompanyAnalysis(mode: WorkshopMode) {
    if (!analysisLaunchTarget || !company) return;
    setBusy(true);
    setError(null);
    try {
      const origin: WorkshopOrigin =
        analysisLaunchTarget.type === "new-problem"
          ? { type: "new-problem" }
          : {
              type: "process",
              processId: analysisLaunchTarget.proc.id,
              processName: analysisLaunchTarget.proc.name,
              ...(analysisLaunchTarget.streamId
                ? { streamId: analysisLaunchTarget.streamId }
                : {}),
              ...(analysisLaunchTarget.streamName
                ? { streamName: analysisLaunchTarget.streamName }
                : {}),
            };

      const session = await createWorkspaceSession({
        facilitatorName: userDisplayName,
        phoneNumber: "",
        pin: "0000",
        companyId: activeCompanyId,
        origin,
        mode,
        teamMembers: mode === "team" ? company.members : undefined,
      });

      if (analysisLaunchTarget.type === "process") {
        const { proc, streamName, seedNote } = analysisLaunchTarget;
        const focusLabel = streamName
          ? `${proc.name} → ${streamName}`
          : proc.name;
        const problemText = seedNote?.trim()
          ? `Process friction in "${focusLabel}": ${seedNote.trim()}`
          : `Process friction in "${focusLabel}": ${proc.description || "Needs root-cause review."}`;

        await updateWorkspaceDoc(session.workspaceId, {
          rawProblems: [{ authorId: session.participantId, text: problemText }],
          coreProblem: {
            title: seedNote?.trim()
              ? `${streamName || proc.name}: ${seedNote.trim().slice(0, 70)}`
              : `Improve ${focusLabel}`,
            summary: seedNote?.trim() || proc.description || focusLabel,
            status: "Open",
            startDate: todayISO(),
            targetDate: addDaysISO(todayISO(), 14),
          },
        });
        const existingLinked = proc.linkedWorkshopIds ?? [];
        await saveProcessDoc(activeCompanyId, {
          ...proc,
          linkedWorkshopId: session.workspaceId,
          linkedWorkshopIds: existingLinked.includes(session.workspaceId)
            ? existingLinked
            : [...existingLinked, session.workspaceId],
        });
      }

      setAnalysisLaunchTarget(null);
      onOpenWorkshop(session.workspaceId, session.participantId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not launch 5-Whys analysis."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenSourceWorkshop(workshopId: string) {
    const p = await ensureCompanyWorkshopParticipant({
      workspaceId: workshopId,
      displayName: userDisplayName,
    });
    onOpenWorkshop(workshopId, p.id);
  }

  const allActiveProcesses = processes.filter((p) => p.status !== "Archived");
  const archivedProcesses = processes.filter((p) => p.status === "Archived");

  const visibleProcesses = useMemo(() => {
    if (!onlyMine) return allActiveProcesses;
    const meLower = userDisplayName.toLowerCase();
    const firstWord = meLower.split(" ")[0];
    const emailLower = (user.email ?? "").toLowerCase();
    const matchesMe = (val?: string | null) => {
      if (!val) return false;
      const lower = val.toLowerCase();
      return (
        lower.includes(meLower) ||
        (firstWord.length >= 3 && lower.includes(firstWord)) ||
        (emailLower !== "" && lower.includes(emailLower))
      );
    };
    return allActiveProcesses.filter(
      (proc) =>
        matchesMe(proc.ownerName) ||
        proc.streams.some(
          (s) =>
            matchesMe(s.ownerName) ||
            matchesMe(s.approverName) ||
            s.tasks.some((t) => matchesMe(t.ownerName))
        )
    );
  }, [allActiveProcesses, onlyMine, userDisplayName, user.email]);

  // Build file-tree groups: each active Process -> its Live Runs + ONLY the single next open scheduled date
  const processRunTrees = useMemo(() => {
    return visibleProcesses.map((proc) => {
      const procRuns = runs
        .filter((r) => r.processId === proc.id)
        .sort((a, b) => a.launchDate.localeCompare(b.launchDate));

      let effectiveSchedule: ProcessSchedule | undefined = proc.schedule;
      if (!effectiveSchedule) {
        const lower = proc.cadence.toLowerCase();
        if (lower.includes("week")) {
          const latest = [...procRuns].sort((a, b) =>
            b.launchDate.localeCompare(a.launchDate)
          )[0];
          let dow = 2;
          if (latest?.launchDate) {
            const [y, m, d] = latest.launchDate.split("-").map(Number);
            dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
          }
          effectiveSchedule = {
            frequency: "weekly",
            interval: 1,
            dayOfWeek: dow,
          };
        } else if (lower.includes("month")) {
          effectiveSchedule = {
            frequency: "monthly",
            interval: 1,
            monthlyRule: "first-day",
          };
        } else if (lower.includes("day") || lower.includes("daily")) {
          effectiveSchedule = { frequency: "daily", interval: 1 };
        }
      }

      let nextOpenDate: string | null = null;
      const isCompletionAnchored =
        effectiveSchedule?.recurrenceAnchor === "completion";
      const hasOpenRun = procRuns.some((r) => r.status !== "Completed");

      if (effectiveSchedule && effectiveSchedule.frequency !== "on-demand") {
        if (isCompletionAnchored) {
          nextOpenDate = hasOpenRun ? null : todayISO();
        } else {
          const existingDates = new Set(procRuns.map((r) => r.launchDate));
          const sortedDates = [...existingDates].sort();
          const candidates =
            sortedDates.length > 0
              ? getNextScheduledDatesFrom(
                  effectiveSchedule,
                  sortedDates[sortedDates.length - 1],
                  6
                )
              : getNextScheduledDates(effectiveSchedule, todayISO(), 6);
          nextOpenDate =
            candidates.find((dt) => !existingDates.has(dt)) ?? null;
        }
      }

      return {
        process: proc,
        runs: procRuns,
        nextOpenDate,
      };
    });
  }, [visibleProcesses, runs]);

  async function handleStartUpcomingEarly(proc: ProcessDoc, launchDate: string) {
    setBusy(true);
    setError(null);
    try {
      const created = await launchProcessRun({
        companyId: activeCompanyId,
        process: proc,
        title: `${proc.name} — ${formatShortDate(launchDate)}`,
        launchDate,
        existingRuns: runs,
      });
      setSelectedRunId(created.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not start upcoming run."
      );
    } finally {
      setBusy(false);
    }
  }

  // Tasks across all live process runs (supports "My Tasks" and "All Team Tasks")
  const allLiveRunTasks = useMemo(() => {
    const meLower = userDisplayName.toLowerCase();
    const firstWord = meLower.split(" ")[0];
    const emailLower = (user.email ?? "").toLowerCase();
    const emailPrefix = emailLower.split("@")[0] ?? "";

    const isMe = (ownerStr?: string) => {
      if (!ownerStr) return false;
      const lower = ownerStr.toLowerCase();
      return (
        lower === "me" ||
        lower.includes(meLower) ||
        (firstWord.length >= 3 && lower.includes(firstWord)) ||
        (emailPrefix.length >= 3 && lower.includes(emailPrefix)) ||
        (emailLower !== "" && lower.includes(emailLower))
      );
    };

    const items: Array<{
      run: ProcessRunDoc;
      process: ProcessDoc;
      streamId: string;
      streamName: string;
      taskId: string | null; // null when this represents a workstream with no sub-items
      title: string;
      ownerName: string;
      ownedByMe: boolean;
      tool: string;
      dueDate: string;
      anchor: "calendar" | "completion";
      completed: boolean;
      blockedByName: string | null;
      blockedBySelf: boolean;
      waitingOnlyForApproval: boolean;
    }> = [];

    for (const r of runs) {
      if (r.status === "Completed") continue;
      const proc = processes.find((p) => p.id === r.processId);
      if (!proc || proc.status === "Archived") continue;
      for (const s of proc.streams) {
        const prereq = s.dependsOnStreamId
          ? proc.streams.find((p) => p.id === s.dependsOnStreamId)
          : null;
        const streamStatus =
          r.streamStates[s.id]?.status ??
          (s.dependsOnStreamId ? "Pending" : "In Progress");
        const prereqDone =
          !prereq || r.streamStates[prereq.id]?.status === "Completed";
        const blockedByName =
          prereq && !prereqDone && streamStatus === "Pending"
            ? prereq.name
            : null;

        const upstream = getUpstreamStreams(proc, s.id);
        const incompleteUpstream = upstream.filter(
          (u) =>
            (r.streamStates[u.id]?.status ??
              (u.dependsOnStreamId ? "Pending" : "In Progress")) !== "Completed"
        );
        const upstreamOnlyAwaitingApproval =
          incompleteUpstream.length > 0 &&
          incompleteUpstream.every(
            (u) => r.streamStates[u.id]?.status === "Awaiting Approval"
          );
        const waitingOnlyForApproval =
          streamStatus === "Awaiting Approval" ||
          (blockedByName !== null && upstreamOnlyAwaitingApproval);

        // True if the current user owns any incomplete upstream task/stream in the lineage
        const blockedBySelf =
          blockedByName !== null &&
          incompleteUpstream.some((u) => {
            const uState = r.streamStates[u.id];
            const uOwner =
              u.ownerName?.trim() || (u.ownerNames ?? []).join(", ").trim();
            if (u.tasks.length === 0) {
              return isMe(uOwner);
            }
            return u.tasks.some((ut) => {
              if (uState?.tasks[ut.id]?.completed) return false;
              const utOwner =
                ut.ownerName?.trim() ||
                (ut.ownerNames ?? []).join(", ").trim() ||
                uOwner;
              return isMe(utOwner);
            });
          });

        const streamOwner =
          s.ownerName?.trim() || (s.ownerNames ?? []).join(", ").trim();
        const streamTool =
          s.tool?.trim() || (s.tools ?? []).join(", ").trim();

        const visibleRunTasks = getVisibleTasksForRun(s, r.launchDate);
        // Workstream WITHOUT sub-items: include the workstream itself as an actionable item!
        if (visibleRunTasks.length === 0) {
          const streamInst = resolveStreamInstance({
            process: proc,
            stream: s,
            run: r,
            runs,
          });
          if (!streamInst.visible) continue;
          const effectiveOwner = streamOwner || proc.ownerName;
          items.push({
            run: r,
            process: proc,
            streamId: s.id,
            streamName: s.name,
            taskId: null,
            title: s.name,
            ownerName: effectiveOwner,
            ownedByMe: isMe(effectiveOwner),
            tool: streamTool,
            dueDate: streamInst.dueDate,
            anchor: streamInst.anchor,
            completed: streamStatus === "Completed",
            blockedByName,
            blockedBySelf,
            waitingOnlyForApproval,
          });
          continue;
        }

        for (const t of visibleRunTasks) {
          const taskInst = resolveTaskInstance({
            process: proc,
            stream: s,
            task: t,
            run: r,
            runs,
          });
          if (!taskInst.visible) continue;
          const taskOwner =
            t.ownerName?.trim() || (t.ownerNames ?? []).join(", ").trim();
          const effectiveOwner = taskOwner || streamOwner || proc.ownerName;
          const ownedByMe = isMe(effectiveOwner);
          const completed = Boolean(r.streamStates[s.id]?.tasks[t.id]?.completed);
          items.push({
            run: r,
            process: proc,
            streamId: s.id,
            streamName: s.name,
            taskId: t.id,
            title: t.title,
            ownerName: effectiveOwner,
            ownedByMe,
            tool:
              t.tool?.trim() ||
              (t.tools ?? []).join(", ").trim() ||
              streamTool,
            dueDate: taskInst.dueDate,
            anchor: taskInst.anchor,
            completed,
            blockedByName,
            blockedBySelf,
            waitingOnlyForApproval,
          });
        }
      }
    }

    return items.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [runs, processes, userDisplayName, user.email]);

  const myOwnedTasks = useMemo(
    () =>
      taskScope === "mine"
        ? allLiveRunTasks.filter((t) => t.ownedByMe)
        : allLiveRunTasks,
    [allLiveRunTasks, taskScope]
  );

  async function handleToggleHubTask(item: (typeof myOwnedTasks)[number]) {
    const { run: targetRun, process: proc, streamId, taskId } = item;
    const stream = proc.streams.find((s) => s.id === streamId);
    if (!stream) return;
    const currState = targetRun.streamStates[streamId] ?? {
      status: "In Progress" as const,
      tasks: {},
    };

    const hasDependents = proc.streams.some(
      (other) => other.dependsOnStreamId === stream.id
    );
    const needsApproval = stream.requiresApproval || hasDependents;

    let nextStreamStatus: "Pending" | "In Progress" | "Awaiting Approval" | "Completed";
    let nextTasks = currState.tasks;

    const today = todayISO();
    let nextStreamNextDue: string | undefined = currState.nextDueDate;

    if (taskId === null) {
      // Workstream with no sub-items: toggle stream completion directly
      const wasDone = currState.status === "Completed";
      nextStreamStatus = wasDone
        ? "In Progress"
        : needsApproval
          ? "Awaiting Approval"
          : "Completed";
      if (!wasDone) {
        const computedNext = computeNextDueDate({
          schedule: proc.schedule,
          anchor: item.anchor,
          previousDueDate: item.dueDate,
          completionDate: today,
        });
        nextStreamNextDue = computedNext ?? undefined;
      } else if (
        !hasLaterRunConsumedItem({
          processId: proc.id,
          streamId,
          taskId: null,
          runLaunchDate: targetRun.launchDate,
          runs,
        })
      ) {
        nextStreamNextDue = undefined;
      }
    } else {
      const prevTask = currState.tasks[taskId] ?? { completed: false };
      const nextCompleted = !prevTask.completed;
      const computedNext = nextCompleted
        ? computeNextDueDate({
            schedule: proc.schedule,
            anchor: item.anchor,
            previousDueDate: item.dueDate,
            completionDate: today,
          })
        : hasLaterRunConsumedItem({
              processId: proc.id,
              streamId,
              taskId,
              runLaunchDate: targetRun.launchDate,
              runs,
            })
          ? prevTask.nextDueDate ?? null
          : null;

      nextTasks = {
        ...currState.tasks,
        [taskId]: nextCompleted
          ? {
              completed: true,
              completedBy: userDisplayName,
              completedAt: today,
              dueDate: item.dueDate,
              anchor: item.anchor,
              ...(computedNext ? { nextDueDate: computedNext } : {}),
              ...(prevTask.checklistDone
                ? { checklistDone: prevTask.checklistDone }
                : {}),
            }
          : {
              completed: false,
              dueDate: item.dueDate,
              anchor: item.anchor,
              ...(computedNext ? { nextDueDate: computedNext } : {}),
              ...(prevTask.checklistDone
                ? { checklistDone: prevTask.checklistDone }
                : {}),
            },
      };

      const visibleInRun = getVisibleTasksForRun(stream, targetRun.launchDate);
      const allDone =
        visibleInRun.length > 0 &&
        visibleInRun.every((t) => nextTasks[t.id]?.completed);
      nextStreamStatus = allDone
        ? needsApproval
          ? "Awaiting Approval"
          : "Completed"
        : "In Progress";
    }

    const nextStreamStates = {
      ...targetRun.streamStates,
      [streamId]: {
        status: nextStreamStatus,
        tasks: nextTasks,
        ...(currState.dueDate ? { dueDate: currState.dueDate } : {}),
        ...(currState.anchor ? { anchor: currState.anchor } : {}),
        ...(nextStreamNextDue ? { nextDueDate: nextStreamNextDue } : {}),
        ...(currState.note ? { note: currState.note } : {}),
        ...(nextStreamStatus === "Completed"
          ? {
              approvedBy: currState.approvedBy || userDisplayName,
              completedAt: currState.completedAt || today,
            }
          : {}),
      },
    };

    // Unlock downstream streams if this stream just completed
    for (const s of proc.streams) {
      if (
        s.dependsOnStreamId === streamId &&
        nextStreamStatus === "Completed" &&
        (nextStreamStates[s.id]?.status ?? "Pending") === "Pending"
      ) {
        nextStreamStates[s.id] = {
          ...nextStreamStates[s.id],
          status: "In Progress",
          tasks: nextStreamStates[s.id]?.tasks ?? {},
        };
      }
    }

    const allStatuses = proc.streams.map(
      (s) => nextStreamStates[s.id]?.status ?? "Pending"
    );
    const nextRunStatus = allStatuses.every((st) => st === "Completed")
      ? ("Completed" as const)
      : allStatuses.some((st) => st === "Awaiting Approval")
        ? ("Awaiting Approval" as const)
        : ("In Progress" as const);

    const { completedAt: _prevRunCompletedAt, ...runWithoutCompleted } = targetRun;
    const updatedRun: ProcessRunDoc = {
      ...runWithoutCompleted,
      status: nextRunStatus,
      ...(nextRunStatus === "Completed"
        ? { completedAt: targetRun.completedAt || today }
        : {}),
      streamStates: nextStreamStates,
    };
    await updateProcessRun(activeCompanyId, updatedRun);

    if (targetRun.status !== "Completed" && updatedRun.status === "Completed") {
      await advanceAfterRunCompleted({
        companyId: activeCompanyId,
        process: proc,
        completedRun: updatedRun,
        existingRuns: runs,
        completionDate: today,
      });
    }
  }

  // Group identical tasks/streams across active runs AND nest under Parent Process -> Workstream
  const groupedMyTasks = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        processId: string;
        processName: string;
        streamId: string;
        streamName: string;
        streamOrder: number;
        isStandaloneStream: boolean;
        title: string;
        tool: string;
        earliestDue: string;
        instances: typeof myOwnedTasks;
      }
    >();

    for (const item of myOwnedTasks) {
      const key = `${item.process.id}_${item.streamId}_${item.taskId ?? "__stream__"}`;
      const streamOrder = item.process.streams.findIndex(
        (s) => s.id === item.streamId
      );
      const existing = map.get(key);
      if (existing) {
        existing.instances.push(item);
        if (item.dueDate < existing.earliestDue) {
          existing.earliestDue = item.dueDate;
        }
      } else {
        map.set(key, {
          key,
          processId: item.process.id,
          processName: item.process.name,
          streamId: item.streamId,
          streamName: item.streamName,
          streamOrder: streamOrder === -1 ? 999 : streamOrder,
          isStandaloneStream: item.taskId === null,
          title: item.title,
          tool: item.tool,
          earliestDue: item.dueDate,
          instances: [item],
        });
      }
    }

    const groups = Array.from(map.values()).map((g) => {
      const sortedInstances = [...g.instances].sort((a, b) =>
        a.run.launchDate.localeCompare(b.run.launchDate)
      );
      const openInstances = sortedInstances.filter((i) => !i.completed);
      const anyReadyForApproval = openInstances.some(
        (i) => i.waitingOnlyForApproval
      );
      const allOpenBlocked =
        openInstances.length > 0 &&
        openInstances.every(
          (i) => i.blockedByName !== null && !i.waitingOnlyForApproval
        );
      const allOpenSelfBlocked =
        openInstances.length > 0 &&
        openInstances.every(
          (i) =>
            i.blockedByName !== null &&
            !i.waitingOnlyForApproval &&
            i.blockedBySelf
        );
      const firstBlocker =
        openInstances.find((i) => i.blockedByName)?.blockedByName ?? null;
      return {
        ...g,
        instances: sortedInstances,
        openInstances,
        allCompleted: sortedInstances.every((i) => i.completed),
        anyReadyForApproval,
        allOpenBlocked,
        allOpenSelfBlocked,
        firstBlocker,
      };
    });

    const openGroups = groups
      .filter((g) => !g.allCompleted)
      .sort((a, b) => {
        if (a.allOpenBlocked !== b.allOpenBlocked) {
          return a.allOpenBlocked ? 1 : -1;
        }
        if (a.streamOrder !== b.streamOrder) {
          return a.streamOrder - b.streamOrder;
        }
        return a.earliestDue.localeCompare(b.earliestDue);
      });

    // Nest open groups under Parent Process -> Workstream
    const byProcessMap = new Map<
      string,
      {
        processId: string;
        processName: string;
        streams: Array<{
          streamId: string;
          streamName: string;
          streamOrder: number;
          items: typeof openGroups;
        }>;
      }
    >();

    for (const g of openGroups) {
      let pEntry = byProcessMap.get(g.processId);
      if (!pEntry) {
        pEntry = {
          processId: g.processId,
          processName: g.processName,
          streams: [],
        };
        byProcessMap.set(g.processId, pEntry);
      }
      let sEntry = pEntry.streams.find((s) => s.streamId === g.streamId);
      if (!sEntry) {
        sEntry = {
          streamId: g.streamId,
          streamName: g.streamName,
          streamOrder: g.streamOrder,
          items: [],
        };
        pEntry.streams.push(sEntry);
      }
      sEntry.items.push(g);
    }

    const byProcess = Array.from(byProcessMap.values()).map((p) => ({
      ...p,
      streams: p.streams.sort((a, b) => a.streamOrder - b.streamOrder),
    }));

    return {
      openGroups,
      byProcess,
      completedGroups: groups
        .filter((g) => g.allCompleted)
        .sort((a, b) => a.earliestDue.localeCompare(b.earliestDue)),
    };
  }, [myOwnedTasks]);

  const openOneTimeHubItems = useMemo(() => {
    const meLower = userDisplayName.toLowerCase();
    const firstWord = meLower.split(" ")[0];
    const emailLower = (user.email ?? "").toLowerCase();
    const emailPrefix = emailLower.split("@")[0] ?? "";
    const isMe = (ownerStr?: string) => {
      if (!ownerStr) return false;
      const lower = ownerStr.toLowerCase();
      return (
        lower === "me" ||
        lower.includes(meLower) ||
        (firstWord.length >= 3 && lower.includes(firstWord)) ||
        (emailPrefix.length >= 3 && lower.includes(emailPrefix)) ||
        (emailLower !== "" && lower.includes(emailLower))
      );
    };

    const result: Array<{
      kind: "one-time-task" | "one-time-stream-task" | "one-time-stream";
      id: string;
      process: ProcessDoc;
      streamId?: string;
      streamName?: string;
      title: string;
      ownerName: string;
      tool?: string;
      targetDate?: string;
      sourceWorkshopId?: string;
    }> = [];

    for (const proc of allActiveProcesses) {
      for (const ot of proc.oneTimeTasks ?? []) {
        if (ot.completed) continue;
        if (taskScope === "mine" && !isMe(ot.ownerName)) continue;
        result.push({
          kind: "one-time-task",
          id: ot.id,
          process: proc,
          streamName: ot.streamTag,
          title: ot.title,
          ownerName: ot.ownerName,
          tool: ot.tool,
          sourceWorkshopId: ot.sourceWorkshopId,
        });
      }
      for (const ots of proc.oneTimeStreams ?? []) {
        if (ots.status === "Completed") continue;
        if (ots.tasks.length === 0) {
          if (taskScope === "mine" && !isMe(ots.ownerName)) continue;
          result.push({
            kind: "one-time-stream",
            id: ots.id,
            process: proc,
            streamId: ots.id,
            streamName: ots.name,
            title: ots.name,
            ownerName: ots.ownerName,
            tool: ots.tool,
            targetDate: ots.targetDate,
            sourceWorkshopId: ots.sourceWorkshopId,
          });
        } else {
          for (const t of ots.tasks) {
            if (t.completed) continue;
            const effOwner = t.ownerName || ots.ownerName;
            if (taskScope === "mine" && !isMe(effOwner)) continue;
            result.push({
              kind: "one-time-stream-task",
              id: t.id,
              process: proc,
              streamId: ots.id,
              streamName: ots.name,
              title: t.title,
              ownerName: effOwner,
              tool: t.tool || ots.tool,
              targetDate: ots.targetDate,
              sourceWorkshopId: ots.sourceWorkshopId,
            });
          }
        }
      }
    }
    return result;
  }, [allActiveProcesses, taskScope, userDisplayName, user.email]);

  async function handleToggleHubOneTimeItem(
    item: (typeof openOneTimeHubItems)[number]
  ) {
    const today = todayISO();
    if (item.kind === "one-time-task") {
      await saveProcessDoc(activeCompanyId, {
        ...item.process,
        oneTimeTasks: toggleOneTimeTask(
          item.process.oneTimeTasks ?? [],
          item.id,
          userDisplayName,
          today
        ),
      });
    } else if (item.kind === "one-time-stream-task" && item.streamId) {
      await saveProcessDoc(activeCompanyId, {
        ...item.process,
        oneTimeStreams: toggleOneTimeStreamTask(
          item.process.oneTimeStreams ?? [],
          item.streamId,
          item.id,
          userDisplayName,
          today
        ),
      });
    } else if (item.kind === "one-time-stream") {
      await saveProcessDoc(activeCompanyId, {
        ...item.process,
        oneTimeStreams: toggleOneTimeStreamComplete(
          item.process.oneTimeStreams ?? [],
          item.id,
          today
        ),
      });
    }
  }

  const activeRun = runs.find((r) => r.id === selectedRunId) ?? null;
  const activeRunProcess = activeRun
    ? processes.find((p) => p.id === activeRun.processId) ?? null
    : null;

  if (activeRun && activeRunProcess && company) {
    const matchingTree = processRunTrees.find(
      (t) => t.process.id === activeRunProcess.id
    );
    return (
      <ProcessRunView
        company={company}
        companyName={company.name}
        process={activeRunProcess}
        run={activeRun}
        siblingRuns={matchingTree?.runs ?? [activeRun]}
        nextOpenDate={matchingTree?.nextOpenDate ?? null}
        currentUserLabel={userDisplayName}
        onSelectRun={(runId) => setSelectedRunId(runId)}
        onStartNextOpen={(launchDate) =>
          void handleStartUpcomingEarly(activeRunProcess, launchDate)
        }
        onUpdateRun={async (updated) => {
          const prevStatus = activeRun.status;
          await updateProcessRun(activeCompanyId, updated);
          if (prevStatus !== "Completed" && updated.status === "Completed") {
            await advanceAfterRunCompleted({
              companyId: activeCompanyId,
              process: activeRunProcess,
              completedRun: updated,
              existingRuns: runs,
              completionDate: todayISO(),
            });
          }
        }}
        onUpdateProcess={(updated) => saveProcessDoc(activeCompanyId, updated)}
        onBack={() => setSelectedRunId(null)}
        onLaunchWorkshop={(streamId, streamName, seedNote) =>
          setAnalysisLaunchTarget({
            type: "process",
            proc: activeRunProcess,
            streamId,
            streamName,
            seedNote,
          })
        }
        onOpenSourceWorkshop={(wsId) => void handleOpenSourceWorkshop(wsId)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Company Main Line Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Company Main Line
                </span>
                {company?.domain && (
                  <span className="font-mono text-xs text-slate-500">
                    @{company.domain}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                {companies.length > 1 ? (
                  <select
                    value={activeCompanyId}
                    onChange={(e) => onSelectCompany(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-lg font-bold text-slate-900"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.domain ? `(${c.domain})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <h1 className="text-xl font-bold text-slate-900">
                    {company?.name ?? "Loading Company..."}
                  </h1>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setToolsOpen((prev) => !prev);
                setInviteOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                toolsOpen
                  ? "border-sky-300 bg-sky-50 text-sky-900"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              Tools &amp; Links (
              {(company?.tools?.length ? company.tools : DEFAULT_COMPANY_TOOLS).length}
              )
            </button>
            <button
              type="button"
              onClick={() => {
                setInviteOpen((prev) => !prev);
                setToolsOpen(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Invite Collaborator ({company?.members.length ?? 1})
            </button>
            <button
              type="button"
              onClick={() => void handleSeedPodcastTemplate()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Add Podcast Delivery Blueprint
            </button>
            <button
              type="button"
              onClick={() => setAnalysisLaunchTarget({ type: "new-problem" })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              New Problem (5-Whys)
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingProcess(null);
                setBuilderOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              New Existing Process
            </button>
          </div>
        </div>

        {/* Company Tools & Software Links Drawer */}
        {toolsOpen && company && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                <Wrench className="h-3.5 w-3.5 text-sky-600" />
                Company Tools &amp; Software Links
              </h3>
              <span className="text-[11px] text-slate-500">
                Attach a URL to any tool — it becomes a clickable link everywhere
                that tool appears.
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(company.tools?.length
                ? company.tools
                : DEFAULT_COMPANY_TOOLS
              ).map((toolName) => {
                const url = resolveToolUrl(company, toolName);
                const isEditing = editingToolName === toolName;
                return (
                  <div
                    key={toolName}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {url ? (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Open ${toolName} (${url})`}
                          className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-bold text-sky-700 hover:text-sky-900 hover:underline"
                        >
                          <span className="truncate">{toolName}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="truncate text-xs font-bold text-slate-800">
                          {toolName}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingToolName(null);
                          } else {
                            setEditingToolName(toolName);
                            setDraftToolUrl(url ?? "");
                          }
                        }}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                          url
                            ? "bg-sky-50 text-sky-700 hover:bg-sky-100"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        <Link2 className="h-3 w-3" />
                        {url ? "Edit Link" : "Add Link"}
                      </button>
                    </div>
                    {url && !isEditing && (
                      <p className="mt-0.5 truncate text-[10px] text-slate-400">
                        {url}
                      </p>
                    )}
                    {isEditing && (
                      <div className="mt-2 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftToolUrl}
                          onChange={(e) => setDraftToolUrl(e.target.value)}
                          placeholder="https://app.example.com"
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveToolLinkInline(toolName)}
                          className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleAddCatalogToolForm}
              className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3"
            >
              <input
                type="text"
                required
                value={newToolName}
                onChange={(e) => setNewToolName(e.target.value)}
                placeholder="New tool / software name (e.g., Notion)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newToolUrl}
                onChange={(e) => setNewToolUrl(e.target.value)}
                placeholder="Link / URL (e.g., https://notion.so)"
                className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Tool
              </button>
            </form>
          </div>
        )}

        {/* Team & Cross-Domain Collaborator Drawer */}
        {inviteOpen && company && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                <Users className="h-3.5 w-3.5" />
                Company Team &amp; External Collaborators (Any Email Domain)
              </h3>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {company.members.map((m) => {
                const isPlaceholder =
                  m.status === "placeholder" || m.role === "placeholder";
                return (
                  <span
                    key={m.id ?? `${m.displayName}_${m.email}`}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                      isPlaceholder
                        ? "border-amber-200 bg-amber-50 text-amber-900"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <strong>{m.displayName}</strong>
                    {m.email && <span className="text-slate-400">{m.email}</span>}
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        isPlaceholder
                          ? "bg-amber-200/70 text-amber-900"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {isPlaceholder ? "Placeholder" : m.role}
                    </span>
                    {isPlaceholder && (
                      <button
                        type="button"
                        onClick={() => {
                          setInviteName(m.displayName);
                          setInviteEmail("");
                        }}
                        className="text-[10px] font-bold text-sky-700 underline"
                      >
                        Invite
                      </button>
                    )}
                  </span>
                );
              })}
            </div>

            <form
              onSubmit={handleInviteCollaborator}
              className="mt-3 flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Name (e.g., Enrique or Toby)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="collaborator@otherdomain.com"
                className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                Add Collaborator
              </button>
            </form>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {info && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {info}
        </div>
      )}

      {/* Filter Bar: All Processes vs Associated With Me */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs">
          <button
            type="button"
            onClick={() => setOnlyMine(false)}
            className={`rounded-lg px-3 py-1 transition ${
              !onlyMine
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            All Processes ({allActiveProcesses.length})
          </button>
          <button
            type="button"
            onClick={() => setOnlyMine(true)}
            className={`rounded-lg px-3 py-1 transition ${
              onlyMine
                ? "bg-sky-600 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            My Processes ({userDisplayName})
          </button>
        </div>
      </div>

      {/* High-Level Company Process Overview Diagram */}
      {company && processRunTrees.length > 0 && (
        <CompanyOverviewGraphSvg
          companyName={company.name}
          trees={processRunTrees}
          onSelectRun={(runId) => setSelectedRunId(runId)}
          onStartUpcoming={(proc, launchDate) =>
            void handleStartUpcomingEarly(proc, launchDate)
          }
        />
      )}

      {/* My Tasks Panel (Includes ALL Active Processes, Collapsible, Grouped Across Runs + One-time items) */}
      {visibleProcesses.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                {taskScope === "mine" ? "My Tasks" : "All Team Tasks"} (
                {groupedMyTasks.openGroups.length + openOneTimeHubItems.length}{" "}
                unique ·{" "}
                {myOwnedTasks.filter((t) => !t.completed).length +
                  openOneTimeHubItems.length}{" "}
                open)
              </h2>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setTaskScope("mine")}
                  className={`rounded-md px-2 py-0.5 ${
                    taskScope === "mine"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Mine ({allLiveRunTasks.filter((t) => t.ownedByMe && !t.completed).length})
                </button>
                <button
                  type="button"
                  onClick={() => setTaskScope("all")}
                  className={`rounded-md px-2 py-0.5 ${
                    taskScope === "all"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  All Team ({allLiveRunTasks.filter((t) => !t.completed).length})
                </button>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {visibleProcesses.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const allCollapsed = visibleProcesses.every(
                      (p) => collapsedTaskProcesses[p.id]
                    );
                    const next: Record<string, boolean> = {};
                    for (const p of visibleProcesses) {
                      next[p.id] = !allCollapsed;
                    }
                    setCollapsedTaskProcesses(next);
                  }}
                  className="text-[11px] font-semibold text-slate-400 hover:text-slate-700"
                >
                  {visibleProcesses.every((p) => collapsedTaskProcesses[p.id])
                    ? "Expand All"
                    : "Collapse All"}
                </button>
              )}
              {groupedMyTasks.completedGroups.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCompletedMyTasks((prev) => !prev)}
                  className="text-[11px] font-semibold text-slate-400 hover:text-slate-600"
                >
                  {showCompletedMyTasks ? "Hide" : "Show"} Completed (
                  {groupedMyTasks.completedGroups.length})
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {visibleProcesses.map((proc) => {
              const procGroup = groupedMyTasks.byProcess.find(
                (pg) => pg.processId === proc.id
              );
              const procOneTime = openOneTimeHubItems.filter(
                (ot) => ot.process.id === proc.id
              );
              const treeInfo = processRunTrees.find(
                (t) => t.process.id === proc.id
              );
              const procOpenRecurringCount = procGroup
                ? procGroup.streams.reduce(
                    (sum, sg) =>
                      sum +
                      sg.items.reduce(
                        (s2, g) => s2 + g.openInstances.length,
                        0
                      ),
                    0
                  )
                : 0;
              const totalProcOpen =
                procOpenRecurringCount + procOneTime.length;
              const isCollapsed = Boolean(collapsedTaskProcesses[proc.id]);

              return (
                <div
                  key={proc.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/40 px-3 py-2"
                >
                  {/* Collapsible Parent Process Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedTaskProcesses((prev) => ({
                          ...prev,
                          [proc.id]: !prev[proc.id],
                        }))
                      }
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-bold text-slate-900 hover:text-sky-700"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                      <span className="truncate">{proc.name}</span>
                      <span
                        className={`ml-1 rounded-full px-2 py-0.2 text-[10px] font-bold ${
                          totalProcOpen > 0
                            ? "bg-sky-100 text-sky-800"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {totalProcOpen > 0
                          ? `${totalProcOpen} open`
                          : "Caught up"}
                      </span>
                    </button>

                    {treeInfo?.nextOpenDate && procOpenRecurringCount === 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleStartUpcomingEarly(
                            proc,
                            treeInfo.nextOpenDate!
                          )
                        }
                        className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                      >
                        Start {formatShortDate(treeInfo.nextOpenDate)} Run
                      </button>
                    )}
                  </div>

                  {/* Nested One-time + Workstreams & Tasks under Parent Process */}
                  {!isCollapsed && (
                    <div className="mt-2 ml-2 border-l-2 border-slate-200 pl-3 space-y-2.5">
                      {procOneTime.length > 0 && (
                        <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/40 px-2.5 py-2">
                          <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-indigo-800">
                            <Sparkles className="h-3 w-3" />
                            One-time ({procOneTime.length})
                          </div>
                          <ul className="divide-y divide-indigo-100">
                            {procOneTime.map((ot) => (
                              <li
                                key={`${ot.kind}_${ot.id}`}
                                className="flex flex-wrap items-center justify-between gap-2 py-1"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleHubOneTimeItem(ot)
                                  }
                                  className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs"
                                >
                                  <Circle className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                                  <span className="truncate font-semibold text-slate-800">
                                    {ot.title}
                                  </span>
                                </button>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  {ot.streamName && (
                                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                                      {ot.streamName}
                                    </span>
                                  )}
                                  {ot.tool && company && (
                                    <ToolBadgeList
                                      company={company}
                                      toolText={ot.tool}
                                      variant="pill"
                                    />
                                  )}
                                  {ot.targetDate && (
                                    <span className="text-[10px] text-slate-500">
                                      Target {formatShortDate(ot.targetDate)}
                                    </span>
                                  )}
                                  {ot.sourceWorkshopId && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleOpenSourceWorkshop(
                                          ot.sourceWorkshopId!
                                        )
                                      }
                                      className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 hover:bg-indigo-200"
                                    >
                                      5-Whys ↗
                                    </button>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {(!procGroup || procGroup.streams.length === 0) &&
                        procOneTime.length === 0 && (
                          <p className="py-1 text-[11px] text-slate-400">
                            No open tasks in active runs for this process.
                          </p>
                        )}

                      {(procGroup?.streams ?? []).map((streamGroup) => {
                      const isSingleStandalone =
                        streamGroup.items.length === 1 &&
                        streamGroup.items[0].isStandaloneStream;

                      if (isSingleStandalone) {
                        const group = streamGroup.items[0];
                        return (
                          <div
                            key={group.key}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 transition ${
                              group.allOpenSelfBlocked ? "opacity-60" : ""
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <span
                                className={`block truncate text-xs font-bold ${
                                  group.allOpenSelfBlocked
                                    ? "text-slate-500"
                                    : "text-slate-800"
                                }`}
                              >
                                {group.title}
                              </span>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                                <span>
                                  {taskScope === "all" &&
                                  group.instances[0]?.ownerName
                                    ? `Owner: ${group.instances[0].ownerName} · `
                                    : ""}
                                  Next due {formatShortDate(group.earliestDue)}
                                </span>
                                {group.openInstances.some(
                                  (i) =>
                                    i.anchor === "calendar" &&
                                    i.dueDate < todayISO()
                                ) && (
                                  <span className="rounded bg-red-100 px-1.5 py-0.2 text-[10px] font-bold text-red-700">
                                    Overdue
                                  </span>
                                )}
                                {group.openInstances.some(
                                  (i) => i.anchor === "completion"
                                ) && (
                                  <span className="rounded bg-indigo-50 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-700">
                                    Open until completed
                                  </span>
                                )}
                                {group.anyReadyForApproval ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.2 text-[10px] font-bold text-blue-800">
                                    <ShieldCheck className="h-2.5 w-2.5" />
                                    Ready for Approval
                                  </span>
                                ) : (
                                  group.allOpenBlocked &&
                                  group.firstBlocker && (
                                    <span className="rounded bg-slate-200/70 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600">
                                      Waiting on: {group.firstBlocker}
                                    </span>
                                  )
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              {group.tool && company && (
                                <ToolBadgeList
                                  company={company}
                                  toolText={group.tool}
                                  variant="pill"
                                />
                              )}
                              {group.instances.map((inst) => {
                                const readyApproval =
                                  !inst.completed && inst.waitingOnlyForApproval;
                                const blockedByOther =
                                  !inst.completed &&
                                  !readyApproval &&
                                  inst.blockedByName !== null &&
                                  !inst.blockedBySelf;
                                const blockedBySelf =
                                  !inst.completed &&
                                  !readyApproval &&
                                  inst.blockedByName !== null &&
                                  inst.blockedBySelf;
                                const opensLineage =
                                  readyApproval ||
                                  blockedByOther ||
                                  blockedBySelf;
                                return (
                                  <div
                                    key={inst.run.id}
                                    className={`inline-flex items-center overflow-hidden rounded-lg border text-[11px] font-semibold ${
                                      inst.completed
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                        : readyApproval
                                          ? "border-blue-400 bg-blue-600 text-white shadow-2xs"
                                          : blockedByOther
                                            ? "border-blue-200 bg-blue-50/75 text-blue-700 hover:bg-blue-100/80"
                                            : blockedBySelf
                                              ? "border-slate-200 bg-slate-100 text-slate-500 hover:border-slate-300 hover:text-slate-700"
                                              : "border-sky-200 bg-sky-50 text-sky-800"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (opensLineage) {
                                          setApprovalModalTarget({
                                            runId: inst.run.id,
                                            processId: inst.process.id,
                                            streamId: inst.streamId,
                                            taskId: inst.taskId,
                                            title: inst.title,
                                          });
                                        } else {
                                          void handleToggleHubTask(inst);
                                        }
                                      }}
                                      title={
                                        readyApproval
                                          ? "Ready for Approval — click to open Approval modal"
                                          : blockedByOther
                                            ? `Waiting on ${inst.blockedByName} — click to inspect upstream lineage & approve`
                                            : blockedBySelf
                                              ? `Blocked by your own upstream step (${inst.blockedByName}) — click to view lineage`
                                              : `Toggle ${group.title} for ${formatShortDate(inst.run.launchDate)} run`
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-0.5 hover:bg-black/5"
                                    >
                                      {inst.completed ? (
                                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                      ) : readyApproval ? (
                                        <ShieldCheck className="h-3 w-3 text-white" />
                                      ) : (
                                        <Circle
                                          className={`h-3 w-3 ${
                                            blockedByOther
                                              ? "text-blue-400"
                                              : blockedBySelf
                                                ? "text-slate-400"
                                                : "text-sky-500"
                                          }`}
                                        />
                                      )}
                                      {formatShortDate(inst.run.launchDate)}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedRunId(inst.run.id)
                                      }
                                      title={`Open ${formatShortDate(inst.run.launchDate)} run`}
                                      className="border-l border-current/15 px-1.5 py-0.5 hover:bg-black/5"
                                    >
                                      →
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={streamGroup.streamId} className="space-y-1">
                          <div className="text-[11px] font-bold text-slate-500">
                            {streamGroup.streamName}
                          </div>
                          <ul className="ml-2 border-l border-slate-200 pl-3 divide-y divide-slate-100">
                            {streamGroup.items.map((group) => (
                              <li
                                key={group.key}
                                className={`flex flex-wrap items-center justify-between gap-2 py-2 transition ${
                                  group.allOpenSelfBlocked ? "opacity-60" : ""
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <span
                                    className={`block truncate text-xs font-semibold ${
                                      group.allOpenSelfBlocked
                                        ? "text-slate-500"
                                        : "text-slate-800"
                                    }`}
                                  >
                                    {group.title}
                                  </span>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                                    <span>
                                      {taskScope === "all" &&
                                      group.instances[0]?.ownerName
                                        ? `Owner: ${group.instances[0].ownerName} · `
                                        : ""}
                                      Next due{" "}
                                      {formatShortDate(group.earliestDue)}
                                    </span>
                                    {group.openInstances.some(
                                      (i) =>
                                        i.anchor === "calendar" &&
                                        i.dueDate < todayISO()
                                    ) && (
                                      <span className="rounded bg-red-100 px-1.5 py-0.2 text-[10px] font-bold text-red-700">
                                        Overdue
                                      </span>
                                    )}
                                    {group.openInstances.some(
                                      (i) => i.anchor === "completion"
                                    ) && (
                                      <span className="rounded bg-indigo-50 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-700">
                                        Open until completed
                                      </span>
                                    )}
                                    {group.anyReadyForApproval ? (
                                      <span className="inline-flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.2 text-[10px] font-bold text-blue-800">
                                        <ShieldCheck className="h-2.5 w-2.5" />
                                        Ready for Approval
                                      </span>
                                    ) : (
                                      group.allOpenBlocked &&
                                      group.firstBlocker && (
                                        <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-semibold text-slate-500">
                                          Waiting on: {group.firstBlocker}
                                        </span>
                                      )
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  {group.tool && company && (
                                    <ToolBadgeList
                                      company={company}
                                      toolText={group.tool}
                                      variant="pill"
                                    />
                                  )}
                                  {group.instances.map((inst) => {
                                    const readyApproval =
                                      !inst.completed &&
                                      inst.waitingOnlyForApproval;
                                    const blockedByOther =
                                      !inst.completed &&
                                      !readyApproval &&
                                      inst.blockedByName !== null &&
                                      !inst.blockedBySelf;
                                    const blockedBySelf =
                                      !inst.completed &&
                                      !readyApproval &&
                                      inst.blockedByName !== null &&
                                      inst.blockedBySelf;
                                    const opensLineage =
                                      readyApproval ||
                                      blockedByOther ||
                                      blockedBySelf;
                                    return (
                                      <div
                                        key={inst.run.id}
                                        className={`inline-flex items-center overflow-hidden rounded-lg border text-[11px] font-semibold ${
                                          inst.completed
                                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                            : readyApproval
                                              ? "border-blue-400 bg-blue-600 text-white shadow-2xs"
                                              : blockedByOther
                                                ? "border-blue-200 bg-blue-50/75 text-blue-700 hover:bg-blue-100/80"
                                                : blockedBySelf
                                                  ? "border-slate-200 bg-slate-100 text-slate-500 hover:border-slate-300 hover:text-slate-700"
                                                  : "border-sky-200 bg-sky-50 text-sky-800"
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (opensLineage) {
                                              setApprovalModalTarget({
                                                runId: inst.run.id,
                                                processId: inst.process.id,
                                                streamId: inst.streamId,
                                                taskId: inst.taskId,
                                                title: inst.title,
                                              });
                                            } else {
                                              void handleToggleHubTask(inst);
                                            }
                                          }}
                                          title={
                                            readyApproval
                                              ? "Ready for Approval — click to open Approval modal"
                                              : blockedByOther
                                                ? `Waiting on ${inst.blockedByName} — click to inspect upstream lineage & approve`
                                                : blockedBySelf
                                                  ? `Blocked by your own upstream step (${inst.blockedByName}) — click to view lineage`
                                                  : `Toggle completion for ${formatShortDate(inst.run.launchDate)} run`
                                          }
                                          className="inline-flex items-center gap-1 px-2 py-0.5 hover:bg-black/5"
                                        >
                                          {inst.completed ? (
                                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                          ) : readyApproval ? (
                                            <ShieldCheck className="h-3 w-3 text-white" />
                                          ) : (
                                            <Circle
                                              className={`h-3 w-3 ${
                                                blockedByOther
                                                  ? "text-blue-400"
                                                  : blockedBySelf
                                                    ? "text-slate-400"
                                                    : "text-sky-500"
                                              }`}
                                            />
                                          )}
                                          {formatShortDate(inst.run.launchDate)}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedRunId(inst.run.id)
                                          }
                                          title={`Open ${formatShortDate(inst.run.launchDate)} run`}
                                          className="border-l border-current/15 px-1.5 py-0.5 hover:bg-black/5"
                                        >
                                          →
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {showCompletedMyTasks && groupedMyTasks.completedGroups.length > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Completed ({groupedMyTasks.completedGroups.length})
              </span>
              <ul className="mt-1 divide-y divide-slate-100">
                {groupedMyTasks.completedGroups.map((group) => (
                  <li
                    key={group.key}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5 opacity-70"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-xs text-slate-500 line-through">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span className="truncate">{group.title}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {group.instances.map((inst) => (
                        <button
                          key={inst.run.id}
                          type="button"
                          onClick={() => void handleToggleHubTask(inst)}
                          title="Click to uncheck"
                          className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          ✓ {formatShortDate(inst.run.launchDate)}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Main Grid: Existing Processes (Blueprints) + Live Runs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="space-y-4 lg:col-span-7">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-600">
            <GitBranch className="h-4 w-4 text-sky-600" />
            Existing Company Processes ({visibleProcesses.length})
          </h2>

          {visibleProcesses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm font-bold text-slate-800">
                No existing processes mapped yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Start by loading your <strong>Podcast Delivery Process</strong>{" "}
                blueprint or create any repeatable company process from scratch.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSeedPodcastTemplate()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Load Podcast Delivery Blueprint
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProcess(null);
                    setBuilderOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Custom Process
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleProcesses.map((proc) => (
                <div
                  key={proc.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {proc.name}
                        </h3>
                        <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
                          {proc.cadence}
                        </span>
                        {countOpenOneTimeItems(proc) > 0 && (
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                            {countOpenOneTimeItems(proc)} One-time
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {proc.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProcess(proc);
                          setBuilderOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleArchiveProcess(proc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/50 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-100"
                        title="Delete process (archives safely)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Workstream Pills */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {proc.streams.map((s) => (
                      <span
                        key={s.id}
                        className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                      >
                        <strong>{s.name}</strong> · {s.ownerName}
                        {s.tool && company && (
                          <>
                            <span>(</span>
                            <ToolBadgeList
                              company={company}
                              toolText={s.tool}
                              variant="inline"
                            />
                            <span>)</span>
                          </>
                        )}{" "}
                        · {s.tasks.length} tasks
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        const isCompletion =
                          proc.schedule?.recurrenceAnchor === "completion";
                        const nextDate = isCompletion
                          ? todayISO()
                          : getNextScheduledDates(
                              proc.schedule,
                              todayISO(),
                              1
                            )[0] ?? todayISO();
                        setLaunchingProcess(proc);
                        setRunTitle(
                          `${proc.name} — ${formatShortDate(nextDate)}`
                        );
                        setRunLaunchDate(nextDate);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-700"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Start Live Run
                    </button>
                    {proc.schedule &&
                      proc.schedule.frequency !== "on-demand" &&
                      proc.schedule.recurrenceAnchor !== "completion" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleBatchScheduleRuns(proc, 4)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                          title="Pre-schedule the next 4 recurring dates so you can record/work streams early"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          Schedule Next 4
                        </button>
                      )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setAnalysisLaunchTarget({ type: "process", proc })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      Analyse with 5-Whys
                    </button>
                  </div>
                </div>
              ))}

              {archivedProcesses.length > 0 && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowArchived((prev) => !prev)}
                    className="text-xs font-semibold text-slate-400 hover:text-slate-600"
                  >
                    {showArchived ? "Hide" : "Show"} Archived Processes (
                    {archivedProcesses.length})
                  </button>
                  {showArchived && (
                    <div className="mt-2 space-y-2">
                      {archivedProcesses.map((proc) => (
                        <div
                          key={proc.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-100/70 px-4 py-2.5 text-xs text-slate-600"
                        >
                          <span className="font-semibold">{proc.name}</span>
                          <button
                            type="button"
                            onClick={() => void handleRestoreProcess(proc)}
                            className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline"
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" />
                            Restore
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: File-Tree Live Process Runs (Active + Single Next Open Item) */}
        <section className="space-y-4 lg:col-span-5">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-600">
            <Calendar className="h-4 w-4 text-indigo-600" />
            Live Process Runs ({runs.length})
          </h2>

          {processRunTrees.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              Create an existing process blueprint to see its live and next
              scheduled runs here.
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="space-y-4">
                {processRunTrees.map(({ process: proc, runs: procRuns, nextOpenDate }) => {
                  const isCollapsed = Boolean(collapsedTrees[proc.id]);
                  const hasChildren = procRuns.length > 0 || nextOpenDate !== null;
                  return (
                    <div key={proc.id}>
                      {/* Parent Tree Node: Process */}
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedTrees((prev) => ({
                            ...prev,
                            [proc.id]: !prev[proc.id],
                          }))
                        }
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {isCollapsed ? (
                            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <FolderOpen className="h-4 w-4 shrink-0 text-sky-600" />
                          <span className="truncate text-sm font-bold text-slate-900">
                            {proc.name}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {proc.cadence}
                        </span>
                      </button>

                      {/* Indented Tree Children */}
                      {!isCollapsed && (
                        <div className="ml-4 mt-1 border-l-2 border-slate-200 pl-3">
                          {!hasChildren ? (
                            <p className="py-1.5 text-xs text-slate-400">
                              No active runs yet.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {procRuns.map((r) => (
                                <div
                                  key={r.id}
                                  className="relative flex items-center"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="mr-2 h-px w-3 shrink-0 bg-slate-300"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setSelectedRunId(r.id)}
                                    className="flex flex-1 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition hover:border-sky-300 hover:bg-sky-50/40"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="font-mono text-xs font-bold text-slate-900">
                                          {formatShortDate(r.launchDate)}
                                        </span>
                                        <span className="truncate text-xs font-medium text-slate-600">
                                          {r.title}
                                        </span>
                                      </div>
                                    </div>
                                    <span
                                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                        r.status === "Completed"
                                          ? "bg-emerald-100 text-emerald-800"
                                          : r.status === "Awaiting Approval"
                                            ? "bg-purple-100 text-purple-800"
                                            : "bg-sky-100 text-sky-800"
                                      }`}
                                    >
                                      {r.status}
                                    </span>
                                  </button>
                                </div>
                              ))}

                              {/* Single Next Open Scheduled Item */}
                              {nextOpenDate && (
                                <div className="relative flex items-center">
                                  <span
                                    aria-hidden="true"
                                    className="mr-2 h-px w-3 shrink-0 bg-slate-300"
                                  />
                                  <div className="flex flex-1 items-center justify-between gap-2 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 px-3 py-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                      <span className="font-mono text-xs font-bold text-indigo-700">
                                        {formatShortDate(nextOpenDate)}
                                      </span>
                                      <span className="truncate text-xs text-slate-500">
                                        Next Open Run
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleStartUpcomingEarly(
                                          proc,
                                          nextOpenDate
                                        )
                                      }
                                      className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                                    >
                                      Start Early
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Modal: Process Blueprint Builder */}
      {builderOpen && company && (
        <ProcessBuilderModal
          company={company}
          initialProcess={editingProcess}
          defaultOwnerName={userDisplayName}
          onAddPerson={handleAddPersonInline}
          onAddTool={handleAddToolInline}
          onSave={(proc) => saveProcessDoc(activeCompanyId, proc)}
          onClose={() => {
            setBuilderOpen(false);
            setEditingProcess(null);
          }}
        />
      )}

      {/* Modal: Upstream Lineage & Approval */}
      {approvalModalTarget &&
        company &&
        (() => {
          const modalRun = runs.find(
            (r) => r.id === approvalModalTarget.runId
          );
          const modalProc = processes.find(
            (p) => p.id === approvalModalTarget.processId
          );
          if (!modalRun || !modalProc) return null;
          return (
            <UpstreamApprovalModal
              company={company}
              process={modalProc}
              run={modalRun}
              targetStreamId={approvalModalTarget.streamId}
              targetTaskId={approvalModalTarget.taskId}
              targetTitle={approvalModalTarget.title}
              currentUserUid={user.uid}
              currentUserName={userDisplayName}
              currentUserEmail={user.email ?? ""}
              onUpdateRun={(updated) =>
                updateProcessRun(activeCompanyId, updated)
              }
              onOpenFullRun={() => setSelectedRunId(modalRun.id)}
              onClose={() => setApprovalModalTarget(null)}
            />
          );
        })()}

      {/* Modal: Start Company 5-Whys Analysis (Solo vs Team) */}
      {analysisLaunchTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setAnalysisLaunchTarget(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900">
                {analysisLaunchTarget.type === "new-problem"
                  ? "New Problem → One Initiative"
                  : `Improve Process · ${analysisLaunchTarget.proc.name}`}
              </span>
              <h3 className="mt-1.5 text-base font-bold text-slate-900">
                How would you like to run this 5-Whys analysis?
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Private to <strong>{company?.name}</strong> members. At the end,
                your ranked actions branch straight into your company plan.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLaunchCompanyAnalysis("solo")}
                className="rounded-xl border-2 border-indigo-200 bg-indigo-50/50 p-4 text-left transition hover:border-indigo-400 hover:bg-indigo-50 disabled:opacity-50"
              >
                <span className="block text-sm font-bold text-indigo-950">
                  Just Me (Solo)
                </span>
                <span className="mt-1 block text-[11px] text-slate-600">
                  Skip voting &amp; timers. Write directly with Gemini
                  synthesis, then send actions to plan.
                </span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLaunchCompanyAnalysis("team")}
                className="rounded-xl border-2 border-sky-200 bg-sky-50/50 p-4 text-left transition hover:border-sky-400 hover:bg-sky-50 disabled:opacity-50"
              >
                <span className="block text-sm font-bold text-sky-950">
                  With My Team
                </span>
                <span className="mt-1 block text-[11px] text-slate-600">
                  Full collaborative room with company members, voting, and
                  Borda stack ranking.
                </span>
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setAnalysisLaunchTarget(null)}
                className="rounded-xl border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Launch Live Process Run */}
      {launchingProcess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleStartRun}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              Start Live Run: {launchingProcess.name}
            </h3>
            <p className="text-xs text-slate-500">
              Pick the target Launch Day (T0) — all pre-launch and post-launch
              stream dates (e.g. T-5 recording, T+1 backfill, T+7 viral embed)
              will calculate automatically.
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Run / Episode Title
              </label>
              <input
                type="text"
                required
                value={runTitle}
                onChange={(e) => setRunTitle(e.target.value)}
                placeholder="e.g., Episode #42 — Process Debt"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Launch Day (T0)
              </label>
              <input
                type="date"
                required
                value={runLaunchDate}
                onChange={(e) => setRunLaunchDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLaunchingProcess(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {busy ? "Starting..." : "Launch Process Run"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
