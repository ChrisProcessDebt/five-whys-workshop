import { signInAnonymously } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import {
  getTrackApprovalStatus,
  type CheckInCadence,
  type CheckInEvent,
  type ParticipantDoc,
  type SmsQueueJob,
  type TrackDoc,
  type WorkshopMode,
  type WorkshopOrigin,
  type WorkspaceDoc,
  type WorkspaceSnapshot,
} from "../types/v5";
import {
  addDaysISO,
  buildSmsCheckInMessage,
  generateId,
  generateRoomCode,
  nextCadenceDate,
  todayISO,
} from "../utils/dates";
import { createSampleWorkshopData } from "../utils/sampleData";

const LOCAL_STORE_KEY = "five_whys_v5_workspaces_store";

interface LocalStoreShape {
  workspaces: Record<string, WorkspaceDoc>;
  participants: Record<string, Record<string, ParticipantDoc>>;
  tracks: Record<string, Record<string, TrackDoc>>;
  smsQueue: Record<string, SmsQueueJob>;
}

type BackendMode = "firestore" | "local";

let currentBackendMode: BackendMode = "firestore";
let authInitPromise: Promise<BackendMode> | null = null;
const localListeners = new Map<string, Set<() => void>>();

function readLocalStore(): LocalStoreShape {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_KEY);
    if (raw) {
      return JSON.parse(raw) as LocalStoreShape;
    }
  } catch {
    // ignore storage errors
  }
  return { workspaces: {}, participants: {}, tracks: {}, smsQueue: {} };
}

function writeLocalStore(store: LocalStoreShape, workspaceId?: string): void {
  try {
    window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
  if (workspaceId) {
    localListeners.get(workspaceId)?.forEach((cb) => cb());
  } else {
    localListeners.forEach((set) => set.forEach((cb) => cb()));
  }
}

function normalizeTrack(id: string, raw: Record<string, unknown>): TrackDoc {
  const rawStatus = String(raw.status ?? "Queued");
  const status =
    rawStatus === "Awaiting Sign-Off"
      ? "Awaiting Approval"
      : (rawStatus as TrackDoc["status"]);
  return {
    ...(raw as unknown as Omit<TrackDoc, "id">),
    id,
    status,
    requiresApproval: Boolean(raw.requiresApproval ?? false),
    dependsOnTrackId:
      typeof raw.dependsOnTrackId === "string" ? raw.dependsOnTrackId : null,
    approvalRequest:
      (raw.approvalRequest as TrackDoc["approvalRequest"]) ??
      (raw.signOffRequest as TrackDoc["approvalRequest"]) ??
      null,
  };
}

function stripId<T extends { id: string }>(obj: T): Omit<T, "id"> {
  const { id: _id, ...rest } = obj;
  return rest;
}

export async function ensureBackendReady(): Promise<BackendMode> {
  if (currentBackendMode === "local") return "local";
  if (authInitPromise) return authInitPromise;

  authInitPromise = (async () => {
    try {
      if (!auth.currentUser) {
        await signInAnonymously(auth);
      }
      currentBackendMode = "firestore";
      return "firestore";
    } catch (err) {
      console.warn(
        "Firebase Auth/Firestore unavailable; switching to resilient local storage mode:",
        err
      );
      currentBackendMode = "local";
      return "local";
    }
  })();

  return authInitPromise;
}

export function getBackendMode(): BackendMode {
  return currentBackendMode;
}

export function subscribeWorkspace(
  workspaceId: string,
  onUpdate: (snapshot: WorkspaceSnapshot) => void
): Unsubscribe {
  let active = true;
  let unsubs: Unsubscribe[] = [];

  const emitLocal = () => {
    if (!active) return;
    const store = readLocalStore();
    const workspace = store.workspaces[workspaceId] ?? null;
    const participants = Object.values(store.participants[workspaceId] ?? {});
    const tracks = Object.values(store.tracks[workspaceId] ?? {});
    const smsQueue = Object.values(store.smsQueue).filter(
      (j) => j.workspaceId === workspaceId
    );
    onUpdate({
      workspace,
      participants,
      tracks,
      smsQueue,
      backendMode: "local",
    });
  };

  const startLocalSubscription = () => {
    let set = localListeners.get(workspaceId);
    if (!set) {
      set = new Set();
      localListeners.set(workspaceId, set);
    }
    set.add(emitLocal);
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_STORE_KEY) emitLocal();
    };
    window.addEventListener("storage", onStorage);
    emitLocal();
    unsubs.push(() => {
      localListeners.get(workspaceId)?.delete(emitLocal);
      window.removeEventListener("storage", onStorage);
    });
  };

  void ensureBackendReady().then((mode) => {
    if (!active) return;
    if (mode === "local") {
      startLocalSubscription();
      return;
    }

    let workspace: WorkspaceDoc | null = null;
    let participants: ParticipantDoc[] = [];
    let tracks: TrackDoc[] = [];
    let smsQueue: SmsQueueJob[] = [];

    const emit = () => {
      if (!active) return;
      onUpdate({
        workspace,
        participants,
        tracks,
        smsQueue,
        backendMode: "firestore",
      });
    };

    const handleFsError = (err: unknown) => {
      console.warn(
        "Firestore listener error, falling back to local mode:",
        err
      );
      currentBackendMode = "local";
      unsubs.forEach((u) => u());
      unsubs = [];
      startLocalSubscription();
    };

    const u1 = onSnapshot(
      doc(db, "workspaces", workspaceId),
      (snap) => {
        workspace = snap.exists()
          ? ({ id: snap.id, ...snap.data() } as WorkspaceDoc)
          : null;
        emit();
      },
      handleFsError
    );

    const u2 = onSnapshot(
      collection(db, "workspaces", workspaceId, "participants"),
      (snap) => {
        participants = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as ParticipantDoc
        );
        emit();
      },
      handleFsError
    );

    const u3 = onSnapshot(
      collection(db, "workspaces", workspaceId, "tracks"),
      (snap) => {
        tracks = snap.docs.map((d) =>
          normalizeTrack(d.id, d.data() as Record<string, unknown>)
        );
        emit();
      },
      handleFsError
    );

    const u4 = onSnapshot(
      query(
        collection(db, "sms_queue"),
        where("workspaceId", "==", workspaceId)
      ),
      (snap) => {
        smsQueue = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as SmsQueueJob
        );
        emit();
      },
      handleFsError
    );

    unsubs = [u1, u2, u3, u4];
  });

  return () => {
    active = false;
    unsubs.forEach((u) => u());
  };
}

