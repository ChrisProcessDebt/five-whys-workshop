import { useState, type FormEvent } from "react";
import {
  ChevronDown,
  ChevronRight,
  Lock,
  Sparkles,
  ThumbsUp,
} from "lucide-react";
import { updateWorkspaceDoc } from "../services/dataService";
import { generateFollowUpWhys } from "../services/geminiService";
import type {
  CandidateWhyQuestion,
  ParticipantDoc,
  WorkspaceDoc,
} from "../types/v5";
import { generateId } from "../utils/dates";
import { FacilitatorBar } from "./FacilitatorBar";
import { VoiceInput } from "./VoiceInput";

interface Stage2WhyLoopProps {
  workspace: WorkspaceDoc;
  participants: ParticipantDoc[];
  currentParticipant: ParticipantDoc;
}

export function Stage2WhyLoop({
  workspace,
  participants,
  currentParticipant,
}: Stage2WhyLoopProps) {
  const [answerText, setAnswerText] = useState("");
  const [synthesizing, setSynthesizing] = useState(false);
  const [chainOpen, setChainOpen] = useState(true);
  const [facilitatorOverride, setFacilitatorOverride] = useState("");
  const [pendingThemeSummary, setPendingThemeSummary] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isFacilitator = currentParticipant.role === "facilitator";
  const isSolo = workspace.mode === "solo";
  const depth = workspace.whyChain.length + 1;
  const currentQuestion =
    workspace.currentWhyQuestion ||
    `Why is "${workspace.coreProblem.title || "this core business problem"}" happening?`;
  const currentResponses = workspace.currentWhyResponses ?? [];
  const candidateQuestions = workspace.candidateWhyQuestions ?? [];

  const respondedCount = new Set(currentResponses.map((r) => r.authorId)).size;

  async function handleSubmitAnswer(e: FormEvent) {
    e.preventDefault();
    const trimmed = answerText.trim();
    if (!trimmed) return;
    await updateWorkspaceDoc(workspace.id, {
      currentWhyQuestion: currentQuestion,
      currentWhyResponses: [
        ...currentResponses,
        { authorId: currentParticipant.id, text: trimmed },
      ],
    });
    setAnswerText("");
  }

  async function handleSynthesizeFollowUps() {
    if (currentResponses.length === 0) {
      setError("Collect at least one team response before synthesizing.");
      return;
    }
    setError(null);
    setSynthesizing(true);
    try {
      const res = await generateFollowUpWhys(
        workspace.coreProblem,
        workspace.whyChain,
        currentQuestion,
        currentResponses
      );
      setPendingThemeSummary(res.themeSummary);
      const candidates: CandidateWhyQuestion[] = res.candidateQuestions.map(
        (q, idx) => ({
          id: generateId(`why_cand_${idx}`),
          question: q,
          votes: [],
        })
      );
      setFacilitatorOverride("");
      await updateWorkspaceDoc(workspace.id, {
        candidateWhyQuestions: candidates,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Synthesis failed.");
    } finally {
      setSynthesizing(false);
    }
  }

  async function handleVoteCandidate(candId: string) {
    const updated = candidateQuestions.map((c) => {
      const withoutMe = c.votes.filter((v) => v !== currentParticipant.id);
      if (c.id === candId) {
        return { ...c, votes: [...withoutMe, currentParticipant.id] };
      }
      return { ...c, votes: withoutMe };
    });
    await updateWorkspaceDoc(workspace.id, { candidateWhyQuestions: updated });
  }

  const topVotedCandidate = [...candidateQuestions].sort(
    (a, b) => b.votes.length - a.votes.length
  )[0];

  async function handleAdvanceToNextWhy(overrideQuestion?: string) {
    const manualOverride = (overrideQuestion ?? facilitatorOverride).trim();
    const fallbackSummary = currentResponses
      .map((r) => r.text.trim())
      .filter(Boolean)
      .join(" · ")
      .slice(0, 220);

    const nextQ = (
      manualOverride ||
      topVotedCandidate?.question ||
      `Why do "${fallbackSummary || "these process gaps"}" persist in our workflow?`
    ).trim();

    const newEntry = {
      depth,
      question: currentQuestion,
      responses: currentResponses,
      themeSummary:
        pendingThemeSummary || fallbackSummary || "Process gap identified.",
    };

    await updateWorkspaceDoc(workspace.id, {
      whyChain: [...workspace.whyChain, newEntry],
      currentWhyQuestion: nextQ,
      currentWhyResponses: [],
      candidateWhyQuestions: [],
      timerEndsAt: null,
    });
    setPendingThemeSummary("");
    setFacilitatorOverride("");
  }

  async function handleLockRootCause() {
    let nextChain = workspace.whyChain;
    if (currentResponses.length > 0) {
      const fallbackSummary = currentResponses
        .map((r) => r.text.trim())
        .filter(Boolean)
        .join(" · ")
        .slice(0, 220);
      nextChain = [
        ...workspace.whyChain,
        {
          depth,
          question: currentQuestion,
          responses: currentResponses,
          themeSummary:
            pendingThemeSummary || fallbackSummary || "Root cause identified.",
        },
      ];
    }
    await updateWorkspaceDoc(workspace.id, {
      whyChain: nextChain,
      stage: 3,
      stage3SubStep: "brainstorm",
      currentWhyResponses: [],
      candidateWhyQuestions: [],
      timerEndsAt: null,
    });
  }

  function authorLabel(authorId: string): string {
    if (workspace.anonymousMode) return "Anonymous";
    return (
      participants.find((p) => p.id === authorId)?.displayName ?? "Team Member"
    );
  }

  return (
    <div>
      <FacilitatorBar
        workspace={workspace}
        currentParticipant={currentParticipant}
        respondedCount={respondedCount}
        totalCount={participants.length}
        advanceLabel="Lock Root Cause → Build Action Tracks"
        onAdvanceNow={() => void handleLockRootCause()}
      />

      {/* Core Problem Anchor + Collapsible Why Chain Breadcrumb */}
      <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600">
              Core Business Problem
            </span>
            <h2 className="text-base font-bold text-slate-900">
              {workspace.coreProblem.title || "Untitled Problem"}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setChainOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {chainOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            Why Chain Breadcrumb ({workspace.whyChain.length} locked)
          </button>
        </div>

        {chainOpen && workspace.whyChain.length > 0 && (
          <ol className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            {workspace.whyChain.map((entry) => (
              <li
                key={entry.depth}
                className="flex items-start gap-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="shrink-0 rounded-md bg-sky-100 px-2 py-0.5 font-bold text-sky-800">
                  Why #{entry.depth}
                </span>
                <div>
                  <p className="font-semibold text-slate-800">
                    {entry.question}
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    <strong>Process Theme:</strong> {entry.themeSummary}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-indigo-100 px-3 py-0.5 text-xs font-bold text-indigo-800">
              Why #{depth} (Unlimited Depth)
            </span>
            <span className="text-xs text-slate-400">
              Focus on process gaps &amp; guardrails — never blame people
            </span>
          </div>

          <h3 className="mt-3 text-lg font-bold text-slate-900">
            {currentQuestion}
          </h3>

          <form onSubmit={handleSubmitAnswer} className="mt-4 space-y-3">
            <VoiceInput
              multiline
              rows={3}
              value={answerText}
              onChange={setAnswerText}
              placeholder="What missing guardrail, handoff gap, or incentive causes this?"
              maxLength={400}
            />
            <button
              type="submit"
              disabled={!answerText.trim()}
              className="w-full rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
            >
              Submit Why #{depth} Answer
            </button>
          </form>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Team Answers ({currentResponses.length})
              </span>
              {isFacilitator && (
                <button
                  type="button"
                  onClick={() => void handleSynthesizeFollowUps()}
                  disabled={synthesizing || currentResponses.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {synthesizing
                    ? "Synthesizing..."
                    : "Propose 3 Follow-Up Whys"}
                </button>
              )}
            </div>

            {currentResponses.length === 0 ? (
              <p className="text-xs text-slate-400">
                Waiting for team answers on Why #{depth}...
              </p>
            ) : (
              <ul className="max-h-60 space-y-2 overflow-y-auto">
                {currentResponses.map((r, i) => (
                  <li
                    key={i}
                    className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-800"
                  >
                    <p>{r.text}</p>
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      — {authorLabel(r.authorId)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
          <h3 className="text-base font-bold text-slate-900">
            Vote on Next Follow-Up Question (Why #{depth + 1})
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Gemini synthesizes systemic process themes into 3 candidate
            questions. Dig as deep as needed (Why #1 → Why #7+), or lock the
            Root Cause when ready.
          </p>

          {pendingThemeSummary && (
            <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
              <strong>Synthesized Theme:</strong> {pendingThemeSummary}
            </div>
          )}

          {candidateQuestions.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
              Click <strong>Propose 3 Follow-Up Whys</strong> once responses are
              in to dig deeper, or lock the Root Cause now.
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {candidateQuestions.map((cand) => {
                const voted = cand.votes.includes(currentParticipant.id);
                return (
                  <div
                    key={cand.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 ${
                      voted
                        ? "border-sky-400 bg-sky-50/50"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <p className="text-sm font-medium text-slate-800">
                      {cand.question}
                    </p>
                    {isSolo ? (
                      <button
                        type="button"
                        onClick={() => void handleAdvanceToNextWhy(cand.question)}
                        className="shrink-0 rounded-lg bg-sky-600 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-700"
                      >
                        Ask This
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleVoteCandidate(cand.id)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          voted
                            ? "border-sky-600 bg-sky-600 text-white"
                            : "border-slate-300 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        {cand.votes.length}
                      </button>
                    )}
                  </div>
                );
              })}

              {isFacilitator && (
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-600">
                        Facilitator Override for Why #{depth + 1} (Optional)
                      </label>
                      {facilitatorOverride.trim() ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Using your override
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400">
                          Leave blank to use top-voted question
                        </span>
                      )}
                    </div>
                    <VoiceInput
                      value={facilitatorOverride}
                      onChange={setFacilitatorOverride}
                      placeholder={`Leave blank to use winning vote, or type custom Why #${depth + 1} question...`}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleAdvanceToNextWhy()}
                      className="flex-1 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
                    >
                      {facilitatorOverride.trim()
                        ? `Ask Override as Why #${depth + 1}`
                        : `Ask Winning Why #${depth + 1}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLockRootCause()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      <Lock className="h-4 w-4" />
                      Lock Root Cause → Build Action Tracks
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
