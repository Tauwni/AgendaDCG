// Verdict · contenu commun à toute la classe, rangé à part du code (dossier contenu/, voir MAJ.md).
// programme.json (matières, thèmes, chapitres), calendrier.json (examens, phases, contrôles),
// profils.json (Tony, Ethan et les modèles d'horaires), programme-officiel.json (lignes du programme 2027),
// puis un fichier par chapitre et par thème, chargés au démarrage.
import { addDaysISO, daysBetween } from "./util.js";

const CACHE = "verdict-contenu-v13";
export const C = { prog: null, cal: null, prof: null, off: null, chapters: {}, themes: {}, rev: 0, details: false };
export const SUBJECTS = ["so", "fs", "fi", "cp"];
const FALLBACK = {
  so: { id: "so", ue: "UE 2", nom: "Droit des sociétés", court: "Sociétés", rangement: "forme juridique", themes: [] },
  fs: { id: "fs", ue: "UE 4", nom: "Droit fiscal", court: "Fiscal", rangement: "impôt", themes: [] },
  fi: { id: "fi", ue: "UE 6", nom: "Finance d'entreprise", court: "Finance", rangement: "thème", themes: [] },
  cp: { id: "cp", ue: "UE 10", nom: "Comptabilité approfondie", court: "Compta appro", rangement: "thème", themes: [] },
};
const EXTRA = { mix: { nom: "Toutes matières", court: "Mix" }, gen: { nom: "Organisation", court: "Organisation" } };
export const subj = (m) => (C.prog && (C.prog.matieres || []).find((x) => x.id === m)) || FALLBACK[m] || EXTRA[m] || { id: m, nom: "", court: "" };
export const subjName = (m) => subj(m).nom;
export const subjShort = (m) => subj(m).court;
export const subjUE = (m) => subj(m).ue || "";

async function getJSON(path) {
  const r = await fetch(path, { cache: "no-cache" });
  if (!r.ok) throw new Error(path + " : " + r.status);
  return r.json();
}
function apply(x) { C.prog = x.prog; C.cal = x.cal; C.prof = x.prof; C.off = x.off || { lignes: [] }; index(); C.rev++; }

/* ---------- Index : thèmes et chapitres, dans l'ordre du cours ---------- */
let IDX = { chap: {}, theme: {}, bySubject: {} };
function index() {
  const chap = {}, theme = {}, bySubject = {};
  for (const m of SUBJECTS) {
    const s = subj(m), themes = (s.themes || []).slice().sort((a, b) => (a.ordre || 0) - (b.ordre || 0));
    const list = [];
    themes.forEach((t, ti) => {
      theme[t.id] = { ...t, m, ti };
      (t.chapitres || []).slice().sort((a, b) => (a.ordre || 0) - (b.ordre || 0)).forEach((c, ci) => {
        const x = { ...c, m, theme: t.id, themeNom: t.nom, ti, ci };
        chap[c.id] = x; list.push(x);
      });
    });
    // Ordre du cours : « ordreCours » s'il est donné, sinon l'ordre des thèmes puis des chapitres.
    list.sort((a, b) => (a.ordreCours != null && b.ordreCours != null ? a.ordreCours - b.ordreCours : a.ti - b.ti || a.ci - b.ci));
    bySubject[m] = { themes: themes.map((t) => theme[t.id]), chapters: list };
  }
  IDX = { chap, theme, bySubject };
}
export const themesOf = (m) => (IDX.bySubject[m] || { themes: [] }).themes;
export const chaptersOf = (m) => (IDX.bySubject[m] || { chapters: [] }).chapters;
export const chaptersOfTheme = (tid) => chaptersOf((IDX.theme[tid] || {}).m).filter((c) => c.theme === tid);
export const allChapters = () => SUBJECTS.flatMap(chaptersOf);
export const chapterMeta = (id) => IDX.chap[id] || null;
export const themeMeta = (id) => IDX.theme[id] || null;
export const chapterData = (id) => C.chapters[id] || null;
export const themeData = (id) => C.themes[id] || null;
export const sujetsComplets = (m) => (subj(m).sujetsComplets || []).slice().sort((a, b) => (b.annee || 0) - (a.annee || 0));

