import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Link2,
  Lock,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  XCircle,
} from "lucide-react";
import {
  advanceCalendarDays,
  claimTrackAtomic,
  completeTrackAutonomous,
  createTracksBatch,
  logTrackProgressCheckIn,
  markTrackRuledOut,
  reopenAdoptedTrack,
  requestTrackApproval,
  reviewTrackApproval,
  updateTrackDoc,
  updateWorkspaceDoc,
} from "../services/dataService";
import {
  generatePivotTracks,
  scoreCheckInSentiment,
} from "../services/geminiService";
import {
  getBlockingPrerequisite,
  getTrackApprovalStatus,
  wouldCreateCycle,
  type CheckInCadence,
  type CoreProblemStatus,
  type ParticipantDoc,
  type SmsQueueJob,
  type TrackDoc,
  type WorkspaceDoc,
} from "../types/v5";
import { addDaysISO, formatShortDate } from "../utils/dates";
import {
  exportExecutiveCsv,
  exportExecutiveMarkdown,
} from "../utils/exportReport";
import { CalendarTimelineSvg } from "./CalendarTimelineSvg";
import { StatusBadge, ThemeBadge } from "./ThemeBadge";
import { VoiceInput } from "./VoiceInput";

interface Stage4ExecutionBoardProps {
  workspace: WorkspaceDoc;
  participants: ParticipantDoc[];
  tracks: TrackDoc[];
  smsQueue: SmsQueueJob[];
  currentParticipant: ParticipantDoc;
  onOpenSmsDrawer: () => void;
}

