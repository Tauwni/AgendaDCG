// Verdict · profil choisi et progression personnelle.
// Chaque profil range ses données dans des documents du compte préfixés « p_<profil>_ » :
// cfg (réglages, horaires, congés), t (état des tâches et des étapes), d-AAAA-MM (journées figées),
// ctl (contrôles et devoirs), k (cartes), err (carnet d'erreurs), calc (calcul du jour), tro (trophées).
// Les données des versions précédentes (prefs, chap, d-…) restent dans le compte et dans la sauvegarde, sans être lues.
import * as Store from "./store.js";
import { C, jour1 } from "./content.js";
import { todayISO, uid, isObj, clone } from "./util.js";

const EMPTY = Object.freeze({});
const LS = "verdict-profil-v13";
let pid = null;
try { pid = localStorage.getItem(LS) || null; } catch (e) { pid = null; }

export const profileId = () => pid;
export const D = (name) => `p_${pid}_${name}`;
export const get = (name) => (pid ? Store.get(D(name)) : EMPTY);
export const patch = (name, p) => { if (pid) Store.patch(D(name), p); };

/* ---------- Choix du profil (gardé sur l'appareil et sur le compte) ---------- */
export function setProfile(id) {
  pid = id || null;
  try { if (pid) localStorage.setItem(LS, pid); else localStorage.removeItem(LS); } catch (e) { /* stockage bloqué */ }
  if (pid) Store.patch("moi", { pid, at: Date.now() });
}
/** Au retour du compte : si l'appareil n'a pas encore de profil, on reprend celui du compte. */
export function adoptAccountProfile() {
  if (pid) return false;
  const m = Store.get("moi");
  if (m && m.pid && profileExists(m.pid)) { pid = m.pid; try { localStorage.setItem(LS, pid); } catch (e) { /* bloqué */ } return true; }
  return false;
}
export const baseProfiles = () => ((C.prof && C.prof.profils) || []);
export const createdProfiles = () => Object.entries(Store.get("profils").p || EMPTY).filter(([, x]) => x && !x.x).map(([id, x]) => ({ id, ...x, cree: true }));
export const profileExists = (id) => baseProfiles().some((p) => p.id === id) || createdProfiles().some((p) => p.id === id);
export function registerCreated(id, prenom) { Store.patch("profils", { p: { [id]: { prenom, at: Date.now() } } }); }
export const newProfileId = () => "c" + uid();

/** Le profil actif : base (profils.json) + réglages enregistrés (cfg). */
export function profile() {
  if (!pid) return null;
  const base = baseProfiles().find((p) => p.id === pid) || null, cfg = get("cfg");
  const created = createdProfiles().find((p) => p.id === pid);
  if (!base && !created && !cfg.prenom) return null;
  const periodes = [...((base && base.periodes) || []), ...Object.values(cfg.periodes || EMPTY).filter((x) => x && !x.x)].sort((a, b) => (a.du < b.du ? -1 : a.du > b.du ? 1 : 0));
  const conges = [...((base && base.conges) || []).map((c, i) => ({ id: "b" + i, ...c })), ...Object.entries(cfg.conges || EMPTY).filter(([, x]) => x && !x.x).map(([id, x]) => ({ id, ...x }))]
    .filter((c) => !(cfg.congesX || EMPTY)[c.id]);
  return {
    id: pid,
    prenom: cfg.prenom || (base && base.prenom) || (created && created.prenom) || "Moi",
    couleur: cfg.couleur || (base && base.couleur) || "vert",
    jour1: (base && base.jour1) || cfg.jour1 || jour1(),
    admin: !!(base && base.admin),
    base, cfg, periodes, conges,
    fixes: [...((base && base.fixes) || []), ...((cfg.fixes && Object.values(cfg.fixes)) || []).filter((x) => x && !x.x)],
    options: (base && base.options) || [],
    note: (base && base.note) || "",
    modeles: { ...((C.prof && C.prof.modeles) || {}), ...(cfg.modeles || {}) },
  };
}
export const setCfg = (p) => patch("cfg", p);

