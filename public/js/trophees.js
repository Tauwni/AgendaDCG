// Verdict · trophées : bronze, argent, or, et le platine « Verdict : prêt » quand tous les autres sont obtenus.
// Chaque trophée mesure un vrai progrès ou la régularité (jamais un simple clic). Pas d'XP, pas de niveaux.
// Un trophée obtenu reste acquis : document « tro » = { u: { id: "AAAA-MM-JJ" } }.
import * as Store from "./store.js";
import * as S from "./state.js";
import * as K from "./srs.js";
import * as P from "./plan.js";
import * as X from "./calcul.js";
import * as Carte from "./carte.js";
import { C, SUBJECTS, subjName } from "./content.js";
import { todayISO, addDaysISO, maxISO, eachDay, mondayISO } from "./util.js";

export const TIERS = { bronze: "Bronze", argent: "Argent", or: "Or", platine: "Platine" };

/* ---------- Mesures, recalculées seulement quand les données changent ---------- */
let mk = "", mv = null;
function metrics() {
  const key = Store.revision() + ":" + C.rev + ":" + todayISO();
  if (key === mk && mv) return mv;
  const sk = P.streak();
  let reviews = 0;
  for (const id of Store.ids()) if (/^d-\d{4}-\d{2}$/.test(id)) { const j = Store.get(id).j || {}; for (const d in j) reviews += (j[d] && j[d].fc && j[d].fc.r) || 0; }
  const units = SUBJECTS.flatMap((m) => K.unitsOf(m).map((u) => ({ m, id: u.id })));
  const lvl = Object.fromEntries(units.map((u) => [u.id, K.mastery(u.id).level]));
  const masteredN = units.filter((u) => lvl[u.id] === "maitrise").length;
  const perSubject = SUBJECTS.map((m) => { const us = units.filter((u) => u.m === m); return { m, n: us.length, ok: us.filter((u) => lvl[u.id] === "maitrise").length }; });
  const bestSubject = perSubject.reduce((a, b) => (b.n && b.ok / b.n > (a.n ? a.ok / a.n : 0) ? b : a), { n: 0, ok: 0 });
  const tombe = SUBJECTS.map((m) => {
    const cards = K.cardsOf(m).filter((c) => c.tombe && (!Array.isArray(c.tombe) || c.tombe.length));
    const md = K.matureDays();
    return { m, n: cards.length, ok: cards.filter((c) => { const st = K.cardState(m, c.id); return st && st.s && st.i >= md; }).length, idx: !!(C.index && C.index.annales && C.index.annales[m]) };
  });
  const bestTombe = tombe.filter((t) => t.idx && t.n >= 5).reduce((a, b) => (b.ok / b.n > (a.n ? a.ok / a.n : 0) ? b : a), { n: 0, ok: 0 });
  const hist = K.history();
  const chrono = hist.filter((x) => x.cond === "chrono");
  const blanche = chrono.reduce((mx, x) => Math.max(mx, x.sur ? (20 * x.note) / x.sur : x.note || 0), 0);
  let remontada = false;
  const bySujet = {};
  for (const x of hist.slice().sort((a, b) => (a.at || 0) - (b.at || 0))) if (x.sid) { const prev = bySujet[x.sid]; if (prev != null && x.note - prev >= 4) remontada = true; bySujet[x.sid] = x.note; }
  const errs = Object.values(K.errors()).filter((e) => e && !e.x);
  const cs = X.stats();
  const prog = P.programme();
  const learnedAll = SUBJECTS.filter((m) => prog.per[m].learned > 0).length;
  const reprise = S.pref("reprise", "");
  // Journées et semaines parfaites (toutes les lignes comptées cochées), sur les 60 derniers jours.
  const today = todayISO(), f = P.firstDay();
  let perfectDays = 0, perfectWeek = false;
  if (f <= today) {
    const full = {};
    for (const d of eachDay(maxISO(f, addDaysISO(today, -60)), today)) { const c = P.planDay(d).slots.filter(P.isCounted); full[d] = c.length > 0 && c.every((s) => s.v) ? 1 : c.length ? 0 : 2; if (full[d] === 1) perfectDays++; }
    for (let m = mondayISO(maxISO(f, addDaysISO(today, -60))); m <= addDaysISO(today, -6); m = addDaysISO(m, 7)) {
      let ok = true, any = false;
      for (let i = 0; i < 7; i++) { const v = full[addDaysISO(m, i)]; if (v === undefined || v === 0) { ok = false; break; } if (v === 1) any = true; }
      if (ok && any) { perfectWeek = true; break; }
    }
  }
  // Contrôles : notes saisies, devoirs finis, préparations complètes.
  const notes = Object.values(S.controlsMerged()).filter((c) => c && c.res && c.res.note != null).map((c) => Number(c.res.n20 != null ? c.res.n20 : (20 * c.res.note) / (c.res.sur || 20)));
  let devoirOk = 0, prepOk = 0;
  try {
    const cp = P.controlPlan();
    for (const id in cp.byCtrl) {
      const b = cp.byCtrl[id];
      if (!b.keys.length || b.keys.some((k) => k.slice(0, 10) > today)) continue;
      const all = b.keys.every((k) => { const s = P.planDay(k.slice(0, 10)).slots.find((x) => x.key === k); return s && s.v; });
      if (all) { if (b.type === "devoir") devoirOk++; else prepOk++; }
    }
  } catch (e) { /* plan indisponible */ }
  mv = {
    best: sk.best, cur: sk.cur, reviews, masteredN, bestSubject, bestTombe, chronoN: chrono.length, blanche, remontada,
    errOk: errs.filter((e) => e.ok).length, calcOk: cs.okDaily, calcBest: cs.best, fast3: cs.fast3,
    prog, learnedAll, retour: !!reprise && sk.cur >= 7,
    perfectDays, perfectWeek, notesN: notes.length, noteBest: notes.length ? Math.max(...notes) : 0, devoirOk, prepOk,
  };
  mk = key;
  return mv;
}

