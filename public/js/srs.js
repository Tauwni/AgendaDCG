// Verdict · cartes (répétition espacée SM-2 simplifiée), pile du jour, maîtrise des chapitres,
// carnet d'erreurs et historique des sujets. Chaque carte révisée est enregistrée seule (une clé par carte).
import * as Store from "./store.js";
import * as S from "./state.js";
import { C, SUBJECTS, contentOf, phaseOf, objectif, examMode } from "./content.js";
import { todayISO, addDaysISO, daysBetween, clamp, uid } from "./util.js";

const EMPTY = Object.freeze({});
export const GRADES = [["0", "À revoir"], ["1", "Difficile"], ["2", "Bien"], ["3", "Facile"]];
// Types d'erreur (v12) : les clés « regle » et « calcul » sont reprises ; les anciennes restent lisibles.
export const ERR_TAGS = [["regle", "Règle oubliée"], ["condition", "Mauvaise condition"], ["calcul", "Erreur de calcul"], ["conclusion", "Pas de conclusion"], ["commentaire", "Commentaire vide ou hors sujet"]];
export const ERR_LABELS = [...ERR_TAGS, ["methode", "Méthode ou formule"], ["enonce", "Piège d'énoncé"]];
export const COND = [["chrono", "Chrono, conditions d'examen"], ["libre", "Sans limite de temps"], ["cours", "Avec le cours"]];

/* ---------- Mémo : recalculé à chaque changement de données ou de contenu ---------- */
let mk = "";
const memo = new Map();
function cached(k, fn) {
  const key = Store.revision() + ":" + C.rev + ":" + todayISO();
  if (key !== mk) { memo.clear(); mk = key; }
  if (memo.has(k)) return memo.get(k);
  const v = fn(); memo.set(k, v); return v;
}

/* ---------- Unités de révision : un chapitre, ou ses sous-chapitres s'il en a ---------- */
export function unitsOf(m) {
  return cached("units:" + m, () => {
    const out = [];
    for (const ch of S.allChapters(m)) {
      if (Array.isArray(ch.sous) && ch.sous.length) for (const s of ch.sous) out.push({ ...s, m, parent: ch.id, contenu: ch.contenu });
      else out.push({ ...ch, m });
    }
    return out;
  });
}
const normQ = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/* ---------- Où en est le cours : les chapitres suivants ne sont pas encore proposés ---------- */
/** Dernier chapitre (ou sous-chapitre) vu en cours : réglé par toi (Réviser), sinon celui du calendrier de l'UFA ; null = tout est vu. */
export function courseLimit(m) {
  const p = S.pref("avance", null) || {};
  const v = Object.prototype.hasOwnProperty.call(p, m) ? p[m] : ((C.cal && C.cal.avancement) || {})[m];
  return v || null;
}
/** Une unité après ce point, que tu n'as pas déjà travaillée : pas encore vue en cours. */
export function notSeen(u) {
  if (!u || !u.m) return false;
  const lim = courseLimit(u.m);
  if (!lim) return false;
  if (S.chapState(u.id).s || (u.parent && S.chapState(u.parent).s)) return false;
  const list = unitsOf(u.m);
  let last = -1;
  list.forEach((x, i) => { if (x.id === lim || x.parent === lim) last = i; });
  if (last < 0) return false;
  const i = list.findIndex((x) => x.id === u.id || x.parent === u.id);
  return i > last;
}
export const seenUnits = (m) => unitsOf(m).filter((u) => !notSeen(u));
const lastIdx = (list, id) => { let k = -1; list.forEach((x, i) => { if (x.id === id || x.parent === id) k = i; }); return k; };
/** Avancer (ou reculer) le cours d'une matière : on garde d'où on partait, pour faire passer devant ce qui vient d'être vu. */
export function setCourseLimit(m, id) {
  const prev = courseLimit(m) || "";
  S.setPref("avance", { [m]: id || "" });
  S.setPref("avanceLog", { [m]: { d: todayISO(), from: prev, to: id || "" } });
  return prev;
}
/** Vu en cours ces 14 derniers jours (depuis la dernière mise à jour de l'avancement) et pas encore appris : à travailler en premier. */
export function justSeen(u, days = 14) {
  if (!u || !u.m) return false;
  const log = (S.pref("avanceLog", {}) || {})[u.m];
  if (!log || !log.d || !log.from || daysBetween(log.d, todayISO()) > days) return false;
  if ((S.chapState(u.id).s || 0) >= 2) return false;
  const list = unitsOf(u.m), a = lastIdx(list, log.from), b = log.to ? lastIdx(list, log.to) : list.length - 1, i = list.findIndex((x) => x.id === u.id);
  return a >= 0 && i > a && i <= b;
}

