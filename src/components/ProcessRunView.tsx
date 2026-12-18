import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Edit3,
  ExternalLink,
  FileText,
  Flag,
  Layers,
  Link2,
  Plus,
  ShieldCheck,
  Square,
  Trash2,
  User,
  Wrench,
  X,
} from "lucide-react";
import type {
  CompanyDoc,
  ProcessDoc,
  ProcessRunDoc,
  ProcessTaskTemplate,
  StreamColor,
  StreamRunState,
  StreamRunStatus,
  TaskRunState,
} from "../types/process";
import { addDaysISO, formatShortDate, generateId, todayISO } from "../utils/dates";
import { getVisibleTasksForRun } from "../utils/processMerge";
import {
  hasLaterRunConsumedItem,
  resolveStreamInstance,
  resolveTaskInstance,
} from "../utils/recurrence";
import { computeNextDueDate } from "../utils/schedule";
import { OneTimePanel } from "./OneTimePanel";
import { resolveToolUrl, ToolBadgeList } from "./ProcessPickers";
import { ProcessRunGraphSvg } from "./ProcessRunGraphSvg";

interface ProcessRunViewProps {
  company: CompanyDoc;
  companyName: string;
  process: ProcessDoc;
  run: ProcessRunDoc;
  siblingRuns: ProcessRunDoc[];
  nextOpenDate: string | null;
  currentUserLabel: string;
  onSelectRun: (runId: string) => void;
  onStartNextOpen: (launchDate: string) => void;
  onUpdateRun: (updated: ProcessRunDoc) => Promise<void>;
  onUpdateProcess: (updated: ProcessDoc) => Promise<void>;
  onBack: () => void;
  onLaunchWorkshop: (
    streamId?: string,
    streamName?: string,
    seedNote?: string
  ) => void;
  onOpenSourceWorkshop?: (workshopId: string) => void;
}

const STREAM_BORDER: Record<StreamColor, string> = {
  sky: "border-l-sky-500",
  indigo: "border-l-indigo-500",
  teal: "border-l-teal-500",
  amber: "border-l-amber-500",
  emerald: "border-l-emerald-500",
};

function formatOffsetBadge(offset: number): string {
  if (offset === 0) return "Launch Day (T0)";
  return offset > 0 ? `T+${offset}d` : `T${offset}d`;
}

