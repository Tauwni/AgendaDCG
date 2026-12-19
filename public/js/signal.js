// Verdict · « Signaler une erreur » sur une fiche, un corrigé ou une carte.
// Les signalements sont visibles de tous : collection partagée « signalements », un document par personne
// (signalements/<id du compte>), que chacun écrit pour lui ; Tony (propriétaire) change leur état.
// Sans compte (appli ouverte hors de Claude), ils restent sur l'appareil.
import { uid } from "./util.js";
import * as Store from "./store.js";

const LS = "verdict-signalements-local";
let db = null, me = null, started = false, list = [], local = {}, site = null, sitePull = null;
const listeners = new Set();
export const onSignals = (fn) => listeners.add(fn);
const notify = () => listeners.forEach((f) => f());
try { local = JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch (e) { local = {}; }

function rebuild(remote) {
  const out = [];
  for (const [owner, d] of Object.entries(remote || {})) for (const [rid, r] of Object.entries((d && d.r) || {})) if (r && !r.x) out.push({ ...r, rid, owner });
  for (const [rid, r] of Object.entries(local)) if (r && !r.x && !out.some((x) => x.rid === rid)) out.push({ ...r, rid, owner: "local" });
  list = out.sort((a, b) => (b.at || 0) - (a.at || 0));
  notify();
}
export async function start() {
  if (started) return;
  started = true;
  rebuild({});
  // Sur le site (compte pseudo + mot de passe) : les signalements passent par le serveur du site.
  if ((!window.claude || typeof window.claude.use !== "function") && Store.session && Store.session()) {
    site = Store.session();
    const pull = async () => {
      try {
        const r = await fetch("/api/signalements", { headers: { authorization: "Bearer " + site.token } });
        if (!r.ok) return;
        const j = await r.json(), remote = {};
        for (const x of j.items || []) (remote[x.owner] = remote[x.owner] || { r: {} }).r[x.rid] = x;
        rebuild(remote);
      } catch (e) { /* hors ligne : on garde ce qu'on a */ }
    };
    sitePull = pull; pull(); setInterval(pull, 120000);
    return;
  }
  try {
    if (!window.claude || typeof window.claude.use !== "function") return;
    const d = await window.claude.use("db"), u = await window.claude.use("user");
    if (!d || !u) return;
    me = await u.id();
    db = d;
    const remote = {};
    db.collection("signalements").onSnapshot((snap) => {
      for (const c of snap.docChanges()) { if (c.type === "removed") delete remote[c.doc.id]; else remote[c.doc.id] = c.doc.data(); }
      rebuild(remote);
    }, () => { /* lecture refusée : on garde ce qu'on a */ });
  } catch (e) { db = null; }
}
export const all = () => list;
export const openFor = (cible) => list.filter((r) => r.cible === cible && r.etat !== "corrige");
export const pending = () => list.filter((r) => r.etat !== "corrige");

export async function add(cible, libelle, texte, prenom) {
  const rid = "s" + uid(), rec = { cible, libelle, texte, prenom: prenom || "", at: Date.now(), etat: "a_corriger" };
  if (site) {
    try {
      const r = await fetch("/api/signalements", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + site.token }, body: JSON.stringify({ cible, libelle, texte, prenom }) });
      if (r.ok) { await sitePull(); return true; }
    } catch (e) { /* gardé sur l'appareil */ }
  }
  if (db && me) {
    const ref = db.collection("signalements").doc(me);
    try { await ref.update({ r: { [rid]: rec } }); return true; }
    catch (e) {
      try { const snap = await ref.get(); const cur = (snap.exists && snap.data()) || {}; await ref.set({ ...cur, r: { ...(cur.r || {}), [rid]: rec } }); return true; }
      catch (e2) { /* refusé : gardé sur l'appareil */ }
    }
  }
  local[rid] = rec;
  try { localStorage.setItem(LS, JSON.stringify(local)); } catch (e) { /* plein */ }
  list = [{ ...rec, rid, owner: "local" }, ...list]; notify();
  return false;
}
export async function setEtat(r, etat) {
  if (site && r.owner !== "local") {
    try {
      const x = await fetch(`/api/signalements/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.rid)}`, { method: "PUT", headers: { "content-type": "application/json", authorization: "Bearer " + site.token }, body: JSON.stringify({ etat }) });
      if (x.ok) { await sitePull(); return true; }
    } catch (e) { /* refusé */ }
    return false;
  }
  if (r.owner === "local" || !db) {
    local[r.rid] = { ...local[r.rid], etat };
    try { localStorage.setItem(LS, JSON.stringify(local)); } catch (e) { /* plein */ }
    r.etat = etat; notify(); return true;
  }
  try { await db.collection("signalements").doc(r.owner).update({ r: { [r.rid]: { etat } } }); return true; }
  catch (e) {
    try { const ref = db.collection("signalements").doc(r.owner); const snap = await ref.get(); const cur = (snap.exists && snap.data()) || {}; const rr = { ...(cur.r || {}) }; rr[r.rid] = { ...(rr[r.rid] || r), etat }; await ref.set({ ...cur, r: rr }); return true; }
    catch (e2) { return false; }
  }
}
