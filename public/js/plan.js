// Verdict · planning intelligent.
// 1. Les tâches : étapes des feuilles de route (ordre du cours), exercices d'annales des thèmes, séances des contrôles et devoirs,
//    plus les tâches propres à chaque créneau (cartes, calcul fiscal, « À chaud », Mix, épreuve, sujet complet…).
// 2. Chaque jour, chaque créneau reçoit une matière (part de chaque matière selon la phase, les contrôles cumulatifs, l'examen le plus proche),
//    puis ses tâches, par priorité : en retard, contrôle noté, exercices ratés et annales, puis la feuille de route.
// 3. Le jour venu, le plan du jour est figé (le passé ne bouge plus). Une tâche non cochée à la fin de son créneau, ou « Plus tard »,
//    passe « En retard » : prochain rattrapage libre de la semaine, sinon prochaine séance de sa matière (la moins urgente glisse).
import * as S from "./state.js";
import * as H from "./horaires.js";
import * as Cl from "./classe.js";
import * as Store from "./store.js";
import { C, SUBJECTS, subjName, subjShort, chaptersOf, chapterMeta, chapterData, themesOf, themeMeta, stepsOf, themeExercises, themeEval,
  phaseOf, phases, exams, examOf, nextExam, lastSujetZero, sujetsComplets, cal, allChapters } from "./content.js";
import { todayISO, addDaysISO, daysBetween, mondayISO, dowISO, nowMin, maxISO, minISO, eachDay, fmtDay } from "./util.js";

export const STEP_TYPES = { cours: "Lecture du cours", fiche: "Fiche", cartes: "Cartes", exercice: "Exercice", annale: "Annale", eval: "Éval", synthese: "Synthèse", cas: "Cas pratique", quiz: "Questions" };
const EXO = new Set(["exercice", "annale", "eval", "cas", "quiz"]);
export const CTRL_TYPES = { devoir: "Devoir à rendre", controle: "Contrôle", ds: "DS", dst: "DST" };
const MIX_PAIRS = [["so", "cp"], ["fi", "fs"]];
const ORDER = () => exams().map((e) => e.m).filter((m) => SUBJECTS.includes(m));

/* ---------- Contrôles : ceux de la classe (calendrier) complétés ou remplacés par ceux du profil ---------- */
export function controls() {
  const all = {};
  for (const c of cal().controles || []) if (c && c.id) all[c.id] = { ...c, commun: true };
  // Classe (partagé) et personnel : la modification la plus récente l'emporte.
  const add = [...Cl.all("ctrl").map((x) => ({ ...x.data, id: x.id, at: x.at, classe: true, perso: false, auteur: x.by, cre: x.cre })),
    ...Object.entries(S.ctlDoc().c || {}).filter(([, c]) => c).map(([id, c]) => ({ ...c, id, perso: true }))].sort((a, b) => (a.at || 0) - (b.at || 0));
  for (const c of add) all[c.id] = { ...(all[c.id] || {}), ...c };
  return Object.values(all).filter((c) => !c.x).map((c) => ({ ...c, cumulatif: !!c.cumulatif || (c.chapitres || []).length >= 4 }))
    .sort((a, b) => (a.date || "9999") < (b.date || "9999") ? -1 : 1);
}
export const datedControls = () => controls().filter((c) => c.date);
export const ctrlLabel = (c) => c.titre || `${CTRL_TYPES[c.type] || "Contrôle"} de ${subjName(c.m).toLowerCase()}`;

/* ---------- Chapitres : vus en cours, appris ---------- */
export const isVu = (ch) => { if (!ch) return false; if (ch.vu) return true; const c = Cl.vu(ch.id); return c == null ? !!S.vuPerso()[ch.id] : c; };
export function chapterProgress(id) {
  const steps = stepsOf(id), keys = steps.map((s) => `st:${id}:${s.id}`);
  const done = keys.filter((k) => S.isDone(k)).length;
  // Chapitre sans feuille de route (pas encore envoyée par le Projet) : appris quand sa séance « Revoir » est faite.
  if (!keys.length) {
    const r = ["1", "2"].map((n) => `rev:${id}:${n}`), d = r.filter((k) => S.isDone(k)).length;
    return { n: 0, done: d, learned: d === 2, started: d > 0 || r.some((k) => S.statusOf(k)), rev: true };
  }
  return { n: keys.length, done, learned: done === keys.length, started: done > 0 || keys.some((k) => S.statusOf(k)) };
}
export const isLearned = (id) => chapterProgress(id).learned;
export function learnedCount() {
  const all = allChapters();
  return { n: all.filter((c) => isLearned(c.id)).length, total: all.length };
}
/** Date à partir de laquelle un chapitre entre dans le planning : vu en cours → tout de suite ; sinon la phase 2 (pas en compta, qui suit le cours). */
function scopeFrom(ch) {
  if (isVu(ch)) return "0000-00-00";
  if (ch.m === "cp") return "9999-12-31";
  const p2 = phases().find((p) => p.n === 2);
  return p2 ? p2.du : "9999-12-31";
}

