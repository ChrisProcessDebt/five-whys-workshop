import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FolderPlus,
  Layers,
  Repeat,
  Sparkles,
} from "lucide-react";
import {
  addCompanyPerson,
  addCompanyTool,
  saveProcessDoc,
  subscribeCompanyWorkspace,
} from "../services/companyService";
import { updateWorkspaceDoc } from "../services/dataService";
import type { CompanyDoc, ProcessDoc, ProcessRunDoc } from "../types/process";
import type { TrackDoc, WorkspaceDoc } from "../types/v5";
import { addDaysISO, formatShortDate, todayISO } from "../utils/dates";
import { buildPath1Handoff, buildPath2Handoff } from "../utils/processMerge";
import { OwnerPicker, ToolPicker } from "./ProcessPickers";
import { ThemeBadge } from "./ThemeBadge";

interface CompanyHandoffStageProps {
  workspace: WorkspaceDoc;
  tracks: TrackDoc[];
  currentUserName: string;
  onBackToCompany: () => void;
}

interface ActionDraft {
  id: string;
  keep: boolean;
  title: string;
  theme: TrackDoc["theme"];
  expectedImpact: string;
  ownerNames: string[];
  tools: string[];
  destination: "one-time-task" | "recurring-task";
  streamId: string;
}

export function CompanyHandoffStage({
  workspace,
  tracks,
  currentUserName,
  onBackToCompany,
}: CompanyHandoffStageProps) {
  const companyId = workspace.companyId!;
  const [company, setCompany] = useState<CompanyDoc | null>(null);
  const [processes, setProcesses] = useState<ProcessDoc[]>([]);
  const [runs, setRuns] = useState<ProcessRunDoc[]>([]);

  const isPath2 = workspace.origin?.type === "process";
  const originProcessId =
    workspace.origin?.type === "process" ? workspace.origin.processId : "";
  const originStreamId =
    workspace.origin?.type === "process" ? workspace.origin.streamId ?? "" : "";

  // Path 1 state: one initiative (OneTimeStream) under a parent process or Standalone
  const [initiativeName, setInitiativeName] = useState(
    workspace.coreProblem.title || "New Process Initiative"
  );
  const [startDate, setStartDate] = useState(todayISO());
  const [targetDate, setTargetDate] = useState(addDaysISO(todayISO(), 14));
  const [path1ParentId, setPath1ParentId] = useState<string>("standalone");

  // Path 2 state: target existing process
  const [path2ProcessId, setPath2ProcessId] = useState<string>(originProcessId);

  const [drafts, setDrafts] = useState<ActionDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeCompanyWorkspace(companyId, (data) => {
      setCompany(data.company);
      setProcesses(data.processes.filter((p) => p.status !== "Archived"));
      setRuns(data.runs);
    });
    return unsub;
  }, [companyId]);

  const rankedTracks = useMemo(
    () =>
      [...tracks].sort((a, b) => {
        if (b.bordaScore !== a.bordaScore) return b.bordaScore - a.bordaScore;
        return b.firstPlaceVotes - a.firstPlaceVotes;
      }),
    [tracks]
  );

  // Initialize action drafts when rankedTracks arrive
  useEffect(() => {
    if (drafts.length > 0 || rankedTracks.length === 0) return;
    setDrafts(
      rankedTracks.map((t) => ({
        id: t.id,
        keep: true,
        title: t.title,
        theme: t.theme,
        expectedImpact: t.expectedImpact,
        ownerNames: [currentUserName],
        tools: [],
        destination: "one-time-task",
        streamId: originStreamId,
      }))
    );
  }, [rankedTracks, drafts.length, currentUserName, originStreamId]);

  // Default path2ProcessId if origin wasn't set or got archived
  useEffect(() => {
    if (isPath2 && !path2ProcessId && processes.length > 0) {
      setPath2ProcessId(processes[0].id);
    }
  }, [isPath2, path2ProcessId, processes]);

  const selectedPath2Process =
    processes.find((p) => p.id === path2ProcessId) ?? null;

  async function handleAddPerson(params: {
    displayName: string;
    email?: string;
    asCollaborator: boolean;
  }): Promise<string> {
    if (!company) return params.displayName;
    const saved = await addCompanyPerson(company, params);
    return saved.displayName;
  }

  async function handleAddTool(
    toolName: string,
    toolUrl?: string
  ): Promise<string> {
    if (!company) return toolName;
    return addCompanyTool(company, toolName, toolUrl);
  }

  function updateDraft(id: string, patch: Partial<ActionDraft>) {
    setDrafts((prev) =>
      prev.map((d) => (d.id === id ? { ...d, ...patch } : d))
    );
  }

  async function handleConfirmHandoff() {
    const kept = drafts.filter((d) => d.keep && d.title.trim().length > 0);
    if (kept.length === 0) {
      setError("Keep at least one action before sending to your company plan.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const today = todayISO();

      if (isPath2) {
        if (!selectedPath2Process) {
          setError("Please select a target process.");
          return;
        }
        const procRuns = runs.filter(
          (r) => r.processId === selectedPath2Process.id
        );
        const { updatedProcess, handoffLinks } = buildPath2Handoff({
          targetProcess: selectedPath2Process,
          existingRuns: procRuns,
          actions: kept.map((a) => ({
            title: a.title,
            ownerNames: a.ownerNames,
            tool: a.tools.join(", "),
            destination: a.destination,
            streamId: a.streamId || undefined,
          })),
          workshopId: workspace.id,
          today,
          nowIso,
        });
        await saveProcessDoc(companyId, updatedProcess);
        await updateWorkspaceDoc(workspace.id, {
          handedOffAt: nowIso,
          handoffResults: handoffLinks,
        });
      } else {
        const parentProc =
          path1ParentId === "standalone"
            ? null
            : processes.find((p) => p.id === path1ParentId) ?? null;

        const { updatedProcess, handoffLinks } = buildPath1Handoff({
          initiativeName,
          summary:
            workspace.whyChain[workspace.whyChain.length - 1]?.themeSummary ||
            workspace.coreProblem.summary ||
            workspace.coreProblem.title,
          ownerName: currentUserName,
          startDate,
          targetDate,
          actions: kept.map((a) => ({
            title: a.title,
            ownerNames: a.ownerNames,
            tool: a.tools.join(", "),
          })),
          parentProcess: parentProc,
          workshopId: workspace.id,
          nowIso,
        });
        await saveProcessDoc(companyId, updatedProcess);
        await updateWorkspaceDoc(workspace.id, {
          handedOffAt: nowIso,
          handoffResults: handoffLinks,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send actions to plan."
      );
    } finally {
      setSubmitting(false);
    }
  }

  // Already handed off view
  if (workspace.handedOffAt && workspace.handoffResults?.length) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 shadow-xs">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Sent to Your Company Plan
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Handed off on {formatShortDate(workspace.handedOffAt)}. All
                actions are now tracked in your Company Processes and My Tasks
                with links back to this 5-Whys analysis.
              </p>
            </div>
          </div>

          <ul className="mt-4 space-y-2">
            {workspace.handoffResults.map((res, idx) => (
              <li
                key={idx}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-white px-3.5 py-2.5 text-xs"
              >
                <span className="font-semibold text-slate-900">
                  {res.actionTitle}
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    {res.destination === "one-time-stream"
                      ? "One-time Initiative"
                      : res.destination === "recurring-task"
                        ? "Recurring Step (next run onward)"
                        : "Process One-time List"}
                  </span>
                  <strong>{res.processName}</strong>
                  {res.streamName && <span>· {res.streamName}</span>}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onBackToCompany}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Building2 className="h-4 w-4" />
              Go to Company Processes
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Summary Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              <Sparkles className="h-3 w-3" />
              {isPath2
                ? "Path 2 · Improve Existing Process"
                : "Path 1 · New Problem → One Initiative"}
            </span>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              Send Ranked Actions to {company?.name ?? "Company"} Plan
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Core Problem: <strong>{workspace.coreProblem.title}</strong>
              {workspace.whyChain.length > 0 && (
                <>
                  {" "}
                  · Root Cause:{" "}
                  <strong>
                    {workspace.whyChain[workspace.whyChain.length - 1]
                      .themeSummary}
                  </strong>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Destination Settings */}
        {isPath2 ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Target Process
            </label>
            <select
              value={path2ProcessId}
              onChange={(e) => setPath2ProcessId(e.target.value)}
              className="w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              {processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.cadence})
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Choose per action below whether it goes on the process&apos;s{" "}
              <strong>One-time</strong> list (&ldquo;fix it once&rdquo;) or as a{" "}
              <strong>Recurring step</strong> starting from the next new run
              onward (past and in-progress runs never change).
            </p>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Initiative Name (One-time Workstream)
              </label>
              <input
                type="text"
                value={initiativeName}
                onChange={(e) => setInitiativeName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Where It Lives
              </label>
              <select
                value={path1ParentId}
                onChange={(e) => setPath1ParentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="standalone">
                  Standalone (New On-Demand Process)
                </option>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    Under: {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Target Date
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Ranked Action Assignment List */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900">
          Ranked Actions ({drafts.filter((d) => d.keep).length} of{" "}
          {drafts.length} kept)
        </h3>
        {drafts.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No ranked actions found yet. Go back to Stage 3 to brainstorm and
            rank actions first.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {drafts.map((draft, idx) => (
              <div
                key={draft.id}
                className={`rounded-xl border p-3.5 transition ${
                  draft.keep
                    ? "border-slate-200 bg-white"
                    : "border-slate-100 bg-slate-50 opacity-55"
                }`}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <input
                    type="checkbox"
                    checked={draft.keep}
                    onChange={(e) =>
                      updateDraft(draft.id, { keep: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        #{idx + 1}
                      </span>
                      <ThemeBadge theme={draft.theme} />
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) =>
                          updateDraft(draft.id, { title: e.target.value })
                        }
                        className="min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-900"
                      />
                    </div>

                    {draft.keep && company && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <div className="sm:col-span-4">
                          <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                            Assigned Owner(s)
                          </label>
                          <OwnerPicker
                            company={company}
                            currentUserName={currentUserName}
                            selectedNames={draft.ownerNames}
                            onChange={(names) =>
                              updateDraft(draft.id, { ownerNames: names })
                            }
                            onAddPerson={handleAddPerson}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                            Tool (Optional)
                          </label>
                          <ToolPicker
                            company={company}
                            selectedTools={draft.tools}
                            onChange={(tools) =>
                              updateDraft(draft.id, { tools })
                            }
                            onAddTool={handleAddTool}
                          />
                        </div>

                        {isPath2 && (
                          <>
                            <div className="sm:col-span-2">
                              <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                                Type
                              </label>
                              <div className="inline-flex w-full rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraft(draft.id, {
                                      destination: "one-time-task",
                                    })
                                  }
                                  className={`flex-1 rounded-md px-1.5 py-1 ${
                                    draft.destination === "one-time-task"
                                      ? "bg-indigo-600 text-white"
                                      : "text-slate-600"
                                  }`}
                                >
                                  One-time
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    !selectedPath2Process?.streams.length
                                  }
                                  onClick={() =>
                                    updateDraft(draft.id, {
                                      destination: "recurring-task",
                                      streamId:
                                        draft.streamId ||
                                        selectedPath2Process?.streams[0]?.id ||
                                        "",
                                    })
                                  }
                                  className={`flex-1 rounded-md px-1.5 py-1 disabled:opacity-40 ${
                                    draft.destination === "recurring-task"
                                      ? "bg-sky-600 text-white"
                                      : "text-slate-600"
                                  }`}
                                >
                                  <Repeat className="mx-auto inline h-3 w-3" />
                                </button>
                              </div>
                            </div>
                            <div className="sm:col-span-3">
                              <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                                {draft.destination === "recurring-task"
                                  ? "Target Workstream"
                                  : "Workstream Tag (Optional)"}
                              </label>
                              <select
                                value={draft.streamId}
                                onChange={(e) =>
                                  updateDraft(draft.id, {
                                    streamId: e.target.value,
                                  })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                              >
                                {draft.destination === "one-time-task" && (
                                  <option value="">No tag</option>
                                )}
                                {(selectedPath2Process?.streams ?? []).map(
                                  (s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name}
                                    </option>
                                  )
                                )}
                              </select>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            {isPath2 ? (
              <>
                <Layers className="h-4 w-4 text-sky-600" />
                Actions land in{" "}
                <strong>{selectedPath2Process?.name ?? "process"}</strong>
              </>
            ) : (
              <>
                <FolderPlus className="h-4 w-4 text-indigo-600" />
                Creates <strong>1 one-time initiative</strong> with{" "}
                {drafts.filter((d) => d.keep).length} assigned tasks
              </>
            )}
          </div>

          <button
            type="button"
            disabled={submitting || drafts.filter((d) => d.keep).length === 0}
            onClick={() => void handleConfirmHandoff()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting ? "Sending to Plan..." : "Confirm & Send to Plan"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
