/**
 * firebaseSync.js
 * ---------------------------------------------------------------------------
 * Live DM Mode (Realtime Campaign Sync, DM-to-Player live patch commands,
 * Private DM-only Notes per player) + Optional Email/Password Cloud Character
 * Sync backed by Firebase Spark (Free Tier).
 *
 * Quota-friendly design:
 *  - Offline / solo builders incur ZERO Firestore reads or writes.
 *  - Player snapshots are debounced before pushing.
 *  - DM actions send tiny 1-doc command patches so DM & player never overwrite
 *    each other's edits.
 * ---------------------------------------------------------------------------
 */

import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  signInAnonymously,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "firebase/auth";
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "firebase/firestore";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAZeJa-rinDJoJ-bJ1gSKGmwwXQMSek4tY",
  authDomain: "ff2e-builder.firebaseapp.com",
  projectId: "ff2e-builder",
  storageBucket: "ff2e-builder.firebasestorage.app",
  messagingSenderId: "771219366774",
  appId: "1:771219366774:web:b6291cfce8d6fa42999057"
};

const app = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = getFirestore(app);

const DM_HISTORY_KEY = "ff2e-dm-campaign-history-v1";

const CODE_WORDS = [
  "EORZEA",
  "CHOCOBO",
  "MOOGLE",
  "BAHAMUT",
  "SHIVA",
  "IFRIT",
  "RAMUH",
  "TITAN",
  "GARUDA",
  "ODIN",
  "VALEFOR",
  "CARBUNCLE",
  "CRYSTAL",
  "AETHER",
  "MATERIA",
  "AIRSHIP"
];

export function normalizeCampaignCode(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
}

export function generateCampaignCode() {
  const word = CODE_WORDS[Math.floor(Math.random() * CODE_WORDS.length)];
  const num = String(1000 + Math.floor(Math.random() * 9000));
  return `${word}-${num}`;
}

/**
 * Hashes a short DM passcode using SHA-256 (with deterministic pure-JS fallback
 * in case Web Crypto subtle is unavailable in a non-secure context).
 */