/** Ordre du cours : « ordreCours » s'il est donné, sinon thème puis chapitre. */
const chOrd = (ch) => (ch.ordreCours != null ? Number(ch.ordreCours) : 500 + ch.ti * 50 + ch.ci) * 1e4;
/* ---------- Toutes les tâches de la file (sans les tâches propres aux créneaux) ---------- */
function taskOfStep(ch, st, key) {
  return { key, m: ch.m, src: "step", ch: ch.id, theme: ch.theme, dur: st.dur, type: st.type || "exercice",
    label: st.titre || STEP_TYPES[st.type] || "Étape", sub: `${ch.num ? "Ch. " + ch.num + " · " : ""}${ch.titre}`, seance: st.seance,
    source: st.source || "", pdf: st.pdf || null, corrige: st.corrige || null, enonce: st.enonce || "", lignes: st.lignes || null, from: scopeFrom(ch), ord: chOrd(ch) + st.ord, prio: 2 };
}
function withStatus(t) {
  const s = S.statusOf(t.key);
  if (s && s.e === "rate" && s.d) { t.earliest = maxISO(t.earliest || "0000", addDaysISO(s.d, 3)); t.prio = Math.min(t.prio, 1); t.retry = true; }
  return t;
}
function buildPool(prof) {
  const pool = [], reg = {};
  const add = (t) => { reg[t.key] = t; if (!S.isDone(t.key)) pool.push(withStatus(t)); };
  for (const m of SUBJECTS) {
    for (const ch of chaptersOf(m)) {
      const steps = stepsOf(ch.id);
      // Pas encore de feuille de route : une séance « Revoir ce chapitre » (1 h) dans l'ordre du cours.
      // Deux séances de 30 min : relire le cours, puis refaire ses exemples et exercices.
      if (!steps.length) [["1", "relire le cours", "Relis le cours en entier : définitions, règles, chiffres, exemples. Note ce qui coince."], ["2", "exemples et exercices", "Refais de tête les exemples et les exercices du cours, puis vérifie avec le corrigé."]].forEach(([n, what, txt], i) =>
        add({ key: `rev:${ch.id}:${n}`, m: ch.m, src: "rev", ch: ch.id, theme: ch.theme, dur: 30, type: "cours",
          label: `${ch.titre} · ${what}`, sub: `${ch.themeNom}${ch.num ? " · ch. " + ch.num : ""} · revoir le chapitre (${n}/2)`, enonce: txt, from: scopeFrom(ch), ord: chOrd(ch) + i, prio: 2 }));
      for (const st of steps) {
        const key = `st:${ch.id}:${st.id}`, t = taskOfStep(ch, st, key);
        add(t);
        // Refaire 21 jours après une réussite : c'est ce qui fait passer une ligne du programme à « Maîtrisé ».
        const s = S.statusOf(key);
        if (EXO.has(t.type) && s && s.e === "ok" && (s.ok || []).length) {
          const rv = { ...t, key: "rv:" + key, base: key, label: "Refaire · " + t.label, earliest: addDaysISO(s.ok[0], 21), prio: 1, rv: true };
          const okDates = [...(s.ok || []), ...((S.statusOf(rv.key) || {}).ok || [])].sort();
          if (daysBetween(okDates[0], okDates[okDates.length - 1]) < 21) add(rv); else reg[rv.key] = rv;
        }
      }
    }
    for (const th of themesOf(m)) {
      const chs = chaptersOf(m).filter((c) => c.theme === th.id);
      for (const ex of themeExercises(th.id)) {
        const linked = (ex.chapitres || []).map(chapterMeta).filter(Boolean);
        const ready = linked.length ? linked.every((c) => isLearned(c.id) || !stepsOf(c.id).length) : chs.every((c) => isLearned(c.id) || !stepsOf(c.id).length);
        const from = linked.length ? linked.map(scopeFrom).sort().pop() : chs.length ? chs.map(scopeFrom).sort().pop() : "0000-00-00";
        const d = themeData(th.id) || {};
        const t = { key: `ex:${th.id}:${ex.id}`, m, src: "ex", theme: th.id, ch: linked[0] ? linked[0].id : null, type: "annale",
          dur: Math.max(10, Number(ex.temps) || (Number(ex.points) ? Math.round(ex.points * 9) : 45)), points: ex.points || null,
          label: `Annales ${ex.source || ex.id}`, sub: th.nom + (ex.points ? ` · ${ex.points} pts` : ""), source: ex.source || "",
          pdf: ex.pdf || (d.annales && d.annales.sujet) || null, corrige: ex.corrige || (d.annales && d.annales.corrige) || null, enonce: ex.enonce || "",
          lignes: ex.lignes || null, from, prio: 1, ready, ord: 9e8 + th.ti * 1e4 };
        add(t);
      }
    }
  }
  // Contrôles : séances du devoir à rendre, entraînements au style du prof la semaine d'avant.
  for (const c of datedControls()) {
    if (c.date < prof.jour1) continue;
    const ev = c.theme ? themeEval(c.theme) : null;
    const sujet = ev && (ev.sujets || []).find((x) => x.controle === c.id);
    if (c.type === "devoir") {
      const n = Math.max(1, Number(c.seances) || 3), dur = Number(c.duree) || 60;
      const start = maxISO(prof.jour1, addDaysISO(c.date, -21)), end = addDaysISO(c.date, -1), span = Math.max(0, daysBetween(start, end));
      for (let i = 0; i < n; i++) add({ key: `dv:${c.id}:${i + 1}`, m: c.m, src: "ctrl", ctrl: c.id, theme: c.theme || null, type: "eval", dur,
        label: `${ctrlLabel(c)} · séance ${i + 1}/${n}`, sub: `À rendre le ${fmtDay(c.date, { short: true })}`, pdf: sujet && sujet.pdf, corrige: sujet && sujet.corrige,
        enonce: c.note || "", earliest: addDaysISO(start, Math.floor((i * span) / n)), deadline: end, prio: 0, from: "0000-00-00" });
    } else if (!c.cumulatif) {
      const exos = (c.chapitres || []).map(chapterMeta).filter(Boolean).flatMap((ch) => (themeEval(ch.theme).exercices || []).filter((x) => !x.chapitres || x.chapitres.includes(ch.id)));
      for (let i = 0; i < 2; i++) {
        const x = exos[i] || null;
        add({ key: `cs:${c.id}:${i + 1}`, m: c.m, src: "ctrl", ctrl: c.id, type: "eval", dur: Number(x && x.temps) || 60,
          label: `Entraînement au style du prof (${i + 1}/2)`, sub: `${ctrlLabel(c)} · ${fmtDay(c.date, { short: true })}`, pdf: x && x.pdf, corrige: x && x.corrige,
          enonce: (x && x.enonce) || "", earliest: maxISO(prof.jour1, addDaysISO(c.date, -7)), deadline: addDaysISO(c.date, -1), prio: 0, from: "0000-00-00" });
      }
    }
  }
  return { pool, reg };
}
const themeData = (id) => C.themes[id] || null;

