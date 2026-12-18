import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  Building2,
  Check,
  Copy,
  Database,
  Key,
  LogOut,
  MessageSquare,
  Sparkles,
  Wifi,
} from "lucide-react";
import { CompanyAuthGate } from "./components/CompanyAuthGate";
import { CompanyHandoffStage } from "./components/CompanyHandoffStage";
import { CompanyHub } from "./components/CompanyHub";
import { LobbyView } from "./components/LobbyView";
import { SmsSimulatorDrawer } from "./components/SmsSimulatorDrawer";
import { Stage1Intake } from "./components/Stage1Intake";
import { Stage2WhyLoop } from "./components/Stage2WhyLoop";
import { Stage3BrainstormRank } from "./components/Stage3BrainstormRank";
import { Stage4ExecutionBoard } from "./components/Stage4ExecutionBoard";
import { auth, FIRESTORE_DATABASE_ID } from "./lib/firebase";
import { signOutUser } from "./services/authService";
import { resolveUserCompanies } from "./services/companyService";
import {
  ensureCompanyWorkshopParticipant,
  loadSampleWorkspace,
  subscribeWorkspace,
  updateWorkspaceDoc,
} from "./services/dataService";
import {
  getGeminiApiKey,
  setRuntimeGeminiApiKey,
} from "./services/geminiService";
import type { CompanyDoc } from "./types/process";
import type { StageNumber, WorkspaceSnapshot } from "./types/v5";

const SESSION_STORAGE_KEY = "five_whys_v5_active_session";