const unitOf = (c) => unitsOf(c.m).find((u) => u.id === c.ch) || unitsOf(c.m).find((u) => u.id === c.chapter || u.parent === c.chapter) || null;
/** Le chapitre d'une unité (lui-même, ou le chapitre parent d'un sous-chapitre). */
export const chapterOfUnit = (id) => { const u = S.chapterById(id); return u && u.parent ? u.parent : id; };

/* ---------- Cartes du contenu et cartes personnelles ---------- */
const kdoc = (m) => "k-" + m;
export const cardState = (m, id) => { const c = Store.get(kdoc(m)).c; return (c && c[id]) || null; };
const persoDoc = () => Store.get("cartes");

/** Toutes les cartes d'une matière (contenu chargé + cartes créées à la main), avec les modifications. */
export function cardsOf(m) {
  return cached("cards:" + m, () => {
    const out = [], ov = persoDoc().o || EMPTY, seen = new Set();
    for (const u of S.allChapters(m)) {
      const data = contentOf(u.id);
      if (!data || !Array.isArray(data.cartes)) continue;
      for (const c of data.cartes) {
        if (!c || !c.id) continue;
        // Une vraie flashcard = une notion courte à savoir. Les chiffres d'un cas du cours (type « exemple ») n'en sont pas :
        // ils restent dans la fiche et les exercices. Une même question déjà posée dans un autre chapitre n'est gardée qu'une fois.
        if (c.type === "exemple") continue;
        const key = normQ(c.recto);
        if (key && seen.has(key)) continue;
        if (key) seen.add(key);
        const o = ov[c.id] || EMPTY;
        if (o.x) continue;
        out.push({ ...c, recto: o.recto || c.recto, verso: o.verso || c.verso, niveau: o.niveau || c.niveau || "noyau", m, ch: c.sous || u.id, chapter: u.id, edited: !!(o.recto || o.verso), tombe: Array.isArray(c.tombe) && c.tombe.length ? c.tombe : null });
      }
    }
    for (const [id, c] of Object.entries(persoDoc().p || EMPTY)) {
      if (!c || c.x || c.m !== m) continue;
      out.push({ id, m, ch: c.ch || "", chapter: c.ch ? chapterOfUnit(c.ch) : "", recto: c.recto || "", verso: c.verso || "", niveau: c.niveau || "noyau", type: c.type || "perso", source: c.source || "Ma carte", perso: true, tombe: null });
    }
    return out;
  });
}
export const allCards = () => SUBJECTS.flatMap(cardsOf);
export function saveCardEdit(card, f) {
  if (card.perso) Store.patch("cartes", { p: { [card.id]: { ...f, at: Date.now() } } });
  else Store.patch("cartes", { o: { [card.id]: { ...f, at: Date.now() } } });
}
export function createCard(m, ch, f) {
  const id = "u" + uid();
  Store.patch("cartes", { p: { [id]: { m, ch: ch || "", recto: f.recto, verso: f.verso, niveau: f.niveau || "noyau", type: f.type || "perso", source: f.source || "Ma carte", at: Date.now() } } });
  return id;
}
export const deleteCard = (card) => (card.perso ? Store.patch("cartes", { p: { [card.id]: { x: 1 } } }) : Store.patch("cartes", { o: { [card.id]: { x: 1 } } }));
export const restoreCard = (card) => (card.perso ? Store.patch("cartes", { p: { [card.id]: { x: 0 } } }) : Store.patch("cartes", { o: { [card.id]: { x: 0 } } }));