export function ProcessRunView({
  company,
  companyName,
  process,
  run,
  siblingRuns,
  nextOpenDate,
  currentUserLabel,
  onSelectRun,
  onStartNextOpen,
  onUpdateRun,
  onUpdateProcess,
  onBack,
  onLaunchWorkshop,
  onOpenSourceWorkshop,
}: ProcessRunViewProps) {
  const [selectedStreamId, setSelectedStreamId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"streams" | "by-tool">("streams");
  const [onlyMyTasks, setOnlyMyTasks] = useState(false);

  const sortedSiblings = useMemo(
    () =>
      [...siblingRuns].sort((a, b) => a.launchDate.localeCompare(b.launchDate)),
    [siblingRuns]
  );
  const currentRunIdx = sortedSiblings.findIndex((r) => r.id === run.id);
  const prevRun = currentRunIdx > 0 ? sortedSiblings[currentRunIdx - 1] : null;
  const nextRun =
    currentRunIdx >= 0 && currentRunIdx < sortedSiblings.length - 1
      ? sortedSiblings[currentRunIdx + 1]
      : null;

  const isOwnedByMe = (ownerStr?: string) => {
    if (!ownerStr) return false;
    const meLower = currentUserLabel.toLowerCase();
    const firstWord = meLower.split(" ")[0];
    const lower = ownerStr.toLowerCase();
    return (
      lower.includes(meLower) ||
      (firstWord.length >= 3 && lower.includes(firstWord))
    );
  };
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>(
    {}
  );

  // Inline Task / Sub-Step Editor modal state
  const [editingTarget, setEditingTarget] = useState<{
    streamId: string;
    task: ProcessTaskTemplate | null; // null = adding new step to stream
  } | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftOwner, setDraftOwner] = useState("");
  const [draftTool, setDraftTool] = useState("");
  const [draftOffset, setDraftOffset] = useState(0);
  const [draftInstructions, setDraftInstructions] = useState("");
  const [draftLinkUrl, setDraftLinkUrl] = useState("");
  const [draftChecklistText, setDraftChecklistText] = useState("");
  const [savingTask, setSavingTask] = useState(false);

  // Improvement Flag / Bookmark modal state (for stream or individual task)
  const [flagTarget, setFlagTarget] = useState<{
    streamId: string;
    taskId?: string;
    label: string;
    existingNote: string;
  } | null>(null);
  const [flagNoteDraft, setFlagNoteDraft] = useState("");
  const [savingFlag, setSavingFlag] = useState(false);

  const tasksByTool = useMemo(() => {
    const groups = new Map<
      string,
      Array<{
        streamId: string;
        streamName: string;
        taskId: string;
        title: string;
        ownerName: string;
        dayOffset: number;
        completed: boolean;
        prereqDone: boolean;
        streamStatus: StreamRunStatus;
      }>
    >();
    for (const stream of process.streams) {
      const prereq = stream.dependsOnStreamId
        ? process.streams.find((s) => s.id === stream.dependsOnStreamId)
        : null;
      const prereqDone =
        !prereq || run.streamStates[prereq.id]?.status === "Completed";
      const streamStatus =
        run.streamStates[stream.id]?.status ??
        (stream.dependsOnStreamId ? "Pending" : "In Progress");

      for (const task of getVisibleTasksForRun(stream, run.launchDate)) {
        const effectiveOwner = task.ownerName || stream.ownerName;
        if (onlyMyTasks && !isOwnedByMe(effectiveOwner)) continue;
        const rawTools =
          task.tools && task.tools.length > 0
            ? task.tools
            : task.tool
              ? task.tool
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
              : stream.tools && stream.tools.length > 0
                ? stream.tools
                : stream.tool
                  ? stream.tool
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                  : ["General / No Tool"];
        for (const key of rawTools) {
          const list = groups.get(key) ?? [];
          list.push({
            streamId: stream.id,
            streamName: stream.name,
            taskId: task.id,
            title: task.title,
            ownerName: task.ownerName || stream.ownerName,
            dayOffset: task.dayOffset,
            completed: Boolean(
              run.streamStates[stream.id]?.tasks[task.id]?.completed
            ),
            prereqDone,
            streamStatus,
          });
          groups.set(key, list);
        }
      }
    }
    return Array.from(groups.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );
  }, [process.streams, run.streamStates, onlyMyTasks, currentUserLabel]);

  function recomputeRun(nextStates: Record<string, StreamRunState>): ProcessRunDoc {
    const resolved: Record<string, StreamRunState> = { ...nextStates };
    for (const stream of process.streams) {
      const state = resolved[stream.id] ?? { status: "Pending", tasks: {} };
      if (state.status === "Pending" && stream.dependsOnStreamId) {
        const prereqState = resolved[stream.dependsOnStreamId];
        if (prereqState?.status === "Completed") {
          resolved[stream.id] = { ...state, status: "In Progress" };
        }
      }
    }

    const statuses = process.streams.map(
      (s) => resolved[s.id]?.status ?? "Pending"
    );
    const allCompleted = statuses.every((st) => st === "Completed");
    const anyAwaiting = statuses.some((st) => st === "Awaiting Approval");

    const { completedAt: _prevCompletedAt, ...runWithoutCompleted } = run;
    return {
      ...runWithoutCompleted,
      status: allCompleted
        ? "Completed"
        : anyAwaiting
          ? "Awaiting Approval"
          : "In Progress",
      ...(allCompleted
        ? { completedAt: run.completedAt || todayISO() }
        : {}),
      streamStates: resolved,
    };
  }

  /**
   * Toggle task completion (supports both checking AND unchecking cleanly
   * without writing `undefined` fields to Firestore!).
   */
  async function toggleTask(streamId: string, taskId: string) {
    const stream = process.streams.find((s) => s.id === streamId);
    if (!stream) return;

    const currentState: StreamRunState = run.streamStates[streamId] ?? {
      status: "In Progress",
      tasks: {},
    };
    const prevTask = currentState.tasks[taskId] ?? { completed: false };
    const nextCompleted = !prevTask.completed;
    const today = todayISO();
    const taskTemplate = stream.tasks.find((t) => t.id === taskId);
    const inst = taskTemplate
      ? resolveTaskInstance({
          process,
          stream,
          task: taskTemplate,
          run,
          runs: siblingRuns,
        })
      : null;
    const resolvedDue = inst?.dueDate ?? addDaysISO(run.launchDate, stream.dayOffset);
    const resolvedAnchor = inst?.anchor ?? (process.schedule?.recurrenceAnchor ?? "calendar");
    const computedNext = nextCompleted
      ? computeNextDueDate({
          schedule: process.schedule,
          anchor: resolvedAnchor,
          previousDueDate: resolvedDue,
          completionDate: today,
        })
      : hasLaterRunConsumedItem({
            processId: process.id,
            streamId,
            taskId,
            runLaunchDate: run.launchDate,
            runs: siblingRuns,
          })
        ? prevTask.nextDueDate ?? null
        : null;

    const nextTaskState: TaskRunState = nextCompleted
      ? {
          completed: true,
          completedBy: currentUserLabel,
          completedAt: today,
          dueDate: resolvedDue,
          anchor: resolvedAnchor,
          ...(computedNext ? { nextDueDate: computedNext } : {}),
          ...(prevTask.checklistDone
            ? { checklistDone: prevTask.checklistDone }
            : {}),
        }
      : {
          completed: false,
          dueDate: resolvedDue,
          anchor: resolvedAnchor,
          ...(computedNext ? { nextDueDate: computedNext } : {}),
          ...(prevTask.checklistDone
            ? { checklistDone: prevTask.checklistDone }
            : {}),
        };

    const nextTasks: Record<string, TaskRunState> = {
      ...currentState.tasks,
      [taskId]: nextTaskState,
    };

    const visibleInRun = getVisibleTasksForRun(stream, run.launchDate);
    const allTasksDone =
      visibleInRun.length > 0 &&
      visibleInRun.every((t) => nextTasks[t.id]?.completed);

    const hasDependents = process.streams.some(
      (other) => other.dependsOnStreamId === stream.id
    );
    const needsApproval = stream.requiresApproval || hasDependents;

    let nextStreamStatus: StreamRunStatus = "In Progress";
    if (allTasksDone) {
      nextStreamStatus = needsApproval ? "Awaiting Approval" : "Completed";
    }

    const nextStreamState: StreamRunState = {
      status: nextStreamStatus,
      tasks: nextTasks,
      ...(currentState.note ? { note: currentState.note } : {}),
      ...(nextStreamStatus === "Completed"
        ? {
            completedAt: currentState.completedAt || todayISO(),
            ...(currentState.approvedBy
              ? { approvedBy: currentState.approvedBy }
              : {}),
          }
        : {}),
    };

    const updated = recomputeRun({
      ...run.streamStates,
      [streamId]: nextStreamState,
    });
    await onUpdateRun(updated);
  }

  async function toggleSubChecklistItem(
    streamId: string,
    taskId: string,
    idx: number
  ) {
    const currentState: StreamRunState = run.streamStates[streamId] ?? {
      status: "In Progress",
      tasks: {},
    };
    const prevTask = currentState.tasks[taskId] ?? { completed: false };
    const key = String(idx);
    const prevMap = prevTask.checklistDone ?? {};
    const nextMap = { ...prevMap, [key]: !prevMap[key] };

    const updated = recomputeRun({
      ...run.streamStates,
      [streamId]: {
        ...currentState,
        tasks: {
          ...currentState.tasks,
          [taskId]: {
            ...prevTask,
            checklistDone: nextMap,
          },
        },
      },
    });
    await onUpdateRun(updated);
  }

  async function changeStreamStatus(
    streamId: string,
    nextStatus: StreamRunStatus
  ) {
    const currentState: StreamRunState = run.streamStates[streamId] ?? {
      status: "In Progress",
      tasks: {},
    };
    const nextStreamState: StreamRunState = {
      status: nextStatus,
      tasks: currentState.tasks,
      ...(currentState.note ? { note: currentState.note } : {}),
      ...(nextStatus === "Completed"
        ? {
            approvedBy: currentState.approvedBy || currentUserLabel,
            completedAt: currentState.completedAt || todayISO(),
          }
        : {}),
    };
    const updated = recomputeRun({
      ...run.streamStates,
      [streamId]: nextStreamState,
    });
    await onUpdateRun(updated);
  }

  async function startStreamEarly(streamId: string) {
    const currentState: StreamRunState = run.streamStates[streamId] ?? {
      status: "Pending",
      tasks: {},
    };
    const updated = recomputeRun({
      ...run.streamStates,
      [streamId]: {
        ...currentState,
        status: "In Progress",
        note: `Started early on ${formatShortDate(todayISO())}`,
      },
    });
    await onUpdateRun(updated);
  }

  async function approveStream(streamId: string) {
    await changeStreamStatus(streamId, "Completed");
  }

  function openTaskEditor(streamId: string, task: ProcessTaskTemplate | null) {
    const stream = process.streams.find((s) => s.id === streamId);
    setEditingTarget({ streamId, task });
    if (task) {
      setDraftTitle(task.title);
      setDraftOwner(task.ownerName || stream?.ownerName || "");
      setDraftTool(task.tool || stream?.tool || "");
      setDraftOffset(task.dayOffset);
      setDraftInstructions(task.instructions ?? "");
      setDraftLinkUrl(task.linkUrl ?? "");
      setDraftChecklistText((task.checklist ?? []).join("\n"));
    } else {
      setDraftTitle("");
      setDraftOwner(stream?.ownerName || currentUserLabel);
      setDraftTool(stream?.tool || "");
      setDraftOffset(stream?.dayOffset ?? 0);
      setDraftInstructions("");
      setDraftLinkUrl("");
      setDraftChecklistText("");
    }
  }

  async function handleSaveTaskEditor(e: FormEvent) {
    e.preventDefault();
    if (!editingTarget || !draftTitle.trim()) return;
    setSavingTask(true);
    try {
      const checklist = draftChecklistText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const cleanTask: ProcessTaskTemplate = {
        id: editingTarget.task?.id ?? generateId("task"),
        title: draftTitle.trim(),
        ownerName: draftOwner.trim() || currentUserLabel,
        tool: draftTool.trim(),
        dayOffset: Number(draftOffset) || 0,
        requiresApproval: editingTarget.task?.requiresApproval ?? false,
        ...(draftInstructions.trim()
          ? { instructions: draftInstructions.trim() }
          : {}),
        ...(draftLinkUrl.trim() ? { linkUrl: draftLinkUrl.trim() } : {}),
        ...(checklist.length > 0 ? { checklist } : {}),
      };

      const updatedProcess: ProcessDoc = {
        ...process,
        streams: process.streams.map((s) => {
          if (s.id !== editingTarget.streamId) return s;
          const exists = s.tasks.some((t) => t.id === cleanTask.id);
          return {
            ...s,
            tasks: exists
              ? s.tasks.map((t) => (t.id === cleanTask.id ? cleanTask : t))
              : [...s.tasks, cleanTask],
          };
        }),
      };
      await onUpdateProcess(updatedProcess);

      // If newly added task on an already Completed stream, ensure it shows up as incomplete
      if (!editingTarget.task) {
        const currentState: StreamRunState =
          run.streamStates[editingTarget.streamId] ?? {
            status: "In Progress",
            tasks: {},
          };
        const updatedRun = recomputeRun({
          ...run.streamStates,
          [editingTarget.streamId]: {
            ...currentState,
            status:
              currentState.status === "Completed"
                ? "In Progress"
                : currentState.status,
            tasks: {
              ...currentState.tasks,
              [cleanTask.id]: { completed: false },
            },
          },
        });
        await onUpdateRun(updatedRun);
      }

      setEditingTarget(null);
    } finally {
      setSavingTask(false);
    }
  }

  async function handleSaveImprovementFlag(e: FormEvent) {
    e.preventDefault();
    if (!flagTarget || !flagNoteDraft.trim()) return;
    setSavingFlag(true);
    try {
      const flagObj = {
        note: flagNoteDraft.trim(),
        flaggedBy: currentUserLabel,
        flaggedAt: new Date().toISOString(),
      };
      const updatedProcess: ProcessDoc = {
        ...process,
        streams: process.streams.map((s) => {
          if (s.id !== flagTarget.streamId) return s;
          if (flagTarget.taskId) {
            return {
              ...s,
              tasks: s.tasks.map((t) =>
                t.id === flagTarget.taskId
                  ? { ...t, improvementFlag: flagObj }
                  : t
              ),
            };
          }
          return { ...s, improvementFlag: flagObj };
        }),
      };
      await onUpdateProcess(updatedProcess);
      setFlagTarget(null);
      setFlagNoteDraft("");
    } finally {
      setSavingFlag(false);
    }
  }

  async function handleClearImprovementFlag(
    streamId: string,
    taskId?: string
  ) {
    const updatedProcess: ProcessDoc = {
      ...process,
      streams: process.streams.map((s) => {
        if (s.id !== streamId) return s;
        if (taskId) {
          return {
            ...s,
            tasks: s.tasks.map((t) =>
              t.id === taskId ? { ...t, improvementFlag: null } : t
            ),
          };
        }
        return { ...s, improvementFlag: null };
      }),
    };
    await onUpdateProcess(updatedProcess);
  }

  async function handleDeleteTask(streamId: string, taskId: string) {
    if (!window.confirm("Remove this task step from the process?")) return;
    const updatedProcess: ProcessDoc = {
      ...process,
      streams: process.streams.map((s) =>
        s.id === streamId
          ? { ...s, tasks: s.tasks.filter((t) => t.id !== taskId) }
          : s
      ),
    };
    await onUpdateProcess(updatedProcess);
  }

  async function handleAddFlagToOneTime(
    streamName: string,
    note: string,
    ownerName: string
  ) {
    const newOneTime = {
      id: generateId("ott"),
      title: note.trim() || `Improve ${streamName}`,
      ownerName: ownerName || currentUserLabel,
      streamTag: streamName,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    await onUpdateProcess({
      ...process,
      oneTimeTasks: [...(process.oneTimeTasks ?? []), newOneTime],
    });
  }

  const totalTasks = process.streams.reduce(
    (sum, s) => sum + getVisibleTasksForRun(s, run.launchDate).length,
    0
  );
  const completedTasks = process.streams.reduce(
    (sum, s) =>
      sum +
      getVisibleTasksForRun(s, run.launchDate).filter(
        (t) => run.streamStates[s.id]?.tasks[t.id]?.completed
      ).length,
    0
  );
  const pct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {companyName} Processes
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900">{run.title}</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                run.status === "Completed"
                  ? "bg-emerald-100 text-emerald-800"
                  : run.status === "Awaiting Approval"
                    ? "bg-purple-100 text-purple-800"
                    : "bg-sky-100 text-sky-800"
              }`}
            >
              {run.status}
            </span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>
              Blueprint: <strong>{process.name}</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-sky-600" />
              Launch Day (T0): <strong>{formatShortDate(run.launchDate)}</strong>
            </span>
            <span>
              Progress:{" "}
              <strong>
                {totalTasks > 0
                  ? `${completedTasks}/${totalTasks} tasks (${pct}%)`
                  : `${process.streams.filter((s) => run.streamStates[s.id]?.status === "Completed").length}/${process.streams.length} workstreams (${
                      process.streams.length > 0
                        ? Math.round(
                            (process.streams.filter(
                              (s) =>
                                run.streamStates[s.id]?.status === "Completed"
                            ).length /
                              process.streams.length) *
                              100
                          )
                        : 0
                    }%)`}
              </strong>
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Previous / Next Calendar Run Navigation */}
          <div className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold">
            <button
              type="button"
              disabled={!prevRun}
              onClick={() => prevRun && onSelectRun(prevRun.id)}
              className="inline-flex items-center gap-1 border-r border-slate-200 px-2.5 py-2 text-slate-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-35"
              title={
                prevRun
                  ? `Previous: ${formatShortDate(prevRun.launchDate)}`
                  : "No previous run"
              }
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {prevRun ? formatShortDate(prevRun.launchDate) : "Prev"}
            </button>
            {nextRun ? (
              <button
                type="button"
                onClick={() => onSelectRun(nextRun.id)}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-slate-700 hover:bg-white"
                title={`Next: ${formatShortDate(nextRun.launchDate)}`}
              >
                {formatShortDate(nextRun.launchDate)}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : process.schedule?.recurrenceAnchor === "completion" ? (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-2 text-[11px] text-indigo-600"
                title="After-completion cadence: next run spawns automatically on completion"
              >
                Next run on completion
              </span>
            ) : nextOpenDate ? (
              <button
                type="button"
                onClick={() => onStartNextOpen(nextOpenDate)}
                className="inline-flex items-center gap-1 bg-indigo-50 px-2.5 py-2 text-indigo-700 hover:bg-indigo-100"
                title={`Start next scheduled run (${formatShortDate(nextOpenDate)})`}
              >
                Start {formatShortDate(nextOpenDate)}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-2 text-slate-400">
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onLaunchWorkshop()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            <Wrench className="h-3.5 w-3.5" />
            Analyse with 5-Whys
          </button>
        </div>
      </div>

      {/* Top Process-Level One-time Panel (separate from weekly runs) */}
      <OneTimePanel
        company={company}
        process={process}
        currentUserLabel={currentUserLabel}
        onUpdateProcess={onUpdateProcess}
        onOpenWorkshop={onOpenSourceWorkshop}
      />

      {/* Multi-Level Process Flow SVG Graph */}
      <ProcessRunGraphSvg
        companyName={companyName}
        process={process}
        run={run}
        runs={siblingRuns}
        selectedStreamId={selectedStreamId}
        onSelectStream={setSelectedStreamId}
        onToggleTask={(sId, tId) => void toggleTask(sId, tId)}
      />

      {/* View Switcher: Only My Tasks + By Workstream vs Batched by Tool */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          {viewMode === "streams"
            ? onlyMyTasks
              ? `My Tasks Only (${currentUserLabel})`
              : "Workstreams & Individual Roll-Up Tasks"
            : "Tasks Batched by Tool / Software"}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyMyTasks((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              onlyMyTasks
                ? "border-sky-600 bg-sky-600 text-white shadow-2xs"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <User className="h-3.5 w-3.5" />
            {onlyMyTasks ? "Showing My Tasks Only" : "Show My Tasks Only"}
          </button>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold shadow-2xs">
          <button
            type="button"
            onClick={() => setViewMode("streams")}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1 transition ${
              viewMode === "streams"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            By Workstream
          </button>
          <button
            type="button"
            onClick={() => setViewMode("by-tool")}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1 transition ${
              viewMode === "by-tool"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            Batch by Tool
          </button>
        </div>
        </div>
      </div>

      {viewMode === "by-tool" ? (
        <div className="space-y-4">
          {tasksByTool.map(([toolName, items]) => {
            const doneCount = items.filter((i) => i.completed).length;
            return (
              <div
                key={toolName}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Wrench className="h-4 w-4 text-indigo-600" />
                    {(() => {
                      const toolUrl = resolveToolUrl(company, toolName);
                      return toolUrl ? (
                        <a
                          href={toolUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Open ${toolName} (${toolUrl})`}
                          className="inline-flex items-center gap-1 text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900"
                        >
                          {toolName}
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        toolName
                      );
                    })()}
                  </h4>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                    {doneCount}/{items.length} done
                  </span>
                </div>
                <ul className="mt-2.5 space-y-2">
                  {items.map((item) => (
                    <li key={`${item.streamId}_${item.taskId}`}>
                      <button
                        type="button"
                        disabled={!item.prereqDone && item.streamStatus === "Pending"}
                        onClick={() => void toggleTask(item.streamId, item.taskId)}
                        className="flex w-full items-start gap-2.5 rounded-lg p-1.5 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {item.completed ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                        )}
                        <div className="min-w-0 flex-1">
                          <span
                            className={`block text-xs font-medium ${
                              item.completed
                                ? "text-slate-400 line-through"
                                : "text-slate-800"
                            }`}
                          >
                            {item.title}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-slate-400">
                            {item.streamName} · {item.ownerName} ·{" "}
                            {formatShortDate(
                              addDaysISO(run.launchDate, item.dayOffset)
                            )}
                          </span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        /* Single-Column Workstream Cards with Inline Editing & Task Metadata */
        <div className="space-y-4">
          {process.streams.map((stream) => {
            const state: StreamRunState = run.streamStates[stream.id] ?? {
              status: stream.dependsOnStreamId ? "Pending" : "In Progress",
              tasks: {},
            };
            const prereq = stream.dependsOnStreamId
              ? process.streams.find((s) => s.id === stream.dependsOnStreamId)
              : null;
            const prereqDone =
              !prereq || run.streamStates[prereq.id]?.status === "Completed";
            const streamInst = resolveStreamInstance({
              process,
              stream,
              run,
              runs: siblingRuns,
            });
            const targetDue = streamInst.dueDate;
            const hasDependents = process.streams.some(
              (other) => other.dependsOnStreamId === stream.id
            );
            const needsApproval = stream.requiresApproval || hasDependents;
            const isSelected = selectedStreamId === stream.id;

            const runTasks = getVisibleTasksForRun(stream, run.launchDate).filter(
              (t) =>
                resolveTaskInstance({
                  process,
                  stream,
                  task: t,
                  run,
                  runs: siblingRuns,
                }).visible
            );
            const isStandaloneStream = runTasks.length === 0;
            const visibleTasks = onlyMyTasks
              ? runTasks.filter((t) =>
                  isOwnedByMe(t.ownerName || stream.ownerName)
                )
              : runTasks;
            if (
              onlyMyTasks &&
              (isStandaloneStream
                ? !isOwnedByMe(stream.ownerName)
                : visibleTasks.length === 0)
            ) {
              return null;
            }

            return (
              <div
                key={stream.id}
                onClick={() => setSelectedStreamId(stream.id)}
                className={`rounded-2xl border border-l-4 ${STREAM_BORDER[stream.color]} bg-white p-4 shadow-xs transition ${
                  isSelected
                    ? "border-sky-400 ring-2 ring-sky-200"
                    : "border-slate-200"
                } ${!prereqDone && state.status === "Pending" ? "opacity-85" : ""}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {stream.name}
                    </h3>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                      <span>
                        Owner: <strong>{stream.ownerName || "Unassigned"}</strong>
                      </span>
                      {stream.tool && (
                        <>
                          <span>· Tool:</span>
                          <ToolBadgeList
                            company={company}
                            toolText={stream.tool}
                            variant="inline"
                          />
                        </>
                      )}
                    </p>
                  </div>
                  <div
                    className="flex flex-wrap items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <select
                      aria-label={`Status for ${stream.name}`}
                      value={state.status}
                      onChange={(e) =>
                        void changeStreamStatus(
                          stream.id,
                          e.target.value as StreamRunStatus
                        )
                      }
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        state.status === "Completed"
                          ? "border-emerald-200 bg-emerald-100 text-emerald-800"
                          : state.status === "Awaiting Approval"
                            ? "border-purple-200 bg-purple-100 text-purple-800"
                            : state.status === "Pending"
                              ? "border-slate-200 bg-slate-100 text-slate-600"
                              : "border-sky-200 bg-sky-100 text-sky-800"
                      }`}
                    >
                      <option value="Pending">Pending</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Awaiting Approval">Awaiting Approval</option>
                      <option value="Completed">Completed</option>
                    </select>
                    <span className="text-[11px] font-semibold text-slate-500">
                      Due {formatShortDate(targetDue)} (
                      {formatOffsetBadge(stream.dayOffset)})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFlagTarget({
                          streamId: stream.id,
                          label: stream.name,
                          existingNote: stream.improvementFlag?.note ?? "",
                        });
                        setFlagNoteDraft(stream.improvementFlag?.note ?? "");
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                        stream.improvementFlag
                          ? "border-amber-300 bg-amber-100 text-amber-900"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-amber-50 hover:text-amber-800"
                      }`}
                      title="Flag this workstream for improvement"
                    >
                      <Flag className="h-3 w-3" />
                      {stream.improvementFlag ? "Flagged" : "Flag"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openTaskEditor(stream.id, null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Plus className="h-3 w-3" />
                      Add Step
                    </button>
                  </div>
                </div>

                {stream.improvementFlag && (
                  <div
                    className="mt-2.5 flex flex-wrap items-start justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-start gap-2">
                      <Flag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <div>
                        <span className="font-bold uppercase tracking-wide text-amber-800">
                          Improvement Flag:
                        </span>{" "}
                        <span>{stream.improvementFlag.note}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap shrink-0 items-center gap-2 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          void handleAddFlagToOneTime(
                            stream.name,
                            stream.improvementFlag?.note ?? "",
                            stream.ownerName
                          )
                        }
                        className="rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-indigo-700 hover:bg-indigo-50"
                      >
                        + One-time List
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchWorkshop(
                            stream.id,
                            stream.name,
                            stream.improvementFlag?.note ?? ""
                          )
                        }
                        className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-amber-900 hover:bg-amber-100"
                      >
                        Analyse with 5-Whys
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFlagTarget({
                            streamId: stream.id,
                            label: stream.name,
                            existingNote: stream.improvementFlag?.note ?? "",
                          });
                          setFlagNoteDraft(stream.improvementFlag?.note ?? "");
                        }}
                        className="text-amber-800 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleClearImprovementFlag(stream.id)
                        }
                        className="text-emerald-700 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}

                {prereq && !prereqDone && state.status === "Pending" && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                    <span className="inline-flex items-center gap-1.5">
                      <Link2 className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      Waiting on: <strong>{prereq.name}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void startStreamEarly(stream.id);
                      }}
                      className="rounded-md bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-amber-700"
                    >
                      Start Early
                    </button>
                  </div>
                )}

                {targetDue > todayISO() && state.status === "Completed" && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    ✓ Completed Ahead of Schedule (Due {formatShortDate(targetDue)})
                  </div>
                )}

                {needsApproval && state.status !== "Completed" && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                    <ShieldCheck className="h-3 w-3" />
                    Approval Required
                    {stream.approverName
                      ? ` · Approver: ${stream.approverName}`
                      : hasDependents
                        ? " (Downstream Dependency)"
                        : " (Policy)"}
                  </div>
                )}

                <ul
                  className="mt-3 space-y-2 border-t border-slate-100 pt-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isStandaloneStream && (
                    <li className="rounded-xl border border-slate-100 bg-slate-50/60 px-2.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void changeStreamStatus(
                              stream.id,
                              state.status === "Completed"
                                ? "In Progress"
                                : needsApproval
                                  ? "Awaiting Approval"
                                  : "Completed"
                            )
                          }
                          className="flex flex-1 items-center gap-2 text-left text-xs font-medium text-slate-800 hover:text-sky-700"
                        >
                          {state.status === "Completed" ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                          )}
                          <span
                            className={
                              state.status === "Completed"
                                ? "text-slate-400 line-through"
                                : ""
                            }
                          >
                            {state.status === "Completed"
                              ? "Workstream completed (click to reopen)"
                              : needsApproval
                                ? "Mark workstream ready for approval"
                                : "Mark workstream complete"}
                          </span>
                        </button>
                      </div>
                    </li>
                  )}
                  {visibleTasks.map((task) => {
                    const tState = state.tasks[task.id] ?? { completed: false };
                    const taskInst = resolveTaskInstance({
                      process,
                      stream,
                      task,
                      run,
                      runs: siblingRuns,
                    });
                    const taskDate = taskInst.dueDate;
                    const isOverdue =
                      taskInst.anchor === "calendar" &&
                      !tState.completed &&
                      taskDate < todayISO();
                    const hasMeta = Boolean(
                      task.instructions ||
                        task.linkUrl ||
                        (task.checklist && task.checklist.length > 0)
                    );
                    const isExpanded = Boolean(expandedTaskIds[task.id]);
                    const subDone = (task.checklist ?? []).filter(
                      (_, idx) => tState.checklistDone?.[String(idx)]
                    ).length;

                    return (
                      <li
                        key={task.id}
                        className="rounded-xl border border-slate-100 bg-slate-50/50 p-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            disabled={!prereqDone && state.status === "Pending"}
                            onClick={() => void toggleTask(stream.id, task.id)}
                            className="flex flex-1 items-start gap-2.5 text-left transition hover:opacity-85 disabled:cursor-not-allowed"
                          >
                            {tState.completed ? (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                            ) : (
                              <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                            )}
                            <div className="min-w-0 flex-1">
                              <span
                                className={`block text-xs font-semibold ${
                                  tState.completed
                                    ? "text-slate-400 line-through"
                                    : "text-slate-800"
                                }`}
                              >
                                {task.title}
                              </span>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                                <span className="inline-flex flex-wrap items-center gap-1">
                                  <span>{task.ownerName}</span>
                                  {task.tool && (
                                    <>
                                      <span>·</span>
                                      <ToolBadgeList
                                        company={company}
                                        toolText={task.tool}
                                        variant="inline"
                                      />
                                    </>
                                  )}
                                  <span
                                    className={
                                      isOverdue
                                        ? "font-bold text-red-600"
                                        : undefined
                                    }
                                  >
                                    · {formatShortDate(taskDate)} (
                                    {formatOffsetBadge(task.dayOffset)})
                                    {isOverdue ? " · Overdue" : ""}
                                  </span>
                                </span>
                                {task.instructions && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-slate-200/70 px-1.5 py-0.2 text-[10px] font-medium text-slate-600">
                                    <FileText className="h-2.5 w-2.5" />
                                    SOP
                                  </span>
                                )}
                                {task.linkUrl && (
                                  <a
                                    href={task.linkUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-0.5 rounded bg-sky-100 px-1.5 py-0.2 text-[10px] font-semibold text-sky-700 hover:underline"
                                  >
                                    <ExternalLink className="h-2.5 w-2.5" />
                                    Link
                                  </a>
                                )}
                                {task.checklist && task.checklist.length > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-indigo-100 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-700">
                                    <CheckSquare className="h-2.5 w-2.5" />
                                    {subDone}/{task.checklist.length}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-1">
                            {hasMeta && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTaskIds((prev) => ({
                                    ...prev,
                                    [task.id]: !prev[task.id],
                                  }))
                                }
                                className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                                title={
                                  isExpanded
                                    ? "Hide details"
                                    : "Show SOP, link & checklist"
                                }
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setFlagTarget({
                                  streamId: stream.id,
                                  taskId: task.id,
                                  label: task.title,
                                  existingNote: task.improvementFlag?.note ?? "",
                                });
                                setFlagNoteDraft(
                                  task.improvementFlag?.note ?? ""
                                );
                              }}
                              className={`rounded p-1 ${
                                task.improvementFlag
                                  ? "bg-amber-100 text-amber-700"
                                  : "text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                              }`}
                              title="Flag this task for improvement"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openTaskEditor(stream.id, task)}
                              className="rounded p-1 text-slate-400 hover:bg-white hover:text-sky-700"
                              title="Edit task, SOP instructions, link, or checklist"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteTask(stream.id, task.id)
                              }
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Remove task"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Task-level Improvement Flag callout */}
                        {task.improvementFlag && (
                          <div className="mt-1.5 ml-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                            <span className="flex items-center gap-1.5">
                              <Flag className="h-3 w-3 shrink-0 text-amber-600" />
                              <strong>Improve:</strong>{" "}
                              {task.improvementFlag.note}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleClearImprovementFlag(
                                  stream.id,
                                  task.id
                                )
                              }
                              className="font-semibold text-emerald-700 hover:underline"
                            >
                              Clear
                            </button>
                          </div>
                        )}

                        {/* Expanded Task Metadata (SOP, Link, Interactive Sub-Checklist) */}
                        {isExpanded && hasMeta && (
                          <div className="mt-2 ml-6 space-y-2 border-t border-slate-200/70 pt-2 text-xs">
                            {task.instructions && (
                              <p className="whitespace-pre-wrap text-slate-600">
                                {task.instructions}
                              </p>
                            )}
                            {task.linkUrl && (
                              <a
                                href={task.linkUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                {task.linkUrl}
                              </a>
                            )}
                            {task.checklist && task.checklist.length > 0 && (
                              <ul className="space-y-1">
                                {task.checklist.map((itemText, idx) => {
                                  const checked = Boolean(
                                    tState.checklistDone?.[String(idx)]
                                  );
                                  const runTasks = getVisibleTasksForRun(stream, run.launchDate);
            const isStandaloneStream = runTasks.length === 0;
            const visibleTasks = onlyMyTasks
              ? runTasks.filter((t) =>
                  isOwnedByMe(t.ownerName || stream.ownerName)
                )
              : runTasks;
            if (
              onlyMyTasks &&
              (isStandaloneStream
                ? !isOwnedByMe(stream.ownerName)
                : visibleTasks.length === 0)
            ) {
              return null;
            }

            return (
                                    <li key={idx}>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void toggleSubChecklistItem(
                                            stream.id,
                                            task.id,
                                            idx
                                          )
                                        }
                                        className="flex items-center gap-2 text-left text-xs text-slate-700 hover:text-slate-900"
                                      >
                                        {checked ? (
                                          <CheckSquare className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                                        ) : (
                                          <Square className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                                        )}
                                        <span
                                          className={
                                            checked
                                              ? "text-slate-400 line-through"
                                              : ""
                                          }
                                        >
                                          {itemText}
                                        </span>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>

                {state.status === "Awaiting Approval" && (
                  <div className="mt-3 border-t border-purple-100 pt-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void approveStream(stream.id);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Approve &amp; Roll Up Into Process
                    </button>
                  </div>
                )}

                {state.status === "Completed" && state.approvedBy && (
                  <p className="mt-2.5 text-[11px] font-medium text-emerald-700">
                    ✓ Approved by {state.approvedBy}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Improvement Flag / Bookmark Modal */}
      {flagTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveImprovementFlag}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-800">
                <Flag className="h-4 w-4 text-amber-600" />
                <h3 className="text-base font-bold">Flag for Improvement</h3>
              </div>
              <button
                type="button"
                onClick={() => setFlagTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Bookmark <strong>{flagTarget.label}</strong> with a note on what
              you want to improve or automate next.
            </p>
            <textarea
              rows={3}
              required
              value={flagNoteDraft}
              onChange={(e) => setFlagNoteDraft(e.target.value)}
              placeholder="e.g., Create an agent that generates tags and classification for my blog post..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFlagTarget(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingFlag || !flagNoteDraft.trim()}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
              >
                {savingFlag ? "Saving..." : "Save Improvement Flag"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Add / Edit Task + Metadata Modal */}
      {editingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveTaskEditor}
            className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingTarget.task
                  ? "Edit Task & Details"
                  : "Add New Step to Workstream"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Step / Task Title
              </label>
              <input
                type="text"
                required
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="e.g., Add SEO meta tags and internal links"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Owner
                </label>
                <input
                  type="text"
                  value={draftOwner}
                  onChange={(e) => setDraftOwner(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tool(s)
                </label>
                <input
                  type="text"
                  value={draftTool}
                  onChange={(e) => setDraftTool(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Day Offset (T±)
                </label>
                <input
                  type="number"
                  value={draftOffset}
                  onChange={(e) => setDraftOffset(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                SOP / Instructions (Optional)
              </label>
              <textarea
                rows={2}
                value={draftInstructions}
                onChange={(e) => setDraftInstructions(e.target.value)}
                placeholder="Describe what this task involves or link to steps..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Reference / Tool Link URL (Optional)
              </label>
              <input
                type="url"
                value={draftLinkUrl}
                onChange={(e) => setDraftLinkUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Sub-Checklist Items (one item per line, optional)
              </label>
              <textarea
                rows={3}
                value={draftChecklistText}
                onChange={(e) => setDraftChecklistText(e.target.value)}
                placeholder={"Verify episode audio levels\nAdd show notes timestamps\nDouble-check thumbnail"}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTarget(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTask}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {savingTask ? "Saving..." : "Save Step"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
