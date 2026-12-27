// Firebase (giriş + veritabanı) ayrı bir parçada: ilk ekran çizildikten sonra yüklenir.
export { auth, db, googleProvider } from "./firebase";
export { signInWithPopup, signOut, onAuthStateChanged } from "firebase/auth";
export { collection, doc, onSnapshot, setDoc, deleteDoc, serverTimestamp, waitForPendingWrites, terminate, clearIndexedDbPersistence } from "firebase/firestore";