/* ---------- La liste ---------- */
const pr = (v, max) => ({ v: Math.min(v, max), max });
export const LIST = [
  { id: "serie-7", tier: "bronze", g: "flame", titre: "Sur les rails", desc: "7 jours de suite avec au moins une ligne tenue.", prog: (x) => pr(x.best, 7) },
  { id: "chap-1", tier: "bronze", g: "book", titre: "Premier chapitre maîtrisé", desc: "Un chapitre au niveau « Maîtrisé ».", prog: (x) => pr(x.masteredN, 1) },
  { id: "cartes-200", tier: "bronze", g: "cards", titre: "Mémoire en marche", desc: "200 réponses à des cartes.", prog: (x) => pr(x.reviews, 200) },
  { id: "calc-10", tier: "bronze", g: "calc", titre: "Calcul mental", desc: "10 calculs du jour justes.", prog: (x) => pr(x.calcOk, 10) },
  { id: "sujet-chrono", tier: "bronze", g: "watch", titre: "Premier chrono", desc: "Un premier sujet fait en conditions d'examen (chrono).", prog: (x) => pr(x.chronoN, 1) },
  { id: "carnet-10", tier: "bronze", g: "notebook", titre: "On ne m'y reprendra plus", desc: "10 erreurs du carnet retravaillées.", prog: (x) => pr(x.errOk, 10) },
  { id: "quatre", tier: "bronze", g: "four", titre: "Les quatre fronts", desc: "Au moins un chapitre appris dans chacune des 4 matières.", prog: (x) => pr(x.learnedAll, 4) },
  { id: "retour", tier: "bronze", hidden: true, g: "loop", titre: "Retour gagnant", desc: "Après une pause, 7 jours de suite tenus.", prog: (x) => pr(x.retour ? 1 : 0, 1) },
  { id: "serie-30", tier: "argent", g: "calendar", titre: "Un mois sans lâcher", desc: "30 jours de suite avec au moins une ligne tenue.", prog: (x) => pr(x.best, 30) },
  { id: "chap-5", tier: "argent", g: "books", titre: "Cinq chapitres maîtrisés", desc: "5 chapitres au niveau « Maîtrisé ».", prog: (x) => pr(x.masteredN, 5) },
  { id: "cartes-1500", tier: "argent", g: "mountain", titre: "Mille cinq cents", desc: "1 500 réponses à des cartes.", prog: (x) => pr(x.reviews, 1500) },
  { id: "calc-30", tier: "argent", g: "calc", titre: "Sans calculatrice", desc: "30 calculs du jour justes.", prog: (x) => pr(x.calcOk, 30) },
  { id: "calc-serie-14", tier: "argent", g: "calendar", titre: "Quinze jours de calcul", desc: "Le calcul du jour fait 14 jours de suite.", prog: (x) => pr(x.calcBest, 14) },
  { id: "sang-froid", tier: "argent", hidden: true, g: "bolt", titre: "Sang-froid", desc: "Un calcul de niveau 3 juste en moins de 3 minutes.", prog: (x) => pr(x.fast3 ? 1 : 0, 1) },
  { id: "remontada", tier: "argent", hidden: true, g: "trend", titre: "Remontada", desc: "Refaire un sujet et gagner au moins 4 points.", prog: (x) => pr(x.remontada ? 1 : 0, 1) },
  { id: "serie-100", tier: "or", g: "hundred", titre: "Cent jours", desc: "100 jours de suite avec au moins une ligne tenue.", prog: (x) => pr(x.best, 100) },
  { id: "matiere", tier: "or", g: "crown", titre: "Une matière entière", desc: "Tous les chapitres d'une matière (au moins 3) au niveau « Maîtrisé ».", prog: (x) => (x.bestSubject.n >= 3 ? pr(x.bestSubject.ok, x.bestSubject.n) : pr(x.bestSubject.ok || 0, Math.max(3, x.bestSubject.n || 3))) },
  { id: "blanche-12", tier: "or", g: "paper", titre: "Épreuve blanche réussie", desc: "Un sujet en chrono noté 12/20 ou plus.", prog: (x) => ({ v: Math.min(12, Math.floor(x.blanche * 10) / 10), max: 12 }) },
  { id: "tombe", tier: "or", g: "target", titre: "Rien ne me surprendra", desc: "Toutes les notions « Déjà tombé » d'une matière maîtrisées (cartes mûres).", prog: (x) => (x.bestTombe.n ? pr(x.bestTombe.ok, x.bestTombe.n) : pr(0, 1)) },
  { id: "programme", tier: "or", g: "cap", titre: "Tout le programme vu", desc: "Tous les chapitres des 4 matières appris (au moins 20).", prog: (x) => pr(x.prog.learned, Math.max(20, x.prog.total)) },
  { id: "serie-14", tier: "bronze", g: "flame", titre: "Deux semaines", desc: "14 jours de suite avec au moins une ligne tenue.", prog: (x) => pr(x.best, 14) },
  { id: "jour-parfait", tier: "bronze", g: "check", titre: "Journée parfaite", desc: "Toutes les lignes d'une journée cochées.", prog: (x) => pr(x.perfectDays, 1) },
  { id: "premiere-note", tier: "bronze", g: "gavel", titre: "Premier verdict", desc: "La note d'un contrôle ou d'un DST saisie.", prog: (x) => pr(x.notesN, 1) },
  { id: "devoir", tier: "bronze", g: "paper", titre: "Devoir rendu", desc: "Toutes les séances d'un devoir à rendre faites.", prog: (x) => pr(x.devoirOk, 1) },
  { id: "semaine-parfaite", tier: "argent", g: "calcheck", titre: "Semaine parfaite", desc: "Une semaine entière, du lundi au dimanche, toutes lignes cochées.", prog: (x) => pr(x.perfectWeek ? 1 : 0, 1) },
  { id: "prepare", tier: "argent", g: "target", titre: "Préparé à fond", desc: "Toutes les séances de préparation d'un contrôle faites avant le jour J.", prog: (x) => pr(x.prepOk, 1) },
  { id: "note-15", tier: "argent", g: "star", titre: "Au-dessus de 15", desc: "Un contrôle noté 15/20 ou plus.", prog: (x) => ({ v: Math.min(15, Math.floor(x.noteBest * 10) / 10), max: 15 }) },
  { id: "carnet-50", tier: "argent", g: "notebook", titre: "Carnet bien tenu", desc: "50 erreurs du carnet retravaillées.", prog: (x) => pr(x.errOk, 50) },
  { id: "note-20", tier: "or", hidden: true, g: "crown", titre: "Vingt sur vingt", desc: "La note parfaite à un contrôle.", prog: (x) => pr(x.noteBest >= 20 ? 1 : 0, 1) },
  { id: "cartes-5000", tier: "or", g: "mountain", titre: "Cinq mille", desc: "5 000 réponses à des cartes.", prog: (x) => pr(x.reviews, 5000) },
  { id: "calc-serie-30", tier: "or", g: "calc", titre: "Un mois de calcul", desc: "Le calcul du jour fait 30 jours de suite.", prog: (x) => pr(x.calcBest, 30) },
  { id: "calc-100", tier: "or", g: "calc", titre: "Calculateur de l'UE4", desc: "100 calculs du jour justes.", prog: (x) => pr(x.calcOk, 100) },
];
export const PLATINE = { id: "platine", tier: "platine", g: "gavel", titre: "Verdict : prêt", desc: "Tous les autres trophées obtenus et 100 % de la Carte du programme au niveau Maîtrisé : prêt pour le 24 mai." };

