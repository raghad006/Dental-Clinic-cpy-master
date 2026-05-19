// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAnalytics } from "firebase/analytics";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyCdtYyhuuT0NbaiyjzeEwxJQzmC6yR50Zg",
  authDomain: "pharmacy-system-e185c.firebaseapp.com",
  projectId: "pharmacy-system-e185c",
  storageBucket: "pharmacy-system-e185c.firebasestorage.app",
  messagingSenderId: "453559889899",
  appId: "1:453559889899:web:615017563cabf9954e33ae",
  measurementId: "G-XKCLZNSY53"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const analytics = getAnalytics(app);
export const db = getFirestore(app);
