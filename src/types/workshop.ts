import type { Timestamp } from "firebase/firestore";

export type WorkshopStatus = "draft" | "completed";

export interface UserProfile {
  uid: string;
  email?: string;
  phoneNumber?: string;
  displayName?: string;
  photoURL?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkshopInput {
  title: string;
  problemStatement: string;
  whys: string[];
  rootCause: string;
  actionItem: string;
  status: WorkshopStatus;
}

export interface Workshop extends WorkshopInput {
  id: string;
  uid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
