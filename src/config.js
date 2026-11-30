// Firebase yapılandırması var mı? (Firebase kodunu yüklemeden kontrol edilir)
export const firebaseReady = Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID);
