import { useEffect, useState } from "react";
import { Clock, Eye, EyeOff, FastForward, Users } from "lucide-react";
import { updateWorkspaceDoc } from "../services/dataService";
import type { ParticipantDoc, WorkspaceDoc } from "../types/v5";

interface FacilitatorBarProps {
  workspace: WorkspaceDoc;
  currentParticipant: ParticipantDoc;
  respondedCount: number;
  totalCount: number;
  advanceLabel: string;
  onAdvanceNow: () => void;
  advanceDisabled?: boolean;
}

export function FacilitatorBar({
  workspace,
  currentParticipant,
  respondedCount,
  totalCount,
  advanceLabel,
  onAdvanceNow,
  advanceDisabled = false,
}: FacilitatorBarProps) {
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const isFacilitator = currentParticipant.role === "facilitator";

  useEffect(() => {
    if (!workspace.timerEndsAt) {
      setRemainingSeconds(null);
      return;
    }
    const tick = () => {
      const diff = Math.max(
        0,
        Math.round((new Date(workspace.timerEndsAt!).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(diff);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [workspace.timerEndsAt]);

  async function startTimer(minutes: number) {
    const endsAt = new Date(Date.now() + minutes * 60_000).toISOString();
    await updateWorkspaceDoc(workspace.id, { timerEndsAt: endsAt });
  }

  async function clearTimer() {
    await updateWorkspaceDoc(workspace.id, { timerEndsAt: null });
  }

  async function toggleAnonymous() {
    await updateWorkspaceDoc(workspace.id, {
      anonymousMode: !workspace.anonymousMode,
    });
  }

  const mins =
    remainingSeconds !== null ? Math.floor(remainingSeconds / 60) : 0;
  const secs = remainingSeconds !== null ? remainingSeconds % 60 : 0;
  const isSolo = workspace.mode === "solo";

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-3">
        {isSolo ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Solo Analysis (Just Me)
          </span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              <Users className="h-3.5 w-3.5 text-sky-600" />
              {respondedCount} of {totalCount} responded
            </span>

            {remainingSeconds !== null ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-bold ${
                  remainingSeconds === 0
                    ? "bg-amber-100 text-amber-800"
                    : "bg-sky-50 text-sky-700"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
                {isFacilitator && (
                  <button
                    type="button"
                    onClick={() => void clearTimer()}
                    className="ml-1 text-[10px] underline"
                  >
                    Clear
                  </button>
                )}
              </span>
            ) : (
              isFacilitator && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void startTimer(3)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    3m Timer
                  </button>
                  <button
                    type="button"
                    onClick={() => void startTimer(5)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    5m
                  </button>
                </div>
              )
            )}

            <button
              type="button"
              onClick={() => isFacilitator && void toggleAnonymous()}
              disabled={!isFacilitator}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                workspace.anonymousMode
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-600"
              } ${isFacilitator ? "cursor-pointer hover:bg-slate-50" : "cursor-default"}`}
            >
              {workspace.anonymousMode ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              {workspace.anonymousMode ? "Anonymous Mode: ON" : "Names Visible"}
            </button>
          </>
        )}
      </div>

      {isFacilitator && (
        <button
          type="button"
          onClick={onAdvanceNow}
          disabled={advanceDisabled}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          <FastForward className="h-3.5 w-3.5" />
          {advanceLabel}
        </button>
      )}
    </div>
  );
}