export function Stage4ExecutionBoard({
  workspace,
  participants,
  tracks,
  smsQueue,
  currentParticipant,
  onOpenSmsDrawer,
}: Stage4ExecutionBoardProps) {
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [claimingTrack, setClaimingTrack] = useState<TrackDoc | null>(null);
  const [claimPhone, setClaimPhone] = useState(currentParticipant.phoneNumber);
  const [claimTargetDate, setClaimTargetDate] = useState(
    addDaysISO(workspace.simulatedToday, 7)
  );
  const [claimOutcome, setClaimOutcome] = useState("");
  const [claimCadence, setClaimCadence] =
    useState<CheckInCadence>("Every 3 Days");

  const [checkInTrack, setCheckInTrack] = useState<TrackDoc | null>(null);
  const [checkInCode, setCheckInCode] = useState<"1" | "2">("1");
  const [checkInNote, setCheckInNote] = useState("");

  const [finishTrack, setFinishTrack] = useState<TrackDoc | null>(null);
  const [finishNote, setFinishNote] = useState("");

  const [ruleOutTrack, setRuleOutTrack] = useState<TrackDoc | null>(null);
  const [lessonNote, setLessonNote] = useState("");

  const [reviewNoteMap, setReviewNoteMap] = useState<Record<string, string>>(
    {}
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const isFacilitator = currentParticipant.role === "facilitator";
  const atCapacity = currentParticipant.activeTrackId !== null;

  const queuedTracks = tracks
    .filter((t) => t.status === "Queued")
    .sort(
      (a, b) =>
        b.bordaScore - a.bordaScore || b.firstPlaceVotes - a.firstPlaceVotes
    );
  const awaitingApprovalTracks = tracks.filter(
    (t) => t.status === "Awaiting Approval"
  );
  const activeTracks = tracks.filter((t) => t.status === "Active");
  const completedOrBlocked = tracks.filter(
    (t) => t.status === "Adopted" || t.status === "Ruled Out"
  );
  const claimedCount = tracks.filter((t) => t.status !== "Queued").length;

  function openClaimModal(track: TrackDoc) {
    setError(null);
    setClaimingTrack(track);
    setClaimPhone(currentParticipant.phoneNumber);
    setClaimTargetDate(
      track.targetDate || addDaysISO(workspace.simulatedToday, 7)
    );
    setClaimOutcome(track.measurableOutcome || track.expectedImpact);
    setClaimCadence(track.checkInCadence || "Every 3 Days");
  }

  async function handleConfirmClaim(e: FormEvent) {
    e.preventDefault();
    if (!claimingTrack) return;
    setError(null);
    setBusy(true);
    try {
      await claimTrackAtomic({
        workspaceId: workspace.id,
        trackId: claimingTrack.id,
        participantId: currentParticipant.id,
        phoneNumber: claimPhone,
        startDate: workspace.simulatedToday,
        targetDate: claimTargetDate,
        measurableOutcome: claimOutcome,
        checkInCadence: claimCadence,
        existingClaimedCount: claimedCount,
      });
      setInfo(
        `${currentParticipant.displayName} claimed "${claimingTrack.title}". Capacity is now 1/1 and SMS reminders are scheduled (${claimCadence}).`
      );
      setSelectedTrackId(claimingTrack.id);
      setClaimingTrack(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not claim track.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitCheckIn(e: FormEvent) {
    e.preventDefault();
    if (!checkInTrack) return;
    setBusy(true);
    setError(null);
    try {
      const sentiment = await scoreCheckInSentiment(
        checkInTrack.title,
        checkInNote,
        checkInCode
      );
      await logTrackProgressCheckIn({
        workspaceId: workspace.id,
        track: checkInTrack,
        allTracks: tracks,
        date: workspace.simulatedToday,
        replyCode: checkInCode,
        note: checkInNote,
        sentimentScore: sentiment.sentimentScore,
      });
      setInfo(
        `Progress Check-In logged on ${formatShortDate(workspace.simulatedToday)}.`
      );
      setCheckInTrack(null);
      setCheckInNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitFinish(e: FormEvent) {
    e.preventDefault();
    if (!finishTrack) return;
    setBusy(true);
    setError(null);
    try {
      const approval = getTrackApprovalStatus(finishTrack, tracks);
      if (approval.required) {
        await requestTrackApproval({
          workspaceId: workspace.id,
          track: finishTrack,
          date: workspace.simulatedToday,
          note: finishNote,
        });
        setInfo(
          `"${finishTrack.title}" is now Awaiting Approval (${approval.reasons.join(" · ")}). Owner stays at 1/1 capacity until an independent approver reviews.`
        );
      } else {
        await completeTrackAutonomous({
          workspaceId: workspace.id,
          track: finishTrack,
          date: workspace.simulatedToday,
          note: finishNote,
        });
        setInfo(
          `"${finishTrack.title}" completed autonomously and Adopted into Process! Owner capacity is now 0/1.`
        );
      }
      setFinishTrack(null);
      setFinishNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Completion failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitRuleOut(e: FormEvent) {
    e.preventDefault();
    if (!ruleOutTrack) return;
    setBusy(true);
    setError(null);
    try {
      await markTrackRuledOut({
        workspaceId: workspace.id,
        track: ruleOutTrack,
        date: workspace.simulatedToday,
        lessonLearnedNote: lessonNote,
      });
      setInfo(
        `"${ruleOutTrack.title}" marked Ruled Out with Lesson Learned. Owner capacity restored to 0/1.`
      );
      setRuleOutTrack(null);
      setLessonNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rule out track.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewDecision(
    track: TrackDoc,
    decision: "approve" | "send-back"
  ) {
    setBusy(true);
    setError(null);
    try {
      await reviewTrackApproval({
        workspaceId: workspace.id,
        track,
        reviewer: currentParticipant,
        decision,
        reviewNote: reviewNoteMap[track.id] ?? "",
        date: workspace.simulatedToday,
      });
      setInfo(
        decision === "approve"
          ? `"${track.title}" Approved & Adopted into Process! ${track.ownerName}'s capacity is now 0/1 (and any dependent tracks are now unlocked).`
          : `"${track.title}" sent back for adjustments (owner remains at 1/1 capacity).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReopen(track: TrackDoc) {
    setBusy(true);
    setError(null);
    try {
      await reopenAdoptedTrack({
        workspaceId: workspace.id,
        track,
        reopenedBy: currentParticipant,
        date: workspace.simulatedToday,
      });
      setInfo(`"${track.title}" reopened as Active for follow-up.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reopen track.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGeneratePivots() {
    setBusy(true);
    setError(null);
    try {
      const lessons = tracks
        .filter((t) => t.status === "Ruled Out" && t.lessonLearnedNote)
        .map((t) => `${t.title}: ${t.lessonLearnedNote}`);
      const res = await generatePivotTracks(
        workspace.coreProblem,
        workspace.whyChain,
        lessons
      );
      const pivotTracks: TrackDoc[] = res.tracks.map((item, idx) => ({
        id: item.id,
        theme: "Pivot",
        title: item.title,
        expectedImpact: item.expectedImpact,
        rankings: {},
        bordaScore: 10 - idx,
        firstPlaceVotes: idx === 0 ? 1 : 0,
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
        requiresApproval: false,
        dependsOnTrackId: null,
        approvalRequest: null,
        lessonLearnedNote: null,
        checkIns: [],
      }));
      await createTracksBatch(workspace.id, pivotTracks);
      setInfo(
        "Gemini generated 3 fresh Pivot Tracks based on your Lessons Learned."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pivot generation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCoreStatusChange(status: CoreProblemStatus) {
    await updateWorkspaceDoc(workspace.id, {
      coreProblem: { ...workspace.coreProblem, status },
    });
  }

  async function handleQuickAdvance3Days() {
    setBusy(true);
    setError(null);
    try {
      const res = await advanceCalendarDays({
        workspace,
        tracks,
        smsQueue,
        days: 3,
      });
      setInfo(
        `Advanced calendar to ${formatShortDate(res.newToday)}. ${
          res.missedCount > 0
            ? `${res.missedCount} missed check-in(s) pushed drift +20.`
            : "All tracks current."
        }`
      );
    } finally {
      setBusy(false);
    }
  }

  const finishApprovalStatus = finishTrack
    ? getTrackApprovalStatus(finishTrack, tracks)
    : null;

  return (
    <div className="space-y-5">
      {/* Top Action Strip: Core Problem Status + Quick Calendar Skip + SMS Simulator + Export */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Core Business Problem
            </span>
            <h2 className="text-sm font-bold text-slate-900">
              {workspace.coreProblem.title}
            </h2>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
            {(["Open", "Monitoring", "Resolved"] as CoreProblemStatus[]).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  disabled={!isFacilitator}
                  onClick={() => void handleCoreStatusChange(st)}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    workspace.coreProblem.status === st
                      ? st === "Resolved"
                        ? "bg-emerald-600 text-white"
                        : st === "Monitoring"
                          ? "bg-sky-600 text-white"
                          : "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-white disabled:cursor-default"
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleQuickAdvance3Days()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
          >
            <CalendarPlus className="h-3.5 w-3.5" />+ Advance Calendar (+3 Days)
          </button>
          <button
            type="button"
            onClick={onOpenSmsDrawer}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            SMS Simulator &amp; Roles
          </button>
          <button
            type="button"
            onClick={() =>
              exportExecutiveMarkdown(workspace, participants, tracks)
            }
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            title="Export Executive Markdown"
          >
            <Download className="h-3.5 w-3.5" />
            MD
          </button>
          <button
            type="button"
            onClick={() => exportExecutiveCsv(workspace, tracks)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            title="Export CSV"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {info && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {info}
        </div>
      )}

      {/* Horizontal SVG Calendar Timeline */}
      <CalendarTimelineSvg
        workspace={workspace}
        tracks={tracks}
        selectedTrackId={selectedTrackId}
        onSelectTrack={setSelectedTrackId}
      />

      {/* Team Capacity Strip (Strict WIP = 1) */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <span className="mr-1 text-xs font-bold uppercase tracking-wide text-slate-500">
          Team Capacity (1 Track Max):
        </span>
        {participants.map((p) => {
          const locked = p.activeTrackId !== null;
          const isMe = p.id === currentParticipant.id;
          return (
            <span
              key={p.id}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                locked
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              } ${isMe ? "ring-2 ring-sky-400" : ""}`}
            >
              {locked && <Lock className="h-3 w-3" />}
              {p.displayName}
              <span className="text-[11px] font-bold">
                {locked ? "At Capacity (1/1)" : "Available (0/1)"}
              </span>
            </span>
          );
        })}
      </div>

      {/* Main Execution Columns */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Approval Review Gate + Active Tracks */}
        <div className="space-y-5 lg:col-span-7">
          {/* Awaiting Approval Gate */}
          {awaitingApprovalTracks.length > 0 && (
            <section className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-purple-900">
                <ClipboardCheck className="h-4 w-4 text-purple-700" />
                Approval Review Gate ({awaitingApprovalTracks.length})
              </h3>
              <p className="mt-0.5 text-xs text-purple-700">
                Required only for tracks with downstream dependencies or
                explicitly flagged for Approval. Any independent peer or
                Facilitator can approve.
              </p>

              <div className="mt-3 space-y-3">
                {awaitingApprovalTracks.map((track) => {
                  const isOwner = track.ownerId === currentParticipant.id;
                  const approvalInfo = getTrackApprovalStatus(track, tracks);
                  return (
                    <div
                      key={track.id}
                      className="rounded-xl border border-purple-200 bg-white p-4 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <ThemeBadge theme={track.theme} />
                          <StatusBadge status={track.status} />
                        </div>
                        <span className="text-xs font-semibold text-slate-600">
                          Owner: {track.ownerName} (Locked 1/1)
                        </span>
                      </div>
                      <h4 className="mt-2 text-sm font-bold text-slate-900">
                        {track.title}
                      </h4>
                      {approvalInfo.reasons.length > 0 && (
                        <p className="mt-1 text-[11px] font-semibold text-purple-700">
                          Why Approval is required:{" "}
                          {approvalInfo.reasons.join(" · ")}
                        </p>
                      )}
                      {track.approvalRequest?.note && (
                        <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                          <strong>Owner Note:</strong>{" "}
                          {track.approvalRequest.note}
                        </p>
                      )}

                      {isOwner ? (
                        <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                          Self-approval is disabled for track owners. Switch
                          roles in the SMS Simulator or wait for an independent
                          peer/Facilitator to approve.
                        </div>
                      ) : (
                        <div className="mt-3 space-y-2">
                          <VoiceInput
                            value={reviewNoteMap[track.id] ?? ""}
                            onChange={(val) =>
                              setReviewNoteMap((prev) => ({
                                ...prev,
                                [track.id]: val,
                              }))
                            }
                            placeholder="Add approval note or feedback for adjustments..."
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleReviewDecision(track, "approve")
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve &amp; Adopt into Process
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleReviewDecision(track, "send-back")
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Send Back for Adjustments
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Active Work Tracks */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Active Work Tracks ({activeTracks.length})
            </h3>
            {activeTracks.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No active tracks yet. Claim the #1 prioritized track from the
                queue on the right.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {activeTracks.map((track) => {
                  const isDrifting =
                    track.driftScore >= 75 ||
                    (track.targetDate !== "" &&
                      workspace.simulatedToday > track.targetDate);
                  const canAct =
                    track.ownerId === currentParticipant.id || isFacilitator;
                  const approvalInfo = getTrackApprovalStatus(track, tracks);

                  return (
                    <div
                      key={track.id}
                      onClick={() => setSelectedTrackId(track.id)}
                      className={`cursor-pointer rounded-xl border p-4 transition ${
                        isDrifting
                          ? "border-amber-300 bg-amber-50/40"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ThemeBadge theme={track.theme} />
                          {approvalInfo.required ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-800"
                              title={approvalInfo.reasons.join(" · ")}
                            >
                              <ShieldCheck className="h-3 w-3" />
                              Approval Required
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                              Autonomous
                            </span>
                          )}
                          {isDrifting && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                              <AlertTriangle className="h-3 w-3" />
                              Drifting Off Track ({track.driftScore})
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-slate-600">
                          {track.ownerName} · Target{" "}
                          {formatShortDate(track.targetDate)}
                        </span>
                      </div>
                      <h4 className="mt-2 text-sm font-bold text-slate-900">
                        {track.title}
                      </h4>
                      <p className="mt-1 text-xs text-slate-600">
                        <strong>Outcome:</strong> {track.measurableOutcome}
                      </p>

                      {isFacilitator && (
                        <div
                          className="mt-2 flex items-center gap-3 text-[11px] text-slate-600"
                          onClick={(e) => e.stopPropagation()}
                        >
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
                            Require Approval
                          </label>
                        </div>
                      )}

                      {canAct && (
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCheckInTrack(track);
                            }}
                            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                          >
                            Log Progress Check-In
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFinishTrack(track);
                            }}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                              approvalInfo.required
                                ? "bg-purple-600 hover:bg-purple-700"
                                : "bg-emerald-600 hover:bg-emerald-700"
                            }`}
                          >
                            {approvalInfo.required
                              ? "Request Approval"
                              : "Mark Completed & Adopt"}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRuleOutTrack(track);
                            }}
                            className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            Mark Ruled Out (Blocked)
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Completed & Ruled Out Archive */}
          {completedOrBlocked.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900">
                Adopted &amp; Ruled-Out History ({completedOrBlocked.length})
              </h3>
              <div className="mt-3 space-y-2.5">
                {completedOrBlocked.map((track) => (
                  <div
                    key={track.id}
                    onClick={() => setSelectedTrackId(track.id)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 p-3 hover:border-slate-300"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ThemeBadge theme={track.theme} />
                        <StatusBadge status={track.status} />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">
                          {track.ownerName}
                        </span>
                        {isFacilitator && track.status === "Adopted" && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleReopen(track);
                            }}
                            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            Reopen
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-slate-900">
                      {track.title}
                    </p>
                    {track.lessonLearnedNote && (
                      <p className="mt-1 text-xs text-red-700">
                        <strong>Lesson Learned:</strong>{" "}
                        {track.lessonLearnedNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right: Prioritized Track Queue (Top-Down Claiming + Dependencies + AI Pivot Generator) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Prioritized Track Queue ({queuedTracks.length})
              </h3>
              <p className="text-xs text-slate-500">
                Top-down claiming sorted by Borda Count. Strict 1/1 WIP limit.
              </p>
            </div>
          </div>

          {queuedTracks.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-5 text-center">
              <Sparkles className="mx-auto h-6 w-6 text-amber-600" />
              <p className="mt-2 text-sm font-bold text-slate-900">
                Queue is empty
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {workspace.coreProblem.status === "Open"
                  ? "The Core Business Problem is still Open. Generate 3 fresh Pivot Tracks using your Why Chain and Ruled-Out Lessons Learned."
                  : `Core Business Problem is currently ${workspace.coreProblem.status}.`}
              </p>
              {workspace.coreProblem.status === "Open" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGeneratePivots()}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {busy
                    ? "Generating with Gemini..."
                    : "Generate Pivot Tracks with Gemini"}
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {queuedTracks.map((track, idx) => {
                const isTop = idx === 0;
                const blockingPrereq = getBlockingPrerequisite(track, tracks);
                const approvalInfo = getTrackApprovalStatus(track, tracks);
                const blockedForClaim =
                  blockingPrereq !== null && !isFacilitator;

                return (
                  <div
                    key={track.id}
                    className={`rounded-xl border p-4 ${
                      isTop && !blockingPrereq
                        ? "border-sky-400 bg-sky-50/40 ring-1 ring-sky-200"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            isTop
                              ? "bg-sky-600 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {isTop ? "#1 NEXT UP" : `Queue #${idx + 1}`}
                        </span>
                        <ThemeBadge theme={track.theme} />
                        {approvalInfo.required ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                            <ShieldCheck className="h-3 w-3" />
                            Approval
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Autonomous
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs font-bold text-slate-700">
                        {track.bordaScore} pts
                      </span>
                    </div>

                    <h4 className="mt-2 text-sm font-bold text-slate-900">
                      {track.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-600">
                      {track.expectedImpact}
                    </p>

                    {blockingPrereq && (
                      <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                        <Link2 className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>
                          Waiting on prerequisite:{" "}
                          <strong>{blockingPrereq.title}</strong> (
                          {blockingPrereq.status})
                        </span>
                      </div>
                    )}

                    {/* Facilitator Approval & Dependency Controls */}
                    {isFacilitator && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                        <label className="inline-flex cursor-pointer items-center gap-1 font-medium">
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

                        <select
                          aria-label="Prerequisite Dependency"
                          value={track.dependsOnTrackId ?? ""}
                          onChange={(e) =>
                            void updateTrackDoc(workspace.id, track.id, {
                              dependsOnTrackId: e.target.value || null,
                            })
                          }
                          className="max-w-[200px] rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="">No Prerequisite</option>
                          {tracks
                            .filter(
                              (other) =>
                                other.id !== track.id &&
                                !wouldCreateCycle(track.id, other.id, tracks)
                            )
                            .map((other) => (
                              <option key={other.id} value={other.id}>
                                Depends on: {other.title.slice(0, 32)}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                    <div className="mt-3">
                      <button
                        type="button"
                        disabled={atCapacity || blockedForClaim || busy}
                        onClick={() => openClaimModal(track)}
                        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                          atCapacity || blockedForClaim
                            ? "cursor-not-allowed bg-slate-100 text-slate-400"
                            : isTop
                              ? "bg-slate-900 text-white hover:bg-slate-800"
                              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {atCapacity ? (
                          <>
                            <Lock className="h-3.5 w-3.5" />
                            At Capacity (1/1) — Finish Current Track First
                          </>
                        ) : blockedForClaim ? (
                          <>
                            <Link2 className="h-3.5 w-3.5" />
                            Locked Until Prerequisite Is Adopted
                          </>
                        ) : blockingPrereq && isFacilitator ? (
                          <>
                            <UserPlus className="h-3.5 w-3.5" />
                            Facilitator Override: Claim Track Early
                          </>
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5" />
                            Claim Track / Take Ownership
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Modal: Claim Track with Calendar & SMS Cadence Metadata */}
      {claimingTrack && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleConfirmClaim}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <div>
              <ThemeBadge theme={claimingTrack.theme} />
              <h3 className="mt-2 text-base font-bold text-slate-900">
                Take Ownership: {claimingTrack.title}
              </h3>
              <p className="text-xs text-slate-500">
                Start Date: {formatShortDate(workspace.simulatedToday)} · Locks
                your capacity to 1/1 until Adopted or Ruled Out.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Mobile Phone (SMS)
                </label>
                <input
                  type="tel"
                  required
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Target Completion Date
                </label>
                <input
                  type="date"
                  required
                  value={claimTargetDate}
                  min={workspace.simulatedToday}
                  onChange={(e) => setClaimTargetDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Measurable Outcome
              </label>
              <VoiceInput
                value={claimOutcome}
                onChange={setClaimOutcome}
                required
                placeholder="How will we verify this solved the gap?"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                SMS Check-In Cadence
              </label>
              <select
                value={claimCadence}
                onChange={(e) =>
                  setClaimCadence(e.target.value as CheckInCadence)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Daily">Daily</option>
                <option value="Every 3 Days">Every 3 Days</option>
                <option value="Weekly">Weekly</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClaimingTrack(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? "Claiming..." : "Confirm Ownership (1/1)"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Progress Check-In */}
      {checkInTrack && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmitCheckIn}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              Progress Check-In: {checkInTrack.title}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCheckInCode("1")}
                className={`rounded-xl border p-2.5 text-xs font-bold ${
                  checkInCode === "1"
                    ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 text-slate-600"
                }`}
              >
                1 · On Track (Pulls Closer)
              </button>
              <button
                type="button"
                onClick={() => setCheckInCode("2")}
                className={`rounded-xl border p-2.5 text-xs font-bold ${
                  checkInCode === "2"
                    ? "border-amber-500 bg-amber-50 text-amber-800"
                    : "border-slate-200 text-slate-600"
                }`}
              >
                2 · Friction / Needs Help
              </button>
            </div>
            <VoiceInput
              multiline
              rows={3}
              required
              value={checkInNote}
              onChange={setCheckInNote}
              placeholder="Share a quick progress update (Gemini scores momentum)..."
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckInTrack(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700"
              >
                {busy ? "Logging..." : "Save Check-In"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Finish Track (Routes to Request Approval OR Autonomous Adoption) */}
      {finishTrack && finishApprovalStatus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmitFinish}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              {finishApprovalStatus.required
                ? `Request Approval: ${finishTrack.title}`
                : `Complete & Adopt: ${finishTrack.title}`}
            </h3>
            <p className="text-xs text-slate-500">
              {finishApprovalStatus.required
                ? `Approval is required (${finishApprovalStatus.reasons.join(" · ")}). Your track will curve back in dashed purple and stay at 1/1 capacity until an independent approver reviews.`
                : "This track is autonomous (no dependencies or approval gate). Submitting will adopt it directly into process (Emerald Green) and free your capacity to 0/1."}
            </p>
            <VoiceInput
              multiline
              rows={3}
              required
              value={finishNote}
              onChange={setFinishNote}
              placeholder="Summarize evidence that the measurable outcome was achieved..."
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFinishTrack(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${
                  finishApprovalStatus.required
                    ? "bg-purple-600 hover:bg-purple-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {busy
                  ? "Saving..."
                  : finishApprovalStatus.required
                    ? "Submit for Approval"
                    : "Complete & Adopt into Process"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Mark Ruled Out (Mandatory Lesson Learned) */}
      {ruleOutTrack && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmitRuleOut}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center gap-2 text-red-700">
              <XCircle className="h-5 w-5" />
              <h3 className="text-base font-bold">
                Rule Out Track (Permanently Blocked)
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              Document a mandatory <strong>Lesson Learned</strong> so Gemini can
              route around this blocker if Pivot Tracks are needed. Your
              capacity immediately returns to 0/1.
            </p>
            <VoiceInput
              multiline
              rows={3}
              required
              value={lessonNote}
              onChange={setLessonNote}
              placeholder="Why was this approach blocked, and what should we do instead?"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRuleOutTrack(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !lessonNote.trim()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busy ? "Saving..." : "Confirm Ruled Out"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
