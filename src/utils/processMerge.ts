import type {
  OneTimeStream,
  OneTimeStreamTask,
  OneTimeTask,
  ProcessDoc,
  ProcessRunDoc,
  ProcessStreamTemplate,
  ProcessTaskTemplate,
  StreamColor,
} from "../types/process";
import type { HandoffResultLink } from "../types/v5";
import { addDaysISO, generateId } from "./dates";

/**
 * Recurring task visibility rule:
 * Tasks without `addedAt` are treated as always present (backwards compatible).
 * Tasks with `addedAt` only appear in runs whose `launchDate` is on or after `addedAt`.
 */
export function isTaskVisibleInRun(
  task: ProcessTaskTemplate,
  runLaunchDate: string
): boolean {
  if (!task.addedAt) return true;
  return task.addedAt.slice(0, 10) <= runLaunchDate.slice(0, 10);
}

export function getVisibleTasksForRun(
  stream: ProcessStreamTemplate,
  runLaunchDate: string
): ProcessTaskTemplate[] {
  return stream.tasks.filter((t) => isTaskVisibleInRun(t, runLaunchDate));
}

/**
 * Computes an `addedAt` date for a newly added recurring task so that no
 * existing (past or currently in-progress) run changes its task list or progress.
 */
export function computeRecurringAddedAt(
  existingRuns: ProcessRunDoc[],
  today: string
): string {
  if (existingRuns.length === 0) return today;
  const latestLaunch = existingRuns
    .map((r) => r.launchDate.slice(0, 10))
    .sort()
    .pop();
  if (!latestLaunch) return today;
  const dayAfterLatest = addDaysISO(latestLaunch, 1);
  return dayAfterLatest > today ? dayAfterLatest : today;
}

export function countOpenOneTimeItems(proc: ProcessDoc): number {
  const openTasks = (proc.oneTimeTasks ?? []).filter((t) => !t.completed).length;
  const openStreams = (proc.oneTimeStreams ?? []).filter(
    (s) => s.status !== "Completed"
  ).length;
  return openTasks + openStreams;
}

export function toggleOneTimeTask(
  tasks: OneTimeTask[],
  taskId: string,
  userName: string,
  today: string
): OneTimeTask[] {
  return tasks.map((t) => {
    if (t.id !== taskId) return t;
    if (t.completed) {
      const { completedBy: _b, completedAt: _a, ...rest } = t;
      return { ...rest, completed: false };
    }
    return {
      ...t,
      completed: true,
      completedBy: userName,
      completedAt: today,
    };
  });
}

export function toggleOneTimeStreamTask(
  streams: OneTimeStream[],
  streamId: string,
  taskId: string,
  userName: string,
  today: string
): OneTimeStream[] {
  return streams.map((s) => {
    if (s.id !== streamId) return s;
    const nextTasks: OneTimeStreamTask[] = s.tasks.map((t) => {
      if (t.id !== taskId) return t;
      if (t.completed) {
        const { completedBy: _b, completedAt: _a, ...rest } = t;
        return { ...rest, completed: false };
      }
      return {
        ...t,
        completed: true,
        completedBy: userName,
        completedAt: today,
      };
    });
    const allDone = nextTasks.length > 0 && nextTasks.every((t) => t.completed);
    if (allDone) {
      return {
        ...s,
        tasks: nextTasks,
        status: "Completed",
        completedAt: s.completedAt || today,
      };
    }
    const { completedAt: _c, ...restStream } = s;
    return {
      ...restStream,
      tasks: nextTasks,
      status: "In Progress",
    };
  });
}

export function toggleOneTimeStreamComplete(
  streams: OneTimeStream[],
  streamId: string,
  today: string
): OneTimeStream[] {
  return streams.map((s) => {
    if (s.id !== streamId) return s;
    if (s.status === "Completed") {
      const { completedAt: _c, ...rest } = s;
      return { ...rest, status: "In Progress" };
    }
    return {
      ...s,
      status: "Completed",
      completedAt: today,
    };
  });
}

export interface Path1ActionInput {
  title: string;
  ownerNames: string[];
  tool?: string;
}

/**
 * Path 1 ("New problem" -> one initiative):
 * Creates a single OneTimeStream containing all kept actions as individually assigned tasks.
 * Either attaches it to `parentProcess` or creates a new Standalone On-Demand ProcessDoc.
 */
