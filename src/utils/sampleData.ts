import type {
  ParticipantDoc,
  SmsQueueJob,
  TrackDoc,
  WorkspaceDoc,
} from "../types/v5";
import { addDaysISO, buildSmsCheckInMessage, generateId } from "./dates";

export interface SampleDataset {
  workspace: WorkspaceDoc;
  participants: ParticipantDoc[];
  tracks: TrackDoc[];
  smsQueue: SmsQueueJob[];
}

export function createSampleWorkshopData(): SampleDataset {
  const workspaceId = generateId("ws_demo");
  const startDate = "2026-05-01";
  const simulatedToday = addDaysISO(startDate, 14); // 2 weeks into a 3-week calendar
  const targetDate = addDaysISO(startDate, 24);

  const pAlice: ParticipantDoc = {
    id: "p_alice",
    displayName: "Alice",
    phoneNumber: "+15552340101",
    pin: "1111",
    role: "facilitator",
    activeTrackId: "trk_approval",
  };
  const pBob: ParticipantDoc = {
    id: "p_bob",
    displayName: "Bob",
    phoneNumber: "+15552340102",
    pin: "2222",
    role: "member",
    activeTrackId: "trk_drifting",
  };
  const pCharlie: ParticipantDoc = {
    id: "p_charlie",
    displayName: "Charlie",
    phoneNumber: "+15552340103",
    pin: "3333",
    role: "member",
    activeTrackId: null,
  };
  const pDana: ParticipantDoc = {
    id: "p_dana",
    displayName: "Dana",
    phoneNumber: "+15552340104",
    pin: "4444",
    role: "member",
    activeTrackId: null,
  };

  const workspace: WorkspaceDoc = {
    id: workspaceId,
    roomCode: "DEMO5W",
    createdAt: `${startDate}T09:00:00.000Z`,
    simulatedToday,
    stage: 4,
    anonymousMode: false,
    rawProblems: [
      {
        authorId: "p_alice",
        text: "Custom orders keep missing our 48-hour shipping promise and customers are calling support.",
      },
      {
        authorId: "p_bob",
        text: "Warehouse staff don't see spec changes made by sales until the order is already packed.",
      },
      {
        authorId: "p_charlie",
        text: "Too many rush exceptions interrupt the daily batch schedule.",
      },
      {
        authorId: "p_dana",
        text: "Vendor restock lead times aren't visible when quoting delivery dates.",
      },
    ],
    clusteredProblems: [
      {
        id: "prob_1",
        title: "48-Hour Fulfillment Promises Missed on Custom Orders",
        summary:
          "Sales-to-warehouse handoff gaps and untracked rush changes cause frequent rework and missed delivery windows.",
        sourceCount: 3,
        votes: ["p_alice", "p_bob", "p_charlie"],
      },
      {
        id: "prob_2",
        title: "Unpredictable Vendor Restock Visibility",
        summary:
          "Inventory availability is not reflected during customer quoting, leading to unexpected backorders.",
        sourceCount: 1,
        votes: ["p_dana"],
      },
    ],
    coreProblem: {
      title: "48-Hour Fulfillment Promises Missed on Custom Orders",
      summary:
        "28% of custom orders miss our 48-hour turnaround SLA due to late spec edits, informal rush requests, and disconnected handoff checklists.",
      status: "Open",
      startDate,
      targetDate,
    },
    whyChain: [
      {
        depth: 1,
        question:
          "Why are 28% of custom orders missing the 48-hour fulfillment window?",
        responses: [
          {
            authorId: "p_bob",
            text: "Orders get paused mid-pack because details don't match customer emails.",
          },
          {
            authorId: "p_alice",
            text: "Fulfillment has to stop and chase sales for confirmation.",
          },
        ],
        themeSummary:
          "Orders enter fulfillment with incomplete or conflicting specifications.",
      },
      {
        depth: 2,
        question:
          "Why do orders enter fulfillment with conflicting or incomplete specifications?",
        responses: [
          {
            authorId: "p_charlie",
            text: "Spec changes happen over email or text after the order ticket is already created.",
          },
          {
            authorId: "p_dana",
            text: "There is no single lock-in cutoff before picking starts.",
          },
        ],
        themeSummary:
          "Post-submission edits bypass the intake system without a formal freeze window.",
      },
      {
        depth: 3,
        question:
          "Why is there no intake freeze window or single source of truth before picking starts?",
        responses: [
          {
            authorId: "p_alice",
            text: "Our intake form allows free-text notes instead of required spec fields, and we never set a change cutoff SLA.",
          },
        ],
        themeSummary:
          "Missing structured intake guardrails and no shared cutoff boundary between Sales and Operations.",
      },
    ],
    primaryThemeVotes: {
      p_alice: "Simplify",
      p_bob: "Scale",
      p_charlie: "Boundary",
      p_dana: "Simplify",
    },
    currentWhyQuestion: "",
    currentWhyResponses: [],
    candidateWhyQuestions: [],
    rawSolutions: [],
    stage3SubStep: "ranking",
    timerEndsAt: null,
  };

  // 1. Adopted (Green) — Charlie completed and it merged cleanly into center trunk
  const trackAdopted: TrackDoc = {
    id: "trk_adopted",
    theme: "Simplify",
    title: "Single-Page Required Order Intake Checklist",
    expectedImpact:
      "Eliminates missing specs before orders ever hit the warehouse queue.",
    rankings: { p_alice: 1, p_bob: 1, p_charlie: 2, p_dana: 1 },
    bordaScore: 23,
    firstPlaceVotes: 3,
    status: "Adopted",
    ownerId: "p_charlie",
    ownerName: "Charlie",
    startDate: addDaysISO(startDate, 1),
    targetDate: addDaysISO(startDate, 10),
    measurableOutcome: "Zero orders dispatched to packing with blank spec fields",
    checkInCadence: "Every 3 Days",
    nextCheckInDate: addDaysISO(startDate, 10),
    driftScore: 10,
    laneDirection: 1,
    requiresApproval: false,
    dependsOnTrackId: null,
    approvalRequest: null,
    lessonLearnedNote: null,
    checkIns: [
      {
        id: "ci_a1",
        date: addDaysISO(startDate, 1),
        type: "check-in",
        sentimentScore: 0.4,
        driftScoreAfter: 40,
        note: "Track claimed by Charlie. Drafting required fields with sales & packing.",
      },
      {
        id: "ci_a2",
        date: addDaysISO(startDate, 4),
        type: "check-in",
        sentimentScore: 0.7,
        driftScoreAfter: 28,
        note: "Cut 9 redundant fields down to 5 mandatory checkboxes. Team loves it.",
      },
      {
        id: "ci_a3",
        date: addDaysISO(startDate, 7),
        type: "check-in",
        sentimentScore: 0.9,
        driftScoreAfter: 18,
        note: "Pilot ran on 40 orders with zero spec callbacks.",
      },
      {
        id: "ci_a4",
        date: addDaysISO(startDate, 9),
        type: "adopted",
        sentimentScore: 1.0,
        driftScoreAfter: 10,
        note: "Completed autonomously by Charlie and Adopted into Process (no approval gate needed).",
      },
    ],
  };

  // 2. Drifting (Pulsing Amber) — Bob has missed check-ins and high drift >= 75
  const trackDrifting: TrackDoc = {
    id: "trk_drifting",
    theme: "Scale",
    title: "Automated Inventory & Lead-Time Sync Sheet",
    expectedImpact:
      "Gives sales real-time visibility into stock levels before quoting 48-hour delivery.",
    rankings: { p_alice: 2, p_bob: 2, p_charlie: 1, p_dana: 3 },
    bordaScore: 20,
    firstPlaceVotes: 1,
    status: "Active",
    ownerId: "p_bob",
    ownerName: "Bob",
    startDate: addDaysISO(startDate, 2),
    targetDate: addDaysISO(startDate, 13), // Past targetDate!
    measurableOutcome: "Inventory sheet auto-refreshes every 2 hours for quoting",
    checkInCadence: "Every 3 Days",
    nextCheckInDate: addDaysISO(startDate, 11), // Overdue vs day 14
    driftScore: 84,
    laneDirection: -1,
    requiresApproval: false,
    dependsOnTrackId: null,
    approvalRequest: null,
    lessonLearnedNote: null,
    checkIns: [
      {
        id: "ci_b1",
        date: addDaysISO(startDate, 2),
        type: "check-in",
        sentimentScore: 0.3,
        driftScoreAfter: 40,
        note: "Track claimed by Bob. Mapping supplier SKU export columns.",
      },
      {
        id: "ci_b2",
        date: addDaysISO(startDate, 5),
        type: "check-in",
        sentimentScore: -0.4,
        driftScoreAfter: 54,
        note: "Running into friction — vendor CSV format changes weekly.",
      },
      {
        id: "ci_b3",
        date: addDaysISO(startDate, 8),
        type: "missed",
        sentimentScore: -0.5,
        driftScoreAfter: 74,
        note: "Missed scheduled SMS check-in.",
      },
      {
        id: "ci_b4",
        date: addDaysISO(startDate, 11),
        type: "missed",
        sentimentScore: -0.6,
        driftScoreAfter: 84,
        note: "Missed scheduled SMS check-in (drifting off track).",
      },
    ],
  };

  // 3. Ruled Out (Crimson Red) — Dana hit a permanent blocker with documented lesson learned
  const trackRuledOut: TrackDoc = {
    id: "trk_ruledout",
    theme: "Boundary",
    title: "Automated ERP Lockout After 2 PM",
    expectedImpact:
      "Hard-blocks same-day order edits in legacy ERP software.",
    rankings: { p_alice: 4, p_bob: 3, p_charlie: 3, p_dana: 2 },
    bordaScore: 16,
    firstPlaceVotes: 0,
    status: "Ruled Out",
    ownerId: "p_dana",
    ownerName: "Dana",
    startDate: addDaysISO(startDate, 3),
    targetDate: addDaysISO(startDate, 15),
    measurableOutcome: "System automatically rejects post-2PM edits",
    checkInCadence: "Every 3 Days",
    nextCheckInDate: addDaysISO(startDate, 9),
    driftScore: 68,
    laneDirection: -1,
    requiresApproval: true,
    dependsOnTrackId: null,
    approvalRequest: null,
    lessonLearnedNote:
      "Legacy ERP vendor charges $18k for custom lock hooks and takes 6 months. We should use a human-enforced 2 PM cutoff rule instead of software lockouts.",
    checkIns: [
      {
        id: "ci_d1",
        date: addDaysISO(startDate, 3),
        type: "check-in",
        sentimentScore: 0.2,
        driftScoreAfter: 40,
        note: "Track claimed by Dana. Contacted ERP account rep.",
      },
      {
        id: "ci_d2",
        date: addDaysISO(startDate, 6),
        type: "check-in",
        sentimentScore: -0.6,
        driftScoreAfter: 58,
        note: "ERP permissions don't support time-of-day edit locks natively.",
      },
      {
        id: "ci_d3",
        date: addDaysISO(startDate, 9),
        type: "ruled-out",
        sentimentScore: -1.0,
        driftScoreAfter: 68,
        note: "Ruled out: $18k vendor quote & 6-month delay. Documented lesson learned.",
      },
    ],
  };

  // 4. Awaiting Approval (Dashed Purple/Gold) — Alice finished & waiting for independent approver
  // Requires approval both by policy (customer SLA) AND because Queued Track #1 depends on it.
  const trackApproval: TrackDoc = {
    id: "trk_approval",
    theme: "Boundary",
    title: "2 PM Spec-Freeze SLA & Next-Day Rush Rule",
    expectedImpact:
      "Protects warehouse afternoon batching by moving late changes to the next morning run.",
    rankings: { p_alice: 3, p_bob: 4, p_charlie: 4, p_dana: 4 },
    bordaScore: 13,
    firstPlaceVotes: 0,
    status: "Awaiting Approval",
    ownerId: "p_alice",
    ownerName: "Alice",
    startDate: addDaysISO(startDate, 5),
    targetDate: addDaysISO(startDate, 17),
    measurableOutcome:
      "100% of post-2 PM edits automatically shift to next-day batch with customer notice",
    checkInCadence: "Every 3 Days",
    nextCheckInDate: addDaysISO(startDate, 17),
    driftScore: 16,
    laneDirection: 1,
    requiresApproval: true,
    dependsOnTrackId: null,
    approvalRequest: {
      requestedAt: simulatedToday,
      note: "Posted the 2 PM cutoff policy on the fulfillment board and updated sales quote email templates. Ready for independent approval.",
    },
    lessonLearnedNote: null,
    checkIns: [
      {
        id: "ci_s1",
        date: addDaysISO(startDate, 5),
        type: "check-in",
        sentimentScore: 0.4,
        driftScoreAfter: 40,
        note: "Track claimed by Alice. Aligning sales & shipping leads on 2 PM cutoff.",
      },
      {
        id: "ci_s2",
        date: addDaysISO(startDate, 8),
        type: "check-in",
        sentimentScore: 0.65,
        driftScoreAfter: 30,
        note: "Drafted 1-paragraph customer email template for late edits.",
      },
      {
        id: "ci_s3",
        date: addDaysISO(startDate, 11),
        type: "check-in",
        sentimentScore: 0.85,
        driftScoreAfter: 22,
        note: "Ran 3 days with zero afternoon packing interruptions.",
      },
      {
        id: "ci_s4",
        date: simulatedToday,
        type: "approval-request",
        sentimentScore: 0.9,
        driftScoreAfter: 16,
        note: "Submitted for Approval Review (Alice stays at 1/1 capacity until approved).",
      },
    ],
  };

  // 5 & 6. Two Queued Tracks ranked by Borda Score
  // Track #1 depends on Alice's 2 PM Spec-Freeze SLA being adopted first!
  const trackQueued1: TrackDoc = {
    id: "trk_queued_1",
    theme: "Scale",
    title: "Pre-Built Customer Spec Confirmation Template",
    expectedImpact:
      "Auto-sends a 1-click visual summary to customers before production starts.",
    rankings: { p_alice: 5, p_bob: 5, p_charlie: 5, p_dana: 5 },
    bordaScore: 8,
    firstPlaceVotes: 0,
    status: "Queued",
    ownerId: null,
    ownerName: null,
    startDate: "",
    targetDate: addDaysISO(simulatedToday, 7),
    measurableOutcome: "85% of custom orders confirmed within 4 hours of quote",
    checkInCadence: "Every 3 Days",
    nextCheckInDate: "",
    driftScore: 40,
    laneDirection: 1,
    requiresApproval: false,
    dependsOnTrackId: "trk_approval",
    approvalRequest: null,
    lessonLearnedNote: null,
    checkIns: [],
  };

  const trackQueued2: TrackDoc = {
    id: "trk_queued_2",
    theme: "Simplify",
    title: "Color-Coded Priority Bins at Packing Stations",
    expectedImpact:
      "Visual cue separates 48-hour custom orders from standard stock shipments.",
    rankings: { p_alice: 6, p_bob: 6, p_charlie: 6, p_dana: 6 },
    bordaScore: 4,
    firstPlaceVotes: 0,
    status: "Queued",
    ownerId: null,
    ownerName: null,
    startDate: "",
    targetDate: addDaysISO(simulatedToday, 10),
    measurableOutcome: "Packing station sort time reduced by 30%",
    checkInCadence: "Weekly",
    nextCheckInDate: "",
    driftScore: 40,
    laneDirection: -1,
    requiresApproval: false,
    dependsOnTrackId: null,
    approvalRequest: null,
    lessonLearnedNote: null,
    checkIns: [],
  };

  const smsQueue: SmsQueueJob[] = [
    {
      id: `sms_${workspaceId}_${trackDrifting.id}`,
      workspaceId,
      trackId: trackDrifting.id,
      trackTitle: trackDrifting.title,
      theme: trackDrifting.theme,
      ownerId: pBob.id,
      ownerName: pBob.displayName,
      phoneNumber: pBob.phoneNumber,
      cadence: trackDrifting.checkInCadence,
      nextCheckInDate: trackDrifting.nextCheckInDate,
      status: "missed",
      lastMessage: buildSmsCheckInMessage({
        ownerName: pBob.displayName,
        theme: trackDrifting.theme,
        trackTitle: trackDrifting.title,
        targetDate: trackDrifting.targetDate,
        approvalRequired: false,
      }),
    },
    {
      id: `sms_${workspaceId}_${trackApproval.id}`,
      workspaceId,
      trackId: trackApproval.id,
      trackTitle: trackApproval.title,
      theme: trackApproval.theme,
      ownerId: pAlice.id,
      ownerName: pAlice.displayName,
      phoneNumber: pAlice.phoneNumber,
      cadence: trackApproval.checkInCadence,
      nextCheckInDate: trackApproval.nextCheckInDate,
      status: "replied",
      lastMessage: buildSmsCheckInMessage({
        ownerName: pAlice.displayName,
        theme: trackApproval.theme,
        trackTitle: trackApproval.title,
        targetDate: trackApproval.targetDate,
        approvalRequired: true,
      }),
    },
  ];

  return {
    workspace,
    participants: [pAlice, pBob, pCharlie, pDana],
    tracks: [
      trackAdopted,
      trackDrifting,
      trackRuledOut,
      trackApproval,
      trackQueued1,
      trackQueued2,
    ],
    smsQueue,
  };
}
