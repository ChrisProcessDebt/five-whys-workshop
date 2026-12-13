import { useState, type FormEvent } from "react";
import {
  CalendarPlus,
  Download,
  FileSpreadsheet,
  MessageSquare,
  Send,
  UserCheck,
  X,
} from "lucide-react";
import {
  advanceCalendarDays,
  logTrackProgressCheckIn,
} from "../services/dataService";
import { scoreCheckInSentiment } from "../services/geminiService";
import {
  getTrackApprovalStatus,
  type ParticipantDoc,
  type SmsQueueJob,
  type TrackDoc,
  type WorkspaceDoc,
} from "../types/v5";
import { buildSmsCheckInMessage, formatShortDate } from "../utils/dates";
import {
  exportExecutiveCsv,
  exportExecutiveMarkdown,
} from "../utils/exportReport";
import { VoiceInput } from "./VoiceInput";

interface SmsSimulatorDrawerProps {
  open: boolean;
  onClose: () => void;
  workspace: WorkspaceDoc;
  participants: ParticipantDoc[];
  tracks: TrackDoc[];
  smsQueue: SmsQueueJob[];
  currentParticipant: ParticipantDoc;
  onSwitchParticipant: (participantId: string) => void;
}

export function SmsSimulatorDrawer({
  open,
  onClose,
  workspace,
  participants,
  tracks,
  smsQueue,
  currentParticipant,
  onSwitchParticipant,
}: SmsSimulatorDrawerProps) {
  const activeTracks = tracks.filter((t) => t.status === "Active");
  const [selectedTrackId, setSelectedTrackId] = useState<string>("");
  const [replyText, setReplyText] = useState(
    "1 New vendor checklist cut turnaround in half"
  );
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  if (!open) return null;

  const targetTrack =
    activeTracks.find((t) => t.id === selectedTrackId) ?? activeTracks[0] ?? null;

  async function handleAdvance3Days() {
    setBusy(true);
    setToast(null);
    try {
      const res = await advanceCalendarDays({
        workspace,
        tracks,
        smsQueue,
        days: 3,
      });
      setToast(
        `Calendar advanced to ${formatShortDate(res.newToday)}. ${
          res.missedCount > 0
            ? `${res.missedCount} overdue SMS check-in(s) logged (+20 drift).`
            : "No overdue check-ins."
        }`
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateReply(e: FormEvent) {
    e.preventDefault();
    if (!targetTrack || !replyText.trim()) return;
    setBusy(true);
    setToast(null);
    try {
      const trimmed = replyText.trim();
      const firstChar = trimmed[0];
      const code: "1" | "2" | "3" | "4" =
        firstChar === "1" ||
        firstChar === "2" ||
        firstChar === "3" ||
        firstChar === "4"
          ? firstChar
          : "1";
      const note =
        firstChar === code ? trimmed.slice(1).trim() || trimmed : trimmed;

      const sentiment = await scoreCheckInSentiment(
        targetTrack.title,
        note,
        code
      );
      const outcome = await logTrackProgressCheckIn({
        workspaceId: workspace.id,
        track: targetTrack,
        allTracks: tracks,
        date: workspace.simulatedToday,
        replyCode: code,
        note,
        sentimentScore: sentiment.sentimentScore,
      });
      const outcomeMsg =
        outcome === "adopted"
          ? "Adopted autonomously (no approval required) — capacity restored to 0/1."
          : outcome === "approval-requested"
            ? "Routed to Awaiting Approval (approval required)."
            : outcome === "ruled-out"
              ? "Marked Ruled Out — capacity restored to 0/1."
              : `Gemini sentiment ${sentiment.sentimentScore.toFixed(2)}.`;
      setToast(
        `Inbound SMS processed for ${targetTrack.ownerName} (Code ${code}): ${outcomeMsg}`
      );
      setReplyText("");
    } catch (err) {
      setToast(
        err instanceof Error ? err.message : "Failed to process SMS reply."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <aside className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-sky-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Calendar &amp; Two-Way SMS Simulator
              </h2>
              <p className="text-xs text-slate-500">
                Today: {formatShortDate(workspace.simulatedToday)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {toast && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-900">
              {toast}
            </div>
          )}

          {/* 1. Calendar Time-Skip */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-amber-900">
              Calendar Time-Skip Engine
            </h3>
            <p className="mt-1 text-xs text-amber-800">
              Advance the calendar by 3 days to check <code>sms_queue</code> for
              overdue check-ins, append hollow missed nodes, and shift the TODAY
              line right in real time.
            </p>
            <button
              type="button"
              onClick={() => void handleAdvance3Days()}
              disabled={busy}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-amber-600 disabled:opacity-50"
            >
              <CalendarPlus className="h-4 w-4" />+ Advance Calendar (+3 Days)
            </button>
          </div>

          {/* 2. Role Switcher */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
              <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
              Role Switcher (Test Approval &amp; Capacity)
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Switch perspectives to verify self-approval is disabled on
              approval-gated tracks while peers/Facilitator can Approve &amp; Adopt.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {participants.map((p) => {
                const active = p.id === currentParticipant.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSwitchParticipant(p.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {p.displayName}
                    {p.role === "facilitator" ? " (Host)" : ""} ·{" "}
                    {p.activeTrackId ? "1/1" : "0/1"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Simulate Inbound SMS Reply */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Simulate Inbound SMS Check-In
            </h3>

            {activeTracks.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No active tracks right now. Claim a Queued track to test SMS
                check-ins.
              </p>
            ) : (
              <form onSubmit={handleSimulateReply} className="mt-3 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Active Track Owner
                  </label>
                  <select
                    value={targetTrack?.id ?? ""}
                    onChange={(e) => setSelectedTrackId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                  >
                    {activeTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.ownerName} — {t.title} (Drift {t.driftScore})
                      </option>
                    ))}
                  </select>
                </div>

                {targetTrack && (
                  <div className="rounded-lg bg-slate-100 p-3 text-[11px] leading-relaxed text-slate-700">
                    <span className="mb-1 block font-bold uppercase text-slate-500">
                      Outbound SMS Prompt (sms_queue)
                    </span>
                    {buildSmsCheckInMessage({
                      ownerName: targetTrack.ownerName ?? "Team Member",
                      theme: targetTrack.theme,
                      trackTitle: targetTrack.title,
                      targetDate: targetTrack.targetDate,
                      approvalRequired: getTrackApprovalStatus(
                        targetTrack,
                        tracks
                      ).required,
                    })}
                  </div>
                )}

                <div className="flex flex-wrap gap-1">
                  {[
                    { code: "1", label: "1 On Track" },
                    { code: "2", label: "2 Friction" },
                    { code: "3", label: "3 Blocked" },
                    { code: "4", label: "4 Finished" },
                  ].map((preset) => (
                    <button
                      key={preset.code}
                      type="button"
                      onClick={() =>
                        setReplyText(
                          preset.code === "1"
                            ? "1 Making strong progress, checklist cut errors in half"
                            : preset.code === "2"
                              ? "2 Running into vendor format friction, need help"
                              : preset.code === "3"
                                ? "3 Permanently blocked by legacy tool cost — rule this out"
                                : "4 Finished and verified outcome, ready to adopt"
                        )
                      }
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <VoiceInput
                  multiline
                  rows={2}
                  value={replyText}
                  onChange={setReplyText}
                  placeholder="Type 1, 2, 3, or 4 + quick progress note..."
                />

                <button
                  type="submit"
                  disabled={busy || !replyText.trim()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {busy ? "Scoring with Gemini..." : "Send Simulated SMS Reply"}
                </button>
              </form>
            )}
          </div>

          {/* 4. SMS Queue Snapshot */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Root sms_queue ({smsQueue.length} jobs)
            </h3>
            {smsQueue.length === 0 ? (
              <p className="mt-2 text-xs text-slate-400">
                No scheduled SMS jobs in queue.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {smsQueue.map((job) => (
                  <li
                    key={job.id}
                    className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-slate-900">
                        {job.ownerName} ({job.cadence})
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          job.status === "missed"
                            ? "bg-amber-100 text-amber-800"
                            : job.status === "replied"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {job.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-600">{job.trackTitle}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Next Check-In: {formatShortDate(job.nextCheckInDate)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 5. Executive Export */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Executive Summary Export
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  exportExecutiveMarkdown(workspace, participants, tracks)
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" />
                Export Markdown
              </button>
              <button
                type="button"
                onClick={() => exportExecutiveCsv(workspace, tracks)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