export async function hashPasscode(passcode) {
  const text = `ff2e-dm-salt::${String(passcode || "").trim()}`;
  if (typeof crypto !== "undefined" && crypto.subtle?.digest) {
    const enc = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest("SHA-256", enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0)
    .toString(16)
    .padStart(8, "0")}`;
}

/**
 * Strips undefined values cleanly so Firestore never rejects a character object.
 */
function sanitizeForFirestore(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

// ---------------------------------------------------------------------------
// Auth Helpers
// ---------------------------------------------------------------------------

export async function ensureSignedIn() {
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, (user) => {
    callback(
      user
        ? {
            uid: user.uid,
            email: user.email || null,
            isAnonymous: Boolean(user.isAnonymous)
          }
        : null
    );
  });
}

export async function signUpEmailAccount(email, password) {
  const cred = await createUserWithEmailAndPassword(
    auth,
    String(email || "").trim(),
    String(password || "")
  );
  return cred.user;
}

export async function signInEmailAccount(email, password) {
  const cred = await signInWithEmailAndPassword(
    auth,
    String(email || "").trim(),
    String(password || "")
  );
  return cred.user;
}

export async function signOutCloudAccount() {
  await signOut(auth);
}

// ---------------------------------------------------------------------------
// Personal Cloud Character Roster Sync (users/{uid}/characters/{charId})
// ---------------------------------------------------------------------------

export async function pushCharacterToCloud(charEntry) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !charEntry?.saveId) return false;
  const ref = doc(db, "users", user.uid, "characters", String(charEntry.saveId));
  await setDoc(ref, {
    saveId: String(charEntry.saveId),
    updatedAtMs: Number(charEntry.updatedAtMs) || Date.now(),
    data: sanitizeForFirestore(charEntry),
    serverUpdatedAt: serverTimestamp()
  });
  return true;
}

export async function deleteCharacterFromCloud(saveId) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !saveId) return false;
  const ref = doc(db, "users", user.uid, "characters", String(saveId));
  await deleteDoc(ref);
  return true;
}

/**
 * Two-way merge of local saved characters and cloud saved characters.
 * Newest `updatedAtMs` wins per saveId; local-only builds are pushed up and
 * cloud-only builds are pulled down.
 */
export async function syncRosterWithCloud(localRoster = []) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    throw new Error("Sign in with an Email & Password account first to sync.");
  }

  const colRef = collection(db, "users", user.uid, "characters");
  const snap = await getDocs(colRef);
  const cloudMap = new Map();
  snap.forEach((d) => {
    const docData = d.data();
    const charObj = docData?.data || docData;
    if (charObj && (charObj.saveId || d.id)) {
      const id = String(charObj.saveId || d.id);
      cloudMap.set(id, {
        ...charObj,
        saveId: id,
        updatedAtMs:
          Number(docData?.updatedAtMs) ||
          Number(charObj.updatedAtMs) ||
          Date.now()
      });
    }
  });

  const mergedMap = new Map();
  const toPush = [];

  for (const localItem of localRoster || []) {
    if (!localItem?.saveId) continue;
    const id = String(localItem.saveId);
    const localTs = Number(localItem.updatedAtMs) || 0;
    const cloudItem = cloudMap.get(id);
    if (!cloudItem) {
      const stamped = { ...localItem, updatedAtMs: localTs || Date.now() };
      mergedMap.set(id, stamped);
      toPush.push(stamped);
    } else {
      const cloudTs = Number(cloudItem.updatedAtMs) || 0;
      if (localTs >= cloudTs) {
        mergedMap.set(id, localItem);
        if (localTs > cloudTs) toPush.push(localItem);
      } else {
        mergedMap.set(id, cloudItem);
      }
    }
  }

  for (const [id, cloudItem] of cloudMap.entries()) {
    if (!mergedMap.has(id)) {
      mergedMap.set(id, cloudItem);
    }
  }

  // Push any local-only or newer local builds up to Firestore
  await Promise.all(toPush.map((item) => pushCharacterToCloud(item)));

  const mergedList = Array.from(mergedMap.values()).sort(
    (a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0)
  );
  return {
    roster: mergedList,
    pushedCount: toPush.length,
    pulledCount: Math.max(0, mergedList.length - (localRoster?.length || 0))
  };
}

// ---------------------------------------------------------------------------
// DM Campaign Local History Helper
// ---------------------------------------------------------------------------

export function loadSavedDMCampaigns() {
  try {
    const raw = localStorage.getItem(DM_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function rememberDMCampaign(entry) {
  if (!entry?.code) return;
  const list = loadSavedDMCampaigns().filter((c) => c.code !== entry.code);
  list.unshift({
    code: entry.code,
    name: entry.name || entry.code,
    lastOpenedMs: Date.now()
  });
  try {
    localStorage.setItem(DM_HISTORY_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // ignore storage quota error
  }
}

export function forgetDMCampaign(code) {
  const list = loadSavedDMCampaigns().filter((c) => c.code !== code);
  try {
    localStorage.setItem(DM_HISTORY_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// DM Campaign Hosting, Reclaim, Live Subscriptions & Commands
// ---------------------------------------------------------------------------

export async function createCampaign({ name, passcode }) {
  const user = await ensureSignedIn();
  const cleanName = String(name || "").trim() || "FF2E Campaign";
  const cleanPass = String(passcode || "").trim();
  const dmKeyHash = cleanPass ? await hashPasscode(cleanPass) : null;

  // Pick a fresh unused code
  let code = generateCampaignCode();
  for (let tries = 0; tries < 5; tries += 1) {
    const existing = await getDoc(doc(db, "campaigns", code));
    if (!existing.exists()) break;
    code = generateCampaignCode();
  }

  const campaignDoc = {
    code,
    name: cleanName,
    dmUid: user.uid,
    dmKeyHash,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await setDoc(doc(db, "campaigns", code), campaignDoc);
  rememberDMCampaign({ code, name: cleanName });
  return { code, name: cleanName, dmUid: user.uid };
}

export async function openOrReclaimCampaign({ code, passcode = "" }) {
  const user = await ensureSignedIn();
  const cleanCode = normalizeCampaignCode(code);
  if (!cleanCode) throw new Error("Enter a valid Campaign Code.");

  const ref = doc(db, "campaigns", cleanCode);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error(`No campaign found with code "${cleanCode}".`);
  }

  const data = snap.data();
  if (data.dmUid !== user.uid) {
    const cleanPass = String(passcode || "").trim();
    if (!cleanPass) {
      throw new Error(
        "This campaign belongs to another device/account. Enter the DM Passcode to open it here."
      );
    }
    const claimHash = await hashPasscode(cleanPass);
    if (!data.dmKeyHash || claimHash !== data.dmKeyHash) {
      throw new Error("Incorrect DM Passcode for this campaign.");
    }
    await updateDoc(ref, {
      dmUid: user.uid,
      claimPasscodeHash: claimHash,
      updatedAt: serverTimestamp()
    });
  }

  rememberDMCampaign({ code: cleanCode, name: data.name || cleanCode });
  return { code: cleanCode, name: data.name || cleanCode, dmUid: user.uid };
}

export function subscribeToCampaignMembers(code, onMembers, onError) {
  const cleanCode = normalizeCampaignCode(code);
  const colRef = collection(db, "campaigns", cleanCode, "members");
  return onSnapshot(
    colRef,
    (snap) => {
      const list = [];
      snap.forEach((d) => {
        list.push({ memberId: d.id, ...d.data() });
      });
      list.sort((a, b) =>
        String(a.characterName || "").localeCompare(String(b.characterName || ""))
      );
      onMembers(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeToDMNotes(code, onNotes, onError) {
  const cleanCode = normalizeCampaignCode(code);
  const colRef = collection(db, "campaigns", cleanCode, "dmNotes");
  return onSnapshot(
    colRef,
    (snap) => {
      const map = {};
      snap.forEach((d) => {
        map[d.id] = d.data()?.text || "";
      });
      onNotes(map);
    },
    (err) => onError?.(err)
  );
}

export async function saveDMNote(code, memberId, text) {
  await ensureSignedIn();
  const cleanCode = normalizeCampaignCode(code);
  const ref = doc(db, "campaigns", cleanCode, "dmNotes", String(memberId));
  await setDoc(ref, {
    text: String(text || ""),
    updatedAt: serverTimestamp()
  });
}

export async function sendDMCommand(
  code,
  { targetMemberId, targetOwnerUid, type, payload = {} }
) {
  await ensureSignedIn();
  const cleanCode = normalizeCampaignCode(code);
  const colRef = collection(db, "campaigns", cleanCode, "commands");
  await addDoc(colRef, {
    targetMemberId: String(targetMemberId),
    targetOwnerUid: String(targetOwnerUid),
    type: String(type),
    payload: sanitizeForFirestore(payload),
    status: "pending",
    createdAt: serverTimestamp()
  });
}

export async function removeMemberFromCampaign(code, memberId) {
  await ensureSignedIn();
  const cleanCode = normalizeCampaignCode(code);
  await deleteDoc(doc(db, "campaigns", cleanCode, "members", String(memberId)));
}

// ---------------------------------------------------------------------------
// Player Campaign Sharing & Live DM Command Listener
// ---------------------------------------------------------------------------

export async function joinCampaignWithCharacter({
  code,
  playerName = "",
  character,
  summary
}) {
  const user = await ensureSignedIn();
  const cleanCode = normalizeCampaignCode(code);
  if (!cleanCode) throw new Error("Enter a Campaign Code from your DM.");

  const campSnap = await getDoc(doc(db, "campaigns", cleanCode));
  if (!campSnap.exists()) {
    throw new Error(`No campaign found for code "${cleanCode}". Double-check with your DM.`);
  }

  const charKey = String(character?.saveId || "active").replace(/[^a-zA-Z0-9_-]/g, "");
  const memberId = `${user.uid}_${charKey}`;
  const campName = campSnap.data()?.name || cleanCode;

  await setDoc(doc(db, "campaigns", cleanCode, "members", memberId), {
    ownerUid: user.uid,
    characterId: charKey,
    playerName: String(playerName || "").trim() || "Player",
    characterName: String(character?.name || "Unnamed Adventurer"),
    summary: sanitizeForFirestore(summary),
    characterData: sanitizeForFirestore(character),
    updatedAtMs: Date.now(),
    updatedAt: serverTimestamp()
  });

  return {
    code: cleanCode,
    campaignName: campName,
    memberId,
    ownerUid: user.uid,
    playerName: String(playerName || "").trim() || "Player"
  };
}

export async function pushMemberSnapshot({
  code,
  memberId,
  playerName = "Player",
  character,
  summary
}) {
  const user = await ensureSignedIn();
  const cleanCode = normalizeCampaignCode(code);
  if (!cleanCode || !memberId) return;

  await setDoc(
    doc(db, "campaigns", cleanCode, "members", String(memberId)),
    {
      ownerUid: user.uid,
      characterId: String(character?.saveId || "active"),
      playerName: String(playerName || "Player"),
      characterName: String(character?.name || "Unnamed Adventurer"),
      summary: sanitizeForFirestore(summary),
      characterData: sanitizeForFirestore(character),
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

/**
 * Appends a player's roll entry to their shared campaign member document
 * (keeps latest 40 rolls) so the DM can browse live player roll history.
 */
export async function pushMemberRollToCampaign({
  code,
  memberId,
  rollEntry,
  recentHistory = null
}) {
  const user = await ensureSignedIn();
  const cleanCode = normalizeCampaignCode(code);
  if (!cleanCode || !memberId || !rollEntry) return;

  const ref = doc(db, "campaigns", cleanCode, "members", String(memberId));
  let rollsToSave;
  if (Array.isArray(recentHistory)) {
    rollsToSave = recentHistory.slice(0, 40);
  } else {
    const snap = await getDoc(ref);
    const prev = Array.isArray(snap.data()?.recentRolls)
      ? snap.data().recentRolls
      : [];
    rollsToSave = [rollEntry, ...prev.filter((r) => r?.id !== rollEntry.id)].slice(0, 40);
  }

  await setDoc(
    ref,
    {
      ownerUid: user.uid,
      recentRolls: sanitizeForFirestore(rollsToSave),
      lastRollAtMs: Number(rollEntry.timestamp) || Date.now(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

export async function leaveCampaign({ code, memberId }) {
  try {
    await ensureSignedIn();
    const cleanCode = normalizeCampaignCode(code);
    if (cleanCode && memberId) {
      await deleteDoc(doc(db, "campaigns", cleanCode, "members", String(memberId)));
    }
  } catch {
    // Allow local disconnect even if offline or campaign deleted
  }
}

export function subscribeToPlayerCommands(
  code,
  ownerUid,
  memberId,
  onCommand,
  onError
) {
  const cleanCode = normalizeCampaignCode(code);
  if (!cleanCode || !ownerUid) return () => {};
  const q = query(
    collection(db, "campaigns", cleanCode, "commands"),
    where("targetOwnerUid", "==", String(ownerUid))
  );

  return onSnapshot(
    q,
    (snap) => {
      snap.forEach((d) => {
        const cmd = { id: d.id, ...d.data() };
        if (cmd.status !== "pending") return;
        if (memberId && cmd.targetMemberId && cmd.targetMemberId !== memberId) {
          return;
        }
        onCommand(cmd, async () => {
          try {
            await deleteDoc(doc(db, "campaigns", cleanCode, "commands", d.id));
          } catch {
            // ignore if already deleted
          }
        });
      });
    },
    (err) => onError?.(err)
  );
}
