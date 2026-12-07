// Verdict · calcul du jour (droit fiscal) : l'énoncé, la saisie du résultat, puis la correction présentée
// comme sur une copie (règle, calcul, conclusion) avec l'astuce de calcul mental. Historique, série et niveaux.
import * as X from "../calcul.js";
import * as P from "../plan.js";
import * as S from "../state.js";
import { toast } from "../ui.js";
import { h, icon, todayISO, fmtDay, plural, addDaysISO } from "../util.js";
import { V, render, go } from "./shared.js";
import { addErrorSheet } from "./carnet.js";
import { confetti } from "./cards.js";

const NIV = ["", "niveau 1", "niveau 2", "niveau 3"];
const st = (V.calc = V.calc || { n: 0, start: {}, val: {} });

function table(t) {
  return h("div", { class: "tbl-wrap" }, h("table", { class: "tbl" },
    t.colonnes ? h("thead", null, h("tr", null, t.colonnes.map((c) => h("th", null, c)))) : null,
    h("tbody", null, t.lignes.map((l) => h("tr", null, l.map((c, i) => (i === 0 ? h("th", null, c) : h("td", null, c))))))));
}

function answerBox(p) {
  const inp = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", class: "calc-in", "aria-label": "Ton résultat en euros", placeholder: p.signe ? "ex. 12 345 ou −1 200" : "ex. 12 345,50", on: { input: (e) => { st.val[p.id] = e.target.value; }, keydown: (e) => { if (e.key === "Enter") go_(); } } });
  inp.value = st.val[p.id] || "";
  const go_ = () => {
    const v = X.parseNum(inp.value);
    if (v == null) { toast("Saisis un nombre, par exemple 12 345,50."); inp.focus(); return; }
    const secs = (Date.now() - (st.start[p.id] || Date.now())) / 1000;
    const ok = X.submit(p, v, secs);
    const slot = !p.n ? P.checkKindToday("calcul") : null;
    if (ok) confetti();
    toast(ok ? "Juste. Regarde quand même la correction et l'astuce." : "Pas tout à fait : la correction est en dessous.", slot ? { undo: () => S.setCheck(todayISO(), slot, 0) } : {});
    render();
  };
  return h("div", { class: "calc-answer" },
    h("label", { class: "field" }, h("span", null, "Ton résultat (en euros)"), h("div", { class: "calc-row" }, inp, h("span", { class: "calc-u" }, "€"))),
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: go_ } }, icon("check", 16), "Vérifier")),
    h("p", { class: "muted small" }, `Sans calculatrice, sur papier, comme à l'épreuve : 3 à 5 minutes. Un écart d'arrondi de ${p.tol || 1} € est accepté.`));
}

function correction(p) {
  const r = p.rec, ok = !!r.ok;
  return [
    h("div", { class: "calc-verdict " + (ok ? "ok" : "ko") }, icon(ok ? "check" : "x", 22),
      h("div", null, h("b", null, ok ? "Juste" : "Pas tout à fait"), h("p", null, `Ta réponse : ${X.eur(r.r)} · résultat : ${X.eur(p.answer)}${r.t ? ` · en ${Math.max(1, Math.round(r.t / 60))} min` : ""}`))),
    h("div", { class: "copie" },
      h("h4", null, h("span", { class: "copie-n" }, "1"), "La règle"),
      h("ul", null, p.regle.map((x) => h("li", null, x))),
      h("h4", null, h("span", { class: "copie-n" }, "2"), "Le calcul"),
      table({ colonnes: ["", "Calcul", "Résultat"], lignes: p.calcul }),
      h("h4", null, h("span", { class: "copie-n" }, "3"), "Conclusion"),
      h("p", { class: "copie-c" }, p.conclusion)),
    h("div", { class: "astuce" }, h("b", null, icon("bolt", 16), "Astuce de calcul mental"), h("p", null, p.astuce)),
    h("div", { class: "btns" },
      !ok ? h("button", { type: "button", class: "btn ghost", on: { click: () => go("reviser", { tab: "erreurs" }) } }, icon("note", 16), "Ajouté au carnet d'erreurs : voir") : null,
      h("button", { type: "button", class: "btn primary", on: { click: () => { st.n = X.nextPracticeIndex(); render(); window.scrollTo({ top: 0 }); } } }, icon("play", 16), "Un autre calcul (entraînement)"),
      p.n ? h("button", { type: "button", class: "btn ghost", on: { click: () => { st.n = 0; render(); } } }, "Revoir le calcul du jour") : null),
  ];
}

