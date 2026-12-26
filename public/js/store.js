// Verdict · enregistrement par compte, élément par élément.
// Chaque document du compte (data/users/<id>/<doc>) reçoit des modifications partielles :
// deux appareils qui cochent deux lignes différentes ne s'écrasent jamais.
// Hors réseau, les modifications attendent sur l'appareil et partent au retour du réseau.
import { clone, deepMerge, isObj } from "./util.js";

const LS = "verdict-donnees-v1";
const EMPTY = Object.freeze({});

let docs = {};      // vue fusionnée : compte + modifications locales en attente
let remote = {};    // dernier état reçu du compte
let outbox = {};    // modifications pas encore envoyées
let inflight = {};  // modifications en cours d'envoi
let replaceIds = {}; // documents à réécrire en entier (restauration)
let accountId = null;
let driver = null;
let rev = 0;
let flushT = null, persistT = null, notifyT = null, retryT = null, retryN = 0, loadT = null;
const listeners = new Set();

export const Sync = { status: "local", message: "", loaded: false, kind: "appareil" };
export const revision = () => rev;
export const get = (id) => docs[id] || EMPTY;
export const ids = () => Object.keys(docs);
export function onChange(fn) { listeners.add(fn); }

function setStatus(status, message = "") {
  if (Sync.status === status && Sync.message === message) return;
  Sync.status = status; Sync.message = message;
  notify();
}
function notify() { clearTimeout(notifyT); notifyT = setTimeout(() => listeners.forEach((f) => f()), 0); }

function pendingOf(id) {
  const p = {};
  if (inflight[id]) deepMerge(p, clone(inflight[id]));
  if (outbox[id]) deepMerge(p, clone(outbox[id]));
  return p;
}
function rebuild(id) {
  // Document à réécrire en entier (restauration, remise à zéro) : on ne repart pas de l'ancien état du compte.
  const base = replaceIds[id] ? {} : clone(remote[id]) || {};
  docs[id] = deepMerge(base, pendingOf(id));
}
function persistNow() {
  clearTimeout(persistT);
  const pending = {};
  for (const id of new Set([...Object.keys(inflight), ...Object.keys(outbox)])) pending[id] = pendingOf(id);
  try { localStorage.setItem(LS, JSON.stringify({ id: accountId, remote, pending, replace: replaceIds })); } catch (e) { /* stockage plein ou bloqué : les données restent en mémoire */ }
}
const persistSoon = () => { clearTimeout(persistT); persistT = setTimeout(persistNow, 250); };

/** Données gardées sur l'appareil (démarrage instantané et hors réseau). */
export function loadLocal() {
  try {
    const r = JSON.parse(localStorage.getItem(LS) || "null");
    if (r && isObj(r)) {
      accountId = r.id || null;
      remote = isObj(r.remote) ? r.remote : {};
      outbox = isObj(r.pending) ? r.pending : {};
      replaceIds = isObj(r.replace) ? r.replace : {};
    }
  } catch (e) { remote = {}; outbox = {}; }
  docs = {};
  for (const id of new Set([...Object.keys(remote), ...Object.keys(outbox)])) rebuild(id);
  rev++;
  window.addEventListener("pagehide", persistNow);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") persistNow(); else flushSoon(100); });
  window.addEventListener("online", () => flushSoon(100));
}

/** Modifie une partie d'un document : seules les clés données changent. */
export function patch(id, p) {
  outbox[id] = deepMerge(outbox[id] || {}, clone(p));
  docs[id] = deepMerge(docs[id] && docs[id] !== EMPTY ? docs[id] : {}, clone(p));
  rev++;
  persistSoon(); notify(); flushSoon();
}
/** Remplace un document entier (restauration d'une sauvegarde). */
export function replace(id, data) {
  docs[id] = clone(data) || {};
  outbox[id] = clone(data) || {};
  replaceIds[id] = true;
  rev++;
  persistSoon(); notify(); flushSoon();
}
export function exportAll() { return clone(docs); }
export const hasPending = () => Object.keys(outbox).length + Object.keys(inflight).length > 0;

