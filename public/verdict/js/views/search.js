// Verdict · recherche globale : chapitres, cartes, fiches et notions « déjà tombé » (dès qu'elles existent),
// et les séances des 15 prochains jours.
import * as P from "../plan.js";
import * as S from "../state.js";
import * as K from "../srs.js";
import { C, SUBJECTS, loadAll, subjShort } from "../content.js";
import { openSheet } from "../ui.js";
import { h, icon, todayISO, addDaysISO, relDay, fh, cap, fill } from "../util.js";
import { go } from "./shared.js";
import { dot } from "./parts.js";

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const compact = (s) => norm(s).replace(/[^a-z0-9]/g, "");
/** Tout le texte d'une fiche (valeurs seulement, pas les noms de champs). */
function textOf(x, out = []) {
  if (typeof x === "string") out.push(x);
  else if (Array.isArray(x)) x.forEach((v) => textOf(v, out));
  else if (x && typeof x === "object") for (const k in x) if (!["id", "type", "sous", "tombe"].includes(k)) textOf(x[k], out);
  return out;
}

const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Nombre d'occurrences du terme en début de mot (« SARL » trouve « SARL », pas « SARLU » au milieu d'un mot). */
function counter(q) {
  const words = norm(q).trim().split(/\s+/).filter((w) => w.length >= 2);
  if (!words.length) return null;
  const res = words.map((w) => new RegExp("(^|[^a-z0-9])" + esc(w), "g"));
  const cn = compact(q), loose = cn.length >= 3 && /\d/.test(q);
  return (t) => {
    const x = norm(t);
    let tot = 0;
    for (const re of res) { re.lastIndex = 0; const n = (x.match(re) || []).length; if (!n) return loose && compact(t).includes(cn) ? 1 : 0; tot += n; }
    return tot;
  };
}
const LIMIT = 4;
function results(q, mf) {
  const cnt = counter(q);
  if (!cnt || norm(q).trim().length < 2) return null;
  const subj = mf ? [mf] : SUBJECTS;
  const G = { chap: [], fiche: [], tombe: [], cartes: [], carnet: [], planning: [] };
  for (const m of subj) for (const ch of S.allChapters(m)) {
    const open = () => go("reviser", { tab: "chapitres", chapter: ch.id });
    const tn = cnt(`ch ${ch.num} ${ch.titre}`);
    if (tn) G.chap.push({ score: 100 + tn, kind: "Chapitre", m, text: `Ch. ${ch.num} · ${ch.titre}`, go: open });
    const data = C.chapters[ch.id];
    if (!data) continue;
    for (const t of data.deja_tombe || []) { const n = cnt(`${t.regle} ${t.question}`); if (n) G.tombe.push({ score: n * 3 + (cnt(t.regle) ? 10 : 0), kind: "Déjà tombé", m, text: t.regle, sub: t.question, go: open }); }
    const fn = cnt(textOf([data.fiche, data.formules, data.ecritures, data.points_cles]).join(" "));
    if (fn) G.fiche.push({ score: fn, kind: "Fiche", m, text: `Ch. ${ch.num} · ${ch.titre}`, sub: fn > 1 ? `${fn} mentions dans la fiche` : "1 mention dans la fiche", go: open });
  }
  // Cartes : regroupées par chapitre, la carte la plus pertinente en vitrine.
  const byCh = new Map();
  for (const m of subj) for (const c of K.cardsOf(m)) {
    const n = cnt(c.recto) * 3 + cnt(`${c.verso} ${c.source || ""}`);
    if (!n) continue;
    const key = c.ch ? K.chapterOfUnit(c.ch) : "perso-" + m;
    const g = byCh.get(key) || { m, key, n: 0, best: null, bs: -1, score: 0 };
    g.n++; g.score += n; if (n > g.bs) { g.bs = n; g.best = c; }
    byCh.set(key, g);
  }
  for (const g of byCh.values()) {
    const ch = S.chapterById(g.key);
    G.cartes.push({ score: g.score, kind: g.n > 1 ? `${g.n} cartes` : "Carte", m: g.m, text: g.best.recto, sub: ch ? `Ch. ${ch.num} · ${ch.titre}` : g.best.verso, go: () => go("reviser", ch ? { tab: "chapitres", chapter: ch.id } : { tab: "chapitres", m: g.m }) });
  }
  for (const e of Object.values(K.errors())) if (e && !e.x && (!mf || e.m === mf)) { const n = cnt(`${e.txt} ${e.bon || ""}`); if (n) G.carnet.push({ score: n, kind: "Carnet", m: e.m, text: e.txt, sub: e.bon, go: () => go("reviser", { tab: "erreurs" }) }); }
  const today = todayISO();
  for (let i = 0; i < 15 && G.planning.length < LIMIT; i++) {
    const d = addDaysISO(today, i);
    for (const s of P.planDay(d).slots) if (!s.info && !s.removed && (!mf || s.subject === mf) && cnt(`${s.label} ${s.noteText || ""}`)) G.planning.push({ score: 15 - i, kind: "Planning", m: s.subject, text: s.label, sub: `${cap(relDay(d))} à ${fh(s.start)}`, go: () => go("planning", { date: d, mode: "jour" }) });
  }
  for (const k in G) G[k].sort((a, b) => b.score - a.score);
  return G;
}
const GROUPS = [["chap", "Chapitres"], ["tombe", "Déjà tombé"], ["fiche", "Dans les fiches"], ["cartes", "Cartes"], ["carnet", "Carnet d'erreurs"], ["planning", "Planning"]];