export const unlocked = () => Store.get("tro").u || {};
export function status() {
  const x = metrics(), u = unlocked();
  const rows = LIST.map((t) => { const p = t.prog(x); return { ...t, ...p, done: !!u[t.id], date: u[t.id] || null, ready: p.v >= p.max }; });
  const n = rows.filter((r) => r.done).length;
  const plat = { ...PLATINE, v: n, max: LIST.length, done: !!u.platine, date: u.platine || null, ready: n === LIST.length };
  return { rows, plat, count: n + (plat.done ? 1 : 0), total: LIST.length + 1 };
}

/** Enregistre les trophées nouvellement obtenus ; rend leur liste (pour l'animation). */
export function tick() {
  if (!Store.Sync.loaded) return [];
  const s = status(), fresh = s.rows.filter((r) => r.ready && !r.done);
  const today = todayISO(), add = {};
  for (const r of fresh) add[r.id] = today;
  const allDone = s.rows.every((r) => r.done || add[r.id]);
  // Platine : tous les trophées et toute la Carte du programme au niveau « Maîtrisé ».
  if (allDone && Carte.ready() && !s.plat.done) { add.platine = today; fresh.push(s.plat); }
  if (fresh.length) Store.patch("tro", { u: add });
  return fresh;
}
export const subjectLabel = (m) => subjName(m);