/* ---------- Envoi vers le compte ---------- */
function flushSoon(ms = 500) {
  if (!driver) { if (Sync.status !== "local") setStatus("local"); return; }
  clearTimeout(flushT);
  flushT = setTimeout(flush, ms);
}
const FATAL = new Set(["invalid_argument", "quota_exceeded", "revoked", "not_granted", "capability_disabled", "capability_removed", "transform_error"]);
async function flush() {
  if (!driver) return;
  const todo = Object.keys(outbox).filter((id) => !inflight[id]);
  if (!todo.length) { if (!Object.keys(inflight).length && Sync.status !== "error") setStatus(Sync.loaded ? "ok" : "loading"); return; }
  setStatus("saving");
  let failed = null;
  await Promise.all(todo.map(async (id) => {
    const p = outbox[id]; delete outbox[id]; inflight[id] = p;
    const whole = !!replaceIds[id];
    try {
      await driver.write(id, p, docs[id], whole);
      delete inflight[id];
      if (whole && !outbox[id]) { remote[id] = clone(docs[id]) || {}; delete replaceIds[id]; }
    } catch (e) {
      delete inflight[id];
      outbox[id] = deepMerge(clone(p), outbox[id] || {});
      failed = e || { code: "unavailable" };
    }
  }));
  persistSoon();
  if (failed) {
    const code = failed.code || "unavailable";
    if (FATAL.has(code)) {
      const msg = code === "quota_exceeded" ? "Espace du compte plein." : code === "revoked" ? "Accès au compte retiré." : "Le compte refuse cet enregistrement.";
      setStatus("error", msg + " Tes changements restent sur cet appareil.");
      announce("Enregistrement impossible : " + msg + " Tes changements restent sur cet appareil.");
      return;
    }
    retryN = Math.min(retryN + 1, 5);
    const wait = [2, 5, 15, 30, 60][retryN - 1] * 1000;
    setStatus("offline", "Pas de réseau : enregistré sur cet appareil, envoi dès le retour du réseau.");
    clearTimeout(retryT); retryT = setTimeout(flush, wait);
    return;
  }
  retryN = 0;
  if (Object.keys(outbox).length) flushSoon(50);
  else setStatus(Sync.loaded && Sync.live !== false ? "ok" : Sync.loaded ? "offline" : "loading", Sync.live === false ? "Enregistré, mais les changements des autres appareils sont en pause : nouvel essai bientôt." : "");
}
export function retry() { retryN = 0; if (Sync.status === "error") setStatus("saving"); flushSoon(10); }

/* Message d'erreur visible : l'appli branche ici son toast. */
let announcer = null;
export function setAnnouncer(fn) { announcer = fn; }
function announce(msg) { if (announcer) announcer(msg); }

/* ---------- Réception depuis le compte ---------- */
function onRemote(changes, meta) {
  for (const c of changes) {
    if (c.type === "removed") delete remote[c.id];
    else remote[c.id] = clone(c.data) || {};
    rebuild(c.id);
  }
  if (!Sync.loaded && meta && !meta.fromCache) {
    Sync.loaded = true;
    clearTimeout(loadT);
  }
  rev++;
  persistSoon();
  if (Sync.loaded && !Object.keys(outbox).length && !Object.keys(inflight).length && Sync.status !== "error") setStatus("ok");
  else notify();
}

/** Branche le stockage du compte Claude (capacités db et user de l'artefact). */
export async function connect() {
  const d = (await artifactDriver()) || (await netlifyDriver());
  if (!d) { setStatus("local", "Données gardées sur cet appareil."); return false; }
  if (accountId && accountId !== d.id) { remote = {}; outbox = {}; inflight = {}; replaceIds = {}; docs = {}; rev++; persistNow(); notify(); }
  accountId = d.id;
  driver = d;
  Sync.kind = d.pseudo ? "pseudo" : "compte";
  Sync.pseudo = d.pseudo || null;
  setStatus("loading", "Synchronisation avec ton compte…");
  loadT = setTimeout(() => { if (!Sync.loaded) setStatus("offline", "Compte injoignable pour l'instant : tes données restent sur cet appareil."); }, 10000);
  let subN = 0;
  const sub = () => {
    Sync.live = true;
    d.subscribe(onRemote, (e) => {
      const code = (e && e.code) || "unavailable";
      Sync.live = false;
      if (code === "revoked") { setStatus("error", "Accès au compte retiré : données gardées sur cet appareil."); return; }
      setStatus("offline", "Compte injoignable : tes données restent sur cet appareil. Nouvel essai bientôt.");
      subN = Math.min(subN + 1, 4);
      setTimeout(sub, [5, 15, 30, 60][subN - 1] * 1000);
    });
  };
  sub();
  flushSoon(300);
  return true;
}

/** Vrai si chaque valeur de la modification se retrouve dans le document. */
function contains(doc, p) {
  for (const k of Object.keys(p)) {
    const v = p[k];
    if (isObj(v)) { if (!isObj(doc[k]) || !contains(doc[k], v)) return false; }
    else if (JSON.stringify(doc[k]) !== JSON.stringify(v)) return false;
  }
  return true;
}

