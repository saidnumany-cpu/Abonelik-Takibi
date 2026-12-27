import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebaseReady = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

export const app = firebaseReady ? initializeApp(firebaseConfig) : null;
export const auth = firebaseReady ? getAuth(app) : null;
// Kalıcı önbellek: çevrimdışı yapılan değişiklikler uygulama kapansa da kaybolmaz, bağlantı gelince gönderilir
export const db = firebaseReady
  ? initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  : null;
export const googleProvider = new GoogleAuthProvider();

export const getFirebaseMessaging = async () => {
  if (!firebaseReady) return null;

  // firebase/messaging sadece gerektiğinde yüklenir
  const { getMessaging, isSupported } = await import("firebase/messaging");
  const supported = await isSupported();

  if (!supported) return null;

  return getMessaging(app);
};