/* ---------- État des tâches (étapes, exercices, créneaux fixes) ---------- */
// t.k[clé] = { e: "ok" | "rate" | "later" | "cours", d: "AAAA-MM-JJ", at, ok: [dates de réussite], n: essais }
export const statusMap = () => get("t").k || EMPTY;
export const statusOf = (key) => statusMap()[key] || null;
export const isDone = (key) => { const s = statusOf(key); return !!(s && s.e === "ok"); };
export function setStatus(key, e, extra = {}) {
  const cur = statusOf(key) || {}, d = todayISO();
  const rec = { e, d, at: Date.now(), n: (cur.n || 0) + (e === "ok" || e === "rate" ? 1 : 0), ...extra };
  if (e === "ok") rec.ok = [...(cur.ok || []).filter((x) => x !== d), d].slice(-12);
  patch("t", { k: { [key]: rec } });
  return cur;
}
/** Annuler : remet l'état précédent tel quel. */
export const restoreStatus = (key, was) => patch("t", { k: { [key]: was && Object.keys(was).length ? { ...was } : { e: null, d: null, at: Date.now() } } });

/* ---------- Journées : plan figé, créneaux annulés ---------- */
const monthDoc = (d) => "d-" + d.slice(0, 7);
export function dayRec(d) { const m = get(monthDoc(d)); return (m.j && m.j[d]) || EMPTY; }
export const patchDay = (d, p) => patch(monthDoc(d), { j: { [d]: p } });
export const freezeDay = (d, plan) => patchDay(d, { p: plan, fz: Date.now() });

/* ---------- Contrôles et devoirs personnels ---------- */
export const ctlDoc = () => get("ctl");
export const putControl = (id, c) => patch("ctl", { c: { [id]: c } });
export const setBarre = (id, on) => patch("ctl", { b: { [id]: on ? 1 : 0 } });
export const isBarre = (id) => !!((ctlDoc().b || EMPTY)[id]);

/* ---------- Chapitres vus en cours (« Le prof a avancé ») ---------- */
export const vuPerso = () => get("cfg").vu || EMPTY;
export const setVu = (id, on) => setCfg({ vu: { [id]: on ? todayISO() : null } });

/* ---------- Réglages simples ---------- */
export const pref = (k, def) => { const v = (get("cfg").pr || EMPTY)[k]; return v === undefined || v === null ? def : v; };
export const setPref = (k, v) => setCfg({ pr: { [k]: v } });

/* ---------- Sauvegarde ---------- */
export const backupText = () => JSON.stringify({ app: "verdict", v: 2, le: new Date().toISOString(), profil: pid, docs: Store.exportAll() });
/** Restaure une sauvegarde. v2 : tout est remplacé. v1 (avant la refonte) : ses documents sont remis tels quels dans le compte,
 *  sans effacer la progression de la nouvelle version (ils ne sont plus lus par l'appli). */
export function restoreBackup(text) {
  let r = null;
  try { r = JSON.parse(text); } catch (e) { r = null; }
  if (!r || r.app !== "verdict" || !isObj(r.docs)) return { ok: false, msg: "Ce texte n'est pas une sauvegarde de Verdict." };
  const old = !(Number(r.v) >= 2);
  if (!old) for (const id of Store.ids()) if (!(id in r.docs)) Store.replace(id, {});
  let n = 0;
  for (const id in r.docs) if (isObj(r.docs[id])) { Store.replace(id, clone(r.docs[id])); n++; }
  return { ok: true, old, n, msg: old ? `Ancienne sauvegarde restaurée (${n} documents) : elle est remise dans ton compte, à l'abri. La nouvelle version repart de zéro et n'efface rien.` : `Sauvegarde restaurée (${n} documents).` };
}
/** Efface la progression du profil actif (rien d'autre). */
export function resetProfile() {
  const pre = `p_${pid}_`;
  for (const id of Store.ids()) if (id.startsWith(pre) && id !== D("cfg")) Store.replace(id, {});
}
