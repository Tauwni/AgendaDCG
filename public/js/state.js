// Verdict · compte, modèle d'horaires et progression personnelle.
// Les données du compte sont dans des documents préfixés « p_<espace>_ » :
// cfg (réglages, horaires, congés), t (état des tâches et des étapes), d-AAAA-MM (journées figées),
// ctl (contrôles et devoirs), k (cartes), err (carnet d'erreurs), calc (calcul du jour), tro (trophées).
// Les données des versions précédentes (prefs, chap, d-…) restent dans le compte et dans la sauvegarde, sans être lues.
import * as Store from "./store.js";
import { C, jour1 } from "./content.js";
import { todayISO, isObj, clone } from "./util.js";

const EMPTY = Object.freeze({});
/* Tout est rattaché au COMPTE connecté. L'espace de rangement est écrit dans le document « moi » du compte :
 * « compte » pour un compte neuf ; « tony », « ethan » ou « c… » pour un compte ouvert avant la 13.2 (sa progression reste où elle est).
 * Le modèle d'horaires (Tony, Ethan, ou personnel) n'est qu'un réglage : en changer ne change ni de compte ni de progression. */
export const profileId = () => Store.get("moi").pid || null;
export const D = (name) => `p_${profileId()}_${name}`;
export const get = (name) => (profileId() ? Store.get(D(name)) : EMPTY);
export const patch = (name, p) => { if (profileId()) Store.patch(D(name), p); };

export const models = () => ((C.prof && C.prof.profils) || []);
const model = (id) => models().find((p) => p.id === id) || null;
const createdName = (id) => ((Store.get("profils").p || EMPTY)[id] || {}).prenom || "";

/** Premier choix du modèle sur un compte neuf. Le jour de la création est le Jour 1. */
export function initAccount(m, cfg = {}) {
  Store.patch("moi", { pid: "compte", at: Date.now() });
  const t = todayISO(), j = jour1();
  Store.patch("p_compte_cfg", { jour1: t > j ? t : j, couleur: "vert", mods: [{ du: "0000-00-00", m: m || null }], ...cfg });
}
/** Suite des modèles suivis par le compte : [{ du, m }]. */
function segments() {
  const cfg = get("cfg"), id = profileId();
  return Array.isArray(cfg.mods) && cfg.mods.length ? cfg.mods : [{ du: "0000-00-00", m: model(id) ? id : null }];
}
/** Suivre un autre modèle (ou null : horaires personnels) à partir d'une date ; le passé ne change pas. */
export function setModele(m, du = todayISO()) {
  const p = profile(), cfg = p.cfg, drop = {};
  for (const [id, x] of Object.entries(cfg.periodes || EMPTY)) if (x && !x.x && x.du >= du) drop[id] = { x: 1 };
  patch("cfg", { couleur: p.couleur, jour1: p.jour1, mods: [...segments().filter((s) => s.du < du), { du, m: m || null }], periodes: drop });
}
/** Autres progressions rangées sur ce compte (avant la 13.2, chaque profil avait la sienne). */
export function otherSpaces() {
  const out = [];
  for (const id of Store.ids()) {
    const x = /^p_(.+)_t$/.exec(id);
    if (!x || x[1] === profileId()) continue;
    const n = Object.values(Store.get(id).k || EMPTY).filter((s) => s && s.e).length;
    if (n) out.push({ id: x[1], nom: x[1] === "compte" ? "Mon compte" : (model(x[1]) || {}).prenom || createdName(x[1]) || x[1], n });
  }
  return out;
}
export const useSpace = (id) => Store.patch("moi", { pid: id, at: Date.now() });

/** Réglages effectifs du compte : modèle suivi (profils.json) + réglages enregistrés (cfg). */
export function profile() {
  const id = profileId();
  if (!id) return null;
  const cfg = get("cfg"), segs = segments(), today = todayISO(), periodes = [], conges = [], fixes = [];
  let cur = segs[0].m;
  segs.forEach((s, i) => {
    if (s.du <= today) cur = s.m;
    const b = model(s.m), end = (segs[i + 1] || {}).du || "9999-12-31";
    if (!b) return;
    const list = b.periodes.slice().sort((x, y) => (x.du < y.du ? -1 : 1)), k = list.filter((p) => p.du <= s.du).pop();
    if (k) periodes.push({ ...k, du: s.du });
    for (const p of list) if (p !== k && p.du > s.du && p.du < end) periodes.push(p);
    (b.conges || []).forEach((c, j) => { const cid = (i ? "b" + i + "-" : "b") + j; if (c.au >= s.du && c.du < end && !(cfg.congesX || EMPTY)[cid]) conges.push({ ...c, id: cid, du: c.du > s.du ? c.du : s.du }); });
    for (const f of b.fixes || []) fixes.push({ ...f, du: s.du, avant: end });
  });
  periodes.push(...Object.values(cfg.periodes || EMPTY).filter((x) => x && !x.x));
  periodes.sort((a, b) => (a.du < b.du ? -1 : a.du > b.du ? 1 : 0));
  for (const [cid, x] of Object.entries(cfg.conges || EMPTY)) if (x && !x.x) conges.push({ id: cid, ...x });
  fixes.push(...Object.values(cfg.fixes || EMPTY).filter((x) => x && !x.x));
  const base = model(cur), legacy = model(id), ses = Store.session();
  return {
    id, modele: cur, base, cfg, periodes, conges, fixes,
    prenom: (ses && !Store.hasClaude() && ses.pseudo) || cfg.prenom || (legacy && legacy.prenom) || createdName(id) || "Moi",
    couleur: cfg.couleur || (legacy && legacy.couleur) || "vert",
    jour1: cfg.jour1 || (legacy && legacy.jour1) || jour1(),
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
export const backupText = () => JSON.stringify({ app: "verdict", v: 2, le: new Date().toISOString(), profil: profileId(), docs: Store.exportAll() });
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
  const pre = `p_${profileId()}_`;
  for (const id of Store.ids()) if (id.startsWith(pre) && id !== D("cfg")) Store.replace(id, {});
}
