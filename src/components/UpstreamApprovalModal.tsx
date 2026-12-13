import { useState } from "react";
import {
  ArrowDown,
  CheckCircle2,
  Circle,
  ExternalLink,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  CompanyDoc,
  ProcessDoc,
  ProcessRunDoc,
  ProcessStreamTemplate,
  StreamRunState,
  StreamRunStatus,
} from "../types/process";
import { addDaysISO, formatShortDate, todayISO } from "../utils/dates";
import { ToolBadgeList } from "./ProcessPickers";

interface UpstreamApprovalModalProps {
  company: CompanyDoc;
  process: ProcessDoc;
  run: ProcessRunDoc;
  targetStreamId: string;
  targetTaskId: string | null;
  targetTitle: string;
  currentUserUid: string;
  currentUserName: string;
  currentUserEmail: string;
  onUpdateRun: (updated: ProcessRunDoc) => Promise<void>;
  onOpenFullRun: () => void;
  onClose: () => void;
}

/**
 * Walk `dependsOnStreamId` backwards to build the ordered upstream lineage
 * from root ancestor -> immediate prerequisite.
 */
export function getUpstreamStreams(
  process: ProcessDoc,
  streamId: string
): ProcessStreamTemplate[] {
  const chain: ProcessStreamTemplate[] = [];
  const visited = new Set<string>([streamId]);
  let curr = process.streams.find((s) => s.id === streamId);

  while (curr?.dependsOnStreamId && !visited.has(curr.dependsOnStreamId)) {
    const parent = process.streams.find((s) => s.id === curr!.dependsOnStreamId);
    if (!parent) break;
    visited.add(parent.id);
    chain.unshift(parent);
    curr = parent;
  }
  return chain;
}

export function matchesUserIdentity(
  fieldValue: string | null | undefined,
  userName: string,
  userEmail: string
): boolean {
  if (!fieldValue?.trim()) return false;
  const lower = fieldValue.toLowerCase();
  const meLower = userName.trim().toLowerCase();
  const firstWord = meLower.split(" ")[0] ?? "";
  const emailLower = userEmail.trim().toLowerCase();
  return (
    (meLower.length > 0 && lower.includes(meLower)) ||
    (firstWord.length >= 3 && lower.includes(firstWord)) ||
    (emailLower.length > 0 && lower.includes(emailLower))
  );
}

