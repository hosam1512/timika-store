// أدوات مشتركة لصفحات الحساب: تهيئة فايربيز، حماية الصفحة، بيانات العميل.
const cfg = window.TIMIKA_CONFIG || {};
const fbCfg = cfg.FIREBASE || {};
export const firebaseReady = Boolean(fbCfg.apiKey && fbCfg.projectId);

const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
let _app = null;

export async function initFirebase() {
  if (!firebaseReady) return null;
  const { initializeApp } = await import(SDK + "firebase-app.js");
  const authMod = await import(SDK + "firebase-auth.js");
  const fsMod = await import(SDK + "firebase-firestore.js");
  if (!_app) _app = initializeApp(fbCfg);
  return { app: _app, auth: authMod.getAuth(_app), db: fsMod.getFirestore(_app), authMod, fsMod };
}

export function arabicAuthError(err) {
  const code = (err && err.code) || "";
  const map = {
    "auth/invalid-email": "الإيميل مش مظبوط.",
    "auth/missing-password": "اكتب الباسورد.",
    "auth/weak-password": "الباسورد لازم ٦ حروف أو أكتر.",
    "auth/email-already-in-use": "الإيميل ده متسجل قبل كده. جرب تسجيل الدخول.",
    "auth/invalid-credential": "الإيميل أو الباسورد مش مظبوط.",
    "auth/wrong-password": "الباسورد مش مظبوط.",
    "auth/user-not-found": "مفيش حساب بالإيميل ده.",
    "auth/too-many-requests": "محاولات كتير. استنى شوية وجرب تاني.",
    "auth/popup-closed-by-user": "قفلت نافذة جوجل قبل ما تكمل.",
    "auth/unauthorized-domain": "الدومين ده مش متسجل في فايربيز.",
    "auth/operation-not-allowed": "طريقة الدخول دي مش مفعّلة.",
  };
  return map[code] || (err && err.message) || "حصل خطأ، جرب تاني.";
}

export async function loadProfile(fsMod, db, user) {
  const { doc, getDoc } = fsMod;
  const snap = await getDoc(doc(db, "profiles", user.uid));
  return snap.exists() ? snap.data() : null;
}

export async function saveProfile(fsMod, db, user, data) {
  const { doc, setDoc, serverTimestamp } = fsMod;
  await setDoc(doc(db, "profiles", user.uid), {
    ...data,
    email: user.email || "",
    updated_at: serverTimestamp(),
  }, { merge: true });
}
