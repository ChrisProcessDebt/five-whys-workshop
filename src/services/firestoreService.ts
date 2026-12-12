import type { User } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from "firebase/firestore";
import { descending, execute, field } from "firebase/firestore/pipelines";
import { db } from "../lib/firebase";
import type { Workshop, WorkshopInput } from "../types/workshop";

const USERS_COLLECTION = "users";
const WORKSHOPS_COLLECTION = "workshops";

function buildUserFields(user: User): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    uid: user.uid,
    updatedAt: serverTimestamp(),
  };

  if (user.email) {
    fields.email = user.email;
  }
  if (user.phoneNumber) {
    fields.phoneNumber = user.phoneNumber;
  }
  if (user.displayName && user.displayName.trim().length > 0) {
    fields.displayName = user.displayName.trim().slice(0, 100);
  }
  if (
    user.photoURL &&
    (user.photoURL.startsWith("https://") || user.photoURL.startsWith("http://"))
  ) {
    fields.photoURL = user.photoURL.slice(0, 500);
  }

  return fields;
}

export async function upsertUserProfile(user: User): Promise<void> {
  const userRef = doc(db, USERS_COLLECTION, user.uid);
  const existing = await getDoc(userRef);
  const baseFields = buildUserFields(user);

  if (!existing.exists()) {
    await setDoc(userRef, {
      ...baseFields,
      createdAt: serverTimestamp(),
    });
    return;
  }

  await updateDoc(userRef, baseFields);
}

export async function listUserWorkshops(uid: string): Promise<Workshop[]> {
  const pipeline = db
    .pipeline()
    .collection(WORKSHOPS_COLLECTION)
    .where(field("uid").equal(uid))
    .sort(descending("updatedAt"));

  const snapshot = await execute(pipeline);

  return snapshot.results
    .filter((result) => result.id !== undefined)
    .map((result) => {
      const data = result.data() as Record<string, unknown>;
      return {
        id: result.id as string,
        uid: String(data.uid ?? uid),
        title: String(data.title ?? ""),
        problemStatement: String(data.problemStatement ?? ""),
        whys: Array.isArray(data.whys)
          ? data.whys.map((item) => String(item))
          : [""],
        rootCause: typeof data.rootCause === "string" ? data.rootCause : "",
        actionItem: typeof data.actionItem === "string" ? data.actionItem : "",
        status: data.status === "completed" ? "completed" : "draft",
        createdAt: data.createdAt as Timestamp | undefined,
        updatedAt: data.updatedAt as Timestamp | undefined,
      };
    });
}

function normalizeWhys(whys: string[]): string[] {
  const cleaned = whys.slice(0, 5).map((item) => item.trim().slice(0, 500));
  return cleaned.length > 0 ? cleaned : [""];
}

export async function createWorkshop(
  uid: string,
  input: WorkshopInput
): Promise<string> {
  const docRef = await addDoc(collection(db, WORKSHOPS_COLLECTION), {
    uid,
    title: input.title.trim().slice(0, 120),
    problemStatement: input.problemStatement.trim().slice(0, 500),
    whys: normalizeWhys(input.whys),
    rootCause: input.rootCause.trim().slice(0, 500),
    actionItem: input.actionItem.trim().slice(0, 500),
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateWorkshop(
  workshopId: string,
  input: WorkshopInput
): Promise<void> {
  await updateDoc(doc(db, WORKSHOPS_COLLECTION, workshopId), {
    title: input.title.trim().slice(0, 120),
    problemStatement: input.problemStatement.trim().slice(0, 500),
    whys: normalizeWhys(input.whys),
    rootCause: input.rootCause.trim().slice(0, 500),
    actionItem: input.actionItem.trim().slice(0, 500),
    status: input.status,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteWorkshop(workshopId: string): Promise<void> {
  await deleteDoc(doc(db, WORKSHOPS_COLLECTION, workshopId));
}