/* ---------- Répétition espacée (SM-2 simplifié, 4 boutons) ---------- */
const MAX_I = 90;
export function schedule(st, g) {
  const s = st ? { ...st } : { i: 0, e: 250, n: 0, l: 0 };
  let i = s.i || 0, e = s.e || 250, n = s.n || 0;
  if (g === 0) { i = 0; e = Math.max(130, e - 20); n = 0; s.l = (s.l || 0) + 1; }
  else if (g === 1) { i = n === 0 ? 1 : Math.max(1, Math.round(i * 1.2)); e = Math.max(130, e - 15); n++; }
  else if (g === 2) { i = n === 0 ? 1 : n === 1 ? 3 : Math.max(i + 1, Math.round((i * e) / 100)); n++; }
  else { i = n === 0 ? 3 : n === 1 ? 6 : Math.max(i + 2, Math.round((i * e * 1.3) / 100)); e += 15; n++; }
  return { ...s, i: Math.min(MAX_I, i), e, n };
}
/** Délai affiché sous chaque bouton. */
export const previewDays = (st) => [0, 1, 2, 3].map((g) => schedule(st, g).i);
export function grade(card, g) {
  const today = todayISO(), st = cardState(card.m, card.id), nx = schedule(st, g);
  const rec = { i: nx.i, e: nx.e, n: nx.n, l: nx.l || 0, d: addDaysISO(today, nx.i), s: today, g, f: (st && st.f) || today };
  Store.patch(kdoc(card.m), { c: { [card.id]: rec } });
  const r = S.dayRec(today).fc || {};
  S.patchDay(today, { fc: { r: (r.r || 0) + 1, nw: (r.nw || 0) + (st ? 0 : 1), ok: (r.ok || 0) + (g >= 2 ? 1 : 0) } });
  const tombe = card.tombe && (!Array.isArray(card.tombe) || card.tombe.length);
  const auto = g === 0 && (rec.l >= 2 || tombe) ? autoError("c-" + card.m + "-" + card.id, { m: card.m, ch: card.ch || card.chapter, txt: card.recto, bon: card.verso, tag: "regle", imp: tombe, src: "Carte ratée" + (rec.l >= 2 ? ` ${rec.l} fois` : " (déjà tombée)") }) : null;
  return { before: st, after: rec, auto };
}
/** Annuler une réponse : la carte retrouve son état précédent (ou redevient nouvelle). */
export function ungrade(card, before, auto = null) {
  dropAutoError(auto);
  Store.patch(kdoc(card.m), { c: { [card.id]: before ? before : { i: 0, e: 250, n: 0, l: 0, d: null, s: null, g: null, f: null } } });
  const today = todayISO(), r = S.dayRec(today).fc || {};
  S.patchDay(today, { fc: { r: Math.max(0, (r.r || 0) - 1), nw: Math.max(0, (r.nw || 0) - (before ? 0 : 1)) } });
}
const seen = (st) => !!(st && st.s);

/* ---------- Maîtrise ---------- */
/** Une carte est « mûre » au-delà de ce seuil : 21 jours, puis de moins en moins jusqu'à 7 jours en phase 4. */
export function matureDays(d = todayISO()) {
  if (phaseOf(d).n >= 4) return 7;
  return clamp(Math.round(daysBetween(d, objectif()) / 4), 7, 21);
}
export const LEVELS = { fragile: "Fragile", moyen: "Moyen", maitrise: "Maîtrisé" };
export function mastery(unitId) {
  return cached("mastery:" + unitId, () => {
    const u = S.chapterById(unitId);
    if (!u) return { level: null, why: "" };
    if (u.contenu && !contentOf(u.parent || unitId)) return { level: null, why: "Chargement du chapitre…" };
    const subIds = Array.isArray(u.sous) && u.sous.length ? u.sous.map((s) => s.id) : null;
    const inUnit = (c) => (subIds ? subIds.includes(c.ch) || c.ch === unitId : c.ch === unitId);
    const noyau = cardsOf(u.m).filter((c) => !c.perso && c.niveau !== "bonus" && inUnit(c));
    const md = matureDays();
    let seenN = 0, mature = 0, acquired = 0;
    for (const c of noyau) { const st = cardState(c.m, c.id); if (!seen(st)) continue; seenN++; if (st.i >= md) mature++; if (st.i >= 3) acquired++; }
    const errs = Object.values(errors()).filter((e) => e && !e.x && !e.ok && (e.ch === unitId || (subIds && subIds.includes(e.ch)) || (u.parent && e.ch === u.parent)));
    const imp = errs.filter((e) => e.imp).length;
    const tries = history().filter((x) => Array.isArray(x.ch) && (x.ch.includes(unitId) || (u.parent && x.ch.includes(u.parent)) || (subIds && x.ch.some((c) => subIds.includes(c))))).sort((a, b) => (a.date + a.at).localeCompare(b.date + b.at));
    const last = tries.length ? tries[tries.length - 1] : null;
    const note = last ? last.note : null;
    const total = noyau.length;
    const parts = [];
    if (total) parts.push(`${mature} carte${mature > 1 ? "s" : ""} noyau mûre${mature > 1 ? "s" : ""} sur ${total} (intervalle ≥ ${md} j)`);
    if (errs.length) parts.push(`${errs.length} erreur${errs.length > 1 ? "s" : ""} à retravailler${imp ? ` dont ${imp} importante${imp > 1 ? "s" : ""}` : ""}`);
    if (note != null) parts.push(`dernier sujet ${fmtNote(note)}/20`);
    if (!seenN && note == null) return { level: null, why: total ? `Aucune carte noyau révisée sur ${total}.` : "Pas encore de cartes pour ce chapitre.", total, mature, seen: 0, md };
    const pm = total ? mature / total : 1, pa = total ? acquired / total : 1;
    let level = "fragile";
    if (total && pm >= 0.8 && seenN === total && !imp && (note == null || note >= 12)) level = "maitrise";
    else if ((pa >= 0.5 || pm >= 0.4) && imp <= 2 && (note == null || note >= 8)) level = "moyen";
    return { level, why: parts.join(" · ") + ".", total, mature, seen: seenN, md, imp, note };
  });
}
export const fmtNote = (n) => (Math.round(n * 10) / 10).toString().replace(".", ",");
/** Le bonus d'un chapitre se débloque quand son noyau est maîtrisé (ou à la main). */
export function bonusOpen(unitId) {
  const ch = chapterOfUnit(unitId);
  if ((S.pref("bonus", {}) || {})[ch]) return true;
  return mastery(unitId).level === "maitrise" || mastery(ch).level === "maitrise";
}

