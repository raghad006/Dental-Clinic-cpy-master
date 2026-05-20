import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyCdtYyhuuT0NbaiyjzeEwxJQzmC6yR50Zg",
  authDomain: "pharmacy-system-e185c.firebaseapp.com",
  projectId: "pharmacy-system-e185c",
  storageBucket: "pharmacy-system-e185c.firebasestorage.app",
  messagingSenderId: "453559889899",
  appId: "1:453559889899:web:615017563cabf9954e33ae",
  measurementId: "G-XKCLZNSY53"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Analytics is optional — only initialise when the browser supports it
// (avoids crashes in SSR / test environments)
export let analytics = null;
isSupported().then((supported) => {
  if (supported) analytics = getAnalytics(app);
}).catch(() => {});