export async function createWorkspaceSession(params: {
  facilitatorName: string;
  phoneNumber: string;
  pin: string;
  companyId?: string;
  origin?: WorkshopOrigin;
  mode?: WorkshopMode;
  teamMembers?: Array<{ displayName: string }>;
}): Promise<{ workspaceId: string; participantId: string; roomCode: string }> {
  const mode = await ensureBackendReady();
  const workspaceId = generateId("ws");
  const participantId = generateId("p");
  const roomCode = generateRoomCode();
  const today = todayISO();

  const workspace: WorkspaceDoc = {
    id: workspaceId,
    roomCode,
    createdAt: new Date().toISOString(),
    simulatedToday: today,
    stage: 1,
    anonymousMode: false,
    rawProblems: [],
    clusteredProblems: [],
    coreProblem: {
      title: "",
      summary: "",
      status: "Open",
      startDate: today,
      targetDate: addDaysISO(today, 21),
    },
    whyChain: [],
    primaryThemeVotes: {},
    currentWhyQuestion: "",
    currentWhyResponses: [],
    candidateWhyQuestions: [],
    rawSolutions: [],
    stage3SubStep: "brainstorm",
    timerEndsAt: null,
    ...(params.companyId ? { companyId: params.companyId } : {}),
    ...(params.origin ? { origin: params.origin } : {}),
    ...(params.mode ? { mode: params.mode } : {}),
  };

  const facilitator: ParticipantDoc = {
    id: participantId,
    displayName: params.facilitatorName.trim() || "Facilitator",
    phoneNumber: params.phoneNumber.trim(),
    pin: params.pin.trim() || "0000",
    role: "facilitator",
    activeTrackId: null,
  };

  // For company team workshops, pre-seed other active company members as participants
  const extraParticipants: ParticipantDoc[] =
    params.mode === "team" && params.teamMembers?.length
      ? params.teamMembers
          .filter(
            (m) =>
              m.displayName.trim().length > 0 &&
              m.displayName.trim().toLowerCase() !==
                facilitator.displayName.toLowerCase()
          )
          .map((m) => ({
            id: generateId("p"),
            displayName: m.displayName.trim(),
            phoneNumber: "",
            pin: "0000",
            role: "member" as const,
            activeTrackId: null,
          }))
      : [];

  if (mode === "firestore") {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, "workspaces", workspaceId), stripId(workspace));
      batch.set(
        doc(db, "workspaces", workspaceId, "participants", participantId),
        stripId(facilitator)
      );
      for (const extra of extraParticipants) {
        batch.set(
          doc(db, "workspaces", workspaceId, "participants", extra.id),
          stripId(extra)
        );
      }
      await batch.commit();
      return { workspaceId, participantId, roomCode };
    } catch (err) {
      console.warn("Firestore createWorkspace failed, using local fallback:", err);
      currentBackendMode = "local";
    }
  }

  const store = readLocalStore();
  store.workspaces[workspaceId] = workspace;
  const participantMap: Record<string, ParticipantDoc> = {
    [participantId]: facilitator,
  };
  for (const extra of extraParticipants) {
    participantMap[extra.id] = extra;
  }
  store.participants[workspaceId] = participantMap;
  store.tracks[workspaceId] = {};
  writeLocalStore(store, workspaceId);
  return { workspaceId, participantId, roomCode };
}

/**
 * Ensures a signed-in company member has a participant record in a company-scoped
 * workshop without needing a guest PIN.
 */
