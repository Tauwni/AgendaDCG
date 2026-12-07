// Verdict · lecture et écriture des données du compte, par petits morceaux.
// Documents : prefs, chap, tpl (semaine type et créneaux récurrents), rot, moves, ctrl, et un document par mois (d-AAAA-MM) pour les journées.
import * as Store from "./store.js";
import { todayISO } from "./util.js";
import { C, indexChapters, SUBJECTS } from "./content.js";

const EMPTY = Object.freeze({});
const monthDoc = (d) => "d-" + d.slice(0, 7);

/* ---------- Réglages ---------- */
export const prefs = () => Store.get("prefs");
export const pref = (k, def) => { const v = prefs()[k]; return v === undefined || v === null ? def : v; };
export const setPref = (k, v) => Store.patch("prefs", { [k]: v });
export const DEFAULT_TRIGGER = "Quand j'ai fini de manger, je pose mon téléphone dans une autre pièce, j'ouvre Verdict et je lance le minuteur.";
/** Règles de départ par moment : une phrase « quand… je… » qui colle à la journée. */
export const RULE_CTX = [
  ["soir", "Soir après l'entreprise", "Quand j'ai fini de manger, je pose mon téléphone dans une autre pièce, j'ouvre Verdict et je lance le minuteur."],
  ["ecole", "Jour d'école", "Dès que je rentre de l'école, avant de m'asseoir sur le canapé, je fais le « à chaud » (10 min). Après manger, je lance la séance du soir."],
  ["weekend", "Week-end", "Après la salle et la douche, à 10 h je m'installe au bureau avec mon café et je lance la première séance. L'après-midi après la dernière coche est libre."],
  ["conge", "Congé ou férié", "À 10 h, je m'installe au bureau pour la séance du matin. Une fois cochée, la journée est à moi jusqu'à 14 h."],
];
export const ruleCtx = (type) => (type === "cours" ? "ecole" : type === "samedi" || type === "dimanche" ? "weekend" : type === "conge" || type === "ferie" || type === "repos" ? "conge" : "soir");
export function ruleFor(type) {
  const k = ruleCtx(type), mine = (pref("regles", {}) || {})[k];
  if (typeof mine === "string") return mine;
  if (k === "soir") { const old = pref("declencheur", null); if (typeof old === "string") return old; }
  return RULE_CTX.find((x) => x[0] === k)[2];
}

/* ---------- Journées ---------- */
export function dayRec(d) { const m = Store.get(monthDoc(d)); return (m.j && m.j[d]) || EMPTY; }
export const patchDay = (d, p) => Store.patch(monthDoc(d), { j: { [d]: p } });
export function checkOf(d, id) { const c = dayRec(d).c; return (c && c[id] && c[id].v) || 0; }
export function setCheck(d, slot, v) {
  patchDay(d, { c: { [slot.id]: { v, at: Date.now(), m: slot.subject || "", min: v === 2 ? 5 : v ? slot.dur || 0 : 0 } } });
}
export function noteOf(d, id) { const n = dayRec(d).n; return (n && n[id]) || ""; }
export const setNote = (d, id, text) => patchDay(d, { n: { [id]: text } });
export const setDayType = (d, t, m) => patchDay(d, { t: t || null, m: m || null });
export const setDayLock = (d, on) => patchDay(d, { lk: on ? 1 : 0 });
export const setEnergy = (d, e) => patchDay(d, { en: e || null });
export const overrideSlot = (d, id, o) => patchDay(d, { o: { [id]: o } });
export const addCustomSlot = (d, id, c) => patchDay(d, { a: { [id]: c } });

/* ---------- Semaine type (versions datées) ---------- */
export const tplVersions = () => Store.get("tpl").v || EMPTY;
export const saveTemplate = (from, key, slots) => Store.patch("tpl", { v: { [from]: { [key]: slots } } });
/** Annuler une modification de la semaine type : on remet toutes les versions telles qu'elles étaient. */
export const restoreTemplates = (v) => Store.replace("tpl", { ...Store.get("tpl"), v: v || {} });
/** Créneaux qui reviennent chaque semaine : { jours, du, au, debut, duree, type, matiere, titre… }. */
export const recurring = () => Store.get("tpl").r || EMPTY;
export const putRecurring = (id, c) => Store.patch("tpl", { r: { [id]: c } });

