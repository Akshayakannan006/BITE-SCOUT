import { initializeApp } from "firebase/app";
import { getAnalytics, isSupported } from "firebase/analytics";
import { getAuth, GoogleAuthProvider, setPersistence, browserLocalPersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Public web config for the "hangout-spot-finder" Firebase project.
const firebaseConfig = {
  apiKey: "AIzaSyD49A8ayGAFkbIsout23xvBrlNUG21ZLtU",
  authDomain: "hangout-spot-finder.firebaseapp.com",
  projectId: "hangout-spot-finder",
  storageBucket: "hangout-spot-finder.firebasestorage.app",
  messagingSenderId: "153270012139",
  appId: "1:153270012139:web:b4202d1fa7824b5efbd6ae",
  measurementId: "G-VL33QH575E",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// Keep the Google session across refreshes so history stays available.
void setPersistence(auth, browserLocalPersistence).catch(() => {
  /* persistence falls back to in-memory; login still works */
});

// Analytics is optional: it fails on some browsers/privacy modes.
void isSupported()
  .then((supported) => {
    if (supported) getAnalytics(app);
  })
  .catch(() => {
    /* analytics unavailable */
  });