function statsPanel() {
  const today = todayISO(), s = X.stats(today), recs = X.records(), open = X.unlockedKeys();
  const days = [];
  for (let i = 13; i >= 0; i--) { const d = addDaysISO(today, -i), r = recs[d]; days.push(h("span", { class: "cday" + (r ? (r.ok ? " ok" : " ko") : "") + (d === today ? " today" : ""), title: fmtDay(d) + (r ? (r.ok ? " : juste" : " : faux") : " : pas fait") }, r ? (r.ok ? "✓" : "✗") : "·")); }
  return h("section", { class: "panel" },
    h("h3", null, icon("chart", 18), "Historique"),
    h("div", { class: "kv" },
      h("div", null, h("strong", null, String(s.cur)), h("span", null, s.cur > 1 ? "jours de suite" : "jour de suite")),
      h("div", null, h("strong", null, String(s.best)), h("span", null, "meilleure série")),
      h("div", null, h("strong", null, `${s.okDaily}/${s.daily}`), h("span", null, "calculs du jour justes")),
      h("div", null, h("strong", null, String(s.all - s.daily)), h("span", null, "entraînements en plus"))),
    h("div", { class: "cdays", "aria-label": "Les 14 derniers jours" }, days),
    h("h4", { class: "lab" }, "Types de calcul"),
    h("ul", { class: "ctypes" }, X.MODELES.map((m) => {
      const on = open.includes(m.key), n = X.annalesCount(m.key);
      return h("li", { class: on ? "" : "off" }, h("b", null, m.titre),
        h("span", { class: "muted small" }, on ? `${NIV[X.levelOf(m.key)]}${n ? ` · tombé ${n} fois aux annales` : ""}` : `arrive avec le chapitre sur ${m.chap}`));
    })),
    h("p", { class: "muted small" }, "La difficulté monte d'un niveau après 2 réussites de suite sur un type de calcul, et redescend après une erreur. Les types les plus souvent tombés aux annales reviennent le plus souvent."));
}

export function calcTab() {
  const today = todayISO(), p = X.problem(today, st.n);
  if (!p) {
    return [h("section", { class: "panel" }, h("h3", null, icon("calc", 18), "Calcul du jour"),
      h("p", null, "Aucun type de calcul n'est encore débloqué : ils arrivent avec les chapitres de droit fiscal ajoutés à Verdict."),
      h("p", { class: "muted small" }, "Un chapitre déclare ses types de calcul (champ « calculs ») ; voir MAJ.md.")), statsPanel()];
  }
  if (!p.rec && !st.start[p.id]) st.start[p.id] = Date.now();
  return [
    h("section", { class: "panel calc-main" },
      h("div", { class: "panel-head" },
        h("h3", null, icon("calc", 18), p.n ? `Entraînement n° ${p.n}` : "Calcul du jour"),
        h("span", { class: "badge soft" }, `${p.theme} · ${NIV[p.lvl]}`)),
      h("p", { class: "muted small" }, p.titre + (p.n ? " · ne compte pas dans la série" : "")),
      p.enonce.map((x) => h("p", null, x)),
      p.annexes.map((a) => [a.titre ? h("p", { class: "lab" }, a.titre) : null, table(a)]),
      h("p", { class: "calc-q" }, h("b", null, p.question)),
      p.rec ? correction(p) : answerBox(p)),
    statsPanel(),
  ];
}

/** Carte de l'accueil. */
export function calcCard() {
  const p = X.problem(todayISO(), 0), s = X.stats();
  return h("section", { class: "panel tile calc" },
    h("h3", null, icon("calc", 18), "Calcul du jour"),
    !p ? h("p", { class: "muted small" }, "Les calculs de droit fiscal arrivent avec tes chapitres de droit fiscal.")
      : p.rec ? h("div", { class: "tile-big" }, h("b", null, p.rec.ok ? "✓" : "✗"), h("span", null, p.rec.ok ? "juste" : "à revoir"), s.cur ? h("small", null, ` · ${plural(s.cur, "jour")} de suite`) : null)
        : h("p", null, h("b", null, p.titre), h("br"), h("span", { class: "muted small" }, `${NIV[p.lvl]} · 3 à 5 min, sans calculatrice`)),
    p ? h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm" + (p.rec ? "" : " primary"), on: { click: () => { st.n = 0; go("reviser", { tab: "calcul" }); } } }, p.rec ? "Voir la correction" : "Commencer", icon("right", 15))) : null);
}