/* ---------- Historique : plans figés, retards ---------- */
// Plan figé d'une journée : p[créneau] = { s, e, kind, m, t: [{ k, l, dur, m, kd, sub }] }.
function history(prof, today, now) {
  const rep = {}, late = {}, todayKeys = new Set(), missed = [];
  const from = maxISO(prof.jour1, addDaysISO(today, -120));
  for (const d of eachDay(from, today)) {
    const rec = S.dayRec(d), p = rec.p;
    if (!p) continue;
    for (const [sid, sl] of Object.entries(p)) {
      if (!sl || !Array.isArray(sl.t)) continue;
      const cancelled = !!(rec.x && d === today && sl.e > (rec.xAt || 0)) || !!(rec.xs && rec.xs[sid]);
      const ended = d < today || sl.e <= now || cancelled;
      for (const x of sl.t) {
        if (d === today && !ended) { todayKeys.add(x.k); continue; }
        if (S.isDone(x.k)) continue;
        // Raté pendant ou après le créneau : l'exercice a été tenté, il revient dans 3 jours (pas « en retard »).
        const stx = S.statusOf(x.k);
        if (stx && stx.e === "rate" && stx.d >= d) continue;
        const queueable = /^(st|ex|dv|cs|rv|ep|rev):/.test(x.k);
        if (queueable) { rep[x.k] = (rep[x.k] || 0) + 1; late[x.k] = { d, sid, s: sl.s, e: sl.e, x }; }
        else if (daysBetween(d, today) <= 7) missed.push({ d, sid, s: sl.s, e: sl.e, x, kind: sl.kind, m: x.m });
        if (d === today) todayKeys.add(x.k);
      }
    }
  }
  return { rep, late, todayKeys, missed };
}

/* ---------- Part de chaque matière à une date ---------- */
function remainingChapters(m) { return chaptersOf(m).filter((c) => isVu(c) && !isLearned(c.id)).length; }
function remainingMinutes(m, d) {
  let n = 0;
  for (const ch of chaptersOf(m)) if (scopeFrom(ch) <= d || ch.m !== "cp") for (const st of stepsOf(ch.id)) if (!S.isDone(`st:${ch.id}:${st.id}`)) n += st.dur;
  return n;
}
export function activeCumul(d, prof) {
  return datedControls().filter((c) => c.cumulatif && c.date >= d && d >= maxISO(prof.jour1, c.debut || "0000-00-00"));
}
export function weights(d, prof) {
  const out = Object.fromEntries(SUBJECTS.map((m) => [m, 0]));
  if (d > lastSujetZero()) { const e = nextExam(d); if (e) { out[e.m] = 1; return out; } }
  const cum = activeCumul(d, prof);
  if (cum.length) {
    const first = cum[0], wk = mondayISO(first.date), group = cum.filter((c) => mondayISO(c.date) === wk);
    const rest = group.map((c) => Math.max(1, (c.chapitres || []).length ? (c.chapitres || []).filter((id) => !isLearned(id)).length : remainingChapters(c.m)));
    const tot = rest.reduce((a, b) => a + b, 0);
    group.forEach((c, i) => { out[c.m] += (0.7 * rest[i]) / tot; });
    const others = SUBJECTS.filter((m) => !group.some((c) => c.m === m));
    for (const m of others) out[m] += 0.3 / Math.max(1, others.length);
    return out;
  }
  const ph = phaseOf(d), n = ph ? ph.n : 1;
  if (n === 1) return { so: 0.15, cp: 0.15, fi: 0.35, fs: 0.35 };
  if (n === 2) {
    const lim = ph.limites || {};
    let tot = 0;
    for (const m of SUBJECTS) {
      const L = lim[m] || ph.au, rem = remainingMinutes(m, d) || 60;
      out[m] = rem / Math.max(7, daysBetween(d, L)) * (d > L ? 0.4 : 1);
      tot += out[m];
    }
    for (const m of SUBJECTS) out[m] = Math.max(0.1, out[m] / (tot || 1));
    return out;
  }
  for (const m of SUBJECTS) { const e = examOf(m); out[m] = e ? 1 / (1 + Math.max(0, daysBetween(d, e.date)) / 21) : 0.25; }
  return out;
}

/* ---------- Mix du dimanche, DST blancs, sujets complets ---------- */
export function mixSubjects(d, prof) {
  const cum = activeCumul(d, prof);
  if (cum.length) {
    const ms = [...new Set(cum.filter((c) => mondayISO(c.date) === mondayISO(cum[0].date)).map((c) => c.m))];
    if (ms.length >= 2) return ms.slice(0, 2);
    const pair = MIX_PAIRS.find((p) => p.includes(ms[0])) || MIX_PAIRS[0];
    return [ms[0], pair.find((x) => x !== ms[0])];
  }
  const w = Math.floor(daysBetween(prof.jour1, mondayISO(d)) / 7);
  return MIX_PAIRS[((w % 2) + 2) % 2];
}
/** Le week-end avant chaque contrôle cumulatif : un DST blanc en temps réel (samedi, sinon dimanche). */
export function blancs() {
  const map = {};
  for (const c of datedControls().filter((x) => x.cumulatif)) {
    const sat = addDaysISO(mondayISO(c.date), -2), sun = addDaysISO(sat, 1);
    const d = !map[sat] ? sat : !map[sun] ? sun : null;
    if (d) map[d] = c;
  }
  return map;
}

/* ---------- Simulation du planning ---------- */
let memo = { key: "", res: null };
const FX = { cartes: 15, calcul: 10 };
function fixedTask(d, slot, kd, o = {}) {
  return { key: `fx:${d}:${slot.id}:${kd}`, src: "fx", kd, m: o.m || slot.m || "gen", dur: o.dur || slot.dur, label: o.label || H.KIND[kd] || kd, sub: o.sub || "", ...o };
}
function genTask(d, slot, m, dur, label, sub, i = 0) {
  return { key: `gen:${d}:${slot.id}${i ? ":" + i : ""}`, src: "gen", kd: "gen", m, dur, label, sub: sub || "" };
}
/** Temps libre restant : en morceaux d'une heure au plus, pour un programme lisible. */
function pushGen(tasks, d, slot, m, cap, label, sub) {
  const n = Math.max(1, Math.round(cap / 60)), part = Math.round(cap / n / 5) * 5;
  for (let i = 0; i < n; i++) tasks.push(genTask(d, slot, m, i < n - 1 ? part : cap - part * (n - 1), n > 1 ? `${label} (${i + 1}/${n})` : label, sub, i));
}
function genLabel(m, d, prof) {
  const ph = phaseOf(d), cum = activeCumul(d, prof).find((c) => c.m === m);
  const content = chaptersOf(m).length > 0;
  if (cum) return [`Préparer le ${ctrlLabel(cum)}`, content ? "Feuille de route du chapitre suivant" : `Reprendre le cours depuis septembre · feuilles de route à venir`];
  if (!ph || ph.n === 1) return [`Tout revoir · ${subjName(m)}`, content ? "Reprendre un chapitre vu en cours" : "Feuilles de route à venir (Projets)"];
  if (ph.n === 2) return [`Couvrir le programme · ${subjName(m)}`, "Chapitre suivant de la feuille de route"];
  return [`Consolider · ${subjName(m)}`, "Exercices ratés, carnet d'erreurs, déjà tombé"];
}
function nowKey() { return Math.floor(nowMin() / 5); }
export function startDay(prof) { return maxISO(todayISO(), prof.jour1); }