export function buildPath1Handoff(params: {
  initiativeName: string;
  summary: string;
  ownerName: string;
  startDate: string;
  targetDate: string;
  color?: StreamColor;
  actions: Path1ActionInput[];
  parentProcess: ProcessDoc | null;
  workshopId: string;
  nowIso: string;
}): {
  updatedProcess: ProcessDoc;
  createdStream: OneTimeStream;
  handoffLinks: HandoffResultLink[];
} {
  const createdStream: OneTimeStream = {
    id: generateId("ots"),
    name: params.initiativeName.trim() || "New Initiative",
    color: params.color ?? "indigo",
    ownerName: params.ownerName.trim() || "Team",
    startDate: params.startDate,
    targetDate: params.targetDate,
    status: "In Progress",
    createdAt: params.nowIso,
    sourceWorkshopId: params.workshopId,
    tasks: params.actions.map((a) => ({
      id: generateId("otst"),
      title: a.title.trim(),
      ownerName: a.ownerNames.join(", ") || params.ownerName.trim() || "Team",
      ...(a.ownerNames.length > 0 ? { ownerNames: a.ownerNames } : {}),
      ...(a.tool?.trim() ? { tool: a.tool.trim() } : {}),
      completed: false,
    })),
  };

  if (params.parentProcess) {
    const existingIds = params.parentProcess.linkedWorkshopIds ?? [];
    const nextLinkedIds = existingIds.includes(params.workshopId)
      ? existingIds
      : [...existingIds, params.workshopId];
    const updatedProcess: ProcessDoc = {
      ...params.parentProcess,
      updatedAt: params.nowIso,
      linkedWorkshopId: params.workshopId,
      linkedWorkshopIds: nextLinkedIds,
      oneTimeStreams: [
        ...(params.parentProcess.oneTimeStreams ?? []),
        createdStream,
      ],
    };
    return {
      updatedProcess,
      createdStream,
      handoffLinks: createdStream.tasks.map((t) => ({
        actionTitle: t.title,
        processId: updatedProcess.id,
        processName: updatedProcess.name,
        destination: "one-time-stream",
        streamName: createdStream.name,
      })),
    };
  }

  // Standalone On-Demand process containing only this one-time workstream (no recurring runs)
  const standaloneProcess: ProcessDoc = {
    id: generateId("proc"),
    name: createdStream.name,
    description: params.summary.trim() || `One-time initiative from 5-Whys analysis.`,
    ownerName: createdStream.ownerName,
    cadence: "On Demand",
    schedule: { frequency: "on-demand", interval: 1 },
    status: "Active",
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
    streams: [],
    oneTimeTasks: [],
    oneTimeStreams: [createdStream],
    linkedWorkshopId: params.workshopId,
    linkedWorkshopIds: [params.workshopId],
  };

  return {
    updatedProcess: standaloneProcess,
    createdStream,
    handoffLinks: createdStream.tasks.map((t) => ({
      actionTitle: t.title,
      processId: standaloneProcess.id,
      processName: standaloneProcess.name,
      destination: "one-time-stream",
      streamName: createdStream.name,
    })),
  };
}

export interface Path2ActionInput {
  title: string;
  ownerNames: string[];
  tool?: string;
  destination: "one-time-task" | "recurring-task";
  streamId?: string; // Target workstream (tag for one-time-task, parent for recurring-task)
}

/**
 * Path 2 (Improve an existing process/workstream):
 * Adds each kept action either to `process.oneTimeTasks` or as a recurring task
 * on a chosen workstream with `addedAt` set so past/in-progress runs are unaffected.
 */
export function buildPath2Handoff(params: {
  targetProcess: ProcessDoc;
  existingRuns: ProcessRunDoc[];
  actions: Path2ActionInput[];
  workshopId: string;
  today: string;
  nowIso: string;
}): {
  updatedProcess: ProcessDoc;
  handoffLinks: HandoffResultLink[];
} {
  const nextOneTimeTasks: OneTimeTask[] = [
    ...(params.targetProcess.oneTimeTasks ?? []),
  ];
  const nextStreams: ProcessStreamTemplate[] = params.targetProcess.streams.map(
    (s) => ({ ...s, tasks: [...s.tasks] })
  );
  const recurringAddedAt = computeRecurringAddedAt(
    params.existingRuns,
    params.today
  );
  const handoffLinks: HandoffResultLink[] = [];

  for (const action of params.actions) {
    const ownerName =
      action.ownerNames.join(", ") || params.targetProcess.ownerName || "Team";
    const targetStream = action.streamId
      ? nextStreams.find((s) => s.id === action.streamId)
      : nextStreams[0];

    if (action.destination === "recurring-task" && targetStream) {
      const newRecurring: ProcessTaskTemplate = {
        id: generateId("tsk"),
        title: action.title.trim(),
        ownerName,
        ...(action.ownerNames.length > 0 ? { ownerNames: action.ownerNames } : {}),
        tool: action.tool?.trim() || targetStream.tool || "",
        dayOffset: targetStream.dayOffset,
        requiresApproval: false,
        addedAt: recurringAddedAt,
        sourceWorkshopId: params.workshopId,
      };
      targetStream.tasks.push(newRecurring);
      handoffLinks.push({
        actionTitle: newRecurring.title,
        processId: params.targetProcess.id,
        processName: params.targetProcess.name,
        destination: "recurring-task",
        streamName: targetStream.name,
      });
    } else {
      const streamTag = action.streamId
        ? nextStreams.find((s) => s.id === action.streamId)?.name
        : undefined;
      const newOneTime: OneTimeTask = {
        id: generateId("ott"),
        title: action.title.trim(),
        ownerName,
        ...(action.ownerNames.length > 0 ? { ownerNames: action.ownerNames } : {}),
        ...(action.tool?.trim() ? { tool: action.tool.trim() } : {}),
        ...(streamTag ? { streamTag } : {}),
        completed: false,
        createdAt: params.nowIso,
        sourceWorkshopId: params.workshopId,
      };
      nextOneTimeTasks.push(newOneTime);
      handoffLinks.push({
        actionTitle: newOneTime.title,
        processId: params.targetProcess.id,
        processName: params.targetProcess.name,
        destination: "one-time-task",
        ...(streamTag ? { streamName: streamTag } : {}),
      });
    }
  }

  const existingIds = params.targetProcess.linkedWorkshopIds ?? [];
  const nextLinkedIds = existingIds.includes(params.workshopId)
    ? existingIds
    : [...existingIds, params.workshopId];

  const updatedProcess: ProcessDoc = {
    ...params.targetProcess,
    updatedAt: params.nowIso,
    linkedWorkshopId: params.workshopId,
    linkedWorkshopIds: nextLinkedIds,
    streams: nextStreams,
    oneTimeTasks: nextOneTimeTasks,
  };

  return { updatedProcess, handoffLinks };
}