export async function ensureCompanyWorkshopParticipant(params: {
  workspaceId: string;
  displayName: string;
}): Promise<ParticipantDoc> {
  const mode = await ensureBackendReady();
  const cleanName = params.displayName.trim() || "Team Member";

  if (mode === "firestore") {
    try {
      const colRef = collection(
        db,
        "workspaces",
        params.workspaceId,
        "participants"
      );
      const snap = await getDocs(colRef);
      const existing = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as ParticipantDoc)
        .find(
          (p) => p.displayName.toLowerCase() === cleanName.toLowerCase()
        );
      if (existing) return existing;

      const created: ParticipantDoc = {
        id: generateId("p"),
        displayName: cleanName,
        phoneNumber: "",
        pin: "0000",
        role: snap.empty ? "facilitator" : "member",
        activeTrackId: null,
      };
      await setDoc(
        doc(db, "workspaces", params.workspaceId, "participants", created.id),
        stripId(created)
      );
      return created;
    } catch (err) {
      console.warn("Firestore ensureCompanyWorkshopParticipant fallback:", err);
    }
  }

  const store = readLocalStore();
  const map = store.participants[params.workspaceId] ?? {};
  const existing = Object.values(map).find(
    (p) => p.displayName.toLowerCase() === cleanName.toLowerCase()
  );
  if (existing) return existing;
  const created: ParticipantDoc = {
    id: generateId("p"),
    displayName: cleanName,
    phoneNumber: "",
    pin: "0000",
    role: Object.keys(map).length === 0 ? "facilitator" : "member",
    activeTrackId: null,
  };
  store.participants[params.workspaceId] = { ...map, [created.id]: created };
  writeLocalStore(store, params.workspaceId);
  return created;
}

export async function findWorkspaceByRoomCode(
  roomCode: string
): Promise<string | null> {
  const normalized = roomCode.trim().toUpperCase();
  if (!normalized) return null;
  const mode = await ensureBackendReady();

  if (mode === "firestore") {
    try {
      const q = query(
        collection(db, "workspaces"),
        where("roomCode", "==", normalized)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs[0].id;
      }
    } catch (err) {
      console.warn("Firestore room lookup failed, checking local store:", err);
    }
  }

  const store = readLocalStore();
  const match = Object.values(store.workspaces).find(
    (w) => w.roomCode.toUpperCase() === normalized
  );
  return match?.id ?? null;
}

export async function joinOrLoginParticipant(params: {
  workspaceId: string;
  displayName: string;
  phoneNumber: string;
  pin: string;
}): Promise<ParticipantDoc> {
  const mode = await ensureBackendReady();
  const cleanName = params.displayName.trim();
  const cleanPhone = params.phoneNumber.trim();
  const cleanPin = params.pin.trim();

  if (mode === "firestore") {
    try {
      const colRef = collection(
        db,
        "workspaces",
        params.workspaceId,
        "participants"
      );
      const snap = await getDocs(colRef);
      const existing = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as ParticipantDoc)
        .find(
          (p) =>
            p.pin === cleanPin &&
            ((cleanPhone && p.phoneNumber === cleanPhone) ||
              (cleanName &&
                p.displayName.toLowerCase() === cleanName.toLowerCase()))
        );

      if (existing) return existing;

      const newParticipant: ParticipantDoc = {
        id: generateId("p"),
        displayName: cleanName || "Team Member",
        phoneNumber: cleanPhone,
        pin: cleanPin,
        role: "member",
        activeTrackId: null,
      };
      await setDoc(
        doc(db, "workspaces", params.workspaceId, "participants", newParticipant.id),
        stripId(newParticipant)
      );
      return newParticipant;
    } catch (err) {
      console.warn("Firestore join failed, using local fallback:", err);
      currentBackendMode = "local";
    }
  }

  const store = readLocalStore();
  const roomParticipants = Object.values(
    store.participants[params.workspaceId] ?? {}
  );
  const existing = roomParticipants.find(
    (p) =>
      p.pin === cleanPin &&
      ((cleanPhone && p.phoneNumber === cleanPhone) ||
        (cleanName &&
          p.displayName.toLowerCase() === cleanName.toLowerCase()))
  );
  if (existing) return existing;

  const newParticipant: ParticipantDoc = {
    id: generateId("p"),
    displayName: cleanName || "Team Member",
    phoneNumber: cleanPhone,
    pin: cleanPin,
    role: "member",
    activeTrackId: null,
  };
  if (!store.participants[params.workspaceId]) {
    store.participants[params.workspaceId] = {};
  }
  store.participants[params.workspaceId][newParticipant.id] = newParticipant;
  writeLocalStore(store, params.workspaceId);
  return newParticipant;
}

