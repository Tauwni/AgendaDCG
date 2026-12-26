// Verdict · Progrès : la Carte du programme (Vu, Fiché, Réussi, Maîtrisé), les statistiques par matière, les trophées.
import * as P from "../plan.js";
import * as S from "../state.js";
import * as T from "../trophees.js";
import * as G from "../signal.js";
import * as Cl from "../classe.js";
import * as Store from "../store.js";
import { SUBJECTS, subjName, subjShort, subjUE, officialLines, exams, phaseOf } from "../content.js";
import { seg, ring } from "../ui.js";
import { h, icon, todayISO, daysBetween, fmtDay, fmtDur, plural } from "../util.js";
import { V, render, go, dot } from "./shared.js";
import { trophiesPage, medal } from "./trophees.js";
import { signalementsPanel } from "./signaler.js";

function countdowns() {
  const t = todayISO();
  return h("section", { class: "panel" }, h("h3", null, icon("flag", 18), "Examens"),
    h("ul", { class: "cd-list" }, exams().map((e) => h("li", { class: "cd-row" }, dot(e.m),
      h("b", null, `${e.ue} · ${subjName(e.m)}`), h("span", { class: "muted small" }, `${fmtDay(e.date)} · 9h30-12h30`),
      h("span", { class: "cd-j" }, "J-" + Math.max(0, daysBetween(t, e.date)))))),
    h("p", { class: "muted small" }, "Inscriptions : du 18 janvier au 22 février 2027 à 12h."));
}

function programmeMap() {
  const m = V.prog.m, all = officialLines(), lines = officialLines(m);
  const counted = all.filter((l) => l.dansMonCours !== false), lv = counted.map((l) => P.lineLevel(l));
  const pct = counted.length ? lv.filter((x) => x >= 4).length / counted.length : 0;
  const lvls = lines.map((l) => [l, P.lineLevel(l)]);
  const by = [0, 1, 2, 3, 4].map((k) => lvls.filter(([l, x]) => l.dansMonCours !== false && x === k).length);
  return h("section", { class: "panel pmap" },
    h("div", { class: "pmap-head" },
      ring(pct, 104, 9, `${Math.round(pct * 100)} % maîtrisé`, "maîtrisé"),
      h("div", null, h("h3", null, icon("target", 18), "Carte du programme 2027"),
        h("p", { class: "muted small" }, "Chaque ligne du programme officiel a 4 niveaux : Vu, Fiché, Réussi, Maîtrisé (réussi à nouveau au moins 21 jours plus tard). 100 % au niveau Maîtrisé : platine « Verdict : prêt »."),
        h("div", { class: "lv-legend" }, P.LEVELS.map((l, i) => h("span", { class: "lv-chip l" + (i + 1) }, l))))),
    h("div", { class: "subj-tabs tabs" }, SUBJECTS.map((x) => h("button", { type: "button", class: "tab", "aria-selected": String(x === m), on: { click: () => { V.prog.m = x; render(); } } }, dot(x), subjShort(x)))),
    lines.length ? [
      h("p", { class: "muted small" }, `${subjUE(m)} : ${plural(lines.length, "ligne")} · à faire ${by[0]} · vu ${by[1]} · fiché ${by[2]} · réussi ${by[3]} · maîtrisé ${by[4]}`),
      h("ul", { class: "pm-list" }, lvls.map(([l, x]) => h("li", { class: "pm-row" + (l.dansMonCours === false ? " out" : "") },
        h("span", { class: "pm-lv", "aria-label": x ? P.LEVELS[x - 1] : "À faire" }, [1, 2, 3, 4].map((k) => h("i", { class: x >= k ? "on l" + k : "" }))),
        h("span", { class: "pm-t" }, l.code ? h("b", null, l.code + " ") : null, l.texte),
        l.dansMonCours === false ? h("span", { class: "badge warn" }, "Pas dans mon cours") : h("span", { class: "badge soft" }, x ? P.LEVELS[x - 1] : "À faire"))))]
      : h("p", { class: "empty" }, "Les lignes du programme officiel 2027 arrivent avec tes Projets (MAJ.md, partie « Programme officiel »)."));
}

function stats() {
  const t = todayISO(), ph = phaseOf(t);
  return h("section", { class: "panel" }, h("h3", null, icon("chart", 18), "Par matière"),
    h("div", { class: "st-grid" }, SUBJECTS.map((m) => {
      const s = P.subjectStats(m), cv = P.coverage(m), e = exams().find((x) => x.m === m);
      return h("div", { class: "st-card m-" + m },
        h("p", { class: "st-h" }, dot(m), h("b", null, subjName(m)), e ? h("span", { class: "badge soft" }, "J-" + Math.max(0, daysBetween(t, e.date))) : null),
        h("div", { class: "kv" },
          h("div", null, h("strong", null, `${s.learned}/${s.chapters}`), h("span", null, "chapitres appris")),
          h("div", null, h("strong", null, `${s.stepsDone}/${s.steps}`), h("span", null, "étapes faites")),
          h("div", null, h("strong", null, fmtDur(s.min)), h("span", null, "de travail coché")),
          h("div", null, h("strong", null, s.rate == null ? "–" : Math.round(s.rate * 100) + " %"), h("span", null, "d'exercices réussis")),
          h("div", null, h("strong", null, String(s.cards)), h("span", null, "cartes révisées"))),
        cv && (ph && ph.n >= 2) ? h("p", { class: "small" }, "Première couverture : ", h("span", { class: "badge cov-" + cv.state }, P.COV_LABEL[cv.state])) : null);
    })));
}

export default function progres() {
  const admin = Cl.isAdmin() || (Store.hasClaude() && S.profileId() === "tony"), tab = V.prog.tab;
  return h("div", { class: "view progres" },
    h("div", { class: "tabs" }, [["carte", "Carte du programme"], ["stats", "Statistiques"], ["trophees", "Trophées"], ...(admin ? [["signalements", `Signalements${G.pending().length ? " · " + G.pending().length : ""}`]] : [])]
      .map(([k, l]) => h("button", { type: "button", class: "tab", "aria-selected": String(tab === k), on: { click: () => { V.prog.tab = k; render(); } } }, l))),
    tab === "stats" ? [countdowns(), stats()] : tab === "trophees" ? trophiesPage() : tab === "signalements" && admin ? signalementsPanel() : programmeMap());
}
