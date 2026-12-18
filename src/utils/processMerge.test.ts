import { describe, expect, it } from "vitest";
import type {
  OneTimeStream,
  OneTimeTask,
  ProcessDoc,
  ProcessRunDoc,
  ProcessTaskTemplate,
} from "../types/process";
import {
  buildPath1Handoff,
  buildPath2Handoff,
  computeRecurringAddedAt,
  countOpenOneTimeItems,
  isTaskVisibleInRun,
  toggleOneTimeStreamTask,
  toggleOneTimeTask,
} from "./processMerge";

const baseProcess: ProcessDoc = {
  id: "proc_1",
  name: "Podcast Delivery Process",
  description: "Weekly podcast workflow",
  ownerName: "Chris Terrell",
  cadence: "Every Monday",
  status: "Active",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  linkedWorkshopId: null,
  streams: [
    {
      id: "str_1",
      name: "1. Record & Handoff",
      color: "sky",
      ownerName: "Chris Terrell",
      tool: "Studio",
      dayOffset: -5,
      dependsOnStreamId: null,
      requiresApproval: false,
      tasks: [
        {
          id: "tsk_legacy",
          title: "Legacy task without addedAt",
          ownerName: "Chris Terrell",
          tool: "Studio",
          dayOffset: -5,
          requiresApproval: false,
        },
      ],
    },
  ],
};

describe("isTaskVisibleInRun & computeRecurringAddedAt", () => {
  it("shows legacy tasks without addedAt on all runs", () => {
    const legacy: ProcessTaskTemplate = baseProcess.streams[0].tasks[0];
    expect(isTaskVisibleInRun(legacy, "2026-12-01")).toBe(true);
    expect(isTaskVisibleInRun(legacy, "2026-12-28")).toBe(true);
  });

  it("hides new recurring tasks from past and already-launched runs", () => {
    const runs: ProcessRunDoc[] = [
      {
        id: "run_1",
        processId: "proc_1",
        processName: "Podcast Delivery Process",
        title: "Dec 14",
        launchDate: "2026-12-14",
        status: "In Progress",
        createdAt: "2026-12-10T00:00:00.000Z",
        updatedAt: "2026-12-10T00:00:00.000Z",
        streamStates: {},
      },
      {
        id: "run_2",
        processId: "proc_1",
        processName: "Podcast Delivery Process",
        title: "Dec 21",
        launchDate: "2026-12-21",
        status: "In Progress",
        createdAt: "2026-12-12T00:00:00.000Z",
        updatedAt: "2026-12-12T00:00:00.000Z",
        streamStates: {},
      },
    ];
    const addedAt = computeRecurringAddedAt(runs, "2026-12-18");
    expect(addedAt).toBe("2026-12-22");

    const newTask: ProcessTaskTemplate = {
      id: "tsk_new",
      title: "Verify audio loudness",
      ownerName: "Enrique",
      tool: "Audio Editor",
      dayOffset: -2,
      requiresApproval: false,
      addedAt,
    };
    expect(isTaskVisibleInRun(newTask, "2026-12-14")).toBe(false);
    expect(isTaskVisibleInRun(newTask, "2026-12-21")).toBe(false);
    expect(isTaskVisibleInRun(newTask, "2026-12-28")).toBe(true);
  });
});