export function simulate(until) {
  const prof = S.profile();
  if (!prof) return null;
  const today = startDay(prof), real = todayISO(), now = real < prof.jour1 ? -1 : nowMin();
  const end = minISO(maxISO(until || today, addDaysISO(mondayISO(today), 13)), "2027-06-01");
  const key = [S.profileId(), Store.revision(), C.rev, real, nowKey(), end].join("|");
  if (memo.key === key) return memo.res;
  const hist = real < prof.jour1 ? { rep: {}, late: {}, todayKeys: new Set(), missed: [] } : history(prof, today, now);
  const { pool: rawPool, reg } = buildPool(prof);
  // File : sans les tâches du plan figé d'aujourd'hui (sauf créneau terminé), retards marqués, coupe en deux après 3 reports.
  let pool = [];
  for (const t of rawPool) {
    if (hist.todayKeys.has(t.key) && !hist.late[t.key]) continue;
    const r = hist.rep[t.key] || 0, lt = hist.late[t.key], st = S.statusOf(t.key);
    if (lt || (st && st.e === "later")) { t.retard = true; t.rep = r; t.lateFrom = lt || { d: st.d }; }
    if (t.key.startsWith("ep:")) { t.weekend = true; t.earliest = addDaysISO(mondayISO(t.lateFrom.d), 5); if (t.earliest <= t.lateFrom.d) t.earliest = addDaysISO(t.earliest, 7); }
    if (r >= 3 && t.dur >= 20 && !t.part) {
      for (const p of ["a", "b"]) {
        const k = t.key + "#" + p;
        if (S.isDone(k)) continue;
        const x = { ...t, key: k, part: p, base: t.key, dur: Math.ceil(t.dur / 2), label: `${t.label} (${p === "a" ? "1" : "2"}/2)`, retard: (hist.rep[k] || 0) > 0 || p === "a" };
        reg[k] = x; pool.push(x);
      }
      continue;
    }
    pool.push(t);
  }
  // Épreuves du dimanche manquées : elles reviennent seulement le week-end suivant.
  for (const [k, lt] of Object.entries(hist.late)) if (k.startsWith("ep:") && !reg[k]) {
    const x = lt.x, sat = addDaysISO(mondayISO(lt.d), 12);
    const t = { key: k, src: "ep", kd: "epreuve", m: x.m, dur: x.dur, label: x.l, sub: x.sub || "", retard: true, rep: hist.rep[k], lateFrom: lt, weekend: true, earliest: sat, prio: 1 };
    reg[k] = t; pool.push(t);
  }
  const placed = {}, days = {}, alloc = {}, used = new Set();
  const bl = blancs();
  let scIndex = 0;
  const p3 = phases().find((p) => p.n === 3);
  const pickSubject = (d, dur, forced) => {
    if (forced) return forced;
    const w = weights(d, prof), wk = mondayISO(d), A = (alloc[wk] = alloc[wk] || { T: 0 });
    let best = null, bv = -Infinity;
    for (const m of SUBJECTS) { const v = w[m] * (A.T + dur) - (A[m] || 0); if (w[m] > 0 && v > bv + 1e-9) { bv = v; best = m; } }
    return best || "so";
  };
  const charge = (d, m, dur) => { const wk = mondayISO(d), A = (alloc[wk] = alloc[wk] || { T: 0 }); A[m] = (A[m] || 0) + dur; A.T += dur; };
  const avail = (t, d) => !used.has(t.key) && (!t.earliest || t.earliest <= d) && (!t.from || t.from <= d) && (t.src !== "ex" || t.ready);
  const rank = (t) => (t.retard ? 0 : 10) + t.prio + (t.weekend ? 0 : 0);
  const take = (list, cap, out) => {
    let left = cap;
    for (const t of list) {
      if (left < 10) break;
      if (t.dur <= left || (!out.length && t.dur <= cap * 1.25)) { out.push(t); used.add(t.key); left -= t.dur; }
      // Séance d'un devoir ou d'un contrôle : elle s'adapte au temps libre du créneau (30 min au moins).
      else if (t.src === "ctrl" && left >= 30) { out.push({ ...t, dur: left }); used.add(t.key); left = 0; }
    }
    return left;
  };
  const queueFor = (m, d, opts = {}) => pool.filter((t) => avail(t, d) && (!m || t.m === m) && (!t.weekend || opts.weekend) && (!opts.src || opts.src.includes(t.src)))
    .sort((a, b) => rank(a) - rank(b) || (a.deadline || "9999").localeCompare(b.deadline || "9999") || (a.ord || 0) - (b.ord || 0) || (a.earliest || "").localeCompare(b.earliest || ""));

  // Pré-réservation : les tâches en retard vont d'abord dans les rattrapages libres des 7 prochains jours.
  const reserve = {};
  {
    const lateList = pool.filter((t) => t.retard).sort((a, b) => a.prio - b.prio || (a.lateFrom.d || "").localeCompare(b.lateFrom.d || ""));
    for (const d of eachDay(today, addDaysISO(today, 6))) {
      const fr = H.frame(prof, d);
      for (const s of fr.slots) {
        if (s.kind !== "rattrapage" || (d === today && (S.dayRec(d).p || s.end <= now))) continue;
        let left = s.dur - (cardHost(fr) === s ? FX.cartes + FX.calcul : 0);
        const out = [];
        for (const t of lateList) { if (used.has(t.key) || (t.earliest && t.earliest > d) || t.dur > left) continue; out.push(t); used.add(t.key); left -= t.dur; }
        if (out.length) reserve[d + "|" + s.id] = out;
      }
    }
  }

  for (const d of eachDay(today, end)) {
    const fr = H.frame(prof, d), rec = S.dayRec(d);
    const day = { date: d, type: fr.type, note: fr.note || "", items: fr.items, slots: [], frozen: !!rec.p };
    if (rec.p && d === real) {
      // Plan figé : on le relit tel quel.
      for (const s of fr.slots) {
        const p = rec.p[s.id];
        const tasks = p ? p.t.map((x) => ({ ...(reg[x.k] || { key: x.k, src: x.k.split(":")[0], kd: x.kd, m: x.m, label: x.l, sub: x.sub || "" }), dur: x.dur, m: x.m || (reg[x.k] || {}).m })) : [];
        for (const t of tasks) {
          const lt = hist.late[t.key], st = S.statusOf(t.key);
          // Encore prévue aujourd'hui (créneau pas fini) : elle n'est pas replacée ailleurs.
          if ((lt && lt.d === d) || (st && st.e === "later" && st.d === d) || (st && st.e === "rate" && st.d === d)) continue;
          used.add(t.key); placed[t.key] = placed[t.key] || d;
        }
        const m = p ? p.m : null;
        if (m && SUBJECTS.includes(m)) charge(d, m, s.dur);
        day.slots.push({ ...s, m, tasks, cancelled: !!(rec.x && s.end > (rec.xAt || 0)) || !!(rec.xs && rec.xs[s.id]) });
      }
      days[d] = day;
      continue;
    }
    const host = cardHost(fr), calcHost = calcHostOf(fr, host), blanc = bl[d];
    const ph = phaseOf(d), pn = ph ? ph.n : 1;
    for (const s of fr.slots) {
      if (d === real && s.end <= now && !rec.p) { day.slots.push({ ...s, m: null, tasks: [], past: true }); continue; }
      const tasks = [];
      let cap = s.dur, m = s.m || null;
      if (s === host && s.kind !== "cartes") { tasks.push(fixedTask(d, s, "cartes", { m: "mix", dur: FX.cartes, label: "Cartes du jour", sub: "Toutes matières mélangées", key: `fx:${d}:cartes` })); cap -= FX.cartes; }
      if (s.kind === "cartes") { tasks.push(fixedTask(d, s, "cartes", { m: "mix", dur: Math.min(s.dur, FX.cartes), label: "Cartes du jour", sub: "Toutes matières mélangées", key: `fx:${d}:cartes` })); cap -= FX.cartes; }
      if (s === calcHost) { tasks.push(fixedTask(d, s, "calcul", { m: "fs", dur: FX.calcul, label: "Calcul fiscal du jour", sub: "À poser à la main, sans calculatrice", key: `fx:${d}:calcul` })); cap -= FX.calcul; }
      const k = s.kind;
      if (k === "cartes") { /* rien d'autre */ }
      else if (k === "chaud") tasks.push(fixedTask(d, s, "chaud", { m: "gen", label: "À chaud : relire le cours du jour", sub: "Surligner, noter les questions pour le prof" }));
      else if (k === "alternance") tasks.push(fixedTask(d, s, "alternance", { m: "gen", label: "Recherche d'alternance", sub: "Candidatures, relances" }));
      else if (k === "zero") { m = s.m; tasks.push(fixedTask(d, s, "zero", { m, label: `Sujet zéro 2027 · ${subjName(m)}`, sub: "3 h en conditions d'examen" })); }
      else if (k === "mix") {
        const ms = mixSubjects(d, prof);
        tasks.push(fixedTask(d, s, "mix", { m: "mix", mix: ms, label: `Mix · ${ms.map(subjShort).join(" + ")}`, sub: "Questions de tous les chapitres déjà vus, et tes erreurs" }));
      } else if ((k === "annales" || k === "epreuve") && blanc) {
        m = blanc.m;
        const dur = Math.min(cap, Number(blanc.duree) || 180);
        tasks.push(fixedTask(d, s, "blanc", { m, dur, ctrl: blanc.id, label: `DST blanc · ${subjName(m)}`, sub: `En temps réel, avant le ${ctrlLabel(blanc)} du ${fmtDay(blanc.date, { short: true })} · annales et Éval` }));
        if (cap - dur >= 20) tasks.push(fixedTask(d, s, "corr", { m, dur: cap - dur, label: "Corriger le DST blanc", sub: "Avec le corrigé, erreurs au carnet" }));
        charge(d, m, cap);
      } else if ((k === "annales" || k === "epreuve") && pn >= 3) {
        // Sujets complets : un le samedi, un le dimanche, en alternant les matières, du plus récent au plus ancien.
        const after = d > lastSujetZero() ? nextExam(d) : null;
        const ord = ORDER();
        m = after ? after.m : ord[scIndex % ord.length];
        scIndex++;
        const sc = sujetsComplets(m).find((x) => !S.isDone(`sc:${m}:${x.annee}`) && !used.has(`sc:${m}:${x.annee}`));
        const dur = Math.min(cap, 180);
        const t = sc ? { key: `sc:${m}:${sc.annee}`, src: "sc", kd: "sujet", m, dur, label: `Sujet complet ${subjUEs(m)} · session ${sc.annee}`, sub: "3 h, conditions d'examen", pdf: sc.sujet || null, corrige: sc.corrige || null }
          : fixedTask(d, s, "sujet", { m, dur, label: `Sujet complet · ${subjName(m)}`, sub: "La session la plus récente pas encore faite" });
        used.add(t.key); tasks.push(t);
        if (cap - dur >= 20) tasks.push(fixedTask(d, s, "corr", { m, dur: cap - dur, label: "Corriger et noter le sujet", sub: "Erreurs au carnet" }));
        charge(d, m, cap);
      } else if (k === "annales" || k === "epreuve") {
        const lateW = queueFor(null, d, { weekend: true }).filter((t) => t.weekend);
        if (k === "epreuve" && lateW.length && lateW[0].dur <= cap) { const t = lateW[0]; used.add(t.key); tasks.push(t); m = t.m; cap -= t.dur; }
        m = m || pickSubject(d, cap);
        const ex = queueFor(m, d, { src: ["ex"] });
        if (k === "epreuve") {
          const chosen = [];
          let pts = 0;
          for (const t of ex) { if (pts + (t.points || 5) > 20 || chosen.length >= 2) break; chosen.push(t); pts += t.points || 5; }
          for (const t of chosen) used.add(t.key);
          const dur = cap;
          if (dur >= 30) tasks.push({ key: `ep:${d}`, src: "ep", kd: "epreuve", m, dur, label: `Épreuve chronométrée · ${subjName(m)}`, sub: chosen.length ? chosen.map((t) => t.label).join(" + ") + " · 9 min par point" : "1 ou 2 dossiers d'annales, 9 min par point", exos: chosen.map((t) => t.key), pdf: chosen[0] && chosen[0].pdf, corrige: chosen[0] && chosen[0].corrige });
        } else {
          const left = take(ex, cap, tasks);
          if (left >= 20) pushGen(tasks, d, s, m, left, `Annales · ${subjName(m)}`, "Dossiers sur les chapitres revus, 9 min par point");
        }
        charge(d, m, s.dur);
      } else if (k === "rattrapage") {
        const res = reserve[d + "|" + s.id] || [];
        for (const t of res) { tasks.push(t); cap -= t.dur; }
        if (cap >= 20) {
          m = pickSubject(d, cap);
          const left = take(queueFor(m, d), cap, tasks);
          if (left >= 20) pushGen(tasks, d, s, m, left, `Rattrapage libre · ${subjName(m)}`, "Carnet d'erreurs, exercices ratés");
          charge(d, m, cap);
        }
        if (!m && tasks.length) m = tasks.find((t) => SUBJECTS.includes(t.m))?.m || null;
      } else if (k === "devoirs") {
        const ctl = queueFor(null, d, { src: ["ctrl"] });
        cap = take(ctl, cap, tasks);
        if (tasks.some((t) => t.src === "ctrl")) m = tasks.find((t) => t.src === "ctrl").m;
        if (cap >= 15) tasks.push(fixedTask(d, s, "devoirs", { m: "gen", dur: cap, label: "Devoirs du jour de cours", sub: "Ce que le prof a donné aujourd'hui" }));
      } else {
        // Séance (soir, congé, sans entreprise, séance ajoutée).
        if (cap >= 10) {
          const ctl = queueFor(null, d, { src: ["ctrl"] }).filter((t) => t.deadline && daysBetween(d, t.deadline) <= 3);
          cap = take(ctl, cap, tasks);
          m = s.m || (tasks.find((t) => t.src === "ctrl") || {}).m || pickSubject(d, cap);
          cap = take(queueFor(m, d), cap, tasks);
          if (cap >= 15) { const [l, sub] = genLabel(m, d, prof); pushGen(tasks, d, s, m, cap, l, sub); }
          charge(d, m, s.dur);
        }
      }
      for (const t of tasks) placed[t.key] = placed[t.key] || d;
      day.slots.push({ ...s, m: m || (tasks.find((t) => SUBJECTS.includes(t.m) && t.src !== "fx") || {}).m || null, tasks });
    }
    days[d] = day;
  }
  const unplaced = pool.filter((t) => !placed[t.key]);
  const res = { prof, today, real, now, end, days, placed, reg, pool, unplaced, hist };
  memo = { key, res };
  return res;
}
const subjUEs = (m) => { const e = examOf(m); return e ? e.ue : ""; };
/** Où vont les cartes du jour et le calcul fiscal : réglage « cartes » du profil.
 *  debut (par défaut) : au début de la première séance de la journée ; fin : à la fin de la dernière ; soir : créneau cartes du soir (s'il existe). */