export async function loadBase(onUpdate) {
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE) || "null"); } catch (e) { cached = null; }
  if (cached && cached.prog && cached.cal && cached.prof) apply(cached);
  const fresh = Promise.all(["programme", "calendrier", "profils", "programme-officiel"].map((f) => getJSON(`contenu/${f}.json`).catch((e) => (f === "programme-officiel" ? { lignes: [] } : Promise.reject(e)))))
    .then(([prog, cal, prof, off]) => {
      const x = { prog, cal, prof, off };
      const same = cached && JSON.stringify(cached) === JSON.stringify(x);
      if (!same) { apply(x); try { localStorage.setItem(CACHE, JSON.stringify(x)); } catch (e) { /* plein */ } if (cached && onUpdate) onUpdate(); }
      return loadDetails(onUpdate);
    });
  if (cached && cached.prog) { fresh.catch(() => {}); loadDetails(onUpdate); return; }
  await fresh;
}
/** Fichiers des chapitres et des thèmes marqués « contenu » : chargés une fois, en parallèle. */
const tried = new Set();
export function loadDetails(onUpdate) {
  const jobs = [];
  for (const m of SUBJECTS) {
    for (const t of themesOf(m)) if (t.contenu && !tried.has("t:" + t.id)) {
      tried.add("t:" + t.id);
      jobs.push(getJSON(`contenu/${m}/${t.fichier || t.id + ".json"}`).then((d) => { C.themes[t.id] = d; }).catch(() => { C.themes[t.id] = null; }));
    }
    for (const c of chaptersOf(m)) if (c.contenu && !tried.has("c:" + c.id)) {
      tried.add("c:" + c.id);
      jobs.push(getJSON(`contenu/${m}/${c.fichier || c.id + ".json"}`).then((d) => { C.chapters[c.id] = d; }).catch(() => { C.chapters[c.id] = null; }));
    }
  }
  if (!jobs.length) { C.details = true; return Promise.resolve(true); }
  return Promise.all(jobs).then(() => { C.details = true; C.rev++; if (onUpdate) onUpdate(); return true; });
}

/* ---------- Feuille de route d'un chapitre : étapes à plat, dans l'ordre ---------- */
export function stepsOf(chId) {
  const d = chapterData(chId);
  const fr = d && d.feuille_de_route;
  if (!fr) return [];
  const out = [];
  const seances = Array.isArray(fr.seances) ? fr.seances : [{ num: 1, etapes: fr.etapes || [] }];
  seances.forEach((se, si) => (se.etapes || []).forEach((e, ei) => out.push({
    ...e, id: e.id || `s${si + 1}e${ei + 1}`, seance: se.num || si + 1, seanceTitre: se.titre || "", ord: si * 100 + ei,
    dur: Math.max(5, Number(e.duree) || 30),
  })));
  return out;
}
/** Exercices d'annales d'un thème (onglet Annales). */
export const themeExercises = (tid) => { const d = themeData(tid); return (d && d.annales && Array.isArray(d.annales.exercices)) ? d.annales.exercices : []; };
export const themeEval = (tid) => { const d = themeData(tid); return (d && d.eval) || { exercices: [], sujets: [] }; };

/* ---------- Calendrier ---------- */
export const cal = () => C.cal || {};
export const jour1 = () => cal().jour1 || "2026-12-21";
export const exams = () => (cal().examens || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
export const examOf = (m) => exams().find((e) => e.m === m) || null;
export const phases = () => cal().phases || [];
export function phaseOf(d) {
  const ph = phases();
  for (const p of ph) if (d >= p.du && d <= p.au) return p;
  return ph.length ? (d < ph[0].du ? null : ph[ph.length - 1]) : null;
}
export const isFreeDay = (d) => (cal().joursLibres || []).some((j) => j.date === d);
export const freeDayNote = (d) => ((cal().joursLibres || []).find((j) => j.date === d) || {}).note || "Jour libre";
export const noCourseCal = (d) => (cal().sansCours || []).some((p) => d >= p.du && d <= p.au);
export const courseDays = () => (cal().cours && cal().cours.jours) || [3, 4];
export const sujetZeroOn = (d) => (cal().sujetsZero || []).find((z) => z.date === d) || null;
export const examOn = (d) => exams().find((e) => e.date === d) || null;
/** La prochaine épreuve à partir d'une date (le jour même compte jusqu'à la fin de l'épreuve). */
export const nextExam = (d) => exams().find((e) => e.date >= d) || null;
export const lastSujetZero = () => ((cal().sujetsZero || []).map((z) => z.date).sort().pop()) || "2027-05-21";
export const daysTo = (from, to) => daysBetween(from, to);
export { addDaysISO };

/* ---------- Programme officiel 2027 (Carte du programme) ---------- */
export const officialLines = (m) => ((C.off && C.off.lignes) || []).filter((l) => !m || l.m === m);