describe("One-time list operations (Firestore-safe, no undefined)", () => {
  it("toggles one-time task completion and strips completedAt on reopen", () => {
    const initial: OneTimeTask[] = [
      {
        id: "ott_1",
        title: "Set up YouTube publishing workflow",
        ownerName: "Chris Terrell",
        completed: false,
        createdAt: "2026-12-18T00:00:00.000Z",
      },
    ];
    const done = toggleOneTimeTask(initial, "ott_1", "Chris Terrell", "2026-12-18");
    expect(done[0].completed).toBe(true);
    expect(done[0].completedAt).toBe("2026-12-18");
    expect(done[0].completedBy).toBe("Chris Terrell");

    const reopened = toggleOneTimeTask(done, "ott_1", "Chris Terrell", "2026-12-18");
    expect(reopened[0].completed).toBe(false);
    expect("completedAt" in reopened[0]).toBe(false);
    expect("completedBy" in reopened[0]).toBe(false);
  });

  it("auto-completes and reopens a one-time workstream based on its tasks", () => {
    const initial: OneTimeStream[] = [
      {
        id: "ots_1",
        name: "Update homepage for ICP",
        color: "indigo",
        ownerName: "Chris Terrell",
        startDate: "2026-12-18",
        targetDate: "2026-12-25",
        status: "In Progress",
        createdAt: "2026-12-18T00:00:00.000Z",
        tasks: [
          { id: "t1", title: "Rewrite hero copy", ownerName: "Chris Terrell", completed: false },
        ],
      },
    ];
    const done = toggleOneTimeStreamTask(initial, "ots_1", "t1", "Chris Terrell", "2026-12-19");
    expect(done[0].status).toBe("Completed");
    expect(done[0].completedAt).toBe("2026-12-19");

    const reopened = toggleOneTimeStreamTask(done, "ots_1", "t1", "Chris Terrell", "2026-12-20");
    expect(reopened[0].status).toBe("In Progress");
    expect("completedAt" in reopened[0]).toBe(false);
  });
});

describe("Path 1 & Path 2 hand-off conversions", () => {
  it("Path 1 creates ONE one-time workstream with assigned tasks under a parent or standalone", () => {
    const standalone = buildPath1Handoff({
      initiativeName: "Increase YouTube Viewership",
      summary: "Root cause: thumbnails lack clear hook",
      ownerName: "Chris Terrell",
      startDate: "2026-12-18",
      targetDate: "2027-01-05",
      actions: [
        { title: "Build thumbnail template", ownerNames: ["Enrique"] },
        { title: "Test 3 hooks on next episodes", ownerNames: ["Chris Terrell"] },
      ],
      parentProcess: null,
      workshopId: "ws_123",
      nowIso: "2026-12-18T12:00:00.000Z",
    });

    expect(standalone.updatedProcess.cadence).toBe("On Demand");
    expect(standalone.updatedProcess.streams).toHaveLength(0);
    expect(standalone.updatedProcess.oneTimeStreams).toHaveLength(1);
    expect(standalone.createdStream.tasks).toHaveLength(2);
    expect(standalone.createdStream.sourceWorkshopId).toBe("ws_123");
    expect(countOpenOneTimeItems(standalone.updatedProcess)).toBe(1);
  });

  it("Path 2 splits actions cleanly between one-time tasks and recurring tasks with addedAt", () => {
    const existingRuns: ProcessRunDoc[] = [
      {
        id: "run_active",
        processId: "proc_1",
        processName: "Podcast Delivery Process",
        title: "Dec 21",
        launchDate: "2026-12-21",
        status: "In Progress",
        createdAt: "2026-12-12T00:00:00.000Z",
        updatedAt: "2026-12-12T00:00:00.000Z",
        streamStates: {},
      },
    ];

    const res = buildPath2Handoff({
      targetProcess: baseProcess,
      existingRuns,
      actions: [
        {
          title: "Set up YouTube publishing workflow",
          ownerNames: ["Chris Terrell"],
          destination: "one-time-task",
          streamId: "str_1",
        },
        {
          title: "Run mic check checklist before recording",
          ownerNames: ["Chris Terrell", "Toby"],
          destination: "recurring-task",
          streamId: "str_1",
        },
      ],
      workshopId: "ws_456",
      today: "2026-12-18",
      nowIso: "2026-12-18T12:00:00.000Z",
    });

    expect(res.updatedProcess.oneTimeTasks).toHaveLength(1);
    expect(res.updatedProcess.oneTimeTasks![0].streamTag).toBe("1. Record & Handoff");
    expect(res.updatedProcess.oneTimeTasks![0].sourceWorkshopId).toBe("ws_456");

    const addedRecurring = res.updatedProcess.streams[0].tasks.find(
      (t) => t.title === "Run mic check checklist before recording"
    );
    expect(addedRecurring).toBeDefined();
    expect(addedRecurring!.addedAt).toBe("2026-12-22");
    expect(isTaskVisibleInRun(addedRecurring!, "2026-12-21")).toBe(false);
    expect(isTaskVisibleInRun(addedRecurring!, "2026-12-28")).toBe(true);
    expect(res.handoffLinks).toHaveLength(2);
  });
});
