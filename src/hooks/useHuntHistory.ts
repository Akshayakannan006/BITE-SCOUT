import { useCallback, useEffect, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "../firebase";
import type { HuntFilters, HuntRecord } from "../types";

/**
 * Saved hunts live at users/{uid}/hunts/{id}. Firestore rules in
 * firestore.rules restrict reads/writes to the signed-in owner.
 */
export function useHuntHistory(uid: string | null) {
  const [records, setRecords] = useState<HuntRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setRecords([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const huntsRef = collection(db, "users", uid, "hunts");
    const q = query(huntsRef, orderBy("createdAt", "desc"), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setRecords(
          snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HuntRecord, "id">) })),
        );
        setLoading(false);
      },
      (err) => {
        setError(
          err.code === "permission-denied"
            ? "Firestore rules are blocking history. Publish the rules from firestore.rules."
            : "Couldn't load your saved hunts.",
        );
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [uid]);

  const saveHunt = useCallback(
    async (filters: HuntFilters, locationLabel: string, resultCount: number, topPlace: string | null) => {
      if (!uid) return;
      try {
        await addDoc(collection(db, "users", uid, "hunts"), {
          createdAt: Date.now(),
          filters,
          locationLabel,
          resultCount,
          topPlace,
        });
      } catch {
        setError("Couldn't save this hunt to your history.");
      }
    },
    [uid],
  );

  const removeHunt = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, "users", uid, "hunts", id));
      } catch {
        setError("Couldn't delete that hunt.");
      }
    },
    [uid],
  );

  return { records, loading, error, saveHunt, removeHunt };
}