export const CARD_PLACES = [["debut", "Au début de la première séance"], ["fin", "À la fin de la dernière séance"], ["soir", "Créneau du soir (21h20)"]];
const HOSTABLE = ["seance", "extra", "devoirs", "rattrapage"];
function cardHost(fr) {
  const sl = fr.slots, where = S.pref("cartes", "debut");
  const ok = sl.filter((s) => HOSTABLE.includes(s.kind));
  if (where === "soir" && sl.find((s) => s.kind === "cartes")) return sl.find((s) => s.kind === "cartes");
  if (where === "fin") return ok.pop() || sl.find((s) => !["chaud", "alternance", "zero", "epreuve", "mix"].includes(s.kind)) || null;
  return ok[0] || sl.find((s) => !["chaud", "alternance", "zero", "epreuve", "mix"].includes(s.kind)) || null;
}
function calcHostOf(fr, host) {
  if (host && host.kind !== "cartes") return host;
  const sl = fr.slots.filter((s) => HOSTABLE.includes(s.kind));
  return sl.pop() || host || null;
}
/** Programme d'un créneau : l'heure de début de chaque tâche, l'une après l'autre. */
export function timeline(slot) {
  let at = slot.start;
  return slot.tasks.map((t) => { const x = { t, at, end: Math.min(slot.end, at + t.dur) }; at += t.dur; return x; });
}

