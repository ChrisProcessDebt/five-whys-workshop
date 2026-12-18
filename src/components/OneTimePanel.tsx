import { useState, type FormEvent } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ExternalLink,
  Plus,
  Sparkles,
  Tag,
} from "lucide-react";
import type {
  CompanyDoc,
  OneTimeStream,
  OneTimeTask,
  ProcessDoc,
} from "../types/process";
import { formatShortDate, generateId, todayISO } from "../utils/dates";
import {
  toggleOneTimeStreamComplete,
  toggleOneTimeStreamTask,
  toggleOneTimeTask,
} from "../utils/processMerge";
import { ToolBadgeList } from "./ProcessPickers";

interface OneTimePanelProps {
  company: CompanyDoc;
  process: ProcessDoc;
  currentUserLabel: string;
  onUpdateProcess: (updated: ProcessDoc) => Promise<void>;
  onOpenWorkshop?: (workshopId: string) => void;
}

export function OneTimePanel({
  company,
  process,
  currentUserLabel,
  onUpdateProcess,
  onOpenWorkshop,
}: OneTimePanelProps) {
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newOwner, setNewOwner] = useState(currentUserLabel);
  const [newStreamTag, setNewStreamTag] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);
  const [saving, setSaving] = useState(false);

  const oneTimeTasks = process.oneTimeTasks ?? [];
  const oneTimeStreams = process.oneTimeStreams ?? [];

  const openTasks = oneTimeTasks.filter((t) => !t.completed);
  const completedTasks = oneTimeTasks.filter((t) => t.completed);
  const openStreams = oneTimeStreams.filter((s) => s.status !== "Completed");
  const completedStreams = oneTimeStreams.filter(
    (s) => s.status === "Completed"
  );

  const totalOpen = openTasks.length + openStreams.length;
  const totalCompleted = completedTasks.length + completedStreams.length;

  async function handleToggleTask(taskId: string) {
    const nextTasks = toggleOneTimeTask(
      oneTimeTasks,
      taskId,
      currentUserLabel,
      todayISO()
    );
    await onUpdateProcess({ ...process, oneTimeTasks: nextTasks });
  }

  async function handleToggleStreamTask(streamId: string, taskId: string) {
    const nextStreams = toggleOneTimeStreamTask(
      oneTimeStreams,
      streamId,
      taskId,
      currentUserLabel,
      todayISO()
    );
    await onUpdateProcess({ ...process, oneTimeStreams: nextStreams });
  }

  async function handleToggleStream(streamId: string) {
    const nextStreams = toggleOneTimeStreamComplete(
      oneTimeStreams,
      streamId,
      todayISO()
    );
    await onUpdateProcess({ ...process, oneTimeStreams: nextStreams });
  }

  async function handleAddTask(e: FormEvent) {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      const created: OneTimeTask = {
        id: generateId("ott"),
        title: trimmed,
        ownerName: newOwner.trim() || currentUserLabel,
        ...(newStreamTag ? { streamTag: newStreamTag } : {}),
        completed: false,
        createdAt: new Date().toISOString(),
      };
      await onUpdateProcess({
        ...process,
        oneTimeTasks: [...oneTimeTasks, created],
      });
      setNewTitle("");
      setNewStreamTag("");
      setAdding(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-600" />
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
            One-time ({totalOpen} open)
          </h3>
          <span className="hidden text-[11px] text-slate-400 sm:inline">
            Process improvements &amp; one-time initiatives — separate from
            recurring runs
          </span>
        </div>

        <div className="flex items-center gap-2">
          {totalCompleted > 0 && (
            <button
              type="button"
              onClick={() => setShowCompleted((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
            >
              {showCompleted ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Completed ({totalCompleted})
            </button>
          )}
          <button
            type="button"
            onClick={() => setAdding((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
          >
            <Plus className="h-3 w-3" />
            Add One-time Task
          </button>
        </div>
      </div>

      {adding && (
        <form
          onSubmit={handleAddTask}
          className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-2.5"
        >
          <input
            type="text"
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="e.g., Set up workflow for publishing podcast to YouTube"
            className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={newOwner}
            onChange={(e) => setNewOwner(e.target.value)}
            placeholder="Owner"
            className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          {process.streams.length > 0 && (
            <select
              value={newStreamTag}
              onChange={(e) => setNewStreamTag(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700"
            >
              <option value="">No workstream tag</option>
              {process.streams.map((s) => (
                <option key={s.id} value={s.name}>
                  Tag: {s.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? "Adding..." : "Add"}
          </button>
        </form>
      )}

      {totalOpen === 0 && !adding ? (
        <p className="mt-2 text-xs text-slate-400">
          No open one-time tasks or initiatives on this process yet. Add one
          above or run a 5-Whys analysis to branch improvements here.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {/* Open One-Time Workstreams (Initiatives) */}
          {openStreams.map((stream: OneTimeStream) => {
            const doneCount = stream.tasks.filter((t) => t.completed).length;
            return (
              <div
                key={stream.id}
                className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-800">
                        One-time Workstream
                      </span>
                      <span className="text-xs font-bold text-slate-900">
                        {stream.name}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>
                        Owner: <strong>{stream.ownerName}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-indigo-500" />
                        {formatShortDate(stream.startDate)} →{" "}
                        {formatShortDate(stream.targetDate)}
                      </span>
                      {stream.tool && (
                        <ToolBadgeList
                          company={company}
                          toolText={stream.tool}
                          variant="inline"
                        />
                      )}
                      {stream.sourceWorkshopId && onOpenWorkshop && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenWorkshop(stream.sourceWorkshopId!)
                          }
                          className="inline-flex items-center gap-0.5 font-semibold text-indigo-700 hover:underline"
                        >
                          Source 5-Whys
                          <ExternalLink className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                      {stream.tasks.length > 0
                        ? `${doneCount}/${stream.tasks.length} done`
                        : "In Progress"}
                    </span>
                    {stream.tasks.length === 0 && (
                      <button
                        type="button"
                        onClick={() => void handleToggleStream(stream.id)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        Mark Complete
                      </button>
                    )}
                  </div>
                </div>

                {stream.tasks.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-indigo-100 pt-2">
                    {stream.tasks.map((t) => (
                      <li
                        key={t.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleStreamTask(stream.id, t.id)
                          }
                          className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs"
                        >
                          {t.completed ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                          )}
                          <span
                            className={
                              t.completed
                                ? "text-slate-400 line-through"
                                : "font-medium text-slate-800"
                            }
                          >
                            {t.title}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-500">
                          {t.tool && (
                            <ToolBadgeList
                              company={company}
                              toolText={t.tool}
                              variant="pill"
                            />
                          )}
                          <span>{t.ownerName}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}

          {/* Open Process-Level One-Time Tasks */}
          {openTasks.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/40 px-3">
              {openTasks.map((task) => (
                <li
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleTask(task.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs"
                  >
                    <Circle className="h-4 w-4 shrink-0 text-indigo-400" />
                    <span className="truncate font-semibold text-slate-800">
                      {task.title}
                    </span>
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {task.streamTag && (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        <Tag className="h-2.5 w-2.5" />
                        {task.streamTag}
                      </span>
                    )}
                    {task.tool && (
                      <ToolBadgeList
                        company={company}
                        toolText={task.tool}
                        variant="pill"
                      />
                    )}
                    <span className="text-slate-500">{task.ownerName}</span>
                    {task.sourceWorkshopId && onOpenWorkshop && (
                      <button
                        type="button"
                        onClick={() => onOpenWorkshop(task.sourceWorkshopId!)}
                        title="Open source 5-Whys analysis"
                        className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        5-Whys
                        <ExternalLink className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Collapsed Completed Section */}
      {showCompleted && totalCompleted > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-2.5 space-y-1.5">
          {completedStreams.map((stream) => (
            <div
              key={stream.id}
              className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50/50 px-2.5 py-1.5 text-xs opacity-75"
            >
              <button
                type="button"
                onClick={() => void handleToggleStream(stream.id)}
                className="flex items-center gap-2 text-left text-slate-600 line-through"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>{stream.name}</span>
              </button>
              <span className="text-[10px] font-semibold text-emerald-700">
                Completed{" "}
                {stream.completedAt ? formatShortDate(stream.completedAt) : ""}
              </span>
            </div>
          ))}
          {completedTasks.map((task) => (
            <div
              key={task.id}
              className="flex items-center justify-between gap-2 px-2 py-1 text-xs opacity-70"
            >
              <button
                type="button"
                onClick={() => void handleToggleTask(task.id)}
                className="flex min-w-0 items-center gap-2 text-left text-slate-500 line-through"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="truncate">{task.title}</span>
              </button>
              <span className="shrink-0 text-[10px] text-slate-400">
                {task.completedAt ? formatShortDate(task.completedAt) : "Done"}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