export async function loadSampleWorkspace(): Promise<{
  workspaceId: string;
  participantId: string;
}> {
  const mode = await ensureBackendReady();
  const sample = createSampleWorkshopData();

  if (mode === "firestore") {
    try {
      const batch = writeBatch(db);
      batch.set(
        doc(db, "workspaces", sample.workspace.id),
        stripId(sample.workspace)
      );
      for (const p of sample.participants) {
        batch.set(
          doc(db, "workspaces", sample.workspace.id, "participants", p.id),
          stripId(p)
        );
      }
      for (const t of sample.tracks) {
        batch.set(
          doc(db, "workspaces", sample.workspace.id, "tracks", t.id),
          stripId(t)
        );
      }
      for (const job of sample.smsQueue) {
        batch.set(doc(db, "sms_queue", job.id), stripId(job));
      }
      await batch.commit();
      return {
        workspaceId: sample.workspace.id,
        participantId: sample.participants[0].id,
      };
    } catch (err) {
      console.warn(
        "Firestore loadSampleWorkspace failed, falling back to local:",
        err
      );
      currentBackendMode = "local";
    }
  }

  const store = readLocalStore();
  store.workspaces[sample.workspace.id] = sample.workspace;
  store.participants[sample.workspace.id] = Object.fromEntries(
    sample.participants.map((p) => [p.id, p])
  );
  store.tracks[sample.workspace.id] = Object.fromEntries(
    sample.tracks.map((t) => [t.id, t])
  );
  for (const job of sample.smsQueue) {
    store.smsQueue[job.id] = job;
  }
  writeLocalStore(store, sample.workspace.id);
  return {
    workspaceId: sample.workspace.id,
    participantId: sample.participants[0].id,
  };
}

export async function updateWorkspaceDoc(
  workspaceId: string,
  patch: Partial<Omit<WorkspaceDoc, "id">>
): Promise<void> {
  const mode = await ensureBackendReady();
  if (mode === "firestore") {
    try {
      await updateDoc(doc(db, "workspaces", workspaceId), patch);
      return;
    } catch (err) {
      console.warn("Firestore updateWorkspaceDoc fallback:", err);
      currentBackendMode = "local";
    }
  }
  const store = readLocalStore();
  if (store.workspaces[workspaceId]) {
    store.workspaces[workspaceId] = {
      ...store.workspaces[workspaceId],
      ...patch,
    };
    writeLocalStore(store, workspaceId);
  }
}

export async function createTracksBatch(
  workspaceId: string,
  tracks: TrackDoc[]
): Promise<void> {
  const mode = await ensureBackendReady();
  if (mode === "firestore") {
    try {
      const batch = writeBatch(db);
      for (const t of tracks) {
        batch.set(
          doc(db, "workspaces", workspaceId, "tracks", t.id),
          stripId(t)
        );
      }
      await batch.commit();
      return;
    } catch (err) {
      console.warn("Firestore createTracksBatch fallback:", err);
      currentBackendMode = "local";
    }
  }
  const store = readLocalStore();
  if (!store.tracks[workspaceId]) store.tracks[workspaceId] = {};
  for (const t of tracks) {
    store.tracks[workspaceId][t.id] = t;
  }
  writeLocalStore(store, workspaceId);
}

export async function updateTrackDoc(
  workspaceId: string,
  trackId: string,
  patch: Partial<Omit<TrackDoc, "id">>
): Promise<void> {
  const mode = await ensureBackendReady();
  if (mode === "firestore") {
    try {
      await updateDoc(
        doc(db, "workspaces", workspaceId, "tracks", trackId),
        patch
      );
      return;
    } catch (err) {
      console.warn("Firestore updateTrackDoc fallback:", err);
      currentBackendMode = "local";
    }
  }
  const store = readLocalStore();
  const existing = store.tracks[workspaceId]?.[trackId];
  if (existing) {
    store.tracks[workspaceId][trackId] = { ...existing, ...patch };
    writeLocalStore(store, workspaceId);
  }
}

export async function saveBordaRankings(
  workspaceId: string,
  participantId: string,
  orderedTrackIds: string[],
  allTracks: TrackDoc[]
): Promise<void> {
  const n = orderedTrackIds.length;
  const updatedTracks = allTracks.map((track) => {
    const idx = orderedTrackIds.indexOf(track.id);
    if (idx === -1) return track;
    const rank = idx + 1;
    const rankings = { ...track.rankings, [participantId]: rank };
    let bordaScore = 0;
    let firstPlaceVotes = 0;
    Object.values(rankings).forEach((r) => {
      bordaScore += Math.max(1, n - r + 1);
      if (r === 1) firstPlaceVotes += 1;
    });
    return { ...track, rankings, bordaScore, firstPlaceVotes };
  });

  await createTracksBatch(workspaceId, updatedTracks);
}

/**
 * Atomic track claiming using Firestore runTransaction (enforces strict 1/1 WIP capacity).
 */
