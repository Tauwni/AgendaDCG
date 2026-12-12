// Verdict · contenu rangé à part du code : data/index.json, data/calendrier.json, data/modeles.json,
// et un fichier JSON par chapitre, chargé seulement quand on ouvre sa matière.
import { addDaysISO, eachDay, daysBetween } from "./util.js";

const CACHE = "verdict-contenu-v1";
export const C = { index: null, cal: null, mod: null, calMap: {}, chapters: {}, annales: {}, rev: 0 };
export const SUBJECTS = ["so", "fs", "fi", "cp"];
const FALLBACK = {
  so: { id: "so", ue: "UE2", nom: "Droit des sociétés", court: "Sociétés" },
  fs: { id: "fs", ue: "UE4", nom: "Droit fiscal", court: "Fiscal" },
  fi: { id: "fi", ue: "UE6", nom: "Finance d'entreprise", court: "Finance" },
  cp: { id: "cp", ue: "UE10", nom: "Comptabilité approfondie", court: "Compta appro" },
};
export const subj = (m) => (C.index && C.index.matieres.find((x) => x.id === m)) || FALLBACK[m] || { id: m, nom: m === "mix" ? "Toutes matières" : m === "dev" ? "Devoirs" : "", court: m === "mix" ? "Toutes" : m === "dev" ? "Devoirs" : "" };
export const subjName = (m) => subj(m).nom;
export const subjShort = (m) => subj(m).court;

async function getJSON(path) {
  const r = await fetch(path, { cache: "no-cache" });
  if (!r.ok) throw new Error(path + " : " + r.status);
  return r.json();
}
function apply(x) {
  C.index = x.index; C.cal = x.cal; C.mod = x.mod;
  const map = {};
  for (const p of x.cal.plages || []) for (const d of eachDay(p.du, p.au)) map[d] = { type: p.type, matieres: p.matieres || null, note: p.note || "" };
  for (const j of x.cal.jours || []) map[j.date] = { type: j.type, matieres: j.matieres || null, note: j.note || "", modele: j.modele || null };
  C.calMap = map;
  C.rev++;
}
export async function loadBase(onUpdate) {
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE) || "null"); } catch (e) { cached = null; }
  if (cached && cached.index && cached.cal && cached.mod) apply(cached);
  const fresh = Promise.all([getJSON("data/index.json"), getJSON("data/calendrier.json"), getJSON("data/modeles.json")])
    .then(([index, cal, mod]) => {
      const x = { index, cal, mod };
      const same = cached && JSON.stringify(cached) === JSON.stringify(x);
      if (!same) { apply(x); try { localStorage.setItem(CACHE, JSON.stringify(x)); } catch (e) { /* plein */ } if (cached && onUpdate) onUpdate(); }
      return true;
    });
  if (cached && cached.index) { fresh.catch(() => {}); return; }
  await fresh;
}

