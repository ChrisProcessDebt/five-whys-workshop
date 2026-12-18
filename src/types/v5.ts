export type StageNumber = 1 | 2 | 3 | 4 | 5;
export type PrimaryTheme = "Simplify" | "Scale" | "Boundary";
export type TrackTheme = PrimaryTheme | "Pivot";
export type CoreProblemStatus = "Open" | "Monitoring" | "Resolved";
export type ParticipantRole = "facilitator" | "member";
export type TrackStatus =
  | "Queued"
  | "Active"
  | "Awaiting Approval"
  | "Adopted"
  | "Ruled Out";
export type CheckInCadence = "Daily" | "Every 3 Days" | "Weekly";
export type CheckInType =
  | "check-in"
  | "missed"
  | "approval-request"
  | "review-feedback"
  | "adopted"
  | "ruled-out";
export type SmsJobStatus = "scheduled" | "sent" | "replied" | "missed";
export type WorkshopMode = "solo" | "team";

export type WorkshopOrigin =
  | { type: "new-problem" }
  | {
      type: "process";
      processId: string;
      processName?: string;
      streamId?: string;
      streamName?: string;
    };

export interface HandoffResultLink {
  actionTitle: string;
  processId: string;
  processName: string;
  destination: "one-time-stream" | "one-time-task" | "recurring-task";
  streamName?: string;
}

export interface RawSubmission {
  authorId: string;
  text: string;
}

export interface ClusteredProblem {
  id: string;
  title: string;
  summary: string;
  sourceCount: number;
  votes: string[];
}

export interface CoreProblem {
  title: string;
  summary: string;
  status: CoreProblemStatus;
  startDate: string;
  targetDate: string;
}

export interface WhyChainEntry {
  depth: number;
  question: string;
  responses: RawSubmission[];
  themeSummary: string;
}

export interface CandidateWhyQuestion {
  id: string;
  question: string;
  votes: string[];
}

export interface WorkspaceDoc {
  id: string;
  roomCode: string;
  createdAt: string;
  simulatedToday: string;
  stage: StageNumber;
  anonymousMode: boolean;
  rawProblems: RawSubmission[];
  clusteredProblems: ClusteredProblem[];
  coreProblem: CoreProblem;
  whyChain: WhyChainEntry[];
  primaryThemeVotes: Record<string, PrimaryTheme>;
  // Live workshop stage state
  currentWhyQuestion?: string;
  currentWhyResponses?: RawSubmission[];
  candidateWhyQuestions?: CandidateWhyQuestion[];
  rawSolutions?: RawSubmission[];
  stage3SubStep?: "brainstorm" | "ranking";
  timerEndsAt?: string | null;
  // Company-scoped 5-Whys analysis metadata
  companyId?: string;
  origin?: WorkshopOrigin;
  mode?: WorkshopMode;
  handedOffAt?: string;
  handoffResults?: HandoffResultLink[];
}

export interface ParticipantDoc {
  id: string;
  displayName: string;
  phoneNumber: string;
  pin: string;
  role: ParticipantRole;
  activeTrackId: string | null;
}

export interface ApprovalRequest {
  requestedAt: string;
  note: string;
  reviewedBy?: string;
  reviewNote?: string;
}

export interface CheckInEvent {
  id: string;
  date: string;
  type: CheckInType;
  sentimentScore: number;
  driftScoreAfter: number;
  note: string;
}

export interface TrackDoc {
  id: string;
  theme: TrackTheme;
  title: string;
  expectedImpact: string;
  rankings: Record<string, number>;
  bordaScore: number;
  firstPlaceVotes: number;
  status: TrackStatus;
  ownerId: string | null;
  ownerName: string | null;
  startDate: string;
  targetDate: string;
  measurableOutcome: string;
  checkInCadence: CheckInCadence;
  nextCheckInDate: string;
  driftScore: number;
  laneDirection: 1 | -1;
  requiresApproval: boolean;
  dependsOnTrackId: string | null;
  approvalRequest: ApprovalRequest | null;
  lessonLearnedNote: string | null;
  checkIns: CheckInEvent[];
}

export interface SmsQueueJob {
  id: string;
  workspaceId: string;
  trackId: string;
  trackTitle: string;
  theme: TrackTheme;
  ownerId: string;
  ownerName: string;
  phoneNumber: string;
  cadence: CheckInCadence;
  nextCheckInDate: string;
  status: SmsJobStatus;
  lastMessage: string;
}

export interface WorkspaceSnapshot {
  workspace: WorkspaceDoc | null;
  participants: ParticipantDoc[];
  tracks: TrackDoc[];
  smsQueue: SmsQueueJob[];
  backendMode: "firestore" | "local";
}

/**
 * Single source of truth for selective Approval:
 * A track requires independent Approval if it is explicitly flagged
 * OR if another track depends on it as a prerequisite.
 */
export function getTrackApprovalStatus(
  track: TrackDoc,
  allTracks: TrackDoc[]
): {
  required: boolean;
  reasons: string[];
  dependentTracks: TrackDoc[];
} {
  const dependentTracks = allTracks.filter(
    (t) => t.id !== track.id && t.dependsOnTrackId === track.id
  );
  const reasons: string[] = [];
  if (track.requiresApproval) {
    reasons.push("Flagged as Requires Approval");
  }
  if (dependentTracks.length > 0) {
    reasons.push(
      `${dependentTracks.length} dependent track${
        dependentTracks.length === 1 ? "" : "s"
      }`
    );
  }
  return {
    required: reasons.length > 0,
    reasons,
    dependentTracks,
  };
}

/**
 * Returns the prerequisite TrackDoc if this track depends on a track
 * that has not yet been Adopted into Process.
 */
export function getBlockingPrerequisite(
  track: TrackDoc,
  allTracks: TrackDoc[]
): TrackDoc | null {
  if (!track.dependsOnTrackId) return null;
  const prereq = allTracks.find((t) => t.id === track.dependsOnTrackId);
  if (!prereq || prereq.status === "Adopted") return null;
  return prereq;
}

/**
 * Prevents circular dependencies when assigning dependsOnTrackId.
 */
export function wouldCreateCycle(
  trackId: string,
  candidatePrereqId: string,
  allTracks: TrackDoc[]
): boolean {
  let cursor: string | null = candidatePrereqId;
  const visited = new Set<string>([trackId]);
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const next = allTracks.find((t) => t.id === cursor);
    cursor = next?.dependsOnTrackId ?? null;
  }
  return false;
}