async function artifactDriver() {
  try {
    if (!window.claude || typeof window.claude.use !== "function") return null;
    const db = await window.claude.use("db");
    if (!db) return null;
    const user = await window.claude.use("user");
    if (!user) return null;
    const id = await user.id();
    if (!id) return null;
    const col = db.collection("data/users/" + id);
    const known = new Set();
    return {
      id,
      subscribe(onChanges, onErr) {
        return col.onSnapshot((snap) => {
          const ch = snap.docChanges().map((c) => {
            if (c.type === "removed") known.delete(c.doc.id); else known.add(c.doc.id);
            return { type: c.type, id: c.doc.id, data: c.type === "removed" ? null : c.doc.data() };
          });
          onChanges(ch, snap.metadata);
        }, onErr);
      },
      async write(docId, p, full, whole) {
        const ref = col.doc(docId);
        if (whole) { await ref.set(clone(full) || {}); known.add(docId); return; }
        try { await ref.update(p); known.add(docId); }
        catch (e) {
          // Le document n'existe pas encore sur le compte : on le crée avec tout ce qu'on sait,
          // puis on vérifie qu'un autre appareil ne l'a pas créé au même instant (sinon on renvoie la modification).
          if (e && e.code === "invalid_argument" && !known.has(docId)) {
            await ref.set(clone(full) || {});
            known.add(docId);
            const snap = await ref.get();
            if (snap.exists && !contains(snap.data() || {}, p)) await ref.update(p);
          } else throw e;
        }
      },
    };
  } catch (e) { return null; }
}

/* ---------- Code de transfert ----------
 * Pour passer sa progression à un autre compte Claude (ou la retrouver sur l'appareil d'un autre) :
 * un appareil crée un code et y dépose une copie de tout (data/sync/<code>) ; l'autre entre le code
 * et la copie remplace sa progression, sur son propre compte. Ensuite, chaque compte se synchronise seul
 * entre ses appareils. Le code donne accès à la copie : à garder pour soi. */
const SYNC_COL = "data/sync/";
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sans 0/O, 1/I/L
const CODE_DAYS = 7;
/** « k7qf 9m2x-t4ab » → « K7QF-9M2X-T4AB » ; null si ce n'est pas un code. */
export function normCode(s) {
  const c = String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (c.length !== 12 || [...c].some((x) => !ALPHA.includes(x))) return null;
  return c.slice(0, 4) + "-" + c.slice(4, 8) + "-" + c.slice(8);
}
function newCode() {
  const r = new Uint32Array(12); crypto.getRandomValues(r);
  return normCode([...r].map((n) => ALPHA[n % ALPHA.length]).join(""));
}
async function dbOrFail() {
  const db = window.claude && typeof window.claude.use === "function" ? await window.claude.use("db") : null;
  if (!db) throw new Error("Transfert indisponible ici : ouvre Verdict connecté à un compte Claude.");
  return db;
}
const denied = (e) => e && /permission|denied|not_granted|forbidden|unauth/i.test(String(e.code || "") + " " + String(e.message || ""));
/** Dépose une copie de toute la progression sous un nouveau code. */
export async function createTransfer() {
  const db = await dbOrFail(), code = newCode(), col = db.collection(SYNC_COL + code);
  const ids = Object.keys(docs).filter((id) => isObj(docs[id]) && Object.keys(docs[id]).length);
  try {
    await Promise.all(ids.map((id) => col.doc(id).set(clone(docs[id]))));
    await col.doc("_code").set({ at: Date.now(), ids });
  } catch (e) {
    if (denied(e)) throw new Error("Ce compte ne peut pas créer de code : crée-le depuis le compte qui a créé Verdict, ou utilise « Télécharger la sauvegarde » juste en dessous.");
    throw new Error("Code pas créé : vérifie le réseau et réessaie.");
  }
  return { code, n: ids.length, until: Date.now() + CODE_DAYS * 864e5 };
}
/** Lit la copie déposée sous un code (sans rien changer). */
export async function readTransfer(input) {
  const code = normCode(input);
  if (!code) throw new Error("Code incomplet : 12 caractères, par exemple K7QF-9M2X-T4AB.");
  const db = await dbOrFail(), col = db.collection(SYNC_COL + code);
  let meta;
  try { meta = await col.doc("_code").get(); } catch (e) { throw new Error("Code illisible pour l'instant : vérifie le réseau et réessaie."); }
  if (!meta.exists) throw new Error("Code inconnu : vérifie-le sur l'autre appareil (Plus › Compte).");
  const m = meta.data() || {};
  if (!m.at || Date.now() - m.at > CODE_DAYS * 864e5) throw new Error("Code expiré (plus de 7 jours) : crée-en un nouveau sur l'autre appareil.");
  const out = {};
  await Promise.all((m.ids || []).map(async (id) => { const s = await col.doc(id).get(); if (s.exists) out[id] = s.data() || {}; }));
  let n = 0;
  for (const id in out) if (id.startsWith("d-") && isObj(out[id].j)) for (const d of Object.values(out[id].j)) if (isObj(d) && isObj(d.c)) n += Object.values(d.c).filter((c) => c && c.v > 0).length;
  const summary = n ? `${n} séance${n > 1 ? "s" : ""} cochée${n > 1 ? "s" : ""}` : "";
  return { code, at: m.at, docs: out, summary };
}
/** Remplace toute la progression de ce compte par celle du code. */
export async function receiveTransfer(input) {
  const t = await readTransfer(input);
  if (!Object.keys(t.docs).length) throw new Error("Ce code ne contient aucune progression.");
  for (const id of ids()) if (!(id in t.docs)) replace(id, {});
  for (const id in t.docs) if (isObj(t.docs[id])) replace(id, t.docs[id]);
  return t;
}