export function openSearch() {
  const ready = loadAll();
  openSheet("Rechercher", (close) => {
    const list = h("div", { class: "search-res" });
    const input = h("input", { type: "search", placeholder: "Ex. : L223-19, BFR, TVA, SARL…", "aria-label": "Rechercher", autofocus: true, enterkeyhint: "search" });
    let mf = null;
    const more = new Set();
    const filt = h("div", { class: "chips subj search-f" });
    const drawF = () => fill(filt, ...[[null, "Tout"], ...SUBJECTS.map((m) => [m, subjShort(m)])].map(([m, t]) => h("button", { type: "button", class: "chip" + (m ? " m-" + m : "") + (mf === m ? " on" : ""), "aria-pressed": String(mf === m), on: { click: () => { mf = m; drawF(); draw(); } } }, m ? dot(m) : null, t)));
    const item = (x) => h("li", null, h("button", { type: "button", class: "res", on: { click: () => { close(); x.go(); } } },
      h("span", { class: "res-k" }, dot(x.m), x.kind), h("span", { class: "res-t" }, x.text), x.sub ? h("span", { class: "res-s" }, x.sub.length > 140 ? x.sub.slice(0, 138).replace(/\s+\S*$/, "") + "…" : x.sub) : null));
    const draw = () => {
      const G = results(input.value, mf);
      if (!G) { fill(list, h("p", { class: "muted small" }, "Cherche un article, une notion, un chapitre ou une séance. Les résultats sont rangés par type, les plus pertinents d'abord.")); return; }
      const parts = GROUPS.filter(([k]) => G[k].length).map(([k, t]) => {
        const all = G[k], open = more.has(k), shown = open ? all : all.slice(0, LIMIT);
        return h("section", { class: "res-g" },
          h("h4", null, t, h("span", { class: "badge soft" }, String(all.length))),
          h("ul", { class: "res-l" }, shown.map(item)),
          all.length > LIMIT ? h("button", { type: "button", class: "link-btn small", on: { click: () => { if (open) more.delete(k); else more.add(k); draw(); } } }, open ? "Moins" : `Voir les ${all.length}`) : null);
      });
      fill(list, ...(parts.length ? parts : [h("p", { class: "muted small" }, "Rien trouvé" + (mf ? " dans cette matière" : "") + ".")]));
    };
    input.addEventListener("input", () => { more.clear(); draw(); });
    drawF(); draw();
    ready.then(() => { if (input.isConnected && input.value.trim().length >= 2) draw(); });
    return [h("div", { class: "search-box" }, icon("search", 18), input), filt, list];
  });
}