/* ---------- Pile du jour ---------- */
/** Nouvelles cartes par jour : 12 d'habitude, 15 quand un contrôle approche (14 jours), 10 un soir K.O. ; réglable à la main dans Plus. */
export function newPerDay(d = todayISO()) {
  if (examMode(d)) return 0; // mode examens : on consolide, plus de nouvelles cartes
  const set = Number(S.pref("nouvelles", 0));
  if (set >= 10 && set <= 15) return set;
  if ((S.dayRec(d) || {}).en === "ko") return 10;
  const soon = Object.values(S.controlsMerged()).some((c) => c && !c.x && c.type !== "devoir" && c.date >= d && daysBetween(d, c.date) <= 14);
  return soon ? 15 : 12;
}
/** Chapitres en jeu : tous ceux vus en cours (tout le contenu envoyé), plus ceux d'un contrôle dans les 14 jours (mis en avant). */
export function activeUnits(d = todayISO()) {
  return cached("active:" + d, () => {
    const out = new Set(), ctrl = new Set();
    for (const c of Object.values(S.controlsMerged())) {
      if (!c || c.x || !c.date || c.date < d || daysBetween(d, c.date) > 14) continue;
      for (const id of c.ch || []) { ctrl.add(id); const u = S.chapterById(id); if (u && Array.isArray(u.sous)) u.sous.forEach((s) => ctrl.add(s.id)); }
    }
    for (const m of SUBJECTS) for (const u of unitsOf(m)) {
      const st = S.chapState(u.id).s || (u.parent ? S.chapState(u.parent).s : 0);
      const inCtrl = ctrl.has(u.id) || (u.parent && ctrl.has(u.parent));
      if (!inCtrl && notSeen(u)) continue; // pas encore vu en cours : pas de nouvelles cartes
      if (st >= 1 || u.contenu !== false || inCtrl) out.add(u.id);
    }
    return { units: out, ctrl };
  });
}
/**
 * Révision express (veille d'un contrôle) : 25 cartes au plus sur les chapitres donnés,
 * d'abord celles ratées (surtout plusieurs fois), puis les « déjà tombé », puis celles dues ; les cartes bien sues sont laissées de côté.
 */