export async function claimTrackAtomic(params: {
  workspaceId: string;
  trackId: string;
  participantId: string;
  phoneNumber: string;
  startDate: string;
  targetDate: string;
  measurableOutcome: string;
  checkInCadence: CheckInCadence;
  existingClaimedCount: number;
}): Promise<void> {
  const mode = await ensureBackendReady();
  const nextCheckIn = nextCadenceDate(params.startDate, params.checkInCadence);
  const laneDirection: 1 | -1 = params.existingClaimedCount % 2 === 0 ? 1 : -1;

  if (mode === "firestore") {
    try {
      let claimedTrackTitle = "";
      let claimedTrackTheme: TrackDoc["theme"] = "Simplify";
      let ownerName = "";

      await runTransaction(db, async (tx) => {
        const participantRef = doc(
          db,
          "workspaces",
          params.workspaceId,
          "participants",
          params.participantId
        );
        const trackRef = doc(
          db,
          "workspaces",
          params.workspaceId,
          "tracks",
          params.trackId
        );

        const [pSnap, tSnap] = await Promise.all([
          tx.get(participantRef),
          tx.get(trackRef),
        ]);

        if (!pSnap.exists() || !tSnap.exists()) {
          throw new Error("Participant or Work Track not found.");
        }

        const pData = pSnap.data() as Omit<ParticipantDoc, "id">;
        const tData = tSnap.data() as Omit<TrackDoc, "id">;

        if (pData.activeTrackId !== null) {
          throw new Error(
            `${pData.displayName} is already at capacity (1/1 active track). Finish or rule out the current track first.`
          );
        }
        if (tData.status !== "Queued") {
          throw new Error("This Work Track is no longer available in the queue.");
        }

        ownerName = pData.displayName;
        claimedTrackTitle = tData.title;
        claimedTrackTheme = tData.theme;

        const initialCheckIn: CheckInEvent = {
          id: generateId("ci"),
          date: params.startDate,
          type: "check-in",
          sentimentScore: 0.4,
          driftScoreAfter: 40,
          note: `Track claimed by ${ownerName}. Target: ${params.targetDate}. Outcome: ${params.measurableOutcome}`,
        };

        tx.update(participantRef, {
          activeTrackId: params.trackId,
          phoneNumber: params.phoneNumber.trim() || pData.phoneNumber,
        });

        tx.update(trackRef, {
          status: "Active",
          ownerId: params.participantId,
          ownerName,
          startDate: params.startDate,
          targetDate: params.targetDate,
          measurableOutcome: params.measurableOutcome.trim(),
          checkInCadence: params.checkInCadence,
          nextCheckInDate: nextCheckIn,
          driftScore: 40,
          laneDirection,
          checkIns: [...(tData.checkIns ?? []), initialCheckIn],
        });
      });

      const smsJob: SmsQueueJob = {
        id: `sms_${params.workspaceId}_${params.trackId}`,
        workspaceId: params.workspaceId,
        trackId: params.trackId,
        trackTitle: claimedTrackTitle,
        theme: claimedTrackTheme,
        ownerId: params.participantId,
        ownerName,
        phoneNumber: params.phoneNumber.trim(),
        cadence: params.checkInCadence,
        nextCheckInDate: nextCheckIn,
        status: "scheduled",
        lastMessage: buildSmsCheckInMessage({
          ownerName,
          theme: claimedTrackTheme,
          trackTitle: claimedTrackTitle,
          targetDate: params.targetDate,
        }),
      };
      await setDoc(doc(db, "sms_queue", smsJob.id), stripId(smsJob));
      return;
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes("already at capacity") ||
          err.message.includes("no longer available"))
      ) {
        throw err;
      }
      console.warn("Firestore claimTrackAtomic fallback:", err);
      currentBackendMode = "local";
    }
  }

  const store = readLocalStore();
  const p = store.participants[params.workspaceId]?.[params.participantId];
  const t = store.tracks[params.workspaceId]?.[params.trackId];
  if (!p || !t) throw new Error("Participant or Work Track not found.");
  if (p.activeTrackId !== null) {
    throw new Error(
      `${p.displayName} is already at capacity (1/1 active track).`
    );
  }
  if (t.status !== "Queued") {
    throw new Error("This Work Track is no longer available in the queue.");
  }

  p.activeTrackId = params.trackId;
  if (params.phoneNumber.trim()) p.phoneNumber = params.phoneNumber.trim();

  const initialCheckIn: CheckInEvent = {
    id: generateId("ci"),
    date: params.startDate,
    type: "check-in",
    sentimentScore: 0.4,
    driftScoreAfter: 40,
    note: `Track claimed by ${p.displayName}. Target: ${params.targetDate}. Outcome: ${params.measurableOutcome}`,
  };

  store.tracks[params.workspaceId][params.trackId] = {
    ...t,
    status: "Active",
    ownerId: p.id,
    ownerName: p.displayName,
    startDate: params.startDate,
    targetDate: params.targetDate,
    measurableOutcome: params.measurableOutcome.trim(),
    checkInCadence: params.checkInCadence,
    nextCheckInDate: nextCheckIn,
    driftScore: 40,
    laneDirection,
    checkIns: [...t.checkIns, initialCheckIn],
  };

  const smsId = `sms_${params.workspaceId}_${params.trackId}`;
  store.smsQueue[smsId] = {
    id: smsId,
    workspaceId: params.workspaceId,
    trackId: params.trackId,
    trackTitle: t.title,
    theme: t.theme,
    ownerId: p.id,
    ownerName: p.displayName,
    phoneNumber: p.phoneNumber,
    cadence: params.checkInCadence,
    nextCheckInDate: nextCheckIn,
    status: "scheduled",
    lastMessage: buildSmsCheckInMessage({
      ownerName: p.displayName,
      theme: t.theme,
      trackTitle: t.title,
      targetDate: params.targetDate,
    }),
  };

  writeLocalStore(store, params.workspaceId);
}

