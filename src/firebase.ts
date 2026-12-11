// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAuYZXZPUCu-edxj18BQmxhRKSG7VRKzQ8",
  authDomain: "let-s-match-50ae7.firebaseapp.com",
  databaseURL: "https://let-s-match-50ae7-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "let-s-match-50ae7",
  storageBucket: "let-s-match-50ae7.firebasestorage.app",
  messagingSenderId: "1091457499973",
  appId: "1:1091457499973:web:2c08af48d37039649af42c",
  measurementId: "G-L2DW9KJMXR"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
const analytics = getAnalytics(app);