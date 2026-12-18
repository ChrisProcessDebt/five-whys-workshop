export type StreamColor = "sky" | "indigo" | "teal" | "amber" | "emerald";
export type ProcessStatus =
  | "Active"
  | "Draft"
  | "Needs Improvement"
  | "Archived";
export type CadenceFrequency =
  | "on-demand"
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly"
  | "quarterly";
export type MonthlyRule = "first-day" | "last-day" | "specific-day";
export type RecurrenceAnchor = "calendar" | "completion";
export type RecurrenceAnchorSetting = RecurrenceAnchor | "inherit";

export interface ProcessSchedule {
  frequency: CadenceFrequency;
  interval: number; // e.g., every 1 week, every 2 weeks
  dayOfWeek?: number; // 0 = Sun .. 6 = Sat
  monthlyRule?: MonthlyRule;
  dayOfMonth?: number; // 1..31
  recurrenceAnchor?: RecurrenceAnchor; // absent = "calendar"
}
export type RunStatus = "In Progress" | "Awaiting Approval" | "Completed";
export type StreamRunStatus =
  | "Pending"
  | "In Progress"
  | "Awaiting Approval"
  | "Completed";

export interface CompanyMember {
  id?: string;
  email: string;
  displayName: string;
  role: "owner" | "member" | "collaborator" | "placeholder";
  domain: string;
  status?: "active" | "placeholder";
}

export interface CompanyDoc {
  id: string;
  name: string;
  domain: string;
  ownerUid: string;
  createdAt: string;
  memberEmails: string[];
  members: CompanyMember[];
  tools?: string[];
  toolLinks?: Record<string, string>;
}

export interface ImprovementFlag {
  note: string;
  flaggedBy: string;
  flaggedAt: string;
}

export interface ProcessTaskTemplate {
  id: string;
  title: string;
  ownerName: string;
  ownerNames?: string[];
  tool: string;
  tools?: string[];
  dayOffset: number; // relative to Launch Day (T0), e.g., -5, 0, +1, +7
  requiresApproval: boolean;
  approverName?: string | null;
  instructions?: string;
  linkUrl?: string;
  checklist?: string[];
  improvementFlag?: ImprovementFlag | null;
  addedAt?: string; // Local YYYY-MM-DD; runs with launchDate < addedAt hide this task
  sourceWorkshopId?: string;
  recurrenceAnchor?: RecurrenceAnchorSetting; // inherit | calendar | completion
}

export interface OneTimeTask {
  id: string;
  title: string;
  ownerName: string;
  ownerNames?: string[];
  tool?: string;
  tools?: string[];
  streamTag?: string;
  completed: boolean;
  completedBy?: string;
  completedAt?: string; // Local YYYY-MM-DD
  createdAt: string;
  sourceWorkshopId?: string;
}

export interface OneTimeStreamTask {
  id: string;
  title: string;
  ownerName: string;
  ownerNames?: string[];
  tool?: string;
  tools?: string[];
  completed: boolean;
  completedBy?: string;
  completedAt?: string; // Local YYYY-MM-DD
}

export interface OneTimeStream {
  id: string;
  name: string;
  color: StreamColor;
  ownerName: string;
  ownerNames?: string[];
  tool?: string;
  tools?: string[];
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
  status: "In Progress" | "Completed";
  completedAt?: string; // Local YYYY-MM-DD
  createdAt: string;
  sourceWorkshopId?: string;
  tasks: OneTimeStreamTask[];
}

export interface ProcessStreamTemplate {
  id: string;
  name: string;
  color: StreamColor;
  ownerName: string;
  ownerNames?: string[];
  tool: string;
  tools?: string[];
  dayOffset: number; // target completion day relative to Launch Day (T0)
  dependsOnStreamId: string | null;
  requiresApproval: boolean;
  approverName?: string | null;
  improvementFlag?: ImprovementFlag | null;
  recurrenceAnchor?: RecurrenceAnchorSetting; // inherit | calendar | completion
  tasks: ProcessTaskTemplate[];
}

export interface ProcessDoc {
  id: string;
  name: string;
  description: string;
  ownerName: string;
  cadence: string;
  schedule?: ProcessSchedule;
  status: ProcessStatus;
  createdAt: string;
  updatedAt: string;
  streams: ProcessStreamTemplate[];
  oneTimeTasks?: OneTimeTask[];
  oneTimeStreams?: OneTimeStream[];
  linkedWorkshopId: string | null;
  linkedWorkshopIds?: string[];
}

export interface TaskRunState {
  completed: boolean;
  completedBy?: string;
  completedAt?: string;
  note?: string;
  checklistDone?: Record<string, boolean>;
  dueDate?: string; // resolved local YYYY-MM-DD for this instance
  nextDueDate?: string; // written on completion
  anchor?: RecurrenceAnchor;
}

export interface StreamRunState {
  status: StreamRunStatus;
  approvedBy?: string;
  completedAt?: string;
  note?: string;
  tasks: Record<string, TaskRunState>;
  dueDate?: string;
  nextDueDate?: string;
  anchor?: RecurrenceAnchor;
}

export interface ProcessRunDoc {
  id: string;
  processId: string;
  processName: string;
  title: string;
  launchDate: string; // YYYY-MM-DD (T0)
  status: RunStatus;
  completedAt?: string;
  recurrenceAnchor?: RecurrenceAnchor; // snapshot at launch
  spawnedNextRunId?: string; // idempotency marker
  createdAt: string;
  updatedAt: string;
  streamStates: Record<string, StreamRunState>;
}
