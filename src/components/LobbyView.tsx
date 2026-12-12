import { useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, PlusCircle, Sparkles, Users } from "lucide-react";
import {
  createWorkspaceSession,
  findWorkspaceByRoomCode,
  joinOrLoginParticipant,
} from "../services/dataService";
import { VoiceInput } from "./VoiceInput";

interface LobbyViewProps {
  directWorkspaceId?: string | null;
  onEnterWorkspace: (workspaceId: string, participantId: string) => void;
  onLoadSample: () => Promise<void>;
  loadingSample: boolean;
}

export function LobbyView({
  directWorkspaceId,
  onEnterWorkspace,
  onLoadSample,
  loadingSample,
}: LobbyViewProps) {
  const [mode, setMode] = useState<"join" | "create">(
    directWorkspaceId ? "join" : "create"
  );
  const [roomCode, setRoomCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin.trim())) {
      setError("Please enter a 4-digit numeric PIN (e.g., 1234).");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await createWorkspaceSession({
        facilitatorName: displayName,
        phoneNumber,
        pin,
      });
      onEnterWorkspace(res.workspaceId, res.participantId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create workspace."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin.trim())) {
      setError("Please enter your 4-digit numeric PIN.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      let targetWsId = directWorkspaceId ?? null;
      if (!targetWsId) {
        targetWsId = await findWorkspaceByRoomCode(roomCode);
      }
      if (!targetWsId) {
        setError(
          `No active workspace found for room code "${roomCode.toUpperCase()}".`
        );
        return;
      }
      const participant = await joinOrLoginParticipant({
        workspaceId: targetWsId,
        displayName,
        phoneNumber,
        pin,
      });
      onEnterWorkspace(targetWsId, participant.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="mb-8 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
          5 Whys · 5 Hows · 5 Whos
        </span>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Collaborative Process Resolution Studio
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-base text-slate-600">
          <strong>&ldquo;It&apos;s not your people, it&apos;s your process.&rdquo;</strong>{" "}
          Align your team on the Core Business Problem, uncover systemic root
          causes, prioritize Work Tracks, and keep execution on calendar.
        </p>

        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => void onLoadSample()}
            disabled={loadingSample}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {loadingSample
              ? "Loading Demo..."
              : "Load Sample Workshop & 3-Week Calendar Demo"}
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {!directWorkspaceId && (
          <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("create");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition ${
                mode === "create"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <PlusCircle className="h-4 w-4" />
              Host New Session
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("join");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition ${
                mode === "join"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="h-4 w-4" />
              Join / Return
            </button>
          </div>
        )}

        {directWorkspaceId && (
          <div className="mb-4 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
            <strong>Persistent Workspace Login:</strong> Sign in with your Name
            or Phone Number and 4-digit PIN to resume your session.
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form
          onSubmit={mode === "create" ? handleCreate : handleJoin}
          className="space-y-4"
        >
          {mode === "join" && !directWorkspaceId && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                6-Character Room Code
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="DEMO5W"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-base uppercase tracking-widest text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              {mode === "create" ? "Facilitator Display Name" : "Display Name"}
            </label>
            <VoiceInput
              value={displayName}
              onChange={setDisplayName}
              placeholder="e.g., Alice"
              required
              maxLength={80}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Mobile Phone (for SMS Check-Ins)
              </label>
              <input
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+15552340101"
                maxLength={30}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <KeyRound className="h-3.5 w-3.5" />
                4-Digit Return PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                placeholder="1234"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tracking-widest text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            {busy
              ? "Connecting..."
              : mode === "create"
                ? "Create Workshop & Get Room Code"
                : "Enter Workshop"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
