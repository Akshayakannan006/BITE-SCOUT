import { useCallback, useEffect, useState } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db, googleProvider } from "../firebase";

export type AuthStatus = "loading" | "signed-out" | "signed-in";

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setStatus(nextUser ? "signed-in" : "signed-out");
    });
    return unsubscribe;
  }, []);

  // Admin access is one document per UID in the owner-only "admins" collection.
  useEffect(() => {
    if (!user) {
      setIsAdmin(false);
      return;
    }
    let active = true;
    getDoc(doc(db, "admins", user.uid))
      .then((snap) => {
        if (active) setIsAdmin(snap.exists());
      })
      .catch(() => {
        if (active) setIsAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        return;
      }
      if (code === "auth/unauthorized-domain") {
        setError(
          "This domain isn't authorised in Firebase. Add it under Authentication → Settings → Authorized domains.",
        );
      } else if (code === "auth/operation-not-allowed") {
        setError("Google sign-in isn't enabled yet. Turn it on in Firebase → Authentication → Sign-in method.");
      } else {
        setError("Couldn't sign in with Google. Please try again.");
      }
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  return { user, status, isAdmin, error, signInWithGoogle, signOutUser, clearError: () => setError(null) };
}
