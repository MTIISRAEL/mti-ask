import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { addDoc, collection, doc, getFirestore, onSnapshot, query, serverTimestamp, where } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { element, render } from "./render.js";

// These values are public by design. Access is decided by the Firestore rules.
const app = initializeApp({
  apiKey: "AIzaSyACcoUZWXL1MTxPcAHyi9QDT-m8mG03fX0",
  authDomain: "mti-integral-ask.firebaseapp.com",
  projectId: "mti-integral-ask",
  appId: "1:175536130755:web:28d2b84e737c0a523df076",
});
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const [login, problem, chat, messages, welcome, form, box, send] =
  ["login", "problem", "chat", "messages", "welcome", "form", "question", "send"].map($);

let user = null;
let turns = new Map(); // question id -> what is on the page for it
let stops = []; // listeners to close
let lastSeen = null; // when the office computer last reported
let openedAt = 0;

const WAITING = ["new", "working"];
const seconds = (turn) => Math.round((Date.now() - turn.since) / 1000);
const stuck = (turn) => seconds(turn) > (turn.state === "new" ? 45 : 300);

function conversation(fresh) {
  if (fresh || !sessionStorage.conversation) sessionStorage.conversation = crypto.randomUUID();
  return sessionStorage.conversation;
}

function closeListeners() {
  stops.forEach((stop) => stop());
  stops = [];
}

function leave(message) {
  closeListeners();
  user = null;
  chat.hidden = true;
  login.hidden = false;
  problem.textContent = message || "";
}

function refused(error) {
  if (!user) return;
  console.error(error.code || error);
  if (error.code !== "permission-denied") {
    messages.append(element("p", "החיבור נקטע. רעננו את הדף.", "error"));
    return;
  }
  const email = user.email;
  leave(`החשבון ${email} לא אושר לכניסה. אם זו טעות, פנו למאיר.`);
  signOut(auth);
}

function tick() {
  let waiting = false;
  for (const turn of turns.values()) {
    if (!WAITING.includes(turn.state)) continue;
    if (stuck(turn)) turn.slot.replaceChildren(element("p", "עדיין אין תשובה. ייתכן שהמחשב במשרד כבוי או עסוק.", "error"));
    else {
      waiting = true;
      const status = turn.state === "new" ? "שולח למשרד" : turn.status || "חושב";
      turn.slot.replaceChildren(element("p", `${status}... ${seconds(turn)} שניות`, "muted"));
    }
  }
  send.disabled = $("new").disabled = waiting;
  $("offline").hidden = !user || Date.now() - (lastSeen || openedAt) < (lastSeen ? 180000 : 10000);
}
setInterval(tick, 1000);

function draw(id, data) {
  let turn = turns.get(id);
  if (!turn) {
    turn = { mine: element("div", data.question, "mine"), slot: element("div"), since: data.created?.toMillis() || Date.now() };
    turns.set(id, turn);
    welcome.hidden = true;
    messages.append(turn.mine, turn.slot);
    turn.slot.scrollIntoView({ block: "nearest" });
  }
  const before = turn.state;
  turn.state = data.state;
  turn.status = data.status;
  if (before === data.state || WAITING.includes(data.state)) return;
  turn.slot.replaceChildren(data.answer ? render(data.answer) : element("p", data.error || "לא התקבלה תשובה.", "error"));
  turn.mine.scrollIntoView({ block: "start" });
}

function openConversation(fresh) {
  closeListeners();
  turns = new Map();
  messages.replaceChildren(welcome);
  welcome.hidden = false;
  const mine = query(collection(db, "questions"), where("uid", "==", user.uid), where("conversation", "==", conversation(fresh)));
  stops = [
    onSnapshot(doc(db, "office", "status"), (d) => { lastSeen = d.data()?.seen?.toMillis() || lastSeen; tick(); }, refused),
    onSnapshot(mine, (result) => {
      result.docs
        .map((d) => [d.id, d.data({ serverTimestamps: "estimate" })])
        .sort((a, b) => a[1].created - b[1].created)
        .forEach(([id, data]) => draw(id, data));
      tick();
    }, refused),
  ];
}

onAuthStateChanged(auth, (account) => {
  if (!account) {
    if (user || login.hidden) leave();
    return;
  }
  user = account;
  openedAt = Date.now();
  lastSeen = null;
  login.hidden = true;
  chat.hidden = false;
  $("who").textContent = "שלום " + (user.displayName || user.email);
  openConversation(false);
  box.focus();
});

$("enter").addEventListener("click", async () => {
  problem.textContent = "";
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, google);
  } catch (error) {
    console.error(error.code || error);
    if (error.code === "auth/popup-closed-by-user" || error.code === "auth/cancelled-popup-request") return;
    problem.textContent = error.code === "auth/popup-blocked"
      ? "הדפדפן חסם את חלון הכניסה. אשרו חלונות קופצים לאתר ונסו שוב."
      : "הכניסה לא הצליחה. נסו שוב.";
  }
});

async function ask(question) {
  if (send.disabled) return;
  if (turns.size >= 20) {
    messages.append(element("p", 'השיחה ארוכה מדי. לחצו על "שיחה חדשה".', "error"));
    return;
  }
  send.disabled = true;
  try {
    await addDoc(collection(db, "questions"), {
      uid: user.uid,
      email: user.email,
      name: (user.displayName || "").slice(0, 100),
      conversation: conversation(false),
      question,
      created: serverTimestamp(),
      state: "new",
    });
  } catch (error) {
    refused(error);
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const question = box.value.trim();
  if (!question || send.disabled) return;
  box.value = "";
  box.style.height = "";
  ask(question);
});
box.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
});
box.addEventListener("input", () => { box.style.height = "auto"; box.style.height = box.scrollHeight + 2 + "px"; });
welcome.addEventListener("click", (e) => { if (e.target.tagName === "BUTTON") ask(e.target.textContent); });
$("new").addEventListener("click", () => { openConversation(true); box.focus(); });
$("out").addEventListener("click", () => {
  sessionStorage.removeItem("conversation");
  signOut(auth);
});