/* ---------- Lecture ---------- */
export function dayPlan(d) {
  const prof = S.profile();
  if (!prof) return null;
  const start = startDay(prof);
  if (d < start) return pastDay(prof, d);
  const sim = simulate(d);
  return sim && sim.days[d];
}
/** Un jour passé : son plan figé (ou ses créneaux vides s'il n'a jamais été ouvert). */
function pastDay(prof, d) {
  const fr = H.frame(prof, d), rec = S.dayRec(d), reg = simulate().reg;
  return { date: d, type: fr.type, note: fr.note || "", items: fr.items, past: true, frozen: !!rec.p,
    slots: fr.slots.map((s) => { const p = rec.p && rec.p[s.id]; return { ...s, m: p ? p.m : null, cancelled: !!(rec.xs && rec.xs[s.id]) || !!(rec.x && s.end > (rec.xAt || 0)), tasks: p ? p.t.map((x) => ({ ...(reg[x.k] || { key: x.k, src: x.k.split(":")[0], kd: x.kd, label: x.l, sub: x.sub || "" }), dur: x.dur, m: x.m })) : [] }; }) };
}
/** Tâche « Calcul fiscal du jour » (pour la barre du haut), même un jour sans séance. */
export const calcTask = (d = todayISO()) => ({ key: `fx:${d}:calcul`, src: "fx", kd: "calcul", m: "fs", dur: 10, label: "Calcul fiscal du jour", sub: "À poser à la main, sans calculatrice" });
export const cardsTask = (d = todayISO()) => ({ key: `fx:${d}:cartes`, src: "fx", kd: "cartes", m: "mix", dur: 15, label: "Cartes du jour", sub: "Toutes matières mélangées" });
export const taskByKey = (key) => { const sim = simulate(); return sim && sim.reg[key] ? sim.reg[key] : null; };