export async function logTrackProgressCheckIn(params: {
  workspaceId: string;
  track: TrackDoc;
  allTracks: TrackDoc[];
  date: string;
  replyCode: "1" | "2" | "3" | "4";
  note: string;
  sentimentScore: number;
}): Promise<"check-in" | "ruled-out" | "approval-requested" | "adopted"> {
  const { workspaceId, track, allTracks, date, replyCode, note, sentimentScore } =
    params;

  if (replyCode === "3") {
    await markTrackRuledOut({
      workspaceId,
      track,
      date,
      lessonLearnedNote:
        note.trim() || "Permanently blocked via SMS check-in.",
    });
    return "ruled-out";
  }

  if (replyCode === "4") {
    const approval = getTrackApprovalStatus(track, allTracks);
    if (approval.required) {
      await requestTrackApproval({
        workspaceId,
        track,
        date,
        note:
          note.trim() ||
          "Completed and ready for independent Approval Review.",
      });
      return "approval-requested";
    }
    await completeTrackAutonomous({
      workspaceId,
      track,
      date,
      note:
        note.trim() ||
        "Completed autonomously and Adopted into Process.",
    });
    return "adopted";
  }

  // Positive check-in (1) pulls drift down toward 15; Friction (2) pushes drift away
  const delta =
    replyCode === "1"
      ? -Math.max(8, Math.round(sentimentScore * 16))
      : Math.max(12, Math.round((1 - sentimentScore) * 14));
  const nextDrift = Math.max(12, Math.min(100, track.driftScore + delta));
  const nextDue = nextCadenceDate(date, track.checkInCadence);

  const event: CheckInEvent = {
    id: generateId("ci"),
    date,
    type: "check-in",
    sentimentScore,
    driftScoreAfter: nextDrift,
    note: note.trim() || (replyCode === "1" ? "On track." : "Running into friction."),
  };

  await updateTrackDoc(workspaceId, track.id, {
    driftScore: nextDrift,
    nextCheckInDate: nextDue,
    checkIns: [...track.checkIns, event],
  });

  await upsertSmsJob(workspaceId, {
    id: `sms_${workspaceId}_${track.id}`,
    workspaceId,
    trackId: track.id,
    trackTitle: track.title,
    theme: track.theme,
    ownerId: track.ownerId ?? "",
    ownerName: track.ownerName ?? "",
    phoneNumber: "",
    cadence: track.checkInCadence,
    nextCheckInDate: nextDue,
    status: "replied",
    lastMessage: note.trim() || `Reply ${replyCode}`,
  });
  return "check-in";
}

/**
 * Autonomous completion for self-contained tracks that do not require Approval.
 * Adopts immediately into process and frees owner capacity to 0/1.
 */
export async function completeTrackAutonomous(params: {
  workspaceId: string;
  track: TrackDoc;
  date: string;
  note: string;
}): Promise<void> {
  const { workspaceId, track, date, note } = params;
  const mode = await ensureBackendReady();
  const adoptedEvent: CheckInEvent = {
    id: generateId("ci"),
    date,
    type: "adopted",
    sentimentScore: 1.0,
    driftScoreAfter: 10,
    note:
      note.trim() ||
      `Completed autonomously by ${track.ownerName ?? "owner"} and Adopted into Process.`,
  };

  if (mode === "firestore") {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "workspaces", workspaceId, "tracks", track.id), {
        status: "Adopted",
        driftScore: 10,
        approvalRequest: null,
        checkIns: [...track.checkIns, adoptedEvent],
      });
      if (track.ownerId) {
        batch.update(
          doc(db, "workspaces", workspaceId, "participants", track.ownerId),
          { activeTrackId: null }
        );
      }
      await batch.commit();
      try {
        await deleteDoc(doc(db, "sms_queue", `sms_${workspaceId}_${track.id}`));
      } catch {
        // ignore if job did not exist
      }
      return;
    } catch (err) {
      console.warn("Firestore completeTrackAutonomous fallback:", err);
      currentBackendMode = "local";
    }
  }

  const store = readLocalStore();
  if (store.tracks[workspaceId]?.[track.id]) {
    store.tracks[workspaceId][track.id] = {
      ...track,
      status: "Adopted",
      driftScore: 10,
      approvalRequest: null,
      checkIns: [...track.checkIns, adoptedEvent],
    };
  }
  if (track.ownerId && store.participants[workspaceId]?.[track.ownerId]) {
    store.participants[workspaceId][track.ownerId].activeTrackId = null;
  }
  delete store.smsQueue[`sms_${workspaceId}_${track.id}`];
  writeLocalStore(store, workspaceId);
}

export async function requestTrackApproval(params: {
  workspaceId: string;
  track: TrackDoc;
  date: string;
  note: string;
}): Promise<void> {
  const { workspaceId, track, date, note } = params;
  const event: CheckInEvent = {
    id: generateId("ci"),
    date,
    type: "approval-request",
    sentimentScore: 0.9,
    driftScoreAfter: 16,
    note: note.trim() || "Submitted for independent Approval Review.",
  };

  await updateTrackDoc(workspaceId, track.id, {
    status: "Awaiting Approval",
    driftScore: 16,
    approvalRequest: {
      requestedAt: date,
      note: note.trim() || "Finished and ready for approval.",
    },
    checkIns: [...track.checkIns, event],
  });

  await upsertSmsJob(workspaceId, {
    id: `sms_${workspaceId}_${track.id}`,
    workspaceId,
    trackId: track.id,
    trackTitle: track.title,
    theme: track.theme,
    ownerId: track.ownerId ?? "",
    ownerName: track.ownerName ?? "",
    phoneNumber: "",
    cadence: track.checkInCadence,
    nextCheckInDate: track.nextCheckInDate,
    status: "replied",
    lastMessage: `Approval requested: ${note.trim()}`,
  });
}

