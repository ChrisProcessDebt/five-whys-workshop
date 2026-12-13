import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  createTracksBatch,
  saveBordaRankings,
  updateTrackDoc,
  updateWorkspaceDoc,
} from "../services/dataService";
import { distillActionTracks } from "../services/geminiService";
import type {
  ParticipantDoc,
  PrimaryTheme,
  TrackDoc,
  WorkspaceDoc,
} from "../types/v5";
import { addDaysISO } from "../utils/dates";
import { FacilitatorBar } from "./FacilitatorBar";
import { THEME_STYLES, ThemeBadge } from "./ThemeBadge";
import { VoiceInput } from "./VoiceInput";

interface Stage3BrainstormRankProps {
  workspace: WorkspaceDoc;
  participants: ParticipantDoc[];
  tracks: TrackDoc[];
  currentParticipant: ParticipantDoc;
}

const PRIMARY_THEMES: PrimaryTheme[] = ["Simplify", "Scale", "Boundary"];

export function Stage3BrainstormRank({
  workspace,
  participants,
  tracks,
  currentParticipant,
}: Stage3BrainstormRankProps) {
  const [solutionText, setSolutionText] = useState("");
  const [distilling, setDistilling] = useState(false);
  const [savingRank, setSavingRank] = useState(false);
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isFacilitator = currentParticipant.role === "facilitator";
  const rawSolutions = workspace.rawSolutions ?? [];
  const subStep =
    tracks.length > 0 && workspace.stage3SubStep === "ranking"
      ? "ranking"
      : "brainstorm";

  const sortedTracks = [...tracks].sort(
    (a, b) =>
      b.bordaScore - a.bordaScore || b.firstPlaceVotes - a.firstPlaceVotes
  );

  useEffect(() => {
    if (tracks.length === 0) return;
    setOrderedIds((prev) => {
      const valid = prev.filter((id) => tracks.some((t) => t.id === id));
      const missing = tracks
        .map((t) => t.id)
        .filter((id) => !valid.includes(id));
      return [...valid, ...missing];
    });
  }, [tracks]);

  const themeCounts: Record<PrimaryTheme, number> = {
    Simplify: 0,
    Scale: 0,
    Boundary: 0,
  };
  Object.values(workspace.primaryThemeVotes ?? {}).forEach((t) => {
    if (t in themeCounts) themeCounts[t] += 1;
  });

  const winningPrimaryTheme: PrimaryTheme =
    PRIMARY_THEMES.reduce((best, curr) =>
      themeCounts[curr] > themeCounts[best] ? curr : best
    ) ?? "Simplify";

  const rankedParticipantsCount = new Set(
    tracks.flatMap((t) => Object.keys(t.rankings ?? {}))
  ).size;
  const brainstormParticipantsCount = new Set(
    rawSolutions.map((s) => s.authorId)
  ).size;

  async function handleSubmitSolution(e: FormEvent) {
    e.preventDefault();
    const trimmed = solutionText.trim();
    if (!trimmed) return;
    await updateWorkspaceDoc(workspace.id, {
      rawSolutions: [
        ...rawSolutions,
        { authorId: currentParticipant.id, text: trimmed },
      ],
    });
    setSolutionText("");
  }

  async function handleVoteTheme(theme: PrimaryTheme) {
    await updateWorkspaceDoc(workspace.id, {
      primaryThemeVotes: {
        ...(workspace.primaryThemeVotes ?? {}),
        [currentParticipant.id]: theme,
      },
    });
  }

  async function handleDistillTracks() {
    setError(null);
    setDistilling(true);
    try {
      const res = await distillActionTracks(
        workspace.coreProblem,
        workspace.whyChain,
        winningPrimaryTheme,
        rawSolutions
      );
      const newTracks: TrackDoc[] = res.tracks.map((item, idx) => ({
        id: item.id,
        theme: item.theme,
        title: item.title,
        expectedImpact: item.expectedImpact,
        rankings: {},
        bordaScore: 0,
        firstPlaceVotes: 0,
        status: "Queued",
        ownerId: null,
        ownerName: null,
        startDate: "",
        targetDate: addDaysISO(workspace.simulatedToday, 10),
        measurableOutcome: item.expectedImpact,
        checkInCadence: "Every 3 Days",
        nextCheckInDate: "",
        driftScore: 40,
        laneDirection: idx % 2 === 0 ? 1 : -1,
        requiresApproval: item.theme === "Boundary",
        dependsOnTrackId: null,
        approvalRequest: null,
        lessonLearnedNote: null,
        checkIns: [],
      }));
      await createTracksBatch(workspace.id, newTracks);
      await updateWorkspaceDoc(workspace.id, { stage3SubStep: "ranking" });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to distill tracks."
      );
    } finally {
      setDistilling(false);
    }
  }

  function moveTrack(index: number, direction: -1 | 1) {
    const next = [...orderedIds];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setOrderedIds(next);
  }

  function handleDrop(targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    const next = orderedIds.filter((id) => id !== draggedId);
    const targetIdx = next.indexOf(targetId);
    next.splice(targetIdx, 0, draggedId);
    setOrderedIds(next);
    setDraggedId(null);
  }

  async function handleSaveMyRanking() {
    setSavingRank(true);
    try {
      await saveBordaRankings(
        workspace.id,
        currentParticipant.id,
        orderedIds,
        tracks
      );
    } finally {
      setSavingRank(false);
    }
  }

  async function handleFacilitatorTieBreak(track: TrackDoc) {
    await updateTrackDoc(workspace.id, track.id, {
      bordaScore: track.bordaScore + 1,
    });
  }

  async function handleAdvanceToTimeline() {
    await updateWorkspaceDoc(workspace.id, {
      stage: 4,
      timerEndsAt: null,
    });
  }

  return (
    <div>
      <FacilitatorBar
        workspace={workspace}
        currentParticipant={currentParticipant}
        respondedCount={
          subStep === "ranking"
            ? rankedParticipantsCount
            : brainstormParticipantsCount
        }
        totalCount={participants.length}
        advanceLabel="Close & Advance Now → Calendar Board"
        onAdvanceNow={() => void handleAdvanceToTimeline()}
        advanceDisabled={tracks.length === 0}
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {subStep === "brainstorm" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
            <h2 className="text-base font-bold text-slate-900">
              1. Vote on Primary Strategic Lens
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Should our main focus be removing clutter, scaling repeatability,
              or setting clearer boundaries?
            </p>
            <div className="mt-4 space-y-2.5">
              {PRIMARY_THEMES.map((theme) => {
                const selected =
                  workspace.primaryThemeVotes?.[currentParticipant.id] ===
                  theme;
                const style = THEME_STYLES[theme];
                return (
                  <button
                    key={theme}
                    type="button"
                    onClick={() => void handleVoteTheme(theme)}
                    className={`flex w-full items-center justify-between rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? "border-sky-500 bg-sky-50/50 ring-1 ring-sky-200"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div>
                      <ThemeBadge theme={theme} />
                      <p className="mt-1 text-xs text-slate-600">
                        {style.description}
                      </p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                      {themeCounts[theme]} vote
                      {themeCounts[theme] === 1 ? "" : "s"}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
            <h2 className="text-base font-bold text-slate-900">
              2. Brainstorm Practical &ldquo;How&rdquo; Solutions
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Submit concrete process improvements. Gemini will deduplicate them
              into 5–8 themed Candidate Work Tracks.
            </p>

            <form onSubmit={handleSubmitSolution} className="mt-4 space-y-3">
              <VoiceInput
                multiline
                rows={2}
                value={solutionText}
                onChange={setSolutionText}
                placeholder="e.g., Replace free-text order notes with a 1-page required checklist before picking..."
                maxLength={350}
              />
              <button
                type="submit"
                disabled={!solutionText.trim()}
                className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                Add Action Idea
              </button>
            </form>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Brainstormed Ideas ({rawSolutions.length})
                </span>
                {isFacilitator && (
                  <button
                    type="button"
                    onClick={() => void handleDistillTracks()}
                    disabled={distilling}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {distilling
                      ? "Distilling Tracks..."
                      : "Distill 5–8 Candidate Tracks with Gemini"}
                  </button>
                )}
              </div>

              <ul className="max-h-60 space-y-2 overflow-y-auto">
                {rawSolutions.map((sol, idx) => (
                  <li
                    key={idx}
                    className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-800"
                  >
                    {sol.text}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Forced Stack Ranking (Drag & Drop + Arrows) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Forced Stack Ranking (No Ties)
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Drag and drop (or use arrows) to rank from #1 Most Critical (
                  {orderedIds.length} pts) down to #{orderedIds.length} (1 pt).
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {orderedIds.map((id, idx) => {
                const track = tracks.find((t) => t.id === id);
                if (!track) return null;
                return (
                  <div
                    key={track.id}
                    draggable
                    onDragStart={() => setDraggedId(track.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDrop(track.id)}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs transition hover:border-sky-300"
                  >
                    <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-400" />
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ThemeBadge theme={track.theme} />
                        <span className="text-sm font-semibold text-slate-900">
                          {track.title}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {track.expectedImpact}
                      </p>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => moveTrack(idx, -1)}
                        disabled={idx === 0}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveTrack(idx, 1)}
                        disabled={idx === orderedIds.length - 1}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void handleSaveMyRanking()}
              disabled={savingRank}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {savingRank ? "Submitting Ranking..." : "Lock In My Stack Ranking"}
            </button>
          </section>

          {/* Live Borda Count Leaderboard */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-1.5 text-base font-bold text-slate-900">
                  <Trophy className="h-4 w-4 text-amber-500" />
                  Prioritized Track Queue (Borda Count)
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Sorted by total Borda points, then 1st-place votes.
                </p>
              </div>
              {isFacilitator && (
                <button
                  type="button"
                  onClick={() => void handleAdvanceToTimeline()}
                  className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Open Execution Calendar →
                </button>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              {sortedTracks.map((track, idx) => {
                const prev = sortedTracks[idx - 1];
                const isTied =
                  prev &&
                  prev.bordaScore === track.bordaScore &&
                  prev.firstPlaceVotes === track.firstPlaceVotes;
                return (
                  <div
                    key={track.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-500">
                          Rank #{idx + 1}
                        </span>
                        <ThemeBadge theme={track.theme} />
                        <span className="text-sm font-bold text-slate-900">
                          {track.title}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {track.expectedImpact}
                      </p>
                      {isFacilitator && (
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                            <input
                              type="checkbox"
                              checked={track.requiresApproval}
                              onChange={(e) =>
                                void updateTrackDoc(workspace.id, track.id, {
                                  requiresApproval: e.target.checked,
                                })
                              }
                              className="rounded border-slate-300 text-purple-600"
                            />
                            Requires Approval
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-white">
                        {track.bordaScore} pts
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {track.firstPlaceVotes} × #1
                      </span>
                      {isTied && isFacilitator && (
                        <button
                          type="button"
                          onClick={() => void handleFacilitatorTieBreak(track)}
                          className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-200"
                        >
                          Break Tie (+1)
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
