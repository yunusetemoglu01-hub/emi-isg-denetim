import { openDB } from "idb";
import type { Inspection } from "./types";

const DB_NAME = "emi-isg-local";
const STORE = "inspections";

const dbPromise = openDB(DB_NAME, 1, {
  upgrade(db) {
    if (!db.objectStoreNames.contains(STORE)) {
      const store = db.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("createdAt", "createdAt");
      store.createIndex("syncStatus", "syncStatus");
    }
  }
});

export async function saveInspectionLocal(record: Inspection) {
  const db = await dbPromise;
  await db.put(STORE, record);
}

export async function getInspectionsLocal(): Promise<Inspection[]> {
  const db = await dbPromise;
  return db.getAll(STORE);
}

export async function deleteInspectionLocal(id: string) {
  const db = await dbPromise;
  await db.delete(STORE, id);
}
