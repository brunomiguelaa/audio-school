// ==========================================================================
// CONFIGURAÇÃO E INICIALIZAÇÃO DO FIREBASE (MODULAR SDK v10)
// ==========================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// ==========================================================================
// CARREGAMENTO DE VARIÁVEIS DE AMBIENTE
// Suporta `window.__ENV__` (gerado via `npm run build:env` a partir do `.env`)
// e `import.meta.env` (caso utilizado com bundlers como Vite).
// ==========================================================================
function getEnvVar(key) {
  const shortKey = key.replace(/^VITE_/, "");
  const metaEnv = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};
  const winEnv = typeof window !== "undefined" && window.__ENV__ ? window.__ENV__ : {};
  return (
    metaEnv[key] ||
    metaEnv[shortKey] ||
    winEnv[key] ||
    winEnv[shortKey] ||
    ""
  );
}

const firebaseConfig = {
  apiKey: getEnvVar("VITE_FIREBASE_API_KEY"),
  authDomain: getEnvVar("VITE_FIREBASE_AUTH_DOMAIN"),
  projectId: getEnvVar("VITE_FIREBASE_PROJECT_ID"),
  storageBucket: getEnvVar("VITE_FIREBASE_STORAGE_BUCKET"),
  messagingSenderId: getEnvVar("VITE_FIREBASE_MESSAGING_SENDER_ID"),
  appId: getEnvVar("VITE_FIREBASE_APP_ID")
};

// Limpa qualquer resquício antigo de cache local
try {
  localStorage.removeItem("school_audio_firebase_config");
} catch (e) {}

const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

// Inicializa o aplicativo Firebase
let app = null;
let auth = null;
let db = null;
let storage = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    try {
      storage = getStorage(app);
    } catch (storageErr) {
      console.log("ℹ️ Cloud Storage não configurado ou opcional:", storageErr);
    }
    console.log("🔥 Firebase inicializado com sucesso!");
  } catch (error) {
    console.warn("⚠️ Erro na inicialização do Firebase. Verifique suas credenciais no arquivo .env.", error);
  }
} else {
  console.warn(
    '⚠️ Credenciais do Firebase não encontradas. Copie ".env.example" para ".env", preencha as variáveis e execute "npm run build:env".'
  );
}

export {
  app,
  auth,
  db,
  storage,
  firebaseConfig,
  isFirebaseConfigured,
  // Auth exports
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  // Firestore exports
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
  writeBatch,
  // Storage exports
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject
};