export async function reviewTrackApproval(params: {
  workspaceId: string;
  track: TrackDoc;
  reviewer: ParticipantDoc;
  decision: "approve" | "send-back";
  reviewNote: string;
  date: string;
}): Promise<void> {
  const { workspaceId, track, reviewer, decision, reviewNote, date } = params;

  if (track.ownerId === reviewer.id) {
    throw new Error(
      "Self-approval is disabled. An independent peer or Facilitator must approve this track."
    );
  }

  const mode = await ensureBackendReady();

  if (decision === "approve") {
    const adoptedEvent: CheckInEvent = {
      id: generateId("ci"),
      date,
      type: "adopted",
      sentimentScore: 1.0,
      driftScoreAfter: 10,
      note:
        reviewNote.trim() ||
        `Approved and Adopted into Process by ${reviewer.displayName}.`,
    };

    if (mode === "firestore") {
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, "workspaces", workspaceId, "tracks", track.id), {
          status: "Adopted",
          driftScore: 10,
          approvalRequest: {
            requestedAt: track.approvalRequest?.requestedAt ?? date,
            note: track.approvalRequest?.note ?? "",
            reviewedBy: reviewer.displayName,
            reviewNote: reviewNote.trim() || "Approved & Adopted into Process.",
          },
          checkIns: [...track.checkIns, adoptedEvent],
        });
        if (track.ownerId) {
          batch.update(
            doc(db, "workspaces", workspaceId, "participants", track.ownerId),
            { activeTrackId: null }
          );
        }
        await batch.commit();
        try {
          await deleteDoc(doc(db, "sms_queue", `sms_${workspaceId}_${track.id}`));
        } catch {
          // ignore if job did not exist
        }
        return;
      } catch (err) {
        console.warn("Firestore reviewTrackApproval fallback:", err);
        currentBackendMode = "local";
      }
    }

    const store = readLocalStore();
    if (store.tracks[workspaceId]?.[track.id]) {
      store.tracks[workspaceId][track.id] = {
        ...track,
        status: "Adopted",
        driftScore: 10,
        approvalRequest: {
          requestedAt: track.approvalRequest?.requestedAt ?? date,
          note: track.approvalRequest?.note ?? "",
          reviewedBy: reviewer.displayName,
          reviewNote: reviewNote.trim() || "Approved & Adopted into Process.",
        },
        checkIns: [...track.checkIns, adoptedEvent],
      };
    }
    if (track.ownerId && store.participants[workspaceId]?.[track.ownerId]) {
      store.participants[workspaceId][track.ownerId].activeTrackId = null;
    }
    delete store.smsQueue[`sms_${workspaceId}_${track.id}`];
    writeLocalStore(store, workspaceId);
    return;
  }

  // Send back for adjustments — reverts to Active (driftScore = 35), keeps 1/1 capacity
  const feedbackEvent: CheckInEvent = {
    id: generateId("ci"),
    date,
    type: "review-feedback",
    sentimentScore: -0.2,
    driftScoreAfter: 35,
    note: `Sent back by ${reviewer.displayName}: ${reviewNote.trim() || "Needs adjustments before adoption."}`,
  };

  await updateTrackDoc(workspaceId, track.id, {
    status: "Active",
    driftScore: 35,
    nextCheckInDate: nextCadenceDate(date, track.checkInCadence),
    approvalRequest: {
      requestedAt: track.approvalRequest?.requestedAt ?? date,
      note: track.approvalRequest?.note ?? "",
      reviewedBy: reviewer.displayName,
      reviewNote: reviewNote.trim() || "Needs adjustments before adoption.",
    },
    checkIns: [...track.checkIns, feedbackEvent],
  });
}

export async function reopenAdoptedTrack(params: {
  workspaceId: string;
  track: TrackDoc;
  reopenedBy: ParticipantDoc;
  date: string;
}): Promise<void> {
  const { workspaceId, track, reopenedBy, date } = params;
  const event: CheckInEvent = {
    id: generateId("ci"),
    date,
    type: "review-feedback",
    sentimentScore: -0.2,
    driftScoreAfter: 35,
    note: `Reopened by ${reopenedBy.displayName} for follow-up verification.`,
  };
  await updateTrackDoc(workspaceId, track.id, {
    status: "Active",
    driftScore: 35,
    nextCheckInDate: nextCadenceDate(date, track.checkInCadence),
    checkIns: [...track.checkIns, event],
  });
}

