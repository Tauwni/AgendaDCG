// Verdict · calcul fiscal du jour (à poser à la main, sans calculatrice) : énoncé, saisie du résultat,
// correction présentée comme sur une copie (règle, calcul, conclusion) et astuce de calcul mental.
import * as X from "../calcul.js";
import * as S from "../state.js";
import { toast } from "../ui.js";
import { h, icon, todayISO, fmtDay, plural, addDaysISO } from "../util.js";
import { render } from "./shared.js";

const NIV = ["", "niveau 1", "niveau 2", "niveau 3"];
const st = { n: 0, start: {}, val: {} };

function table(t) {
  return h("div", { class: "tbl-wrap" }, h("table", { class: "tbl" },
    t.colonnes ? h("thead", null, h("tr", null, t.colonnes.map((c) => h("th", null, c)))) : null,
    h("tbody", null, t.lignes.map((l) => h("tr", null, l.map((c, i) => (i === 0 ? h("th", null, c) : h("td", null, c))))))));
}
function answerBox(p, onDone) {
  const inp = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", class: "calc-in", "aria-label": "Ton résultat en euros", placeholder: "ex. 12 345,50", on: { input: (e) => { st.val[p.id] = e.target.value; }, keydown: (e) => { if (e.key === "Enter") check(); } } });
  inp.value = st.val[p.id] || "";
  const check = () => {
    const v = X.parseNum(inp.value);
    if (v == null) { toast("Saisis un nombre, par exemple 12 345,50."); inp.focus(); return; }
    const ok = X.submit(p, v, (Date.now() - (st.start[p.id] || Date.now())) / 1000);
    toast(ok ? "Juste. Regarde quand même la correction et l'astuce." : "Pas tout à fait : la correction est en dessous. L'erreur est notée au carnet.");
    // Le calcul du jour coche la ligne « Calcul fiscal du jour », d'où qu'il soit fait.
    if (!p.n && !S.isDone(`fx:${p.date}:calcul`)) S.setStatus(`fx:${p.date}:calcul`, "ok", { m: "fs", dur: 10, ty: "calcul" });
    if (onDone && !p.n) onDone(ok);
    render();
  };
  return h("div", { class: "calc-answer" },
    h("label", { class: "field" }, h("span", null, "Ton résultat (en euros), posé à la main"), h("div", { class: "calc-row" }, inp, h("span", { class: "calc-u" }, "€"))),
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: check } }, icon("check", 16), "Vérifier")),
    h("p", { class: "muted small" }, `Sans calculatrice, sur papier, comme à l'épreuve : 10 minutes. Un écart d'arrondi de ${p.tol || 1} € est accepté.`));
}
function correction(p) {
  const r = p.rec, ok = !!r.ok;
  return [
    h("div", { class: "calc-verdict " + (ok ? "ok" : "ko") }, icon(ok ? "check" : "x", 22),
      h("div", null, h("b", null, ok ? "Juste" : "Pas tout à fait"), h("p", null, `Ta réponse : ${X.eur(r.r)} · résultat : ${X.eur(p.answer)}`))),
    h("div", { class: "copie" },
      h("h4", null, h("span", { class: "copie-n" }, "1"), "La règle"), h("ul", null, p.regle.map((x) => h("li", null, x))),
      h("h4", null, h("span", { class: "copie-n" }, "2"), "Le calcul"), table({ colonnes: ["", "Calcul", "Résultat"], lignes: p.calcul }),
      h("h4", null, h("span", { class: "copie-n" }, "3"), "Conclusion"), h("p", { class: "copie-c" }, p.conclusion)),
    h("div", { class: "astuce" }, h("b", null, icon("bolt", 16), "Astuce de calcul mental"), h("p", null, p.astuce)),
  ];
}
/** Le calcul (du jour ou d'entraînement), pour le mode séance comme pour Réviser. */
export function calcBody(onDone, n = 0) {
  const p = X.problem(todayISO(), n);
  if (!p) return h("p", { class: "empty" }, "Aucun type de calcul disponible pour l'instant.");
  if (!p.rec && !st.start[p.id]) st.start[p.id] = Date.now();
  return h("div", { class: "calc-main" },
    h("p", { class: "muted small" }, `${p.titre} · ${p.theme} · ${NIV[p.lvl]}`),
    p.enonce.map((x) => h("p", null, x)),
    p.annexes.map((a) => [a.titre ? h("p", { class: "lab" }, a.titre) : null, table(a)]),
    h("p", { class: "calc-q" }, h("b", null, p.question)),
    p.rec ? correction(p) : answerBox(p, onDone));
}
export function calcPanel() {
  const today = todayISO(), s = X.stats(today), recs = X.records();
  const days = [];
  for (let i = 13; i >= 0; i--) { const d = addDaysISO(today, -i), r = recs[d]; days.push(h("span", { class: "cday" + (r ? (r.ok ? " ok" : " ko") : "") + (d === today ? " today" : ""), title: fmtDay(d) + (r ? (r.ok ? " : juste" : " : faux") : " : pas fait") }, r ? (r.ok ? "✓" : "✗") : "·")); }
  return [
    h("section", { class: "panel" },
      h("div", { class: "panel-head" }, h("h3", null, icon("calc", 18), st.n ? `Entraînement n° ${st.n}` : "Calcul fiscal du jour"),
        h("button", { type: "button", class: "btn sm", on: { click: () => { st.n = X.nextPracticeIndex(); render(); } } }, icon("play", 15), "Un autre (entraînement)")),
      calcBody(null, st.n)),
    h("section", { class: "panel" },
      h("h3", null, icon("chart", 18), "Historique"),
      h("div", { class: "kv" },
        h("div", null, h("strong", null, String(s.cur)), h("span", null, s.cur > 1 ? "jours de suite" : "jour de suite")),
        h("div", null, h("strong", null, String(s.best)), h("span", null, "meilleure série")),
        h("div", null, h("strong", null, `${s.okDaily}/${s.daily}`), h("span", null, "calculs du jour justes"))),
      h("div", { class: "cdays", "aria-label": "Les 14 derniers jours" }, days),
      h("p", { class: "muted small" }, "La difficulté monte d'un niveau après 2 réussites de suite sur un type de calcul, et redescend après une erreur.")),
  ];
}
