import type {
  ProcessDoc,
  ProcessRunDoc,
  ProcessStreamTemplate,
  ProcessTaskTemplate,
  RecurrenceAnchor,
  StreamRunState,
  TaskRunState,
} from "../types/process";
import { addDaysISO } from "./dates";
import { computeNextDueDate, resolveAnchor } from "./schedule";

export interface ItemInstance {
  itemId: string;
  anchor: RecurrenceAnchor;
  visible: boolean;
  dueDate: string;
  openInstanceRunId: string | null;
}

/**
 * Resolves the effective anchor for a task:
 * task override -> stream override -> process default ("calendar").
 */
export function resolveTaskAnchor(
  task: Pick<ProcessTaskTemplate, "recurrenceAnchor">,
  stream: Pick<ProcessStreamTemplate, "recurrenceAnchor">,
  process: Pick<ProcessDoc, "schedule">
): RecurrenceAnchor {
  if (task.recurrenceAnchor && task.recurrenceAnchor !== "inherit") {
    return task.recurrenceAnchor;
  }
  return resolveAnchor(stream, process);
}

export function resolveTaskInstance(params: {
  process: ProcessDoc;
  stream: ProcessStreamTemplate;
  task: ProcessTaskTemplate;
  run: ProcessRunDoc;
  runs: ProcessRunDoc[];
}): ItemInstance {
  const { process, stream, task, run, runs } = params;
  const anchor = resolveTaskAnchor(task, stream, process);
  const currentTaskState = run.streamStates[stream.id]?.tasks[task.id];
  const defaultDue =
    currentTaskState?.dueDate ?? addDaysISO(run.launchDate, task.dayOffset);

  if (anchor === "calendar") {
    return {
      itemId: task.id,
      anchor,
      visible: true,
      dueDate: defaultDue,
      openInstanceRunId: null,
    };
  }

  // Completion-anchored: single open instance invariant across prior runs
  const priorRuns = runs
    .filter(
      (r) =>
        r.processId === process.id &&
        r.id !== run.id &&
        r.launchDate < run.launchDate
    )
    .sort((a, b) => b.launchDate.localeCompare(a.launchDate));

  // Find the latest prior run that had an instance of this task
  let latestPriorState: TaskRunState | null = null;
  let openPriorRunId: string | null = null;

  for (const pr of priorRuns) {
    const st = pr.streamStates[stream.id]?.tasks[task.id];
    if (!st) continue;
    if (!latestPriorState) {
      latestPriorState = st;
    }
    if (!st.completed && !openPriorRunId) {
      openPriorRunId = pr.id;
    }
  }

  if (openPriorRunId) {
    return {
      itemId: task.id,
      anchor,
      visible: false,
      dueDate: defaultDue,
      openInstanceRunId: openPriorRunId,
    };
  }

  if (latestPriorState?.completed && latestPriorState.nextDueDate) {
    const visible = latestPriorState.nextDueDate <= run.launchDate;
    return {
      itemId: task.id,
      anchor,
      visible,
      dueDate: currentTaskState?.dueDate ?? latestPriorState.nextDueDate,
      openInstanceRunId: null,
    };
  }

  return {
    itemId: task.id,
    anchor,
    visible: true,
    dueDate: defaultDue,
    openInstanceRunId: null,
  };
}

/**
 * Parallel resolver for standalone workstreams with no subtasks.
 */
export function resolveStreamInstance(params: {
  process: ProcessDoc;
  stream: ProcessStreamTemplate;
  run: ProcessRunDoc;
  runs: ProcessRunDoc[];
}): ItemInstance {
  const { process, stream, run, runs } = params;
  const anchor = resolveAnchor(stream, process);
  const currentStreamState = run.streamStates[stream.id];
  const defaultDue =
    currentStreamState?.dueDate ?? addDaysISO(run.launchDate, stream.dayOffset);

  if (anchor === "calendar") {
    return {
      itemId: stream.id,
      anchor,
      visible: true,
      dueDate: defaultDue,
      openInstanceRunId: null,
    };
  }

  const priorRuns = runs
    .filter(
      (r) =>
        r.processId === process.id &&
        r.id !== run.id &&
        r.launchDate < run.launchDate
    )
    .sort((a, b) => b.launchDate.localeCompare(a.launchDate));

  let latestPriorState: StreamRunState | null = null;
  let openPriorRunId: string | null = null;

  for (const pr of priorRuns) {
    const st = pr.streamStates[stream.id];
    if (!st) continue;
    if (!latestPriorState) {
      latestPriorState = st;
    }
    if (st.status !== "Completed" && !openPriorRunId) {
      openPriorRunId = pr.id;
    }
  }

  if (openPriorRunId) {
    return {
      itemId: stream.id,
      anchor,
      visible: false,
      dueDate: defaultDue,
      openInstanceRunId: openPriorRunId,
    };
  }

  if (latestPriorState?.status === "Completed" && latestPriorState.nextDueDate) {
    const visible = latestPriorState.nextDueDate <= run.launchDate;
    return {
      itemId: stream.id,
      anchor,
      visible,
      dueDate: currentStreamState?.dueDate ?? latestPriorState.nextDueDate,
      openInstanceRunId: null,
    };
  }

  return {
    itemId: stream.id,
    anchor,
    visible: true,
    dueDate: defaultDue,
    openInstanceRunId: null,
  };
}

