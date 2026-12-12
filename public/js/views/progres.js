// Verdict · Progrès : bilan de la semaine, temps par matière, alerte finance, 6 dernières semaines,
// régularité, prévision, avancement des chapitres, et la page Trophées.
import * as P from "../plan.js";
import { SUBJECTS, subjName, subjShort, objectif, startDate, examWindow } from "../content.js";
import { h, icon, todayISO, mondayISO, addDaysISO, fmtDay, fmtDur, daysBetween, plural, maxISO } from "../util.js";
import { V, render } from "./shared.js";
import { dot } from "./parts.js";
import { seg } from "../ui.js";
import { trophiesPage } from "./trophees.js";
import { notesPage, cartePage } from "./notes.js";
import * as T from "../trophees.js";

const state = { week: null, view: "bilan" };

function bars(rows, max) {
  return h("div", { class: "bars" }, rows.map(([k, label, v, txt]) => h("div", { class: "barrow m-" + k },
    h("span", { class: "bl" }, label), h("div", { class: "bt" }, h("i", { style: { width: (max ? Math.round((100 * v) / max) : 0) + "%" } })), h("span", { class: "bn" }, txt))));
}

export default function progres() {
  const top = seg([["bilan", "Bilan"], ["notes", "Notes"], ["carte", "Carte"], ["trophees", "Trophées"]], state.view, (v) => { state.view = v; render(); }, "Affichage");
  if (state.view === "trophees") return h("div", { class: "view progres" }, top, trophiesPage());
  if (state.view === "notes") return h("div", { class: "view progres" }, top, notesPage());
  if (state.view === "carte") return h("div", { class: "view progres" }, top, cartePage());
  const today = todayISO(), cur = mondayISO(today), first = mondayISO(startDate());
  const mon = state.week && state.week <= cur ? state.week : cur;
  const st = P.weekStats(mon), sf = mon === cur ? P.weekSoFar(mon) : { done: st.done, due: st.total };
  const pct = sf.due ? Math.round((100 * sf.done) / sf.due) : 0;
  const keys = ["so", "fs", "fi", "cp", "mix", "dev"], label = { mix: "Toutes matières", dev: "Devoirs" };
  const mx = Math.max(60, ...keys.map((k) => st.mins[k]));
  const hist = [];
  for (let i = 5; i >= 0; i--) { const m = addDaysISO(mon, -7 * i); if (m < first) continue; const s = P.weekStats(m); hist.push({ m, min: s.minutes, pct: s.total ? Math.round((100 * s.done) / s.total) : 0 }); }
  const hmax = Math.max(60, ...hist.map((x) => x.min));
  const sk = P.streak(), prog = P.programme(), lag = P.financeLag(today), f = P.forecast();
  const four = P.doneBySubject(maxISO(startDate(), addDaysISO(today, -27)), today);
  return h("div", { class: "view progres" },
    top,
    h("div", { class: "plan-nav" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Semaine précédente", disabled: mon <= first, on: { click: () => { state.week = addDaysISO(mon, -7); render(); } } }, icon("left")),
      h("strong", { class: "plan-title" }, `Semaine du ${fmtDay(mon, { weekday: false, short: true })}`),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Semaine suivante", disabled: mon >= cur, on: { click: () => { state.week = addDaysISO(mon, 7); render(); } } }, icon("right"))),
    h("div", { class: "prog-grid" },
      h("section", { class: "panel" },
        h("h3", null, "Lignes tenues"),
        sf.due ? h("div", { class: "big" }, pct + " %", h("small", null, mon === cur ? `${sf.done} sur ${sf.due} déjà passées` : `${st.done} sur ${st.total}`))
          : h("div", { class: "big" }, "—", h("small", null, "aucune ligne passée")),
        h("div", { class: "track" }, h("i", { style: { width: pct + "%" } })),
        h("p", { class: "muted small" }, (mon === cur ? `Semaine entière : ${st.done} sur ${st.total} lignes. ` : "") + `Temps fait : ${fmtDur(st.minutes)} · prévu : ${fmtDur(P.weekLoad(mon))}.`)),
      h("section", { class: "panel" },
        h("h3", null, "Temps par matière"),
        bars(keys.map((k) => [k, label[k] || subjShort(k), st.mins[k], fmtDur(st.mins[k])]), mx),
        h("p", { class: "muted small" }, "Le temps compté est celui de chaque ligne cochée (5 min pour une version minimum)."),
        lag ? h("p", { class: "note-warm" }, `Finance en retrait : ${fmtDur(lag.fi)} sur 4 semaines contre ${fmtDur(lag.avg)} en moyenne pour les autres matières. La rotation des séances du soir lui donne la priorité.`) : null),
      h("section", { class: "panel" },
        h("h3", null, "6 dernières semaines"),
        h("div", { class: "hist", style: { gridTemplateColumns: `repeat(${hist.length}, minmax(0, 1fr))` } }, hist.map((x) => h("div", { class: "hcol" + (x.m === mon ? " cur" : "") },
          h("div", { class: "hb", style: { height: Math.round((100 * x.min) / hmax) + "%" } }), h("b", null, fmtDur(x.min)), h("span", null, x.pct + " %"), h("span", null, fmtDay(x.m, { weekday: false, short: true })))))),
      h("section", { class: "panel" },
        h("h3", null, "Régularité"),
        h("div", { class: "kv" },
          h("div", null, h("strong", null, String(sk.cur)), h("span", null, sk.cur > 1 ? "jours de suite" : "jour de suite")),
          h("div", null, h("strong", null, String(sk.best)), h("span", null, "meilleure série")),
          h("div", null, h("strong", null, `${prog.learned}/${prog.total}`), h("span", null, "chapitres appris")),
          h("div", null, h("strong", null, String(Math.max(0, daysBetween(today, examWindow().first)))), h("span", null, "jours avant la 1re épreuve"))),
        h("p", { class: "muted small" }, "Sur 4 semaines : " + SUBJECTS.map((m) => `${subjShort(m)} ${fmtDur(four[m])}`).join(" · ") + ".")),
      h("section", { class: "panel" },
        h("h3", null, "Avancement des chapitres"),
        bars(SUBJECTS.map((m) => [m, subjShort(m), prog.per[m].total ? (100 * prog.per[m].learned) / prog.per[m].total : 0, `${prog.per[m].learned}/${prog.per[m].total}`]), 100),
        h("p", { class: "muted small" }, f.done ? "Tous les chapitres listés sont appris." : f.wait ? `Prévision disponible dans ${plural(f.wait, "jour")}.` : f.perWeek ? `À ce rythme, programme appris le ${fmtDay(f.finish, { weekday: false })} (${f.margin >= 0 ? plural(f.margin, "jour") + " d'avance" : plural(-f.margin, "jour") + " de retard"} sur la 1re épreuve).` : "Marque tes chapitres « Appris » pour obtenir une prévision.")),
      h("section", { class: "panel" },
        h("h3", null, icon("trophy", 18), "Trophées"),
        h("p", null, (() => { const t = T.status(); return `${t.count} sur ${t.total} obtenus. Prochain : ${(t.rows.filter((r) => !r.done && !r.hidden).sort((a, b) => b.v / b.max - a.v / a.max)[0] || { titre: "le platine" }).titre}.`; })()),
        h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => { state.view = "trophees"; render(); window.scrollTo({ top: 0 }); } } }, "Voir les trophées", icon("right", 15))))));
}
