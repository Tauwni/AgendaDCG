// Verdict · Carte du programme (v12, E1) : chaque ligne du programme à 4 niveaux (Vu, Fiché, Réussi, Maîtrisé).
// Les lignes officielles viennent de data/programme/<matière>.json (envoyé par les Projets) ;
// en attendant, une ligne par chapitre ou sous-chapitre du cours.
import * as S from "./state.js";
import * as K from "./srs.js";
import { C, SUBJECTS } from "./content.js";
import { daysBetween } from "./util.js";

export const LEVELS = ["Pas vu", "Vu", "Fiché", "Réussi", "Maîtrisé"];
const PROG = {};
const tried = new Set();
/** Charge la liste officielle d'une matière (une seule tentative par session). */
export function loadProgramme(m) {
  if (tried.has(m)) return Promise.resolve(PROG[m] || null);
  tried.add(m);
  return fetch(`data/programme/${m}.json`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((x) => { if (x && Array.isArray(x.lignes)) { PROG[m] = x; C.rev++; } return PROG[m] || null; });
}
export const official = (m) => !!(PROG[m] && PROG[m].lignes);

export function lines(m) {
  if (official(m)) return PROG[m].lignes.map((l) => ({ id: l.id, theme: l.theme || "", libelle: l.libelle || l.id, chapitres: Array.isArray(l.chapitres) ? l.chapitres : [], official: true }));
  const out = [];
  for (const ch of S.allChapters(m)) {
    const theme = (ch.num ? "Ch. " + ch.num + " · " : "") + ch.titre;
    if (Array.isArray(ch.sous) && ch.sous.length) for (const s of ch.sous) out.push({ id: s.id, theme, libelle: (s.num ? s.num + " · " : "") + s.titre, chapitres: [s.id], official: false });
    else out.push({ id: ch.id, theme, libelle: ch.titre, chapitres: [ch.id], official: false });
  }
  return out;
}

/** Dates de réussite sans notes d'un chapitre : sujets notés 10/20 ou plus (pas « avec le cours »), « À toi » réussis. */
function wins(id) {
  const parent = (S.chapterById(id) || {}).parent || null;
  const d = [];
  for (const x of K.history()) if (Array.isArray(x.ch) && (x.ch.includes(id) || (parent && x.ch.includes(parent))) && Number(x.note) >= 10 && x.cond !== "cours" && x.date) d.push(x.date);
  for (const [k, v] of Object.entries(S.pref("atoi", null) || {})) if (v && v.r === "ok" && v.d && (k.startsWith(id + ":"))) d.push(v.d);
  return d.sort();
}
function unitLevel(id) {
  const ch = S.chapterById(id) || {}, invAll = S.pref("inventaire", null) || {};
  const inv = { ...(invAll[ch.parent] || {}), ...(invAll[id] || {}) };
  const st = Math.max(S.chapState(id).s || 0, ch.parent ? 0 : 0);
  let lv = st >= 1 || inv.vu ? 1 : 0;
  if (lv && (inv.fiche || st >= 2)) lv = 2;
  const w = wins(id);
  if (w.length) lv = Math.max(lv, 3);
  if (w.length >= 2 && daysBetween(w[0], w[w.length - 1]) >= 21) lv = 4;
  return lv;
}
/** Niveau d'une ligne : le meilleur de ses chapitres, ou ce que tu as coché à la main. */
export function lineLevel(l) {
  // Un chapitre découpé en sous-chapitres vaut son sous-chapitre le moins avancé.
  const lvOf = (id) => { const c = S.chapterById(id); return c && Array.isArray(c.sous) && c.sous.length ? Math.min(...c.sous.map((x) => unitLevel(x.id))) : unitLevel(id); };
  const auto = l.chapitres.length ? Math.max(0, ...l.chapitres.map(lvOf)) : 0;
  const man = Number((S.pref("carte", null) || {})[l.id]) || 0;
  return { auto, man, level: Math.max(auto, man) };
}
export const setManual = (id, lv) => S.setPref("carte", { [id]: lv });

/** Part des lignes à chaque niveau (au moins ce niveau). */
export function summary(m) {
  const ls = lines(m), lv = ls.map((l) => lineLevel(l).level);
  const at = [1, 2, 3, 4].map((k) => (ls.length ? Math.round((100 * lv.filter((x) => x >= k).length) / ls.length) : 0));
  return { n: ls.length, at, hors: ls.filter((l) => l.official && !l.chapitres.length).length };
}
/** Le platine « Verdict : prêt » demande aussi 100 % des lignes des 4 matières au niveau Maîtrisé. */
export const ready = () => SUBJECTS.every((m) => { const s = summary(m); return s.n > 0 && s.at[3] === 100; });