/* ---------- Compte Verdict (pseudo + mot de passe), hors claude.ai ---------- */
const SESSION_LS = "verdict-session-v1";
export function session() { try { return JSON.parse(localStorage.getItem(SESSION_LS) || "null"); } catch (e) { return null; } }
export const hasClaude = () => !!(window.claude && typeof window.claude.use === "function");
/** Données de la classe reçues avec celles du compte (voir classe.js). */
let classeFn = null;
export const onClasseData = (fn) => { classeFn = fn; };
export async function api(path, opt = {}, token) {
  let r;
  try { r = await fetch("/api/" + path, { ...opt, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) } }); }
  catch (e) { throw Object.assign(new Error("Pas de réseau : réessaie."), { code: "unavailable" }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || "Serveur indisponible, réessaie."), { code: r.status === 401 ? "revoked" : "unavailable", status: r.status });
  return j;
}
/** Crée un compte (signup) ou s'y connecte (login). La progression de cet appareil part sur un compte neuf ; une connexion repart du compte. */
export async function auth(kind, pseudo, password) {
  const j = await api(kind, { method: "POST", body: JSON.stringify({ pseudo, password }) });
  if (kind === "login") { remote = {}; outbox = {}; inflight = {}; replaceIds = {}; docs = {}; accountId = null; persistNow(); }
  try { localStorage.setItem(SESSION_LS, JSON.stringify({ token: j.token, pseudo: j.pseudo })); } catch (e) { /* stockage bloqué */ }
  return j;
}
export function logout() {
  try { for (const k of [SESSION_LS, LS, "verdict-profil-v13", "verdict-seance-v13"]) localStorage.removeItem(k); } catch (e) { /* stockage bloqué */ }
  location.reload();
}
async function netlifyDriver() {
  const s = session();
  if (!s || !s.token) return null;
  const last = {};
  let timer = null, onVis = null;
  return {
    id: "pseudo:" + String(s.pseudo || "").toLowerCase(),
    pseudo: s.pseudo,
    subscribe(onChanges, onErr) {
      clearInterval(timer); if (onVis) document.removeEventListener("visibilitychange", onVis);
      let first = true;
      const pull = async () => {
        const t0 = Date.now();
        try {
          const j = await api("data", {}, s.token), ch = [];
          for (const id of Object.keys(j.docs || {})) { const str = JSON.stringify(j.docs[id]); if (last[id] !== str) { last[id] = str; ch.push({ type: "modified", id, data: j.docs[id] }); } }
          if (classeFn && Array.isArray(j.classe)) classeFn(j.classe, t0, !!j.admin);
          // Rien de neuf : on ne redessine pas l'écran pour rien.
          if (ch.length || first) { first = false; onChanges(ch, { fromCache: false }); }
        } catch (e) { clearInterval(timer); if (e.code === "revoked") { try { localStorage.removeItem(SESSION_LS); } catch (x) { /* */ } } onErr(e); }
      };
      onVis = () => { if (document.visibilityState === "visible") pull(); };
      document.addEventListener("visibilitychange", onVis);
      timer = setInterval(pull, 30000);
      pull();
      return () => clearInterval(timer);
    },
    async write(docId, p, full, whole) {
      await api("data/" + encodeURIComponent(docId), { method: "PUT", body: JSON.stringify({ data: whole ? full || {} : p, whole: !!whole }) }, s.token);
      if (!whole) { remote[docId] = deepMerge(clone(remote[docId]) || {}, clone(p)); last[docId] = null; }
    },
  };
}