/* ---------- Chapitres ---------- */
export function indexChapters(m) {
  const s = C.index && C.index.matieres.find((x) => x.id === m);
  return s ? s.chapitres : [];
}
/* ---------- Sujets d'avant la réforme (2019 et avant, sujet zéro de 2019) : écartés partout ---------- */
const PRE_REF = /^(so|fs|fi|cp)-(20(0\d|1\d)|sz)-/;
/** Une question d'annales d'avant la réforme (session 2019 ou plus ancienne, ancien sujet zéro). */
export const preReform = (q) => !!q && ((Number(q.annee) > 0 && Number(q.annee) < 2020) || PRE_REF.test(String(q.id || q.ref || "")));
/** Retire d'un texte les renvois à l'ancien sujet zéro ou à une session 2019. */
const OLD_TXT = [/\s*;\s*(?:session\s+)?2019, dossier \d+, question [\d.]+/gi, /\b2019, dossier \d+, question [\d.]+\s*;\s*/gi];
const cleanTxt = (t) => typeof t === "string" ? OLD_TXT.reduce((x, re) => x.replace(re, ""), t) : t;
function cleanAnnales(x) {
  if (!x || !Array.isArray(x.questions)) return x;
  return { ...x, questions: x.questions.filter((q) => !preReform(q)), sessions: (x.sessions || []).filter((y) => !/^(19|20(0|1))\d$|^2019|^sujet zéro$/i.test(String(y))), autres: (x.autres || []).filter((a) => !/2019/.test(a)), manquantes: (x.manquantes || []).filter((a) => !/2019/.test(String(a))) };
}
// Chapitres dont les 4 PDF (fiche, déjà tombé, sujet, corrigé) sont dans docs/ même si leur fichier ne les cite pas.
const DOCS_ALL = /^fi-0[1-7]$/;
export function cleanChapter(d) {
  if (!d || typeof d !== "object") return d;
  if (!d.pdf && DOCS_ALL.test(d.id || "")) d.pdf = Object.fromEntries(["fiche", "tombe", "sujet", "corrige"].map((k) => [k, `docs/${d.id}-${k}.pdf`]));
  if (Array.isArray(d.deja_tombe)) d.deja_tombe = d.deja_tombe.filter((t) => !preReform(t)).map((t) => ({ ...t, question: cleanTxt(t.question), texte: cleanTxt(t.texte) }));
  // Renvois aux questions d'annales (listes d'identifiants) : on enlève ceux d'avant la réforme.
  const walk = (o) => {
    if (Array.isArray(o)) { for (let i = o.length - 1; i >= 0; i--) { if (typeof o[i] === "string" && PRE_REF.test(o[i])) o.splice(i, 1); else walk(o[i]); } }
    else if (o && typeof o === "object") for (const k in o) walk(o[k]);
  };
  walk(d);
  return d;
}
/** Nombre de questions officielles (depuis 2020) tombées sur un chapitre : sert à passer d'abord ce qui tombe le plus. */
export function tombeCount(id) {
  const d = contentOf(id);
  let n = d && Array.isArray(d.deja_tombe) ? d.deja_tombe.filter((t) => !t.sous || t.sous === id || d.id === id).length : 0;
  const m = id.split("-")[0], idx = C.annales[m];
  if (idx && Array.isArray(idx.questions)) n += idx.questions.filter((q) => Array.isArray(q.chapitres) && q.chapitres.includes(id) && !(d && (d.deja_tombe || []).some((t) => t.ref === q.id))).length;
  return n;
}
/** Charge les fichiers de contenu d'une matière (fiches, cartes, déjà tombé). */
const tried = new Set(), loading = {};
export const triedChapter = (id) => tried.has(id);
export function loadSubject(m) {
  const list = indexChapters(m).filter((c) => c.contenu && !tried.has(c.id));
  if (!list.length) return loading[m] || Promise.resolve(true);
  for (const c of list) tried.add(c.id);
  loading[m] = Promise.all(list.map((c) => getJSON(`data/${m}/${c.fichier || c.id + ".json"}`)
    .then((data) => { C.chapters[c.id] = cleanChapter(data); })
    .catch(() => { C.chapters[c.id] = null; })))
    .then(() => { C.rev++; return true; });
  return loading[m];
}
export function contentOf(id) {
  if (C.chapters[id]) return C.chapters[id];
  for (const m of SUBJECTS) for (const c of indexChapters(m)) if (Array.isArray(c.sous) && c.sous.some((x) => x.id === id)) return C.chapters[c.id] || null;
  return null;
}
/** Matière d'un chapitre ou d'un sous-chapitre. */
export function subjectOfChapter(id) {
  for (const m of SUBJECTS) for (const c of indexChapters(m)) if (c.id === id || (Array.isArray(c.sous) && c.sous.some((x) => x.id === id))) return m;
  return null;
}
/** Index des annales officielles d'une matière (data/annales/<m>.json), chargé à la demande. */
const annalesP = {};
export function loadAnnales(m) {
  const path = C.index && C.index.annales && C.index.annales[m];
  if (!path) return Promise.resolve(null);
  if (!annalesP[m]) annalesP[m] = getJSON(path).then((x) => { C.annales[m] = cleanAnnales(x); C.rev++; return C.annales[m]; }).catch(() => { C.annales[m] = null; return null; });
  return annalesP[m];
}
/** Charge le contenu de toutes les matières (recherche, pile du jour). */
export const loadAll = () => Promise.all(SUBJECTS.map(loadSubject));
export const calDay = (d) => C.calMap[d] || null;
export function phaseOf(d) {
  const ph = C.cal.phases;
  for (const p of ph) if (d >= p.du && d <= p.au) return p;
  return d < ph[0].du ? ph[0] : ph[ph.length - 1];
}
export const objectif = () => (C.cal && C.cal.objectif) || "2027-06-01";
/** Mode examens : les 15 jours avant la première épreuve, plus de nouveau chapitre ni de nouvelle carte, seulement des annales et du déjà tombé. */
export function examWindow() {
  const ds = ((C.cal && C.cal.epreuves) || []).map((e) => e.date).filter(Boolean).sort();
  const first = ds[0] || objectif(), last = ds[ds.length - 1] || objectif();
  return { start: addDaysISO(first, -15), first, last };
}
export const examMode = (d) => { const w = examWindow(); return d >= w.start && d <= w.last; };
export const startDate = () => (C.cal && C.cal.debut) || "2026-11-30";
export const weekIndex = (monday) => Math.floor(daysBetween(startDate(), monday) / 7);
export { addDaysISO };
