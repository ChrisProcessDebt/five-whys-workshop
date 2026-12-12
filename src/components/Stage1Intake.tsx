import { useState, type FormEvent } from "react";
import { CheckCircle2, Sparkles, ThumbsUp } from "lucide-react";
import { updateWorkspaceDoc } from "../services/dataService";
import { clusterProblems } from "../services/geminiService";
import type {
  ClusteredProblem,
  ParticipantDoc,
  WorkspaceDoc,
} from "../types/v5";
import { FacilitatorBar } from "./FacilitatorBar";
import { VoiceInput } from "./VoiceInput";

interface Stage1IntakeProps {
  workspace: WorkspaceDoc;
  participants: ParticipantDoc[];
  currentParticipant: ParticipantDoc;
}

export function Stage1Intake({
  workspace,
  participants,
  currentParticipant,
}: Stage1IntakeProps) {
  const [problemText, setProblemText] = useState("");
  const [clustering, setClustering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFacilitator = currentParticipant.role === "facilitator";
  const uniqueSubmitters = new Set(
    workspace.rawProblems.map((p) => p.authorId)
  ).size;
  const uniqueVoters = new Set(
    workspace.clusteredProblems.flatMap((c) => c.votes)
  ).size;
  const inVotingPhase = workspace.clusteredProblems.length > 0;

  async function handleSubmitProblem(e: FormEvent) {
    e.preventDefault();
    const trimmed = problemText.trim();
    if (!trimmed) return;
    setError(null);
    const updated = [
      ...workspace.rawProblems,
      { authorId: currentParticipant.id, text: trimmed },
    ];
    await updateWorkspaceDoc(workspace.id, { rawProblems: updated });
    setProblemText("");
  }

  async function handleClusterWithAi() {
    if (workspace.rawProblems.length === 0) {
      setError("Add at least one business problem submission before clustering.");
      return;
    }
    setError(null);
    setClustering(true);
    try {
      const result = await clusterProblems(workspace.rawProblems);
      const cards: ClusteredProblem[] = result.problems.map((p) => ({
        ...p,
        votes: [],
      }));
      await updateWorkspaceDoc(workspace.id, { clusteredProblems: cards });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Clustering failed.");
    } finally {
      setClustering(false);
    }
  }

  async function handleVote(problemId: string) {
    const updated = workspace.clusteredProblems.map((card) => {
      const withoutMe = card.votes.filter((v) => v !== currentParticipant.id);
      if (card.id === problemId) {
        return { ...card, votes: [...withoutMe, currentParticipant.id] };
      }
      return { ...card, votes: withoutMe };
    });
    await updateWorkspaceDoc(workspace.id, { clusteredProblems: updated });
  }

  async function handleLockAndAdvance(selectedCard?: ClusteredProblem) {
    const sorted = [...workspace.clusteredProblems].sort(
      (a, b) => b.votes.length - a.votes.length
    );
    const winner =
      selectedCard ??
      sorted[0] ?? {
        id: "manual",
        title:
          workspace.rawProblems[0]?.text.slice(0, 100) ||
          "Core Process Breakdown",
        summary:
          workspace.rawProblems.map((r) => r.text).join(" ") ||
          "Process breakdown identified during intake.",
        sourceCount: workspace.rawProblems.length || 1,
        votes: [],
      };

    await updateWorkspaceDoc(workspace.id, {
      stage: 2,
      coreProblem: {
        ...workspace.coreProblem,
        title: winner.title,
        summary: winner.summary,
        status: "Open",
      },
      currentWhyQuestion: `Why is "${winner.title}" happening?`,
      currentWhyResponses: [],
      candidateWhyQuestions: [],
      timerEndsAt: null,
    });
  }

  function authorLabel(authorId: string): string {
    if (workspace.anonymousMode) return "Anonymous Team Member";
    return (
      participants.find((p) => p.id === authorId)?.displayName ?? "Team Member"
    );
  }

  return (
    <div>
      <FacilitatorBar
        workspace={workspace}
        currentParticipant={currentParticipant}
        respondedCount={inVotingPhase ? uniqueVoters : uniqueSubmitters}
        totalCount={participants.length}
        advanceLabel="Close & Advance Now → 5 Whys"
        onAdvanceNow={() => void handleLockAndAdvance()}
        advanceDisabled={
          workspace.rawProblems.length === 0 &&
          workspace.clusteredProblems.length === 0
        }
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="text-base font-bold text-slate-900">
            1. Submit Business Pain or Process Breakdown
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Describe where work stalls, handoffs break, or customers feel
            friction. Focus on the process, not individuals.
          </p>

          <form onSubmit={handleSubmitProblem} className="mt-4 space-y-3">
            <VoiceInput
              multiline
              rows={3}
              value={problemText}
              onChange={setProblemText}
              placeholder="e.g., Custom orders keep missing our 48-hour shipping window because spec changes arrive over email..."
              maxLength={400}
            />
            <button
              type="submit"
              disabled={!problemText.trim()}
              className="w-full rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
            >
              Submit Problem Card
            </button>
          </form>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Raw Submissions ({workspace.rawProblems.length})
              </h3>
              {isFacilitator && (
                <button
                  type="button"
                  onClick={() => void handleClusterWithAi()}
                  disabled={clustering || workspace.rawProblems.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {clustering
                    ? "Clustering with Gemini..."
                    : "Cluster with Gemini AI"}
                </button>
              )}
            </div>

            {workspace.rawProblems.length === 0 ? (
              <p className="text-xs text-slate-400">
                No submissions yet. Everyone can submit via text or microphone.
              </p>
            ) : (
              <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {workspace.rawProblems.map((item, idx) => (
                  <li
                    key={idx}
                    className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-800"
                  >
                    <p>{item.text}</p>
                    <span className="mt-1 block text-[11px] font-medium text-slate-400">
                      — {authorLabel(item.authorId)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                2. Vote on the Single Core Business Problem
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Each team member gets 1 vote to select the Core Business Problem
                we will solve first.
              </p>
            </div>
          </div>

          {workspace.clusteredProblems.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <Sparkles className="mx-auto h-7 w-7 text-indigo-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                Waiting for Facilitator to cluster submissions with Gemini
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Overlapping team pain points will be grouped into clean,
                voteable problem cards.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {workspace.clusteredProblems.map((card) => {
                const iVoted = card.votes.includes(currentParticipant.id);
                return (
                  <div
                    key={card.id}
                    className={`rounded-xl border p-4 transition ${
                      iVoted
                        ? "border-sky-400 bg-sky-50/50 ring-1 ring-sky-200"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">
                            {card.title}
                          </h3>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {card.sourceCount} submission
                            {card.sourceCount === 1 ? "" : "s"}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600">
                          {card.summary}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleVote(card.id)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          iVoted
                            ? "border-sky-600 bg-sky-600 text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        {card.votes.length}
                      </button>
                    </div>

                    {isFacilitator && (
                      <div className="mt-3 flex justify-end border-t border-slate-100 pt-2.5">
                        <button
                          type="button"
                          onClick={() => void handleLockAndAdvance(card)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Select as Core Business Problem &amp; Start 5 Whys
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
