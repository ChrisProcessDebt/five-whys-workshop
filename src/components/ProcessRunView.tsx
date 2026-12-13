import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Circle,
  Layers,
  Link2,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type {
  ProcessDoc,
  ProcessRunDoc,
  StreamColor,
  StreamRunState,
} from "../types/process";
import { addDaysISO, formatShortDate, todayISO } from "../utils/dates";
import { ProcessRunGraphSvg } from "./ProcessRunGraphSvg";

interface ProcessRunViewProps {
  companyName: string;
  process: ProcessDoc;
  run: ProcessRunDoc;
  currentUserLabel: string;
  onUpdateRun: (updated: ProcessRunDoc) => Promise<void>;
  onBack: () => void;
  onLaunchWorkshop: () => void;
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
  companyName,
  process,
  run,
  currentUserLabel,
  onUpdateRun,
  onBack,
  onLaunchWorkshop,
}: ProcessRunViewProps) {
  const [selectedStreamId, setSelectedStreamId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"streams" | "by-tool">("streams");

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
      }>
    >();
    for (const stream of process.streams) {
      const prereq = stream.dependsOnStreamId
        ? process.streams.find((s) => s.id === stream.dependsOnStreamId)
        : null;
      const prereqDone =
        !prereq || run.streamStates[prereq.id]?.status === "Completed";
      for (const task of stream.tasks) {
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
          });
          groups.set(key, list);
        }
      }
    }
    return Array.from(groups.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );
  }, [process.streams, run.streamStates]);
  function recomputeRun(nextStates: Record<string, StreamRunState>): ProcessRunDoc {
    // Unlock downstream streams whose prerequisite is now Completed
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

    return {
      ...run,
      status: allCompleted
        ? "Completed"
        : anyAwaiting
          ? "Awaiting Approval"
          : "In Progress",
      streamStates: resolved,
    };
  }

  async function toggleTask(streamId: string, taskId: string) {
    const stream = process.streams.find((s) => s.id === streamId);
    if (!stream) return;

    const currentState: StreamRunState = run.streamStates[streamId] ?? {
      status: "In Progress",
      tasks: {},
    };
    const prevTask = currentState.tasks[taskId] ?? { completed: false };
    const nextCompleted = !prevTask.completed;

    const nextTasks = {
      ...currentState.tasks,
      [taskId]: {
        completed: nextCompleted,
        completedBy: nextCompleted ? currentUserLabel : undefined,
        completedAt: nextCompleted ? new Date().toISOString() : undefined,
      },
    };

    const allTasksDone =
      stream.tasks.length > 0 &&
      stream.tasks.every((t) => nextTasks[t.id]?.completed);

    // Check if stream requires approval (explicitly flagged OR another stream depends on it)
    const hasDependents = process.streams.some(
      (other) => other.dependsOnStreamId === stream.id
    );
    const needsApproval = stream.requiresApproval || hasDependents;

    let nextStreamStatus: StreamRunState["status"] = "In Progress";
    if (allTasksDone) {
      nextStreamStatus = needsApproval ? "Awaiting Approval" : "Completed";
    }

    const updated = recomputeRun({
      ...run.streamStates,
      [streamId]: {
        ...currentState,
        status: nextStreamStatus,
        tasks: nextTasks,
      },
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
    const currentState: StreamRunState = run.streamStates[streamId] ?? {
      status: "Awaiting Approval",
      tasks: {},
    };
    const updated = recomputeRun({
      ...run.streamStates,
      [streamId]: {
        ...currentState,
        status: "Completed",
        approvedBy: currentUserLabel,
      },
    });
    await onUpdateRun(updated);
  }

  const totalTasks = process.streams.reduce((sum, s) => sum + s.tasks.length, 0);
  const completedTasks = process.streams.reduce(
    (sum, s) =>
      sum +
      s.tasks.filter((t) => run.streamStates[s.id]?.tasks[t.id]?.completed)
        .length,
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
              Progress: <strong>{completedTasks}/{totalTasks} tasks ({pct}%)</strong>
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onLaunchWorkshop}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
        >
          <Wrench className="h-3.5 w-3.5" />
          Something Broken? Run 5-Whys Workshop
        </button>
      </div>

      {/* Multi-Level Process Flow SVG Graph */}
      <ProcessRunGraphSvg
        companyName={companyName}
        process={process}
        run={run}
        selectedStreamId={selectedStreamId}
        onSelectStream={setSelectedStreamId}
        onToggleTask={(sId, tId) => void toggleTask(sId, tId)}
      />

      {/* View Switcher: By Workstream vs Batched by Tool */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          {viewMode === "streams"
            ? "Workstreams & Individual Roll-Up Tasks"
            : "Tasks Batched by Tool / Software"}
        </h3>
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

      {viewMode === "by-tool" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
                    {toolName}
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
                        disabled={!item.prereqDone}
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
      /* Workstream Cards with Individual Roll-Up Tasks */
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
          const targetDue = addDaysISO(run.launchDate, stream.dayOffset);
          const hasDependents = process.streams.some(
            (other) => other.dependsOnStreamId === stream.id
          );
          const needsApproval = stream.requiresApproval || hasDependents;
          const isSelected = selectedStreamId === stream.id;

          return (
            <div
              key={stream.id}
              onClick={() => setSelectedStreamId(stream.id)}
              className={`rounded-2xl border border-l-4 ${STREAM_BORDER[stream.color]} bg-white p-4 shadow-xs transition ${
                isSelected
                  ? "border-sky-400 ring-2 ring-sky-200"
                  : "border-slate-200"
              } ${!prereqDone ? "opacity-80" : ""}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {stream.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Owner: <strong>{stream.ownerName || "Unassigned"}</strong>
                    {stream.tool ? ` · Tool: ${stream.tool}` : ""}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      state.status === "Completed"
                        ? "bg-emerald-100 text-emerald-800"
                        : state.status === "Awaiting Approval"
                          ? "bg-purple-100 text-purple-800"
                          : state.status === "Pending"
                            ? "bg-slate-100 text-slate-600"
                            : "bg-sky-100 text-sky-800"
                    }`}
                  >
                    {state.status}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Due {formatShortDate(targetDue)} ({formatOffsetBadge(stream.dayOffset)})
                  </span>
                </div>
              </div>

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

              <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                {stream.tasks.map((task) => {
                  const tState = state.tasks[task.id] ?? { completed: false };
                  const taskDate = addDaysISO(run.launchDate, task.dayOffset);
                  return (
                    <li key={task.id}>
                      <button
                        type="button"
                        disabled={!prereqDone && state.status === "Pending"}
                        onClick={() => void toggleTask(stream.id, task.id)}
                        className="flex w-full items-start gap-2.5 rounded-lg p-1.5 text-left transition hover:bg-slate-50 disabled:cursor-not-allowed"
                      >
                        {tState.completed ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                        )}
                        <div className="min-w-0 flex-1">
                          <span
                            className={`block text-xs font-medium ${
                              tState.completed
                                ? "text-slate-400 line-through"
                                : "text-slate-800"
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-slate-400">
                            {task.ownerName}
                            {task.tool ? ` · ${task.tool}` : ""} ·{" "}
                            {formatShortDate(taskDate)} (
                            {formatOffsetBadge(task.dayOffset)})
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {state.status === "Awaiting Approval" && (
                <div className="mt-3 border-t border-purple-100 pt-3">
                  <button
                    type="button"
                    onClick={() => void approveStream(stream.id)}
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
    </div>
  );
}
