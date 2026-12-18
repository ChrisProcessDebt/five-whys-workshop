import { describe, expect, it } from "vitest";
import type { ProcessDoc, ProcessRunDoc } from "../types/process";
import {
  buildInitialRunState,
  planRunCompletionAdvance,
  resolveTaskAnchor,
  resolveTaskInstance,
} from "./recurrence";
import { resolveAnchor } from "./schedule";

function makeProcess(
  overrides?: Partial<ProcessDoc>
): ProcessDoc {
  return {
    id: "proc_1",
    name: "Weekly Ops",
    description: "Ops workflow",
    ownerName: "Chris",
    cadence: "Every Monday",
    schedule: {
      frequency: "weekly",
      interval: 1,
      dayOfWeek: 1,
      recurrenceAnchor: "calendar",
    },
    status: "Active",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    linkedWorkshopId: null,
    streams: [
      {
        id: "str_1",
        name: "Stream A",
        color: "sky",
        ownerName: "Chris",
        tool: "Studio",
        dayOffset: -2,
        dependsOnStreamId: null,
        requiresApproval: false,
        tasks: [
          {
            id: "tsk_1",
            title: "Task 1",
            ownerName: "Chris",
            tool: "Studio",
            dayOffset: -2,
            requiresApproval: false,
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("Item instance resolution & completion transitions", () => {
  it("9. resolveAnchor: inherit vs task override vs stream override vs process default", () => {
    const proc = makeProcess({
      schedule: {
        frequency: "weekly",
        interval: 1,
        dayOfWeek: 1,
        recurrenceAnchor: "completion",
      },
    });
    expect(resolveAnchor({}, proc)).toBe("completion");
    expect(resolveAnchor({ recurrenceAnchor: "inherit" }, proc)).toBe(
      "completion"
    );
    expect(resolveAnchor({ recurrenceAnchor: "calendar" }, proc)).toBe(
      "calendar"
    );

    const streamCalendar = {
      ...proc.streams[0],
      recurrenceAnchor: "calendar" as const,
    };
    expect(
      resolveTaskAnchor({ recurrenceAnchor: "inherit" }, streamCalendar, proc)
    ).toBe("calendar");
    expect(
      resolveTaskAnchor(
        { recurrenceAnchor: "completion" },
        streamCalendar,
        proc
      )
    ).toBe("completion");
  });

  it("10. Single open instance: completion item is hidden in later runs until open instance completes", () => {
    const proc = makeProcess();
    proc.streams[0].tasks[0].recurrenceAnchor = "completion";

    const run1: ProcessRunDoc = {
      id: "run_1",
      processId: "proc_1",
      processName: "Weekly Ops",
      title: "Dec 14",
      launchDate: "2026-12-14",
      status: "In Progress",
      createdAt: "2026-12-10T00:00:00.000Z",
      updatedAt: "2026-12-10T00:00:00.000Z",
      streamStates: {
        str_1: {
          status: "In Progress",
          tasks: {
            tsk_1: {
              completed: false,
              dueDate: "2026-12-12",
              anchor: "completion",
            },
          },
        },
      },
    };
    const run2: ProcessRunDoc = {
      ...run1,
      id: "run_2",
      title: "Dec 21",
      launchDate: "2026-12-21",
      streamStates: {
        str_1: {
          status: "In Progress",
          tasks: {
            tsk_1: {
              completed: false,
              dueDate: "2026-12-19",
              anchor: "completion",
            },
          },
        },
      },
    };

    const instInRun2 = resolveTaskInstance({
      process: proc,
      stream: proc.streams[0],
      task: proc.streams[0].tasks[0],
      run: run2,
      runs: [run1, run2],
    });
    expect(instInRun2.visible).toBe(false);
    expect(instInRun2.openInstanceRunId).toBe("run_1");

    // Once run1 completes with nextDueDate <= run2.launchDate, run2 shows it
    run1.streamStates.str_1.tasks.tsk_1 = {
      completed: true,
      completedAt: "2026-12-15",
      dueDate: "2026-12-12",
      nextDueDate: "2026-12-21",
      anchor: "completion",
    };
    const instAfterDone = resolveTaskInstance({
      process: proc,
      stream: proc.streams[0],
      task: proc.streams[0].tasks[0],
      run: run2,
      runs: [run1, run2],
    });
    expect(instAfterDone.visible).toBe(true);
    expect(instAfterDone.openInstanceRunId).toBeNull();
  });

  it("11. buildInitialRunState carries nextDueDate forward and sets dueDate/anchor", () => {
    const proc = makeProcess({
      schedule: {
        frequency: "daily",
        interval: 3,
        recurrenceAnchor: "completion",
      },
    });
    const prevRun: ProcessRunDoc = {
      id: "run_prev",
      processId: "proc_1",
      processName: "Weekly Ops",
      title: "Dec 10",
      launchDate: "2026-12-10",
      status: "Completed",
      completedAt: "2026-12-12",
      createdAt: "2026-12-10T00:00:00.000Z",
      updatedAt: "2026-12-12T00:00:00.000Z",
      streamStates: {
        str_1: {
          status: "Completed",
          completedAt: "2026-12-12",
          nextDueDate: "2026-12-15",
          tasks: {
            tsk_1: {
              completed: true,
              completedAt: "2026-12-12",
              dueDate: "2026-12-08",
              nextDueDate: "2026-12-15",
              anchor: "completion",
            },
          },
        },
      },
    };

    const initial = buildInitialRunState({
      process: proc,
      launchDate: "2026-12-15",
      existingRuns: [prevRun],
    });
    expect(initial.anchor).toBe("completion");
    expect(initial.streamStates.str_1.dueDate).toBe("2026-12-15");
    expect(initial.streamStates.str_1.anchor).toBe("completion");
    expect(initial.streamStates.str_1.tasks.tsk_1.dueDate).toBe("2026-12-15");
    expect(initial.streamStates.str_1.tasks.tsk_1.anchor).toBe("completion");
  });

  it("12. Calendar item due dates unchanged from launchDate + dayOffset", () => {
    const proc = makeProcess();
    const run: ProcessRunDoc = {
      id: "run_1",
      processId: "proc_1",
      processName: "Weekly Ops",
      title: "Dec 14",
      launchDate: "2026-12-14",
      status: "In Progress",
      createdAt: "2026-12-10T00:00:00.000Z",
      updatedAt: "2026-12-10T00:00:00.000Z",
      streamStates: { str_1: { status: "In Progress", tasks: {} } },
    };
    const inst = resolveTaskInstance({
      process: proc,
      stream: proc.streams[0],
      task: proc.streams[0].tasks[0],
      run,
      runs: [run],
    });
    expect(inst.anchor).toBe("calendar");
    expect(inst.visible).toBe(true);
    expect(inst.dueDate).toBe("2026-12-12"); // Dec 14 - 2 days
  });

  it("13. advanceAfterRunCompleted idempotency via spawnedNextRunId", () => {
    const proc = makeProcess();
    const completedRun: ProcessRunDoc = {
      id: "run_1",
      processId: "proc_1",
      processName: "Weekly Ops",
      title: "Dec 14",
      launchDate: "2026-12-14",
      status: "Completed",
      completedAt: "2026-12-14",
      recurrenceAnchor: "calendar",
      createdAt: "2026-12-10T00:00:00.000Z",
      updatedAt: "2026-12-14T00:00:00.000Z",
      streamStates: {},
    };

    const first = planRunCompletionAdvance({
      process: proc,
      completedRun,
      existingRuns: [completedRun],
      completionDate: "2026-12-14",
    });
    expect(first).toEqual({
      action: "spawn",
      nextRunId: "run_proc_1_2026-12-21",
      nextLaunchDate: "2026-12-21",
    });

    // Re-completing after spawnedNextRunId is already set -> noop
    const second = planRunCompletionAdvance({
      process: proc,
      completedRun: {
        ...completedRun,
        spawnedNextRunId: "run_proc_1_2026-12-21",
      },
      existingRuns: [completedRun],
      completionDate: "2026-12-15",
    });
    expect(second).toEqual({ action: "noop", reason: "already-spawned" });
  });

  it("14. completion process refuses a second open run", () => {
    const proc = makeProcess({
      schedule: {
        frequency: "daily",
        interval: 2,
        recurrenceAnchor: "completion",
      },
    });
    const completedRun: ProcessRunDoc = {
      id: "run_1",
      processId: "proc_1",
      processName: "Weekly Ops",
      title: "Dec 14",
      launchDate: "2026-12-14",
      status: "Completed",
      completedAt: "2026-12-15",
      recurrenceAnchor: "completion",
      createdAt: "2026-12-14T00:00:00.000Z",
      updatedAt: "2026-12-15T00:00:00.000Z",
      streamStates: {},
    };
    const otherOpenRun: ProcessRunDoc = {
      ...completedRun,
      id: "run_2",
      launchDate: "2026-12-16",
      status: "In Progress",
    };

    const plan = planRunCompletionAdvance({
      process: proc,
      completedRun,
      existingRuns: [completedRun, otherOpenRun],
      completionDate: "2026-12-15",
    });
    expect(plan).toEqual({ action: "noop", reason: "open-run-exists" });
  });
});