export async function markTrackRuledOut(params: {
  workspaceId: string;
  track: TrackDoc;
  date: string;
  lessonLearnedNote: string;
}): Promise<void> {
  const { workspaceId, track, date, lessonLearnedNote } = params;
  const cleanLesson = lessonLearnedNote.trim();
  if (!cleanLesson) {
    throw new Error(
      "A Lesson Learned note is mandatory when marking a track Ruled Out."
    );
  }

  const mode = await ensureBackendReady();
  const ruledOutEvent: CheckInEvent = {
    id: generateId("ci"),
    date,
    type: "ruled-out",
    sentimentScore: -1.0,
    driftScoreAfter: Math.max(track.driftScore, 65),
    note: `Ruled Out: ${cleanLesson}`,
  };

  if (mode === "firestore") {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "workspaces", workspaceId, "tracks", track.id), {
        status: "Ruled Out",
        driftScore: Math.max(track.driftScore, 65),
        lessonLearnedNote: cleanLesson,
        checkIns: [...track.checkIns, ruledOutEvent],
      });
      if (track.ownerId) {
        batch.update(
          doc(db, "workspaces", workspaceId, "participants", track.ownerId),
          { activeTrackId: null }
        );
      }
      await batch.commit();
      try {
        await deleteDoc(doc(db, "sms_queue", `sms_${track.id}`));
      } catch {
        // ignore if job does not exist
      }
      return;
    } catch (err) {
      console.warn("Firestore markTrackRuledOut fallback:", err);
      currentBackendMode = "local";
    }
  }

  const store = readLocalStore();
  if (store.tracks[workspaceId]?.[track.id]) {
    store.tracks[workspaceId][track.id] = {
      ...track,
      status: "Ruled Out",
      driftScore: Math.max(track.driftScore, 65),
      lessonLearnedNote: cleanLesson,
      checkIns: [...track.checkIns, ruledOutEvent],
    };
  }
  if (track.ownerId && store.participants[workspaceId]?.[track.ownerId]) {
    store.participants[workspaceId][track.ownerId].activeTrackId = null;
  }
  delete store.smsQueue[`sms_${track.id}`];
  writeLocalStore(store, workspaceId);
}

async function upsertSmsJob(
  workspaceId: string,
  job: SmsQueueJob
): Promise<void> {
  const mode = await ensureBackendReady();
  if (mode === "firestore") {
    try {
      await setDoc(doc(db, "sms_queue", job.id), stripId(job), { merge: true });
      return;
    } catch (err) {
      console.warn("Firestore upsertSmsJob fallback:", err);
      currentBackendMode = "local";
    }
  }
  const store = readLocalStore();
  const prev = store.smsQueue[job.id];
  store.smsQueue[job.id] = {
    ...prev,
    ...job,
    phoneNumber: job.phoneNumber || prev?.phoneNumber || "",
  };
  writeLocalStore(store, workspaceId);
}

/**
 * "+ Advance Calendar (+3 Days)" engine:
 * Advances simulatedToday, checks overdue active tracks/sms_queue,
 * appends hollow "missed" nodes on exact missed dates, and pushes driftScore +20.
 */
export async function advanceCalendarDays(params: {
  workspace: WorkspaceDoc;
  tracks: TrackDoc[];
  smsQueue: SmsQueueJob[];
  days: number;
}): Promise<{ newToday: string; missedCount: number }> {
  const { workspace, tracks, smsQueue, days } = params;
  const newToday = addDaysISO(workspace.simulatedToday, days);
  let missedCount = 0;

  for (const track of tracks) {
    if (track.status !== "Active") continue;
    if (!track.nextCheckInDate) continue;

    let due = track.nextCheckInDate;
    let drift = track.driftScore;
    const addedEvents: CheckInEvent[] = [];

    while (due <= newToday) {
      drift = Math.min(100, drift + 20);
      addedEvents.push({
        id: generateId("ci_miss"),
        date: due,
        type: "missed",
        sentimentScore: -0.5,
        driftScoreAfter: drift,
        note: `Missed scheduled ${track.checkInCadence} SMS check-in (drift +20).`,
      });
      missedCount += 1;
      due = nextCadenceDate(due, track.checkInCadence);
    }

    if (addedEvents.length > 0) {
      await updateTrackDoc(workspace.id, track.id, {
        driftScore: drift,
        nextCheckInDate: due,
        checkIns: [...track.checkIns, ...addedEvents],
      });

      const existingJob = smsQueue.find((j) => j.trackId === track.id);
      await upsertSmsJob(workspace.id, {
        id: existingJob?.id ?? `sms_${workspace.id}_${track.id}`,
        workspaceId: workspace.id,
        trackId: track.id,
        trackTitle: track.title,
        theme: track.theme,
        ownerId: track.ownerId ?? "",
        ownerName: track.ownerName ?? "",
        phoneNumber: existingJob?.phoneNumber ?? "",
        cadence: track.checkInCadence,
        nextCheckInDate: due,
        status: "missed",
        lastMessage: buildSmsCheckInMessage({
          ownerName: track.ownerName ?? "Team Member",
          theme: track.theme,
          trackTitle: track.title,
          targetDate: track.targetDate,
        }),
      });
    }
  }

  await updateWorkspaceDoc(workspace.id, { simulatedToday: newToday });
  return { newToday, missedCount };
}