/**
 * Pure builder for initial `streamStates` when launching a new ProcessRunDoc.
 * Sets `anchor` and resolved `dueDate` (carrying forward `nextDueDate` from prior
 * completed completion-anchored items when present). Never writes `undefined`.
 */
export function buildInitialRunState(params: {
  process: ProcessDoc;
  launchDate: string;
  existingRuns: ProcessRunDoc[];
}): {
  anchor: RecurrenceAnchor;
  streamStates: Record<string, StreamRunState>;
} {
  const { process, launchDate, existingRuns } = params;
  const processAnchor = process.schedule?.recurrenceAnchor ?? "calendar";

  const priorRuns = existingRuns
    .filter((r) => r.processId === process.id && r.launchDate < launchDate)
    .sort((a, b) => b.launchDate.localeCompare(a.launchDate));

  const streamStates: Record<string, StreamRunState> = {};

  for (const stream of process.streams) {
    const streamAnchor = resolveAnchor(stream, process);
    const priorStream = priorRuns.find((r) => Boolean(r.streamStates[stream.id]))
      ?.streamStates[stream.id];
    const streamDue =
      streamAnchor === "completion" &&
      priorStream?.status === "Completed" &&
      priorStream.nextDueDate
        ? priorStream.nextDueDate
        : addDaysISO(launchDate, stream.dayOffset);

    const tasks: Record<string, TaskRunState> = {};
    for (const task of stream.tasks) {
      const taskAnchor = resolveTaskAnchor(task, stream, process);
      const priorTask = priorRuns.find(
        (r) => Boolean(r.streamStates[stream.id]?.tasks[task.id])
      )?.streamStates[stream.id]?.tasks[task.id];

      const taskDue =
        taskAnchor === "completion" &&
        priorTask?.completed &&
        priorTask.nextDueDate
          ? priorTask.nextDueDate
          : addDaysISO(launchDate, task.dayOffset);

      tasks[task.id] = {
        completed: false,
        dueDate: taskDue,
        anchor: taskAnchor,
      };
    }

    streamStates[stream.id] = {
      status: stream.dependsOnStreamId ? "Pending" : "In Progress",
      dueDate: streamDue,
      anchor: streamAnchor,
      tasks,
    };
  }

  return { anchor: processAnchor, streamStates };
}

/**
 * Checks whether any later run already exists and consumed this item's nextDueDate.
 * Used when unchecking an item so we don't erase `nextDueDate` if a later run already
 * anchored to it.
 */
export function hasLaterRunConsumedItem(params: {
  processId: string;
  streamId: string;
  taskId: string | null;
  runLaunchDate: string;
  runs: ProcessRunDoc[];
}): boolean {
  const { processId, streamId, taskId, runLaunchDate, runs } = params;
  return runs.some((r) => {
    if (r.processId !== processId || r.launchDate <= runLaunchDate) return false;
    const st = r.streamStates[streamId];
    if (!st) return false;
    if (taskId === null) return Boolean(st.dueDate);
    return Boolean(st.tasks[taskId]);
  });
}

export function buildAutoSpawnRunId(processId: string, launchDate: string): string {
  const safeProc = processId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeDate = launchDate.slice(0, 10).replace(/[^0-9-]/g, "");
  return `run_${safeProc}_${safeDate}`;
}

export type RunAdvancePlan =
  | { action: "noop"; reason: string }
  | { action: "link-existing"; existingRunId: string }
  | { action: "spawn"; nextRunId: string; nextLaunchDate: string };

/**
 * Pure decision function for `advanceAfterRunCompleted` (testable without Firestore emulator).
 */
export function planRunCompletionAdvance(params: {
  process: ProcessDoc;
  completedRun: ProcessRunDoc;
  existingRuns: ProcessRunDoc[];
  completionDate: string;
}): RunAdvancePlan {
  const { process, completedRun, existingRuns, completionDate } = params;

  if (!process.schedule || process.schedule.frequency === "on-demand") {
    return { action: "noop", reason: "on-demand" };
  }

  if (completedRun.spawnedNextRunId) {
    return { action: "noop", reason: "already-spawned" };
  }

  const processAnchor =
    completedRun.recurrenceAnchor ??
    process.schedule.recurrenceAnchor ??
    "calendar";

  const nextDate = computeNextDueDate({
    schedule: process.schedule,
    anchor: processAnchor,
    previousDueDate: completedRun.launchDate,
    completionDate,
  });

  if (!nextDate) {
    return { action: "noop", reason: "no-next-date" };
  }

  const siblingRuns = existingRuns.filter(
    (r) => r.processId === process.id && r.id !== completedRun.id
  );

  // Single open run rule for completion-anchored processes
  if (
    processAnchor === "completion" &&
    siblingRuns.some((r) => r.status !== "Completed")
  ) {
    return { action: "noop", reason: "open-run-exists" };
  }

  const existingForDate = siblingRuns.find((r) => r.launchDate === nextDate);
  if (existingForDate) {
    return { action: "link-existing", existingRunId: existingForDate.id };
  }

  return {
    action: "spawn",
    nextRunId: buildAutoSpawnRunId(process.id, nextDate),
    nextLaunchDate: nextDate,
  };
}
