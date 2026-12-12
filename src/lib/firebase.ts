import { initializeApp, type FirebaseOptions } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig: FirebaseOptions = {
  projectId: "five-whys-workshop",
  appId: "1:602098294812:web:49059072cf553afb7b3fd9",
  storageBucket: "five-whys-workshop.firebasestorage.app",
  apiKey: "AIzaSyBhLK7fDAxs6oq8JBvK6HQUEARHz5uhzoc",
  authDomain: "five-whys-workshop.firebaseapp.com",
  messagingSenderId: "602098294812",
  measurementId: "G-FHRBCDYB8V",
};

export const FIRESTORE_DATABASE_ID = "five-whys-db";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);