export function expressPile(chapters, max = 25) {
  const today = todayISO(), only = new Set(chapters.flatMap((id) => [id, ...((S.chapterById(id) || {}).sous || []).map((s) => s.id)]));
  const list = [];
  for (const c of allCards()) {
    if (!only.has(c.ch) && !only.has(c.chapter)) continue;
    if (c.niveau === "bonus") continue;
    const st = cardState(c.m, c.id), tombe = !!(c.tombe && (!Array.isArray(c.tombe) || c.tombe.length));
    let sc = 0;
    if (st && st.s) {
      sc += 4 * Math.min(3, st.l || 0) + (st.g === 0 ? 4 : st.g === 1 ? 2 : 0) + (st.d && st.d <= today ? 2 : 0);
      if (!sc && (st.i || 0) >= 14) continue; // bien sue : pas besoin ce soir
    } else sc += 1;
    if (tombe) sc += 2 + (Array.isArray(c.tombe) ? Math.min(4, c.tombe.length) : 1); // tombé plusieurs fois : encore plus tôt
    list.push({ c, sc });
  }
  list.sort((a, b) => b.sc - a.sc);
  return list.slice(0, max).map((x) => x.c);
}
export function pile(opts = {}) {
  if (opts.express && opts.chapters) return { due: expressPile(opts.chapters), fresh: [], rest: [], waiting: 0, doneToday: 0 };
  const today = todayISO(), { units, ctrl } = activeUnits(today);
  const ids = opts.chapters && opts.chapters.length ? opts.chapters : opts.chapter ? [opts.chapter] : null;
  const only = ids ? new Set(ids.flatMap((id) => [id, ...((S.chapterById(id) || {}).sous || []).map((s) => s.id)])) : null;
  // opts.all (bouton « Flashcards » d'un chapitre) : toutes les cartes du chapitre, bonus compris ; d'abord celles à revoir, puis les nouvelles, puis les autres.
  const all = !!(opts.all && only), due = [], fresh = [], rest = [];
  for (const c of allCards()) {
    if (only && !only.has(c.ch) && !only.has(c.chapter)) continue;
    if (!only && !c.perso && !units.has(c.ch) && !units.has(c.chapter)) continue;
    if (!all && c.niveau === "bonus" && !bonusOpen(c.ch || c.chapter)) continue;
    const st = cardState(c.m, c.id);
    const cs = S.chapState(c.ch || c.chapter).s || 0;
    const pr = (justSeen(unitOf(c)) ? 3 : 0) + (c.tombe ? 1 + (Array.isArray(c.tombe) ? Math.min(4, c.tombe.length) : 1) : 0) + (ctrl.has(c.ch) || ctrl.has(c.chapter) ? 2 : 0) + (cs === 1 ? 2 : 0) + (c.niveau === "bonus" ? -1 : 0);
    if (seen(st)) { if (st.d && st.d <= today) due.push({ c, pr, late: daysBetween(st.d, today) }); else if (all) rest.push({ c, pr, d: st.d || "" }); }
    else fresh.push({ c, pr });
  }
  rest.sort((a, b) => b.pr - a.pr || a.d.localeCompare(b.d));
  due.sort((a, b) => b.pr - a.pr || b.late - a.late);
  fresh.sort((a, b) => b.pr - a.pr || (a.c.niveau === "bonus") - (b.c.niveau === "bonus"));
  // Nouvelles cartes : à priorité égale, on alterne les matières (une de chaque, à tour de rôle), dans l'ordre des chapitres.
  if (!only) {
    const groups = new Map();
    for (const x of fresh) { const k = x.pr + "|" + x.c.m; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
    const out = [], prs = [...new Set(fresh.map((x) => x.pr))];
    for (const p of prs) {
      const qs = [...groups.entries()].filter(([k]) => Number(k.split("|")[0]) === p).map(([, v]) => v);
      for (let i = 0; qs.some((q) => i < q.length); i++) for (const q of qs) if (i < q.length) out.push(q[i]);
    }
    fresh.splice(0, fresh.length, ...out);
  }
  const doneNew = (S.dayRec(today).fc || {}).nw || 0;
  const room = only ? fresh.length : Math.max(0, newPerDay() - doneNew);
  return { due: due.map((x) => x.c), fresh: fresh.slice(0, room).map((x) => x.c), rest: rest.map((x) => x.c), waiting: Math.max(0, fresh.length - room), doneToday: (S.dayRec(today).fc || {}).r || 0 };
}
export function chapterCardStats(unitId) {
  const u = S.chapterById(unitId);
  if (!u) return { total: 0, seen: 0, due: 0, bonus: 0 };
  const ids = new Set([unitId, ...(u.sous || []).map((s) => s.id)]);
  const today = todayISO();
  let total = 0, sn = 0, due = 0, bonus = 0;
  for (const c of cardsOf(u.m)) {
    if (!ids.has(c.ch) && !ids.has(c.chapter)) continue;
    total++; if (c.niveau === "bonus") bonus++;
    const st = cardState(c.m, c.id); if (seen(st)) { sn++; if (st.d <= today) due++; }
  }
  return { total, seen: sn, due, bonus };
}

/* ---------- Carnet d'erreurs ---------- */
export const errors = () => Store.get("err").e || EMPTY;
export function addError(f) {
  const id = "e" + uid(), today = todayISO();
  Store.patch("err", { e: { [id]: { m: f.m || "", ch: f.ch || "", txt: f.txt || "", bon: f.bon || "", tag: f.tag || "regle", imp: f.imp ? 1 : 0, src: f.src || "", at: Date.now(), date: today, retry: f.imp ? addDaysISO(today, 3) : null, ok: 0, n: 0 } } });
  return id;
}
export const patchError = (id, p) => Store.patch("err", { e: { [id]: p } });
/**
 * Le carnet se remplit tout seul : carte ratée une deuxième fois (ou dès la première si elle est déjà tombée),
 * calcul du jour faux, question de sujet ratée. Une seule entrée par source ; une entrée supprimée à la main ne revient pas.
 * Rend l'id créé (pour pouvoir annuler), ou null.
 */
export function autoError(key, f) {
  const id = "a-" + String(key).replace(/[^a-z0-9-]/gi, "-"), cur = errors()[id], today = todayISO();
  if (cur && cur.x) return null;
  if (cur) { if (cur.ok) patchError(id, { ok: 0, retry: addDaysISO(today, 3), date: today }); return null; }
  Store.patch("err", { e: { [id]: { m: f.m || "", ch: f.ch || "", txt: f.txt || "", bon: f.bon || "", tag: f.tag || "regle", imp: f.imp ? 1 : 0, src: f.src || "", auto: 1, at: Date.now(), date: today, retry: addDaysISO(today, f.imp ? 2 : 3), ok: 0, n: 0 } } });
  return id;
}
export const dropAutoError = (id) => { if (id) Store.patch("err", { e: { [id]: null } }); };
export function retryResult(id, success) {
  const e = errors()[id]; if (!e) return;
  const today = todayISO();
  if (success) patchError(id, { ok: 1, okDate: today, n: (e.n || 0) + 1, retry: null });
  else patchError(id, { n: (e.n || 0) + 1, retry: addDaysISO(today, 3) });
}
export function errorToCard(id) {
  const e = errors()[id]; if (!e) return null;
  const cid = createCard(e.m, e.ch, { recto: e.txt.length > 140 ? e.txt.slice(0, 137) + "…" : e.txt, verso: e.bon || "À compléter", type: "piege", source: "Carnet d'erreurs", niveau: "noyau" });
  patchError(id, { card: cid });
  return cid;
}
export function retryDue(d = todayISO()) {
  return Object.entries(errors()).filter(([, e]) => e && !e.x && !e.ok && e.retry && e.retry <= d).map(([id, e]) => ({ id, ...e }));
}

/* ---------- Sujets : historique ---------- */
export const historyMap = () => Store.get("suj").h || EMPTY;
export const history = () => Object.entries(historyMap()).filter(([, x]) => x && !x.x).map(([id, x]) => ({ id, ...x }));
export function saveAttempt(rec) {
  const id = "h" + uid();
  Store.patch("suj", { h: { [id]: { ...rec, at: Date.now() } } });
  return id;
}
export const removeAttempt = (id) => Store.patch("suj", { h: { [id]: { x: 1 } } });
export const restoreAttempt = (id) => Store.patch("suj", { h: { [id]: { x: 0 } } });
/** Tous les sujets d'entraînement des chapitres chargés. */
export function sujetsOf(m) {
  const out = [];
  for (const ch of S.allChapters(m)) {
    const data = contentOf(ch.id);
    ((data && data.sujets) || []).forEach((s, i) => out.push({ ...s, m, chapitre: ch.id, chTitre: ch.titre, chNum: ch.num, pdf: s.pdf || (i === 0 && data.pdf ? { sujet: data.pdf.sujet, corrige: data.pdf.corrige } : null) }));
  }
  return out;
}
export function noteFromEval(sujet, ev) {
  let got = 0, max = 0;
  for (const d of sujet.dossiers || []) for (const q of d.questions || []) {
    max += q.points || 0;
    const r = ev[q.num];
    got += (q.points || 0) * (r === "ok" ? 1 : r === "part" ? 0.5 : 0);
  }
  return max ? Math.round((got / max) * 200) / 10 : 0;
}