/* ---------- Rotation figée par semaine ---------- */
export function rotStored(monday) { const w = Store.get("rot").w; return (w && w[monday]) || null; }
export const setRot = (monday, map) => Store.patch("rot", { w: { [monday]: map } });

/* ---------- Reports automatiques et imprévus ---------- */
export const moves = () => Store.get("moves").m || EMPTY;
export const putMove = (id, rec) => Store.patch("moves", { m: { [id]: rec } });
export const putMoves = (map) => Store.patch("moves", { m: map });

/* ---------- Contrôles de l'UFA ---------- */
export const controls = () => Store.get("ctrl").c || EMPTY;
export const putControl = (id, c) => Store.patch("ctrl", { c: { [id]: c } });
/** Les contrôles communs du calendrier de l'UFA (toute la classe) complétés ou remplacés par ceux de l'appli. */
export function controlsMerged() {
  const all = {};
  for (const c of (C.cal && C.cal.controles) || []) if (c && c.id) all[c.id] = { ...c, cal: true };
  for (const [id, c] of Object.entries(controls())) if (c) all[id] = { ...(all[id] || {}), ...c };
  return all;
}

/* ---------- Chapitres : état (À faire, En cours, Appris, Revu) ---------- */
// Tous les chapitres envoyés ont été vus en cours : on part de là. « En révision » = celui qu'on travaille en ce moment.
export const STATE_NAMES = ["Vu en cours", "En révision", "Appris", "Revu"];
export function chapState(id) { const c = Store.get("chap").c; return (c && c[id]) || EMPTY; }
export function setChapState(id, s) {
  const cur = chapState(id), today = todayISO();
  const rec = { s, d: s ? today : null, at: Date.now() };
  if (s >= 2 && !cur.ap) rec.ap = today;
  if (s < 2) rec.ap = null;
  Store.patch("chap", { c: { [id]: rec } });
}
/** Annuler : remet l'enregistrement précédent tel quel (dates comprises). */
export const restoreChapState = (id, was) => Store.patch("chap", { c: { [id]: { s: was.s || 0, d: was.d || null, ap: was.ap || null, at: Date.now() } } });
export function persoChapters(m) {
  const p = Store.get("chap").perso || EMPTY;
  return Object.entries(p).filter(([, c]) => c && !c.x && c.m === m).map(([id, c]) => ({ id, num: c.num || "", titre: c.titre || "Chapitre", perso: true, contenu: false }));
}
export const addPersoChapter = (id, m, titre, num) => Store.patch("chap", { perso: { [id]: { m, titre, num: num || "", at: Date.now() } } });
export const removePersoChapter = (id) => Store.patch("chap", { perso: { [id]: { x: 1 } } });
export const allChapters = (m) => [...indexChapters(m), ...persoChapters(m)];
export function chapterById(id) {
  for (const m of SUBJECTS) for (const c of allChapters(m)) {
    if (c.id === id) return { ...c, m };
    if (Array.isArray(c.sous)) { const s = c.sous.find((x) => x.id === id); if (s) return { ...s, m, parent: c.id, contenu: c.contenu, parentTitre: c.titre }; }
  }
  return null;
}
/** Un chapitre est appris quand il est marqué Appris ou Revu, ou quand tous ses sous-chapitres le sont. */
export function chapLearned(ch) {
  if (chapState(ch.id).s >= 2) return true;
  return Array.isArray(ch.sous) && ch.sous.length > 0 && ch.sous.every((x) => chapState(x.id).s >= 2);
}
/** Séances du soir d'un chapitre faites (index → date). */
export const sessionsDone = (id) => (Store.get("chap").se || EMPTY)[id] || EMPTY;
export const setSessionDone = (id, i, on) => Store.patch("chap", { se: { [id]: { [i]: on ? todayISO() : null } } });