function parseWorkspaceIdFromUrl(): string | null {
  const match = window.location.pathname.match(/^\/workspace\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

const GUEST_STAGES: Array<{ num: StageNumber; label: string }> = [
  { num: 1, label: "1. Problem Intake" },
  { num: 2, label: "2. 5 Whys Loop" },
  { num: 3, label: "3. Action & Ranking" },
  { num: 4, label: "4. Calendar & Drift" },
  { num: 5, label: "5. SMS & Export" },
];

const COMPANY_STAGES: Array<{ num: StageNumber; label: string }> = [
  { num: 1, label: "1. Problem Intake" },
  { num: 2, label: "2. 5 Whys Loop" },
  { num: 3, label: "3. Action & Ranking" },
  { num: 4, label: "4. Send to Plan" },
];

export function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [companies, setCompanies] = useState<CompanyDoc[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [companyError, setCompanyError] = useState<string | null>(null);

  const [showRoomLobby, setShowRoomLobby] = useState<boolean>(() =>
    Boolean(parseWorkspaceIdFromUrl())
  );
  const [directWsId, setDirectWsId] = useState<string | null>(() =>
    parseWorkspaceIdFromUrl()
  );
  const [workspaceId, setWorkspaceId] = useState<string | null>(() => {
    const urlWs = parseWorkspaceIdFromUrl();
    if (!urlWs) return null;
    try {
      const saved = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          workspaceId: string;
          participantId: string;
        };
        if (urlWs === parsed.workspaceId) {
          return parsed.workspaceId;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [participantId, setParticipantId] = useState<string | null>(() => {
    const urlWs = parseWorkspaceIdFromUrl();
    if (!urlWs) return null;
    try {
      const saved = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          workspaceId: string;
          participantId: string;
        };
        if (urlWs === parsed.workspaceId) {
          return parsed.participantId;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot>({
    workspace: null,
    participants: [],
    tracks: [],
    smsQueue: [],
    backendMode: "firestore",
  });
  const [loadingSample, setLoadingSample] = useState(false);
  const [smsDrawerOpen, setSmsDrawerOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(() => getGeminiApiKey());

  const isRealSignedInUser = Boolean(authUser && !authUser.isAnonymous);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authUser || authUser.isAnonymous) {
      setCompanies([]);
      setActiveCompanyId(null);
      return;
    }
    let cancelled = false;
    setCompanyError(null);
    void resolveUserCompanies(authUser)
      .then((list) => {
        if (cancelled) return;
        setCompanies(list);
        if (list.length > 0) {
          setActiveCompanyId((prev) =>
            prev && list.some((c) => c.id === prev) ? prev : list[0].id
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setCompanyError(
          err instanceof Error
            ? err.message
            : "Could not load company workspace."
        );
      });
    return () => {
      cancelled = true;
    };
  }, [authUser]);

  useEffect(() => {
    if (!workspaceId) return;
    const unsub = subscribeWorkspace(workspaceId, (nextSnap) => {
      setSnapshot(nextSnap);
    });
    return unsub;
  }, [workspaceId]);

  // Auto-join signed-in company members opening a company-linked workshop directly
  useEffect(() => {
    if (!directWsId || workspaceId || !isRealSignedInUser || !authUser) return;
    const displayName =
      authUser.displayName || authUser.email?.split("@")[0] || "Team Member";
    void ensureCompanyWorkshopParticipant({
      workspaceId: directWsId,
      displayName,
    })
      .then((p) => {
        enterWorkspace(directWsId, p.id);
      })
      .catch(() => {
        // Non-company or inaccessible guest room falls back to LobbyView
      });
  }, [directWsId, workspaceId, isRealSignedInUser, authUser]);

  function enterWorkspace(wsId: string, pId: string) {
    setWorkspaceId(wsId);
    setParticipantId(pId);
    setDirectWsId(wsId);
    setShowRoomLobby(false);
    try {
      window.localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ workspaceId: wsId, participantId: pId })
      );
    } catch {
      // ignore
    }
    window.history.pushState({}, "", `/workspace/${encodeURIComponent(wsId)}`);
  }

  function handleReturnHome() {
    setWorkspaceId(null);
    setParticipantId(null);
    setDirectWsId(null);
    setShowRoomLobby(false);
    setSmsDrawerOpen(false);
    try {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    window.history.pushState({}, "", "/");
  }

  async function handleSignOut() {
    await signOutUser();
    handleReturnHome();
  }

  async function handleLoadSample() {
    setLoadingSample(true);
    try {
      const { workspaceId: wsId, participantId: pId } =
        await loadSampleWorkspace();
      enterWorkspace(wsId, pId);
    } finally {
      setLoadingSample(false);
    }
  }

  function handleSwitchParticipant(nextPId: string) {
    setParticipantId(nextPId);
    if (workspaceId) {
      try {
        window.localStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify({ workspaceId, participantId: nextPId })
        );
      } catch {
        // ignore
      }
    }
  }

  async function handleCopyJoinLink() {
    if (!workspaceId) return;
    const url = `${window.location.origin}/workspace/${encodeURIComponent(workspaceId)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  function handleSaveGeminiKey() {
    setRuntimeGeminiApiKey(apiKeyDraft);
    setKeyModalOpen(false);
  }

  const workspace = snapshot.workspace;
  const isCompanyWorkshop = Boolean(workspace?.companyId);
  const isSoloWorkshop = workspace?.mode === "solo";
  const activeStages = isCompanyWorkshop ? COMPANY_STAGES : GUEST_STAGES;
  const currentParticipant =
    snapshot.participants.find((p) => p.id === participantId) ??
    snapshot.participants[0] ??
    null;

  const hasGeminiKey = Boolean(getGeminiApiKey());

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Persistent Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleReturnHome}
              className="text-left"
            >
              <span className="block text-sm font-extrabold tracking-tight text-slate-900">
                5 Whys · 5 Hows · 5 Whos
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                It&apos;s not your people, it&apos;s your process.
              </span>
            </button>

            <span
              className={`hidden items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold sm:inline-flex ${
                snapshot.backendMode === "firestore"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
              title={
                snapshot.backendMode === "firestore"
                  ? `Connected to Firebase project five-whys-workshop (${FIRESTORE_DATABASE_ID})`
                  : "Running in automatic localStorage preview fallback"
              }
            >
              {snapshot.backendMode === "firestore" ? (
                <>
                  <Database className="h-3 w-3" />
                  Firestore Live
                </>
              ) : (
                <>
                  <Wifi className="h-3 w-3" />
                  Local Preview Mode
                </>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isRealSignedInUser && workspaceId && (
              <button
                type="button"
                onClick={handleReturnHome}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
              >
                <Building2 className="h-3.5 w-3.5" />
                Company Processes
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLoadSample()}
              disabled={loadingSample}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-amber-600 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {loadingSample ? "Loading..." : "Workshop Demo"}
            </button>

            <button
              type="button"
              onClick={() => setKeyModalOpen(true)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                hasGeminiKey
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
              title="Configure Gemini API Key (gemini-2.5-flash)"
            >
              <Key className="h-3.5 w-3.5" />
              {hasGeminiKey ? "Gemini Live" : "Gemini Key"}
            </button>

            {workspace && currentParticipant && (
              <>
                {!isSoloWorkshop && (
                  <button
                    type="button"
                    onClick={() => void handleCopyJoinLink()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-800 hover:bg-slate-100"
                    title="Copy Join Link"
                  >
                    {copiedLink ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    {workspace.roomCode}
                  </button>
                )}

                {!isSoloWorkshop && snapshot.participants.length > 1 && (
                  <select
                    aria-label="Switch Active Perspective"
                    value={currentParticipant.id}
                    onChange={(e) => handleSwitchParticipant(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    {snapshot.participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        View As: {p.displayName}
                        {p.role === "facilitator" ? " (Facilitator)" : ""}
                      </option>
                    ))}
                  </select>
                )}

                {!isCompanyWorkshop && (
                  <button
                    type="button"
                    onClick={() => setSmsDrawerOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Simulator
                  </button>
                )}
              </>
            )}

            {isRealSignedInUser && authUser && (
              <div className="flex items-center gap-2 border-l border-slate-200 pl-2">
                <span className="hidden text-xs font-semibold text-slate-600 md:inline">
                  {authUser.email}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  title="Sign Out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 5-Stage Stepper Bar (when inside a 5-Whys Workshop) */}
        {workspaceId && workspace && currentParticipant && (
          <div className="border-t border-slate-100 bg-slate-50/70">
            <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-2">
              {activeStages.map((st) => {
                const isActive =
                  st.num === 5
                    ? smsDrawerOpen
                    : workspace.stage === st.num && !smsDrawerOpen;
                return (
                  <button
                    key={st.num}
                    type="button"
                    onClick={() => {
                      if (st.num === 5) {
                        setSmsDrawerOpen(true);
                        if (workspace.stage < 4) {
                          void updateWorkspaceDoc(workspace.id, { stage: 4 });
                        }
                      } else {
                        setSmsDrawerOpen(false);
                        void updateWorkspaceDoc(workspace.id, {
                          stage: st.num,
                        });
                      }
                    }}
                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-sky-600 text-white shadow-2xs"
                        : "text-slate-600 hover:bg-white hover:text-slate-900"
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6">
        {!authReady ? (
          <div className="py-20 text-center text-sm text-slate-500">
            Connecting to Firebase...
          </div>
        ) : workspaceId ? (
          !workspace || !currentParticipant ? (
            <div className="mx-auto max-w-md py-20 text-center">
              <p className="text-sm font-medium text-slate-600">
                Syncing workspace from Cloud Firestore...
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleLoadSample()}
                  className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-600"
                >
                  Load Fresh Demo
                </button>
                <button
                  type="button"
                  onClick={handleReturnHome}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Back Home
                </button>
              </div>
            </div>
          ) : workspace.stage === 1 ? (
            <Stage1Intake
              workspace={workspace}
              participants={snapshot.participants}
              currentParticipant={currentParticipant}
            />
          ) : workspace.stage === 2 ? (
            <Stage2WhyLoop
              workspace={workspace}
              participants={snapshot.participants}
              currentParticipant={currentParticipant}
            />
          ) : workspace.stage === 3 ? (
            <Stage3BrainstormRank
              workspace={workspace}
              participants={snapshot.participants}
              tracks={snapshot.tracks}
              currentParticipant={currentParticipant}
            />
          ) : isCompanyWorkshop ? (
            <CompanyHandoffStage
              workspace={workspace}
              tracks={snapshot.tracks}
              currentUserName={
                authUser?.displayName ||
                authUser?.email?.split("@")[0] ||
                currentParticipant.displayName
              }
              onBackToCompany={handleReturnHome}
            />
          ) : (
            <Stage4ExecutionBoard
              workspace={workspace}
              participants={snapshot.participants}
              tracks={snapshot.tracks}
              smsQueue={snapshot.smsQueue}
              currentParticipant={currentParticipant}
              onOpenSmsDrawer={() => setSmsDrawerOpen(true)}
            />
          )
        ) : showRoomLobby ? (
          <LobbyView
            directWorkspaceId={directWsId}
            onEnterWorkspace={enterWorkspace}
            onLoadSample={handleLoadSample}
            loadingSample={loadingSample}
          />
        ) : isRealSignedInUser && authUser ? (
          companyError ? (
            <div className="mx-auto max-w-md rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
              {companyError}
            </div>
          ) : activeCompanyId ? (
            <CompanyHub
              user={authUser}
              companies={companies}
              activeCompanyId={activeCompanyId}
              onSelectCompany={setActiveCompanyId}
              onOpenWorkshop={enterWorkspace}
            />
          ) : (
            <div className="py-20 text-center text-sm text-slate-500">
              Setting up your Company Main Line...
            </div>
          )
        ) : (
          <CompanyAuthGate
            onLoadSampleDemo={handleLoadSample}
            loadingSample={loadingSample}
            onOpenRoomLobby={() => setShowRoomLobby(true)}
          />
        )}
      </main>

      {/* Stage 5: Two-Way SMS Simulator & Calendar Time-Skip Drawer (guest/demo workshops only) */}
      {workspaceId && workspace && currentParticipant && !isCompanyWorkshop && (
        <SmsSimulatorDrawer
          open={smsDrawerOpen}
          onClose={() => setSmsDrawerOpen(false)}
          workspace={workspace}
          participants={snapshot.participants}
          tracks={snapshot.tracks}
          smsQueue={snapshot.smsQueue}
          currentParticipant={currentParticipant}
          onSwitchParticipant={handleSwitchParticipant}
        />
      )}

      {/* Optional Runtime Gemini API Key Modal */}
      {keyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Gemini API Key (<code>gemini-2.5-flash</code>)
            </h3>
            <p className="text-xs text-slate-600">
              Set <code>VITE_GEMINI_API_KEY</code> in <code>.env.local</code> or
              paste a key below for live structured JSON clustering, 5-Whys
              synthesis, sentiment scoring, and Pivot Track generation. Without
              a key, the app uses clean built-in local fallbacks.
            </p>
            <input
              type="password"
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder="AIza..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setKeyModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveGeminiKey}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
              >
                Save Key
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
