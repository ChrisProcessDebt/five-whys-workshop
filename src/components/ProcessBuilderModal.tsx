import { useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FileText,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type {
  CadenceFrequency,
  CompanyDoc,
  MonthlyRule,
  OneTimeStream,
  OneTimeTask,
  ProcessDoc,
  ProcessSchedule,
  ProcessStatus,
  ProcessStreamTemplate,
  ProcessTaskTemplate,
  RecurrenceAnchor,
  RecurrenceAnchorSetting,
} from "../types/process";
import { addDaysISO, formatShortDate, generateId, todayISO } from "../utils/dates";
import {
  DEFAULT_SCHEDULE,
  formatScheduleSummary,
  getNextScheduledDates,
  WEEKDAY_NAMES,
} from "../utils/schedule";
import {
  ColorSwatchPicker,
  OwnerPicker,
  ToolPicker,
} from "./ProcessPickers";

interface ProcessBuilderModalProps {
  company: CompanyDoc;
  initialProcess: ProcessDoc | null;
  defaultOwnerName: string;
  onAddPerson: (params: {
    displayName: string;
    email?: string;
    asCollaborator: boolean;
  }) => Promise<string>;
  onAddTool: (toolName: string, toolUrl?: string) => Promise<string>;
  onSave: (process: ProcessDoc) => Promise<void>;
  onClose: () => void;
}

function splitOwners(ownerName: string, ownerNames?: string[]): string[] {
  if (ownerNames && ownerNames.length > 0) return ownerNames;
  if (!ownerName.trim()) return [];
  return ownerName
    .split(/,|&/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitTools(tool: string, tools?: string[]): string[] {
  if (tools && tools.length > 0) return tools;
  if (!tool.trim()) return [];
  return tool
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function createEmptyStream(ownerName: string): ProcessStreamTemplate {
  return {
    id: generateId("stream"),
    name: "New Workstream",
    color: "sky",
    ownerName,
    ownerNames: ownerName ? [ownerName] : [],
    tool: "",
    dayOffset: 0,
    dependsOnStreamId: null,
    requiresApproval: false,
    approverName: null,
    tasks: [
      {
        id: generateId("task"),
        title: "First deliverable task",
        ownerName,
        ownerNames: ownerName ? [ownerName] : [],
        tool: "",
        dayOffset: 0,
        requiresApproval: false,
        approverName: null,
      },
    ],
  };
}

export function ProcessBuilderModal({
  company,
  initialProcess,
  defaultOwnerName,
  onAddPerson,
  onAddTool,
  onSave,
  onClose,
}: ProcessBuilderModalProps) {
  const [name, setName] = useState(initialProcess?.name ?? "");
  const [description, setDescription] = useState(
    initialProcess?.description ?? ""
  );
  const [ownerName, setOwnerName] = useState(
    initialProcess?.ownerName ?? defaultOwnerName
  );
  const [schedule, setSchedule] = useState<ProcessSchedule>(
    initialProcess?.schedule ?? DEFAULT_SCHEDULE
  );
  const [status, setStatus] = useState<ProcessStatus>(
    initialProcess?.status ?? "Active"
  );
  const [streams, setStreams] = useState<ProcessStreamTemplate[]>(
    initialProcess
      ? initialProcess.streams
      : [createEmptyStream(defaultOwnerName)]
  );
  const [oneTimeTasks, setOneTimeTasks] = useState<OneTimeTask[]>(
    initialProcess?.oneTimeTasks ?? []
  );
  const [oneTimeStreams, setOneTimeStreams] = useState<OneTimeStream[]>(
    initialProcess?.oneTimeStreams ?? []
  );
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>(
    {}
  );
  const [busy, setBusy] = useState(false);

  function moveStream(index: number, direction: -1 | 1) {
    setStreams((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function moveTask(streamId: string, taskIndex: number, direction: -1 | 1) {
    setStreams((prev) =>
      prev.map((s) => {
        if (s.id !== streamId) return s;
        const target = taskIndex + direction;
        if (target < 0 || target >= s.tasks.length) return s;
        const nextTasks = [...s.tasks];
        [nextTasks[taskIndex], nextTasks[target]] = [
          nextTasks[target],
          nextTasks[taskIndex],
        ];
        return { ...s, tasks: nextTasks };
      })
    );
  }

  function updateStream(
    streamId: string,
    patch: Partial<ProcessStreamTemplate>
  ) {
    setStreams((prev) =>
      prev.map((s) => (s.id === streamId ? { ...s, ...patch } : s))
    );
  }

  function removeStream(streamId: string) {
    setStreams((prev) =>
      prev
        .filter((s) => s.id !== streamId)
        .map((s) =>
          s.dependsOnStreamId === streamId
            ? { ...s, dependsOnStreamId: null }
            : s
        )
    );
  }

  function addTask(
    streamId: string,
    streamOwners: string[],
    streamTools: string[],
    offset: number
  ) {
    const newTask: ProcessTaskTemplate = {
      id: generateId("task"),
      title: "",
      ownerName: streamOwners.join(", "),
      ownerNames: streamOwners,
      tool: streamTools.join(", "),
      tools: streamTools,
      dayOffset: offset,
      requiresApproval: false,
      approverName: null,
    };
    setStreams((prev) =>
      prev.map((s) =>
        s.id === streamId ? { ...s, tasks: [...s.tasks, newTask] } : s
      )
    );
  }

  function updateTask(
    streamId: string,
    taskId: string,
    patch: Partial<ProcessTaskTemplate>
  ) {
    setStreams((prev) =>
      prev.map((s) =>
        s.id === streamId
          ? {
              ...s,
              tasks: s.tasks.map((t) =>
                t.id === taskId ? { ...t, ...patch } : t
              ),
            }
          : s
      )
    );
  }

  function removeTask(streamId: string, taskId: string) {
    setStreams((prev) =>
      prev.map((s) =>
        s.id === streamId
          ? { ...s, tasks: s.tasks.filter((t) => t.id !== taskId) }
          : s
      )
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const doc: ProcessDoc = {
        id: initialProcess?.id ?? generateId("proc"),
        name: name.trim(),
        description: description.trim(),
        ownerName: ownerName.trim() || defaultOwnerName,
        cadence: formatScheduleSummary(schedule),
        schedule,
        status,
        createdAt: initialProcess?.createdAt ?? now,
        updatedAt: now,
        streams: streams.map((s) => ({
          ...s,
          name: s.name.trim() || "Workstream",
          tasks: s.tasks
            .filter((t) => t.title.trim().length > 0)
            .map((t) => ({ ...t, title: t.title.trim() })),
        })),
        oneTimeTasks: oneTimeTasks
          .filter((t) => t.title.trim().length > 0)
          .map((t) => ({ ...t, title: t.title.trim() })),
        oneTimeStreams: oneTimeStreams
          .filter((s) => s.name.trim().length > 0)
          .map((s) => ({
            ...s,
            name: s.name.trim(),
            tasks: s.tasks
              .filter((t) => t.title.trim().length > 0)
              .map((t) => ({ ...t, title: t.title.trim() })),
          })),
        linkedWorkshopId: initialProcess?.linkedWorkshopId ?? null,
        ...(initialProcess?.linkedWorkshopIds?.length
          ? { linkedWorkshopIds: initialProcess.linkedWorkshopIds }
          : {}),
      };
      await onSave(doc);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {initialProcess
                ? `Edit Process Blueprint: ${initialProcess.name}`
                : "Create Existing Process Blueprint"}
            </h2>
            <p className="text-xs text-slate-500">
              Assign owners (or add placeholders/collaborators inline), pick
              tools from your company catalog, set day offsets (T±), and choose
              named approvers.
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

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Process Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Podcast Delivery Process"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Process Owner
              </label>
              <OwnerPicker
                company={company}
                currentUserName={defaultOwnerName}
                selectedNames={ownerName ? [ownerName] : []}
                onChange={(names) => setOwnerName(names[0] ?? defaultOwnerName)}
                onAddPerson={onAddPerson}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProcessStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="Active">Active</option>
                <option value="Draft">Draft</option>
                <option value="Needs Improvement">Needs Improvement</option>
              </select>
            </div>
          </div>

          {/* Calendar-Based Recurring Cadence */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Calendar Cadence ({formatScheduleSummary(schedule)})
              </span>
              {schedule.frequency !== "on-demand" && (
                <span className="text-[11px] font-medium text-sky-700">
                  Next:{" "}
                  {getNextScheduledDates(schedule, todayISO(), 3)
                    .map(formatShortDate)
                    .join(" · ")}
                </span>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <select
                value={schedule.frequency}
                onChange={(e) =>
                  setSchedule((prev) => ({
                    ...prev,
                    frequency: e.target.value as CadenceFrequency,
                  }))
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="on-demand">On Demand (No Recurrence)</option>
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays (Mon–Fri)</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
              </select>

              {schedule.frequency !== "on-demand" &&
                schedule.frequency !== "weekdays" &&
                schedule.frequency !== "quarterly" && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                    Every
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={schedule.interval}
                      onChange={(e) =>
                        setSchedule((prev) => ({
                          ...prev,
                          interval: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    {schedule.frequency === "daily"
                      ? "day(s)"
                      : schedule.frequency === "weekly"
                        ? "week(s)"
                        : "month(s)"}
                  </label>
                )}

              {schedule.frequency === "weekly" && (
                <select
                  value={schedule.dayOfWeek ?? 2}
                  onChange={(e) =>
                    setSchedule((prev) => ({
                      ...prev,
                      dayOfWeek: Number(e.target.value),
                    }))
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {WEEKDAY_NAMES.map((day, idx) => (
                    <option key={day} value={idx}>
                      on {day}
                    </option>
                  ))}
                </select>
              )}

              {(schedule.frequency === "monthly" ||
                schedule.frequency === "quarterly") && (
                <>
                  <select
                    value={schedule.monthlyRule ?? "first-day"}
                    onChange={(e) =>
                      setSchedule((prev) => ({
                        ...prev,
                        monthlyRule: e.target.value as MonthlyRule,
                      }))
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="first-day">First day of period</option>
                    <option value="last-day">Last day of period</option>
                    <option value="specific-day">Specific day of month</option>
                  </select>
                  {schedule.monthlyRule === "specific-day" && (
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={schedule.dayOfMonth ?? 1}
                      onChange={(e) =>
                        setSchedule((prev) => ({
                          ...prev,
                          dayOfMonth: Math.max(
                            1,
                            Math.min(31, Number(e.target.value) || 1)
                          ),
                        }))
                      }
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    />
                  )}
                </>
              )}
            </div>

            {schedule.frequency !== "on-demand" && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2.5 border-t border-slate-200/80 pt-2.5">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  Recurrence anchor:
                  <select
                    value={schedule.recurrenceAnchor ?? "calendar"}
                    onChange={(e) =>
                      setSchedule((prev) => ({
                        ...prev,
                        recurrenceAnchor: e.target.value as RecurrenceAnchor,
                      }))
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                  >
                    <option value="calendar">Fixed schedule</option>
                    <option value="completion">After completion</option>
                  </select>
                </label>
                <span className="text-[11px] text-slate-500">
                  {(schedule.recurrenceAnchor ?? "calendar") === "completion"
                    ? "One open instance; the next date is set from when you finish."
                    : "Due dates stay pinned; early or late completion does not move the schedule."}
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Process Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What outcome does this process deliver from start to finish?"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {/* Workstreams & Sub-Tasks */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Workstreams &amp; Parallel Deliverables ({streams.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  setStreams((prev) => [
                    ...prev,
                    createEmptyStream(defaultOwnerName),
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Workstream
              </button>
            </div>

            <div className="space-y-4">
              {streams.map((stream, sIdx) => {
                const streamOwners = splitOwners(
                  stream.ownerName,
                  stream.ownerNames
                );
                const streamTools = splitTools(stream.tool, stream.tools);

                return (
                  <div
                    key={stream.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                      <div className="sm:col-span-3">
                        <label className="mb-0.5 block text-[11px] font-semibold text-slate-500">
                          Stream #{sIdx + 1} Name
                        </label>
                        <input
                          type="text"
                          required
                          value={stream.name}
                          onChange={(e) =>
                            updateStream(stream.id, { name: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="mb-0.5 block text-[11px] font-semibold text-slate-500">
                          Owner(s) (Multi-Select)
                        </label>
                        <OwnerPicker
                          company={company}
                          currentUserName={defaultOwnerName}
                          selectedNames={streamOwners}
                          multi
                          placeholder="Select owner(s)..."
                          onChange={(names) =>
                            updateStream(stream.id, {
                              ownerNames: names,
                              ownerName: names.join(", "),
                            })
                          }
                          onAddPerson={onAddPerson}
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="mb-0.5 block text-[11px] font-semibold text-slate-500">
                          Tool(s) / Software (Multi-Select)
                        </label>
                        <ToolPicker
                          company={company}
                          selectedTools={streamTools}
                          onChange={(tools) =>
                            updateStream(stream.id, {
                              tools,
                              tool: tools.join(", "),
                            })
                          }
                          onAddTool={onAddTool}
                        />
                      </div>

                      <div className="sm:col-span-1">
                        <label className="mb-0.5 block text-[11px] font-semibold text-slate-500">
                          Day (T±)
                        </label>
                        <input
                          type="number"
                          value={stream.dayOffset}
                          onChange={(e) =>
                            updateStream(stream.id, {
                              dayOffset: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                        />
                      </div>

                      <div className="flex items-end justify-end gap-1 sm:col-span-2">
                        <button
                          type="button"
                          disabled={sIdx === 0}
                          onClick={() => moveStream(sIdx, -1)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                          title="Move workstream up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={sIdx === streams.length - 1}
                          onClick={() => moveStream(sIdx, 1)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                          title="Move workstream down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <ColorSwatchPicker
                          value={stream.color}
                          onChange={(color) =>
                            updateStream(stream.id, { color })
                          }
                        />
                        {streams.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeStream(stream.id)}
                            className="rounded-lg p-1.5 text-red-500 hover:bg-red-50"
                            title="Remove stream"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dependencies + Approval + Named Approver Row */}
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Depends On:
                        </span>
                        <select
                          value={stream.dependsOnStreamId ?? ""}
                          onChange={(e) =>
                            updateStream(stream.id, {
                              dependsOnStreamId: e.target.value || null,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="">None (Starts Immediately)</option>
                          {streams
                            .filter((other) => other.id !== stream.id)
                            .map((other) => (
                              <option key={other.id} value={other.id}>
                                {other.name}
                              </option>
                            ))}
                        </select>
                      </div>

                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={stream.requiresApproval}
                          onChange={(e) =>
                            updateStream(stream.id, {
                              requiresApproval: e.target.checked,
                            })
                          }
                          className="rounded border-slate-300 text-purple-600"
                        />
                        Requires Approval
                      </label>

                      {stream.requiresApproval && (
                        <div className="flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50/70 px-2 py-1">
                          <ShieldCheck className="h-3.5 w-3.5 text-purple-700" />
                          <span className="text-[11px] font-semibold text-purple-800">
                            Approver:
                          </span>
                          <div className="w-40">
                            <OwnerPicker
                              company={company}
                              currentUserName={defaultOwnerName}
                              selectedNames={
                                stream.approverName ? [stream.approverName] : []
                              }
                              placeholder="Pick approver..."
                              onChange={(names) =>
                                updateStream(stream.id, {
                                  approverName: names[0] ?? null,
                                })
                              }
                              onAddPerson={onAddPerson}
                            />
                          </div>
                        </div>
                      )}
                      {schedule.frequency !== "on-demand" && (
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                          Anchor:
                          <select
                            value={stream.recurrenceAnchor ?? "inherit"}
                            onChange={(e) =>
                              updateStream(stream.id, {
                                recurrenceAnchor: e.target
                                  .value as RecurrenceAnchorSetting,
                              })
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            <option value="inherit">Inherit from process</option>
                            <option value="calendar">Fixed schedule</option>
                            <option value="completion">After completion</option>
                          </select>
                        </label>
                      )}
                    </div>

                    {/* Individual Tasks inside this Workstream */}
                    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                      {stream.tasks.map((task, tIdx) => {
                        const taskOwners = splitOwners(
                          task.ownerName,
                          task.ownerNames
                        );
                        const isExpanded = Boolean(expandedTaskIds[task.id]);
                        const hasMeta = Boolean(
                          task.instructions ||
                            task.linkUrl ||
                            (task.checklist && task.checklist.length > 0)
                        );
                        return (
                          <div
                            key={task.id}
                            className="rounded-lg border border-slate-200 bg-white p-2"
                          >
                            <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
                              <input
                                type="text"
                                required
                                value={task.title}
                                onChange={(e) =>
                                  updateTask(stream.id, task.id, {
                                    title: e.target.value,
                                  })
                                }
                                placeholder="Individual task step..."
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs sm:col-span-4"
                              />
                              <div className="sm:col-span-3">
                                <OwnerPicker
                                  company={company}
                                  currentUserName={defaultOwnerName}
                                  selectedNames={taskOwners}
                                  multi
                                  placeholder="Owner(s)..."
                                  onChange={(names) =>
                                    updateTask(stream.id, task.id, {
                                      ownerNames: names,
                                      ownerName: names.join(", "),
                                    })
                                  }
                                  onAddPerson={onAddPerson}
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <ToolPicker
                                  company={company}
                                  selectedTools={splitTools(
                                    task.tool,
                                    task.tools
                                  )}
                                  onChange={(tools) =>
                                    updateTask(stream.id, task.id, {
                                      tools,
                                      tool: tools.join(", "),
                                    })
                                  }
                                  onAddTool={onAddTool}
                                />
                              </div>
                              <input
                                type="number"
                                value={task.dayOffset}
                                onChange={(e) =>
                                  updateTask(stream.id, task.id, {
                                    dayOffset: Number(e.target.value) || 0,
                                  })
                                }
                                title="Day offset relative to Launch Day (T0)"
                                className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs sm:col-span-1"
                              />
                              <div className="flex items-center justify-end gap-0.5 sm:col-span-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedTaskIds((prev) => ({
                                      ...prev,
                                      [task.id]: !prev[task.id],
                                    }))
                                  }
                                  className={`inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-[10px] font-semibold ${
                                    hasMeta
                                      ? "bg-sky-50 text-sky-700"
                                      : "text-slate-500 hover:bg-slate-100"
                                  }`}
                                  title="Edit SOP instructions, link, and sub-checklist"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="h-3 w-3" />
                                  ) : (
                                    <ChevronRight className="h-3 w-3" />
                                  )}
                                  <FileText className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={tIdx === 0}
                                  onClick={() => moveTask(stream.id, tIdx, -1)}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                                  title="Move task up"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={tIdx === stream.tasks.length - 1}
                                  onClick={() => moveTask(stream.id, tIdx, 1)}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                                  title="Move task down"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeTask(stream.id, task.id)}
                                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  title="Remove task"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="mt-2 grid grid-cols-1 gap-2 border-t border-slate-100 pt-2 sm:grid-cols-2">
                                <div>
                                  <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                                    SOP / Instructions
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={task.instructions ?? ""}
                                    onChange={(e) =>
                                      updateTask(stream.id, task.id, {
                                        instructions: e.target.value,
                                      })
                                    }
                                    placeholder="Step-by-step instructions..."
                                    className="w-full rounded border border-slate-200 px-2 py-1 text-xs"
                                  />
                                  <label className="mt-1.5 mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                                    Reference Link URL
                                  </label>
                                  <input
                                    type="url"
                                    value={task.linkUrl ?? ""}
                                    onChange={(e) =>
                                      updateTask(stream.id, task.id, {
                                        linkUrl: e.target.value,
                                      })
                                    }
                                    placeholder="https://..."
                                    className="w-full rounded border border-slate-200 px-2 py-1 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                                    Sub-Checklist (one item per line)
                                  </label>
                                  <textarea
                                    rows={4}
                                    value={(task.checklist ?? []).join("\n")}
                                    onChange={(e) =>
                                      updateTask(stream.id, task.id, {
                                        checklist: e.target.value
                                          .split("\n")
                                          .map((l) => l.trim())
                                          .filter(Boolean),
                                      })
                                    }
                                    placeholder={"Item 1\nItem 2\nItem 3"}
                                    className="w-full rounded border border-slate-200 px-2 py-1 text-xs"
                                  />
                                </div>
                                {schedule.frequency !== "on-demand" && (
                                  <div className="sm:col-span-2 flex items-center gap-2 border-t border-slate-100 pt-2">
                                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                                      Recurrence anchor:
                                      <select
                                        value={
                                          task.recurrenceAnchor ?? "inherit"
                                        }
                                        onChange={(e) =>
                                          updateTask(stream.id, task.id, {
                                            recurrenceAnchor: e.target
                                              .value as RecurrenceAnchorSetting,
                                          })
                                        }
                                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium"
                                      >
                                        <option value="inherit">
                                          Inherit from process
                                        </option>
                                        <option value="calendar">
                                          Fixed schedule
                                        </option>
                                        <option value="completion">
                                          After completion
                                        </option>
                                      </select>
                                    </label>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          addTask(
                            stream.id,
                            streamOwners,
                            streamTools,
                            stream.dayOffset
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Task to {stream.name}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* One-Time Workstreams & Process-Level One-Time Tasks */}
          <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-indigo-900">
                  One-time Initiatives &amp; Improvement List (
                  {oneTimeStreams.length} streams · {oneTimeTasks.length} tasks)
                </h3>
                <p className="text-[11px] text-slate-500">
                  One-time items live at the top of the process and never repeat
                  inside weekly runs.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setOneTimeStreams((prev) => [
                      ...prev,
                      {
                        id: generateId("ots"),
                        name: "New One-time Workstream",
                        color: "indigo",
                        ownerName: ownerName || defaultOwnerName,
                        startDate: todayISO(),
                        targetDate: addDaysISO(todayISO(), 14),
                        status: "In Progress",
                        createdAt: new Date().toISOString(),
                        tasks: [],
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add One-time Workstream
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setOneTimeTasks((prev) => [
                      ...prev,
                      {
                        id: generateId("ott"),
                        title: "",
                        ownerName: ownerName || defaultOwnerName,
                        completed: false,
                        createdAt: new Date().toISOString(),
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add One-time Task
                </button>
              </div>
            </div>

            {oneTimeStreams.map((ots) => (
              <div
                key={ots.id}
                className="space-y-2 rounded-xl border border-indigo-200 bg-white p-3"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                      One-time Workstream Name
                    </label>
                    <input
                      type="text"
                      value={ots.name}
                      onChange={(e) =>
                        setOneTimeStreams((prev) =>
                          prev.map((x) =>
                            x.id === ots.id ? { ...x, name: e.target.value } : x
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                      Owner(s)
                    </label>
                    <OwnerPicker
                      company={company}
                      currentUserName={defaultOwnerName}
                      selectedNames={splitOwners(ots.ownerName, ots.ownerNames)}
                      onChange={(names) =>
                        setOneTimeStreams((prev) =>
                          prev.map((x) =>
                            x.id === ots.id
                              ? {
                                  ...x,
                                  ownerName: names.join(", "),
                                  ownerNames: names,
                                }
                              : x
                          )
                        )
                      }
                      onAddPerson={onAddPerson}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={ots.startDate}
                      onChange={(e) =>
                        setOneTimeStreams((prev) =>
                          prev.map((x) =>
                            x.id === ots.id
                              ? { ...x, startDate: e.target.value }
                              : x
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                      Target Date
                    </label>
                    <input
                      type="date"
                      value={ots.targetDate}
                      onChange={(e) =>
                        setOneTimeStreams((prev) =>
                          prev.map((x) =>
                            x.id === ots.id
                              ? { ...x, targetDate: e.target.value }
                              : x
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex items-end justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() =>
                        setOneTimeStreams((prev) =>
                          prev.filter((x) => x.id !== ots.id)
                        )
                      }
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Remove one-time workstream"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {oneTimeTasks.length > 0 && (
              <div className="space-y-1.5">
                {oneTimeTasks.map((ot) => (
                  <div
                    key={ot.id}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-2 sm:grid-cols-12"
                  >
                    <input
                      type="text"
                      value={ot.title}
                      onChange={(e) =>
                        setOneTimeTasks((prev) =>
                          prev.map((x) =>
                            x.id === ot.id ? { ...x, title: e.target.value } : x
                          )
                        )
                      }
                      placeholder="One-time improvement task..."
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs sm:col-span-5"
                    />
                    <div className="sm:col-span-3">
                      <OwnerPicker
                        company={company}
                        currentUserName={defaultOwnerName}
                        selectedNames={splitOwners(ot.ownerName, ot.ownerNames)}
                        onChange={(names) =>
                          setOneTimeTasks((prev) =>
                            prev.map((x) =>
                              x.id === ot.id
                                ? {
                                    ...x,
                                    ownerName: names.join(", "),
                                    ownerNames: names,
                                  }
                                : x
                            )
                          )
                        }
                        onAddPerson={onAddPerson}
                      />
                    </div>
                    <select
                      value={ot.streamTag ?? ""}
                      onChange={(e) =>
                        setOneTimeTasks((prev) =>
                          prev.map((x) => {
                            if (x.id !== ot.id) return x;
                            const { streamTag: _old, ...rest } = x;
                            return e.target.value
                              ? { ...rest, streamTag: e.target.value }
                              : rest;
                          })
                        )
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 sm:col-span-3"
                    >
                      <option value="">No workstream tag</option>
                      {streams.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() =>
                          setOneTimeTasks((prev) =>
                            prev.filter((x) => x.id !== ot.id)
                          )
                        }
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Remove one-time task"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? "Saving..." : "Save Process Blueprint"}
          </button>
        </div>
      </form>
    </div>
  );
}
