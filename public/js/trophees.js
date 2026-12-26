// Verdict · trophées : bronze, argent, or, et le platine « Verdict : prêt » (100 % des lignes du programme officiel au niveau Maîtrisé).
// Chaque trophée mesure un vrai progrès ou la régularité. Pas d'XP, pas de niveaux.
// Un trophée obtenu reste acquis (document « tro » du profil : { u: { id: "AAAA-MM-JJ" } }). La v13 repart de zéro.
import * as Store from "./store.js";
import * as S from "./state.js";
import * as K from "./srs.js";
import * as P from "./plan.js";
import * as X from "./calcul.js";
import { C, SUBJECTS, chaptersOf, officialLines } from "./content.js";
import { todayISO } from "./util.js";

export const TIERS = { bronze: "Bronze", argent: "Argent", or: "Or", platine: "Platine" };

let mk = "", mv = null;
export function metrics() {
  const key = S.profileId() + ":" + Store.revision() + ":" + C.rev + ":" + todayISO();
  if (key === mk && mv) return mv;
  const sk = P.streak(), st = Object.entries(S.statusMap());
  const ok = st.filter(([, s]) => s && s.e === "ok"), okKeys = new Set(ok.map(([k]) => k));
  const per = SUBJECTS.map((m) => { const chs = chaptersOf(m); return { m, n: chs.length, ok: chs.filter((c) => P.isLearned(c.id)).length }; });
  const lines = officialLines().filter((l) => l.dansMonCours !== false);
  const lvl = lines.map((l) => P.lineLevel(l));
  const cs = X.stats();
  let devoir = 0;
  for (const c of P.datedControls()) if (c.type === "devoir" && [...okKeys].some((k) => k.startsWith(`dv:${c.id}:`)) && ![...Array(Number(c.seances) || 3).keys()].some((i) => !okKeys.has(`dv:${c.id}:${i + 1}`))) devoir++;
  mv = {
    best: sk.best, reviews: K.reviewsTotal(), learned: per.reduce((a, x) => a + x.ok, 0), learnedAll: per.filter((x) => x.ok > 0).length,
    fullSubject: per.some((x) => x.n >= 3 && x.ok === x.n), bestSub: per.reduce((a, b) => (b.n && b.ok / b.n >= (a.n ? a.ok / a.n : 0) ? b : a), { n: 0, ok: 0 }),
    steps: ok.filter(([k]) => k.startsWith("st:")).length, annales: ok.filter(([k]) => k.startsWith("ex:") || k.startsWith("ep:")).length,
    sujets: ok.filter(([k, s]) => k.startsWith("sc:") || (s && (s.ty === "sujet" || s.ty === "zero" || s.ty === "blanc"))).length,
    errOk: K.errors().filter((e) => e.ok).length, calcOk: cs.okDaily, calcBest: cs.best, devoir,
    linesN: lines.length, maitrise: lvl.filter((x) => x >= 4).length, reussi: lvl.filter((x) => x >= 3).length,
  };
  mk = key;
  return mv;
}
const pr = (v, max) => ({ v: Math.min(v, max), max });
export const LIST = [
  { id: "serie-7", tier: "bronze", g: "flame", titre: "Sur les rails", desc: "7 jours de suite avec au moins une tâche faite.", prog: (x) => pr(x.best, 7) },
  { id: "serie-14", tier: "bronze", g: "flame", titre: "Deux semaines", desc: "14 jours de suite.", prog: (x) => pr(x.best, 14) },
  { id: "chap-1", tier: "bronze", g: "book", titre: "Premier chapitre appris", desc: "Toute la feuille de route d'un chapitre faite.", prog: (x) => pr(x.learned, 1) },
  { id: "quatre", tier: "bronze", g: "four", titre: "Les quatre fronts", desc: "Au moins un chapitre appris dans chacune des 4 matières.", prog: (x) => pr(x.learnedAll, 4) },
  { id: "cartes-200", tier: "bronze", g: "cards", titre: "Mémoire en marche", desc: "200 réponses à des cartes.", prog: (x) => pr(x.reviews, 200) },
  { id: "calc-10", tier: "bronze", g: "calc", titre: "Calcul à la main", desc: "10 calculs fiscaux du jour justes.", prog: (x) => pr(x.calcOk, 10) },
  { id: "carnet-10", tier: "bronze", g: "notebook", titre: "On ne m'y reprendra plus", desc: "10 erreurs du carnet revues.", prog: (x) => pr(x.errOk, 10) },
  { id: "devoir", tier: "bronze", g: "paper", titre: "Devoir rendu", desc: "Toutes les séances d'un devoir à rendre faites.", prog: (x) => pr(x.devoir, 1) },
  { id: "annales-10", tier: "bronze", g: "target", titre: "Dans le dur", desc: "10 exercices d'annales réussis.", prog: (x) => pr(x.annales, 10) },
  { id: "serie-30", tier: "argent", g: "calendar", titre: "Un mois sans lâcher", desc: "30 jours de suite.", prog: (x) => pr(x.best, 30) },
  { id: "chap-10", tier: "argent", g: "books", titre: "Dix chapitres appris", desc: "10 feuilles de route terminées.", prog: (x) => pr(x.learned, 10) },
  { id: "cartes-1500", tier: "argent", g: "mountain", titre: "Mille cinq cents", desc: "1 500 réponses à des cartes.", prog: (x) => pr(x.reviews, 1500) },
  { id: "calc-serie-14", tier: "argent", g: "calendar", titre: "Quinze jours de calcul", desc: "Le calcul fiscal du jour fait 14 jours de suite.", prog: (x) => pr(x.calcBest, 14) },
  { id: "sujet-1", tier: "argent", g: "watch", titre: "Premier sujet complet", desc: "Un sujet complet (ou un DST blanc) fait en 3 h.", prog: (x) => pr(x.sujets, 1) },
  { id: "carnet-50", tier: "argent", g: "notebook", titre: "Carnet bien tenu", desc: "50 erreurs du carnet revues.", prog: (x) => pr(x.errOk, 50) },
  { id: "serie-100", tier: "or", g: "hundred", titre: "Cent jours", desc: "100 jours de suite.", prog: (x) => pr(x.best, 100) },
  { id: "matiere", tier: "or", g: "crown", titre: "Une matière entière", desc: "Tous les chapitres d'une matière (au moins 3) appris.", prog: (x) => (x.bestSub.n >= 3 ? pr(x.bestSub.ok, x.bestSub.n) : pr(x.bestSub.ok || 0, 3)) },
  { id: "sujets-8", tier: "or", g: "paper", titre: "Huit sujets complets", desc: "8 sujets complets faits en conditions d'examen.", prog: (x) => pr(x.sujets, 8) },
  { id: "reussi-50", tier: "or", g: "cap", titre: "La moitié du programme réussie", desc: "50 % des lignes du programme officiel au niveau Réussi.", prog: (x) => pr(x.reussi, Math.max(1, Math.ceil(x.linesN / 2))) },
  { id: "calc-100", tier: "or", g: "calc", titre: "Calculateur de l'UE 4", desc: "100 calculs fiscaux du jour justes.", prog: (x) => pr(x.calcOk, 100) },
];
export const PLATINE = { id: "platine", tier: "platine", g: "gavel", titre: "Verdict : prêt", desc: "100 % des lignes du programme officiel 2027 au niveau « Maîtrisé »." };

export const unlocked = () => S.get("tro").u || {};
export function status() {
  const x = metrics(), u = unlocked();
  const rows = LIST.map((t) => { const p = t.prog(x); return { ...t, ...p, done: !!u[t.id], date: u[t.id] || null, ready: p.v >= p.max }; });
  const n = rows.filter((r) => r.done).length;
  const plat = { ...PLATINE, v: x.maitrise, max: Math.max(1, x.linesN), done: !!u.platine, date: u.platine || null, ready: x.linesN > 0 && x.maitrise === x.linesN };
  return { rows, plat, count: n + (plat.done ? 1 : 0), total: LIST.length + 1 };
}
export function tick() {
  if (!S.profileId() || (Store.Sync.kind !== "appareil" && !Store.Sync.loaded)) return [];
  const s = status(), fresh = s.rows.filter((r) => r.ready && !r.done);
  const add = {}, today = todayISO();
  for (const r of fresh) add[r.id] = today;
  if (s.plat.ready && !s.plat.done) { add.platine = today; fresh.push(s.plat); }
  if (fresh.length) S.patch("tro", { u: add });
  return fresh;
}