export function UpstreamApprovalModal({
  company,
  process,
  run,
  targetStreamId,
  targetTaskId,
  targetTitle,
  currentUserUid,
  currentUserName,
  currentUserEmail,
  onUpdateRun,
  onOpenFullRun,
  onClose,
}: UpstreamApprovalModalProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const isCompanyOwner = company.ownerUid === currentUserUid;
  const isProcessOwner = matchesUserIdentity(
    process.ownerName,
    currentUserName,
    currentUserEmail
  );

  const upstreamStreams = getUpstreamStreams(process, targetStreamId);
  const targetStream = process.streams.find((s) => s.id === targetStreamId);
  const targetState: StreamRunState = run.streamStates[targetStreamId] ?? {
    status: targetStream?.dependsOnStreamId ? "Pending" : "In Progress",
    tasks: {},
  };

  // Include target stream in the lineage list so user can also approve it if it's Awaiting Approval
  const lineageStreams: Array<{
    stream: ProcessStreamTemplate;
    isTarget: boolean;
  }> = [
    ...upstreamStreams.map((s) => ({ stream: s, isTarget: false })),
    ...(targetStream ? [{ stream: targetStream, isTarget: true }] : []),
  ];

  function streamNeedsApproval(stream: ProcessStreamTemplate): boolean {
    const hasDependents = process.streams.some(
      (other) => other.dependsOnStreamId === stream.id
    );
    return stream.requiresApproval || hasDependents;
  }

  function canCompleteTask(
    stream: ProcessStreamTemplate,
    taskOwnerName?: string
  ): { allowed: boolean; reason?: string } {
    if (isCompanyOwner || isProcessOwner) return { allowed: true };
    if (
      matchesUserIdentity(
        taskOwnerName || stream.ownerName,
        currentUserName,
        currentUserEmail
      )
    ) {
      return { allowed: true };
    }
    if (
      stream.approverName &&
      matchesUserIdentity(stream.approverName, currentUserName, currentUserEmail)
    ) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: `Assigned to ${taskOwnerName || stream.ownerName || "another team member"} (only owner, approver, or company/process owner can check off)`,
    };
  }

  function canApproveStream(stream: ProcessStreamTemplate): {
    allowed: boolean;
    isOwnerOverride?: boolean;
    reason?: string;
  } {
    if (stream.approverName?.trim()) {
      const isNamedApprover = matchesUserIdentity(
        stream.approverName,
        currentUserName,
        currentUserEmail
      );
      if (isNamedApprover) return { allowed: true };
      if (isCompanyOwner) {
        return { allowed: true, isOwnerOverride: true };
      }
      return {
        allowed: false,
        reason: `Requires approval from ${stream.approverName}`,
      };
    }

    // No explicit approver named (e.g. automatic downstream dependency gate)
    if (isCompanyOwner || isProcessOwner) return { allowed: true };

    const isStreamOwner = matchesUserIdentity(
      stream.ownerName,
      currentUserName,
      currentUserEmail
    );
    if (!isStreamOwner) return { allowed: true };

    return {
      allowed: false,
      reason:
        "Self-approval is disabled; another team member or Process/Company Owner must approve.",
    };
  }

  function buildRecomputedRun(
    nextStates: Record<string, StreamRunState>
  ): ProcessRunDoc {
    const resolved: Record<string, StreamRunState> = { ...nextStates };

    // Unlock any downstream streams whose prerequisite is now Completed
    for (const s of process.streams) {
      const st = resolved[s.id] ?? {
        status: s.dependsOnStreamId ? "Pending" : "In Progress",
        tasks: {},
      };
      if (st.status === "Pending" && s.dependsOnStreamId) {
        const prereqSt = resolved[s.dependsOnStreamId];
        if (prereqSt?.status === "Completed") {
          resolved[s.id] = { ...st, status: "In Progress" };
        }
      }
    }

    const allStatuses = process.streams.map(
      (s) => resolved[s.id]?.status ?? "Pending"
    );
    const allCompleted = allStatuses.every((st) => st === "Completed");
    const anyAwaiting = allStatuses.some((st) => st === "Awaiting Approval");

    const { completedAt: _prevRunCompletedAt, ...runWithoutCompleted } = run;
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

  async function handleToggleUpstreamTask(
    stream: ProcessStreamTemplate,
    taskId: string
  ) {
    setBusyKey(`${stream.id}_${taskId}`);
    try {
      const currState: StreamRunState = run.streamStates[stream.id] ?? {
        status: "In Progress",
        tasks: {},
      };
      const prevTask = currState.tasks[taskId] ?? { completed: false };
      const nextCompleted = !prevTask.completed;

      const nextTasks = {
        ...currState.tasks,
        [taskId]: nextCompleted
          ? {
              completed: true,
              completedBy: currentUserName,
              completedAt: todayISO(),
              ...(prevTask.checklistDone
                ? { checklistDone: prevTask.checklistDone }
                : {}),
            }
          : {
              completed: false,
              ...(prevTask.checklistDone
                ? { checklistDone: prevTask.checklistDone }
                : {}),
            },
      };

      const allDone =
        stream.tasks.length > 0 &&
        stream.tasks.every((t) => nextTasks[t.id]?.completed);
      const needsApproval = streamNeedsApproval(stream);
      const nextStatus: StreamRunStatus = allDone
        ? needsApproval
          ? "Awaiting Approval"
          : "Completed"
        : "In Progress";

      const nextStreamState: StreamRunState = {
        status: nextStatus,
        tasks: nextTasks,
        ...(currState.note ? { note: currState.note } : {}),
        ...(nextStatus === "Completed"
          ? {
              approvedBy: currState.approvedBy || currentUserName,
              completedAt: currState.completedAt || todayISO(),
            }
          : {}),
      };

      await onUpdateRun(
        buildRecomputedRun({
          ...run.streamStates,
          [stream.id]: nextStreamState,
        })
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleApproveOrCompleteStream(
    stream: ProcessStreamTemplate,
    markTasksComplete = false
  ) {
    setBusyKey(`approve_${stream.id}`);
    try {
      const currState: StreamRunState = run.streamStates[stream.id] ?? {
        status: "In Progress",
        tasks: {},
      };
      const nextTasks = { ...currState.tasks };
      if (markTasksComplete) {
        for (const t of stream.tasks) {
          if (!nextTasks[t.id]?.completed) {
            nextTasks[t.id] = {
              completed: true,
              completedBy: currentUserName,
              completedAt: todayISO(),
              ...(nextTasks[t.id]?.checklistDone
                ? { checklistDone: nextTasks[t.id].checklistDone }
                : {}),
            };
          }
        }
      }

      const nextStreamState: StreamRunState = {
        status: "Completed",
        tasks: nextTasks,
        approvedBy: currentUserName,
        completedAt: currState.completedAt || todayISO(),
        ...(currState.note ? { note: currState.note } : {}),
      };

      await onUpdateRun(
        buildRecomputedRun({
          ...run.streamStates,
          [stream.id]: nextStreamState,
        })
      );
    } finally {
      setBusyKey(null);
    }
  }

  const allUpstreamCompleted = upstreamStreams.every(
    (s) => run.streamStates[s.id]?.status === "Completed"
  );

  const targetIsDone =
    targetTaskId !== null
      ? Boolean(targetState.tasks[targetTaskId]?.completed)
      : targetState.status === "Completed";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700">
                <ShieldCheck className="h-3 w-3" />
                Upstream Lineage &amp; Approval
              </span>
              <span className="text-xs font-semibold text-slate-500">
                {process.name} · {formatShortDate(run.launchDate)} Run
              </span>
            </div>
            <h3 className="mt-1 truncate text-base font-bold text-slate-900">
              {targetTitle}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Review upstream prerequisites, check off completed work (if
              permitted), and approve ready handoffs to unlock this item.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Lineage Body */}
        <div className="flex-1 space-y-2 overflow-y-auto px-6 py-4">
          {lineageStreams.map(({ stream, isTarget }, idx) => {
            const st: StreamRunState = run.streamStates[stream.id] ?? {
              status: stream.dependsOnStreamId ? "Pending" : "In Progress",
              tasks: {},
            };
            const isCompleted = st.status === "Completed";
            const isAwaiting = st.status === "Awaiting Approval";
            const needsApproval = streamNeedsApproval(stream);
            const allTasksDone =
              stream.tasks.length === 0 ||
              stream.tasks.every((t) => st.tasks[t.id]?.completed);
            const approvalPerm = canApproveStream(stream);
            const streamPerm = canCompleteTask(stream);
            const prereqStream = stream.dependsOnStreamId
              ? process.streams.find((p) => p.id === stream.dependsOnStreamId)
              : null;
            const prereqDone =
              !prereqStream ||
              run.streamStates[prereqStream.id]?.status === "Completed";

            return (
              <div key={stream.id}>
                {idx > 0 && (
                  <div className="my-1 flex justify-center">
                    <ArrowDown className="h-4 w-4 text-slate-300" />
                  </div>
                )}

                <div
                  className={`rounded-xl border p-3.5 transition ${
                    isCompleted
                      ? "border-emerald-200 bg-emerald-50/40"
                      : isAwaiting
                        ? "border-blue-300 bg-blue-50/50 ring-1 ring-blue-200"
                        : isTarget
                          ? "border-slate-300 bg-slate-50/80"
                          : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {isTarget
                            ? "Selected Item"
                            : `Upstream Step ${idx + 1}`}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isCompleted
                              ? "bg-emerald-100 text-emerald-800"
                              : isAwaiting
                                ? "bg-blue-100 text-blue-800"
                                : st.status === "Pending"
                                  ? "bg-slate-100 text-slate-600"
                                  : "bg-sky-100 text-sky-800"
                          }`}
                        >
                          {st.status}
                        </span>
                      </div>
                      <h4 className="mt-0.5 text-sm font-bold text-slate-900">
                        {stream.name}
                      </h4>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span>
                          Owner: <strong>{stream.ownerName || "Unassigned"}</strong>
                        </span>
                        {stream.tool && (
                          <>
                            <span>·</span>
                            <ToolBadgeList
                              company={company}
                              toolText={stream.tool}
                              variant="inline"
                            />
                          </>
                        )}
                        <span>
                          · Due{" "}
                          {formatShortDate(
                            addDaysISO(run.launchDate, stream.dayOffset)
                          )}
                        </span>
                        {needsApproval && (
                          <span className="rounded bg-purple-50 px-1.5 py-0.2 text-[10px] font-semibold text-purple-700">
                            Approver: {stream.approverName || "Peer / Owner"}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Quick Approve Button when Awaiting Approval (or ready standalone stream) */}
                    {!isCompleted &&
                      (isAwaiting ||
                        (allTasksDone && prereqDone && stream.tasks.length === 0)) && (
                        <div className="shrink-0">
                          {approvalPerm.allowed ? (
                            <button
                              type="button"
                              disabled={busyKey === `approve_${stream.id}`}
                              onClick={() =>
                                void handleApproveOrCompleteStream(stream, false)
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              {busyKey === `approve_${stream.id}`
                                ? "Approving..."
                                : approvalPerm.isOwnerOverride
                                  ? "Approve (Owner Override)"
                                  : needsApproval
                                    ? "Approve & Unlock"
                                    : "Mark Complete"}
                            </button>
                          ) : (
                            <span
                              title={approvalPerm.reason}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500"
                            >
                              <Lock className="h-3 w-3" />
                              {approvalPerm.reason}
                            </span>
                          )}
                        </div>
                      )}
                  </div>

                  {/* Tasks inside this stream */}
                  {stream.tasks.length > 0 && (
                    <ul className="mt-2.5 space-y-1.5 border-t border-slate-200/70 pt-2.5">
                      {stream.tasks.map((task) => {
                        const done = Boolean(st.tasks[task.id]?.completed);
                        const perm = canCompleteTask(stream, task.ownerName);
                        const isBusy = busyKey === `${stream.id}_${task.id}`;
                        const disabled = !perm.allowed || !prereqDone || isBusy;

                        return (
                          <li
                            key={task.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5"
                          >
                            <button
                              type="button"
                              disabled={disabled}
                              title={
                                !prereqDone
                                  ? `Complete ${prereqStream?.name} first`
                                  : perm.reason || "Click to toggle completion"
                              }
                              onClick={() =>
                                void handleToggleUpstreamTask(stream, task.id)
                              }
                              className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {done ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                              ) : (
                                <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                              )}
                              <span
                                className={`truncate font-medium ${
                                  done
                                    ? "text-slate-400 line-through"
                                    : "text-slate-800"
                                }`}
                              >
                                {task.title}
                              </span>
                            </button>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {task.ownerName || stream.ownerName}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {/* Quick "Complete & Approve" shortcut if tasks were done offline and user has both permissions */}
                  {!isCompleted &&
                    !isAwaiting &&
                    !isTarget &&
                    prereqDone &&
                    stream.tasks.length > 0 &&
                    !allTasksDone &&
                    streamPerm.allowed &&
                    approvalPerm.allowed && (
                      <div className="mt-2.5 flex justify-end border-t border-slate-100 pt-2">
                        <button
                          type="button"
                          disabled={busyKey === `approve_${stream.id}`}
                          onClick={() =>
                            void handleApproveOrCompleteStream(stream, true)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                        >
                          <ShieldCheck className="h-3 w-3" />
                          Mark All Done &amp; Approve
                        </button>
                      </div>
                    )}

                  {isCompleted && st.approvedBy && (
                    <p className="mt-2 text-[11px] font-semibold text-emerald-700">
                      ✓ Approved by {st.approvedBy}
                      {st.completedAt
                        ? ` on ${formatShortDate(st.completedAt)}`
                        : ""}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5 rounded-b-2xl">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullRun();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-900 hover:underline"
          >
            Open Full Process Run
            <ExternalLink className="h-3.5 w-3.5" />
          </button>

          <div className="flex items-center gap-2">
            {allUpstreamCompleted && !targetIsDone && targetStream && (
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={async () => {
                  if (targetTaskId !== null) {
                    await handleToggleUpstreamTask(targetStream, targetTaskId);
                  } else {
                    await handleApproveOrCompleteStream(targetStream, false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Mark &ldquo;{targetTitle.slice(0, 26)}&rdquo; Complete
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
