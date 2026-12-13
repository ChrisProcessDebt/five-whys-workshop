import { useState, type FormEvent } from "react";
import { Plus, Trash2, X } from "lucide-react";
import type {
  ProcessDoc,
  ProcessStatus,
  ProcessStreamTemplate,
  ProcessTaskTemplate,
  StreamColor,
} from "../types/process";
import { generateId } from "../utils/dates";

interface ProcessBuilderModalProps {
  initialProcess: ProcessDoc | null;
  defaultOwnerName: string;
  onSave: (process: ProcessDoc) => Promise<void>;
  onClose: () => void;
}

const COLORS: StreamColor[] = ["sky", "indigo", "teal", "amber", "emerald"];

function createEmptyStream(ownerName: string): ProcessStreamTemplate {
  return {
    id: generateId("stream"),
    name: "New Workstream",
    color: "sky",
    ownerName,
    tool: "",
    dayOffset: 0,
    dependsOnStreamId: null,
    requiresApproval: false,
    tasks: [
      {
        id: generateId("task"),
        title: "First deliverable task",
        ownerName,
        tool: "",
        dayOffset: 0,
        requiresApproval: false,
      },
    ],
  };
}

export function ProcessBuilderModal({
  initialProcess,
  defaultOwnerName,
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
  const [cadence, setCadence] = useState(initialProcess?.cadence ?? "Weekly");
  const [status, setStatus] = useState<ProcessStatus>(
    initialProcess?.status ?? "Active"
  );
  const [streams, setStreams] = useState<ProcessStreamTemplate[]>(
    initialProcess?.streams.length
      ? initialProcess.streams
      : [createEmptyStream(defaultOwnerName)]
  );
  const [busy, setBusy] = useState(false);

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

  function addTask(streamId: string, streamOwner: string, streamTool: string, offset: number) {
    const newTask: ProcessTaskTemplate = {
      id: generateId("task"),
      title: "",
      ownerName: streamOwner,
      tool: streamTool,
      dayOffset: offset,
      requiresApproval: false,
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
        cadence: cadence.trim() || "Weekly",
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
        linkedWorkshopId: initialProcess?.linkedWorkshopId ?? null,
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
        className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {initialProcess
                ? `Edit Process Blueprint: ${initialProcess.name}`
                : "Create Existing Process Blueprint"}
            </h2>
            <p className="text-xs text-slate-500">
              Define repeatable steps, parallel workstreams, tools, day offsets
              relative to Launch Day (T0), and dependencies.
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Process Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Podcast Delivery Process"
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
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Cadence
                </label>
                <input
                  type="text"
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value)}
                  placeholder="Weekly"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProcessStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="Active">Active</option>
                  <option value="Draft">Draft</option>
                  <option value="Needs Improvement">Needs Improvement</option>
                </select>
              </div>
            </div>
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
              {streams.map((stream, sIdx) => (
                <div
                  key={stream.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-4">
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
                    <div className="sm:col-span-2">
                      <label className="mb-0.5 block text-[11px] font-semibold text-slate-500">
                        Owner
                      </label>
                      <input
                        type="text"
                        value={stream.ownerName}
                        onChange={(e) =>
                          updateStream(stream.id, { ownerName: e.target.value })
                        }
                        placeholder="Enrique"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-0.5 block text-[11px] font-semibold text-slate-500">
                        Tool / Channel
                      </label>
                      <input
                        type="text"
                        value={stream.tool}
                        onChange={(e) =>
                          updateStream(stream.id, { tool: e.target.value })
                        }
                        placeholder="rss.com"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-0.5 block text-[11px] font-semibold text-slate-500">
                        Target Day (T±)
                      </label>
                      <input
                        type="number"
                        value={stream.dayOffset}
                        onChange={(e) =>
                          updateStream(stream.id, {
                            dayOffset: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-1 sm:col-span-2">
                      <select
                        value={stream.color}
                        onChange={(e) =>
                          updateStream(stream.id, {
                            color: e.target.value as StreamColor,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                      >
                        {COLORS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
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

                  <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs">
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
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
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
                      Requires Approval before completion
                    </label>
                  </div>

                  {/* Individual Tasks inside this Workstream */}
                  <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                    {stream.tasks.map((task) => (
                      <div
                        key={task.id}
                        className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-2 sm:grid-cols-12"
                      >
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
                          className="rounded border border-slate-200 px-2 py-1 text-xs sm:col-span-5"
                        />
                        <input
                          type="text"
                          value={task.ownerName}
                          onChange={(e) =>
                            updateTask(stream.id, task.id, {
                              ownerName: e.target.value,
                            })
                          }
                          placeholder="Owner"
                          className="rounded border border-slate-200 px-2 py-1 text-xs sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={task.tool}
                          onChange={(e) =>
                            updateTask(stream.id, task.id, {
                              tool: e.target.value,
                            })
                          }
                          placeholder="Tool"
                          className="rounded border border-slate-200 px-2 py-1 text-xs sm:col-span-2"
                        />
                        <input
                          type="number"
                          value={task.dayOffset}
                          onChange={(e) =>
                            updateTask(stream.id, task.id, {
                              dayOffset: Number(e.target.value) || 0,
                            })
                          }
                          title="Day offset relative to Launch Day (T0)"
                          className="rounded border border-slate-200 px-2 py-1 text-xs sm:col-span-2"
                        />
                        <button
                          type="button"
                          onClick={() => removeTask(stream.id, task.id)}
                          className="flex items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600 sm:col-span-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        addTask(
                          stream.id,
                          stream.ownerName,
                          stream.tool,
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
              ))}
            </div>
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