/** Fige le plan du jour (une fois par jour, et pour les jours sautés depuis la dernière ouverture : leurs tâches passent en retard). */
export function freezeToday() {
  const prof = S.profile();
  if (!prof) return 0;
  const today = todayISO();
  if (today < prof.jour1) return 0;
  let n = 0;
  const back = maxISO(prof.jour1, addDaysISO(today, -14));
  let lastFrozen = null;
  for (const d of eachDay(back, today)) if (S.dayRec(d).p) lastFrozen = d;
  const start = lastFrozen ? addDaysISO(lastFrozen, 1) : today;
  for (const d of eachDay(maxISO(start, back), today)) {
    if (S.dayRec(d).p) continue;
    // Jour sauté : on rejoue la simulation comme si on était ce jour-là (seulement pour savoir ce qui était prévu).
    const plan = d === today ? simulate(today).days[today] : replayDay(prof, d);
    if (!plan) continue;
    const p = {};
    for (const s of plan.slots) if (s.tasks.length) p[s.id] = { s: s.start, e: s.end, kind: s.kind, m: s.m || null, t: s.tasks.map((t) => ({ k: t.key, l: t.label, dur: t.dur, m: t.m || null, kd: t.kd || t.src, sub: t.sub || "" })) };
    S.freezeDay(d, p);
    n++;
    memo.key = "";
  }
  return n;
}
function replayDay(prof, d) {
  // Version simple : les créneaux du jour remplis comme aujourd'hui (sans retards) : sert à garder la trace des créneaux manqués.
  const sim = simulate(addDaysISO(todayISO(), 0));
  const fr = H.frame(prof, d);
  const ref = sim.days[todayISO()];
  if (!fr.slots.length) return { slots: [] };
  return { slots: fr.slots.map((s) => ({ ...s, m: null, tasks: [fixedTask(d, s, s.kind, { m: "gen", label: `${H.KIND[s.kind] || "Séance"} du ${fmtDay(d, { short: true })}`, sub: "Créneau manqué (appli pas ouverte ce jour-là)" })] })), ref };
}

/* ---------- Ce qui reste à rattraper ---------- */
export function catchUp() {
  const sim = simulate();
  if (!sim) return [];
  const out = [];
  for (const [k, lt] of Object.entries(sim.hist.late)) {
    if (S.isDone(k)) continue;
    const t = sim.reg[k] || { key: k, src: k.split(":")[0], m: lt.x.m, dur: lt.x.dur, label: lt.x.l, sub: lt.x.sub || "", kd: lt.x.kd };
    out.push({ task: t, d: lt.d, s: lt.s, e: lt.e, rep: sim.hist.rep[k] || 1, next: sim.placed[k] || null });
  }
  for (const [k, st] of Object.entries(S.statusMap())) if (st && st.e === "later" && !out.some((x) => x.task.key === k)) {
    const t = sim.reg[k];
    if (t) out.push({ task: t, d: st.d, later: true, next: sim.placed[k] || null });
  }
  for (const x of sim.hist.missed) if (!S.isDone(x.x.k) && !out.some((o) => o.task.key === x.x.k)) {
    out.push({ task: { key: x.x.k, src: x.x.k.split(":")[0], kd: x.x.kd, m: x.x.m, dur: x.x.dur, label: x.x.l, sub: x.x.sub || "" }, d: x.d, s: x.s, e: x.e, missed: true });
  }
  return out.sort((a, b) => (a.d || "").localeCompare(b.d || "") || (a.s || 0) - (b.s || 0));
}

/* ---------- Boutons du planning ---------- */
export function cantToday() { S.patchDay(todayISO(), { x: 1, xAt: nowMin() }); memo.key = ""; }
export function undoCantToday() { S.patchDay(todayISO(), { x: 0, xAt: null }); memo.key = ""; }
export function cancelSlot(d, sid, on = true) { S.patchDay(d, { xs: { [sid]: on ? 1 : 0 } }); memo.key = ""; }

/* ---------- Semaine surchargée, dates limites menacées ---------- */
export function overload(monday) {
  const sim = simulate(addDaysISO(monday, 27));
  if (!sim) return null;
  const sunday = addDaysISO(monday, 6), out = { spill: [], threats: [] };
  for (const t of sim.pool) {
    const at = sim.placed[t.key];
    if ((t.retard || t.prio <= 1) && (!t.earliest || t.earliest <= sunday) && (!at || at > sunday) && (t.retard || t.src === "ctrl")) out.spill.push({ t, at });
  }
  const byCtrl = {};
  for (const t of sim.pool) if (t.deadline && t.deadline >= monday && t.deadline <= addDaysISO(monday, 20)) {
    const at = sim.placed[t.key];
    if (!at || at > t.deadline) { const b = (byCtrl[t.ctrl] = byCtrl[t.ctrl] || { ctrl: t.ctrl, deadline: t.deadline, min: 0, tasks: [] }); b.min += t.dur; b.tasks.push(t); }
  }
  const ok = S.get("cfg").okThreat || {};
  for (const b of Object.values(byCtrl)) if (!ok[b.ctrl + "|" + monday]) out.threats.push({ ...b, c: controls().find((c) => c.id === b.ctrl), id: b.ctrl + "|" + monday });
  for (const cv of SUBJECTS.map((m) => coverage(m))) if (cv && cv.state === "late" && cv.missingMin > 0 && !ok["cov-" + cv.m + "|" + monday] && monday <= cv.limit) out.threats.push({ id: "cov-" + cv.m + "|" + monday, cov: cv, min: cv.missingMin, deadline: cv.limit });
  return out;
}
export const acceptThreat = (id) => S.setCfg({ okThreat: { [id]: 1 } });
export function addExtraSlot(d, debut, fin, m) {
  const id = "x" + Math.random().toString(36).slice(2, 7);
  S.setCfg({ extra: { [d]: { [id]: { debut, fin, m: m || null } } } });
  memo.key = "";
  return id;
}
export const removeExtraSlot = (d, id) => { S.setCfg({ extra: { [d]: { [id]: { x: 1 } } } }); memo.key = ""; };

