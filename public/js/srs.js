// Verdict · cartes (flashcards) et carnet d'erreurs.
// Cartes : 15 à 30 par chapitre (contenu commun) + cartes perso. Quatre réponses fixent la prochaine révision :
// Raté → demain, Difficile → 3 jours, Bien → 7 jours, Facile → 21 jours. La pile du jour mélange toutes les matières.
// Document « k » du profil : { c: { carte: { due, n, g, last } }, p: { carte perso }, r: { jour: { matière: nombre } } }.
// Carnet d'erreurs, document « err » : { e: { id: { m, ch, key, type, txt, d, at, ok, x } } }.
import * as S from "./state.js";
import { SUBJECTS, allChapters, chapterData, chapterMeta } from "./content.js";
import { isVu, isLearned } from "./plan.js";
import { todayISO, addDaysISO, uid, hashStr } from "./util.js";

export const GRADES = [[0, "Raté", 1], [1, "Difficile", 3], [2, "Bien", 7], [3, "Facile", 21]];
export const NEW_PER_DAY = 20;
export const ERR_TYPES = [["regle", "Règle oubliée"], ["condition", "Mauvaise condition"], ["calcul", "Calcul"], ["conclusion", "Pas de conclusion"], ["commentaire", "Commentaire vide"], ["horssujet", "Hors sujet"]];
export const errTypeLabel = (k) => (ERR_TYPES.find((x) => x[0] === k) || [k, "Erreur"])[1];

const doc = () => S.get("k");
export const cardState = (id) => (doc().c || {})[id] || null;

/** Toutes les cartes : celles des chapitres (contenu) et les cartes perso. */
export function allCards() {
  const out = [];
  for (const ch of allChapters()) {
    const d = chapterData(ch.id);
    for (const c of (d && d.cartes) || []) if (c && c.id) out.push({ ...c, m: ch.m, ch: ch.id });
  }
  for (const [id, c] of Object.entries(doc().p || {})) if (c && !c.x) out.push({ ...c, id, perso: true });
  return out;
}
export const cardsOfChapter = (chId) => allCards().filter((c) => c.ch === chId);

/** Pile du jour : cartes à revoir + nouvelles cartes des chapitres vus en cours, commencés ou appris. Options : { m: [matières], ch }. */
export function pile(opts = {}) {
  const today = todayISO(), all = allCards().filter((c) => (!opts.m || opts.m.includes(c.m)) && (!opts.ch || c.ch === opts.ch));
  const due = [], fresh = [];
  const introduced = Object.values(doc().c || {}).filter((s) => s && s.first === today).length;
  for (const c of all) {
    const st = cardState(c.id);
    if (st && st.due) { if (st.due <= today) due.push(c); }
    else {
      const ch = c.ch ? chapterMeta(c.ch) : null;
      if (opts.ch || c.perso || !ch || isVu(ch) || isLearned(ch.id)) fresh.push(c);
    }
  }
  const room = opts.ch ? fresh.length : Math.max(0, NEW_PER_DAY - introduced);
  // Mélange stable du jour, en alternant les matières.
  const mixd = (arr) => {
    const by = {};
    for (const c of arr.slice().sort((a, b) => hashStr(today + a.id) - hashStr(today + b.id))) (by[c.m] = by[c.m] || []).push(c);
    const out = [];
    let left = true;
    while (left) { left = false; for (const m of [...SUBJECTS, "mix"]) if (by[m] && by[m].length) { out.push(by[m].shift()); left = true; } }
    return out;
  };
  return { due: mixd(due), fresh: mixd(fresh).slice(0, room), waiting: Math.max(0, fresh.length - room) };
}
export const pileCount = () => { try { const p = pile(); return p.due.length + p.fresh.length; } catch (e) { return 0; } };

export function grade(card, g) {
  const today = todayISO(), cur = cardState(card.id), days = GRADES[g][2];
  const rec = { due: addDaysISO(today, days), n: ((cur && cur.n) || 0) + 1, g, last: today, first: (cur && cur.first) || today };
  const r = (doc().r || {})[today] || {};
  S.patch("k", { c: { [card.id]: rec }, r: { [today]: { [card.m]: (r[card.m] || 0) + 1 } } });
  return cur;
}
export function ungrade(card, before) {
  const today = todayISO(), r = (doc().r || {})[today] || {};
  S.patch("k", { c: { [card.id]: before ? { ...before } : { due: null, n: 0, g: null, last: null, first: null } }, r: { [today]: { [card.m]: Math.max(0, (r[card.m] || 1) - 1) } } });
}
export function createCard(f) {
  const id = "perso-" + uid();
  S.patch("k", { p: { [id]: { m: f.m, ch: f.ch || null, recto: f.recto, verso: f.verso, source: f.source || "Ma carte", at: Date.now() } } });
  return id;
}
export const deleteCard = (id) => S.patch("k", { p: { [id]: { x: 1 } } });
export const reviewsTotal = () => Object.values(doc().r || {}).reduce((a, r) => a + Object.values(r || {}).reduce((x, y) => x + (Number(y) || 0), 0), 0);

/* ---------- Carnet d'erreurs ---------- */
export const errors = () => Object.entries(S.get("err").e || {}).filter(([, e]) => e && !e.x).map(([id, e]) => ({ id, ...e })).sort((a, b) => (b.at || 0) - (a.at || 0));
export function addError(f) {
  const id = "e" + uid();
  S.patch("err", { e: { [id]: { m: f.m || null, ch: f.ch || null, key: f.key || null, type: f.type || "regle", txt: f.txt || "", label: f.label || "", d: todayISO(), at: Date.now(), ok: 0 } } });
  return id;
}
export const patchError = (id, p) => S.patch("err", { e: { [id]: p } });
/** Erreurs à revoir dans le prochain Mix (matières du Mix). */
export const mixErrors = (ms) => errors().filter((e) => !e.ok && (!ms || ms.includes(e.m)));