/* ---------- Avancement de la première couverture (phase 2) ---------- */
export function coverage(m, d = todayISO()) {
  const p2 = phases().find((p) => p.n === 2);
  if (!p2) return null;
  const limit = (p2.limites || {})[m] || p2.au;
  const chs = chaptersOf(m).filter((c) => m !== "cp" || isVu(c));
  let tot = 0, done = 0;
  for (const ch of chs) for (const st of stepsOf(ch.id)) { tot += st.dur; if (S.isDone(`st:${ch.id}:${st.id}`)) done += st.dur; }
  if (!tot) return { m, limit, state: "none", pct: 0, expected: 0, missingMin: 0, rythme: m === "cp" };
  const span = Math.max(1, daysBetween(p2.du, limit)), el = Math.min(span, Math.max(0, daysBetween(p2.du, d)));
  const expected = d < p2.du ? 0 : el / span, pct = done / tot;
  const state = pct >= expected + 0.08 ? "ahead" : pct < expected - 0.08 ? "late" : "ontime";
  // Heures manquantes : ce qui reste, moins ce que la part de la matière laisse jusqu'à la date limite (estimation).
  let avail = 0;
  const prof = S.profile();
  if (prof && d <= limit) for (const x of eachDay(maxISO(d, p2.du), limit)) { const fr = H.frame(prof, x), w = weights(x, prof)[m] || 0; avail += fr.slots.filter((s) => ["seance", "extra", "rattrapage"].includes(s.kind)).reduce((a, s) => a + s.dur, 0) * w; }
  return { m, limit, state, pct, expected, done, tot, missingMin: Math.max(0, Math.round(tot - done - avail)), rythme: m === "cp" };
}
export const COV_LABEL = { ahead: "en avance", ontime: "à l'heure", late: "en retard", none: "feuilles de route à venir" };

/* ---------- Série (jours de suite avec au moins une tâche faite) ---------- */
export function activityDays() {
  const set = new Set();
  for (const st of Object.values(S.statusMap())) if (st && st.d && (st.e === "ok" || st.e === "rate")) set.add(st.d);
  for (const d of Object.keys(S.get("k").r || {})) set.add(d);
  for (const [d, r] of Object.entries(S.get("calc").d || {})) if (r && !d.includes("#")) set.add(d);
  return set;
}
export function streak() {
  const prof = S.profile();
  if (!prof) return { cur: 0, best: 0 };
  const act = activityDays(), today = todayISO();
  const free = (d) => !H.frame(prof, d).slots.length;
  let cur = 0, d = act.has(today) ? today : addDaysISO(today, -1);
  while (d >= prof.jour1 && (act.has(d) || free(d))) { if (act.has(d)) cur++; d = addDaysISO(d, -1); }
  let best = cur, run = 0;
  if (today >= prof.jour1) for (const x of eachDay(prof.jour1, today)) { if (act.has(x)) { run++; best = Math.max(best, run); } else if (!free(x) && x !== today) run = 0; }
  return { cur, best };
}

/* ---------- Carte du programme : Vu, Fiché, Réussi, Maîtrisé ---------- */
export const LEVELS = ["Vu", "Fiché", "Réussi", "Maîtrisé"];
export function lineLevel(line) {
  const chs = allChapters().filter((c) => { const d = chapterData(c.id); return ((d && d.lignes) || c.lignes || []).includes(line.id); });
  let lvl = 0;
  const okDates = [];
  for (const ch of chs) {
    const steps = stepsOf(ch.id);
    if (isVu(ch) || steps.some((s) => S.statusOf(`st:${ch.id}:${s.id}`))) lvl = Math.max(lvl, 1);
    for (const s of steps) {
      const k = `st:${ch.id}:${s.id}`;
      if (s.type === "fiche" && S.isDone(k)) lvl = Math.max(lvl, 2);
      if (EXO.has(s.type || "exercice") && (!s.lignes || s.lignes.includes(line.id))) {
        okDates.push(...((S.statusOf(k) || {}).ok || []), ...((S.statusOf("rv:" + k) || {}).ok || []));
      }
    }
  }
  for (const th of SUBJECTS.flatMap(themesOf)) for (const ex of themeExercises(th.id)) if ((ex.lignes || []).includes(line.id)) okDates.push(...((S.statusOf(`ex:${th.id}:${ex.id}`) || {}).ok || []));
  if (okDates.length) {
    lvl = Math.max(lvl, 3);
    const s = okDates.sort();
    if (daysBetween(s[0], s[s.length - 1]) >= 21) lvl = 4;
  }
  return lvl;
}

/* ---------- Statistiques par matière ---------- */
export function subjectStats(m) {
  const chs = chaptersOf(m), learned = chs.filter((c) => isLearned(c.id)).length;
  let min = 0, ok = 0, ko = 0, steps = 0, stepsDone = 0;
  for (const [k, st] of Object.entries(S.statusMap())) {
    if (!st || (st.m && st.m !== m)) continue;
    if (!st.m) { const ch = chapterMeta((k.split(":")[1] || "")); if (!ch || ch.m !== m) continue; }
    if (st.e === "ok") min += st.dur || 0;
    if (st.t === "exo" || /^(ex|rv|cs|dv):/.test(k) || EXO.has(st.ty)) { if (st.e === "ok") ok++; if (st.e === "rate") ko++; }
  }
  for (const ch of chs) for (const s of stepsOf(ch.id)) { steps++; if (S.isDone(`st:${ch.id}:${s.id}`)) stepsDone++; }
  let cards = 0;
  for (const r of Object.values(S.get("k").r || {})) cards += (r && r[m]) || 0;
  return { m, chapters: chs.length, learned, min, ok, ko, rate: ok + ko ? ok / (ok + ko) : null, steps, stepsDone, cards };
}

/* ---------- Libellés ---------- */
export function phaseLabel(d = todayISO()) {
  const prof = S.profile(), start = prof ? prof.jour1 : "2026-12-21";
  if (d < start) return { nom: "Démarrage", txt: `Jour 1 le ${fmtDay(start, { short: true })}`, n: 0 };
  const p = phaseOf(d);
  if (!p) return { nom: "Après l'examen", txt: "", n: 5 };
  return { nom: p.nom, txt: `jusqu'au ${fmtDay(p.au, { short: true, weekday: false })}`, n: p.n, p };
}
export function taskTypeLabel(t) {
  if (t.src === "step") return STEP_TYPES[t.type] || "Étape";
  if (t.src === "ex") return "Annales";
  if (t.src === "ctrl") return t.key.startsWith("dv:") ? "Devoir" : "Style du prof";
  if (t.src === "sc") return "Sujet complet";
  if (t.src === "ep") return "Épreuve";
  if (t.src === "gen") return "Révision";
  if (t.src === "rev") return "Revoir le chapitre";
  return H.KIND[t.kd] || ({ calcul: "Calcul", corr: "Correction", sujet: "Sujet complet", devoirs: "Devoirs", chaud: "À chaud" })[t.kd] || "Tâche";
}
export { subjName, subjShort, themeMeta, chapterMeta, dowISO };
