// Verdict · Planning : la semaine (ou le jour sur téléphone), les phases, la semaine surchargée et les boutons.
import * as P from "../plan.js";
import * as S from "../state.js";
import * as H from "../horaires.js";
import { subjName, subjShort, phaseOf, exams } from "../content.js";
import { seg } from "../ui.js";
import { h, icon, todayISO, addDaysISO, mondayISO, fmtDay, fmtDur, plural, cap, dowISO, JOURS_C, daysBetween } from "../util.js";
import { V, render, dot } from "./shared.js";
import * as Ses from "./seance.js";
import * as Cl from "../classe.js";
import { infoSheet, infoLabel, cantToday, addControlSheet, profSheet, congeSheet, toggleNoCourse, extraSlotSheet } from "./actions.js";

function slotView(s, day, compact) {
  const real = todayISO();
  const doneAll = s.tasks.length && s.tasks.every((t) => S.isDone(t.key));
  return h("li", { class: "pl-slot m-" + (s.m || "mix") + (s.cancelled ? " off" : "") + (doneAll ? " done" : "") },
    h("div", { class: "pl-sh" },
      h("span", { class: "pl-time" }, H.slotTime(s)),
      h("span", { class: "pl-kind" }, s.m && subjShort(s.m) ? [dot(s.m), subjShort(s.m)] : null, h("span", { class: "muted" }, H.KIND[s.kind])),
      s.extraId ? h("button", { type: "button", class: "icon-btn sm", "aria-label": "Retirer cette séance", on: { click: () => { P.removeExtraSlot(s.date, s.extraId); render(); } } }, icon("trash", 15)) : null),
    s.cancelled ? h("p", { class: "muted small" }, "Annulé") : null,
    h("ul", { class: "pl-tasks" }, P.timeline(s).map(({ t, at }) => {
      const ok = S.isDone(t.key);
      return h("li", { class: ok ? "done" : "" },
        h("button", { type: "button", class: "pl-task", disabled: day.date > real && !compact ? false : false, on: { click: () => Ses.launch(s.tasks, s.tasks.indexOf(t)) } },
          ok ? icon("check", 14) : t.retard ? h("span", { class: "badge late" }, "Retard") : null,
          h("small", { class: "pl-at" }, H.fmtH(at)), h("span", null, t.label), h("small", { class: "muted" }, fmtDur(t.dur))));
    })));
}
function dayCol(d, sim, compact) {
  const day = P.dayPlan(d), real = todayISO();
  if (!day) return null;
  const blocks = V.plan.fixes ? day.items.filter((x) => !x.kind) : [];
  const total = day.slots.reduce((a, s) => a + s.dur, 0);
  return h("div", { class: "pl-day" + (d === real ? " today" : "") + (d < real ? " past" : "") + " t-" + day.type },
    h("div", { class: "pl-dh" }, h("b", null, cap(compact ? JOURS_C[dowISO(d)] + " " + Number(d.slice(8)) : fmtDay(d))), h("span", { class: "badge soft" }, H.DAY_LABEL[day.type]), total ? h("small", { class: "muted" }, fmtDur(total)) : null),
    day.note && day.type === "libre" ? h("p", { class: "muted small" }, day.note) : null,
    Cl.infosOn(d).map((x) => h("p", { class: "pl-info" }, infoLabel(x))),
    blocks.length ? h("ul", { class: "pl-blocks" }, blocks.map((b) => h("li", null, H.slotTime(b), " · ", b.titre))) : null,
    day.slots.length ? h("ul", { class: "pl-slots" }, day.slots.filter((s) => !s.past || s.tasks.length).map((s) => slotView(s, day, compact))) : h("p", { class: "muted small pl-free" }, day.type === "libre" ? "Libre" : "Pas de séance"));
}

function phaseBanner(d) {
  const ph = phaseOf(d);
  const ps = [{ n: 1, nom: "Tout revoir" }, { n: 2, nom: "Couvrir le programme" }, { n: 3, nom: "Sujets complets" }, { n: 4, nom: "Sprint final" }];
  return h("div", { class: "phases", role: "list" }, ps.map((p) => h("span", { role: "listitem", class: "phase" + (ph && ph.n === p.n ? " on" : ph && ph.n > p.n ? " past" : "") }, h("b", null, p.n), p.nom)));
}

function coveragePanel() {
  const ph = phaseOf(todayISO());
  if (!ph || ph.n !== 2) return null;
  return h("section", { class: "panel" }, h("h3", null, icon("target", 18), "Première couverture du programme"),
    h("ul", { class: "cov-list" }, ["so", "fs", "fi", "cp"].map((m) => {
      const c = P.coverage(m);
      return h("li", { class: "cov-row" }, dot(m), h("b", null, subjName(m)),
        h("span", { class: "muted small" }, c.rythme ? "au rythme du cours" : `avant le ${fmtDay(c.limit, { short: true })}`),
        h("span", { class: "badge cov-" + c.state }, P.COV_LABEL[c.state]), c.tot ? h("small", { class: "muted" }, Math.round(c.pct * 100) + " %") : null);
    })));
}

function overloadPanel(mon) {
  const ov = P.overload(mon);
  if (!ov || (!ov.spill.length && !ov.threats.length)) return null;
  return h("section", { class: "panel overload" },
    h("h3", null, icon("alert", 18), "Semaine surchargée"),
    ov.spill.length ? [h("p", null, `${plural(ov.spill.length, "tâche part", "tâches partent")} la semaine suivante :`),
      h("ul", { class: "plain-list" }, ov.spill.slice(0, 8).map((x) => h("li", null, dot(x.t.m), x.t.label, h("small", { class: "muted" }, x.at ? ` → ${fmtDay(x.at, { short: true })}` : " → pas encore de place"))))] : null,
    ov.threats.map((t) => h("div", { class: "threat" },
      h("p", null, h("b", null, t.c ? P.ctrlLabel(t.c) : t.cov ? `Couverture de ${subjName(t.cov.m).toLowerCase()}` : "Date limite"),
        ` : il manque ${fmtDur(t.min)} avant le ${fmtDay(t.deadline, { short: true })}. À toi de choisir :`),
      h("div", { class: "btns" },
        h("button", { type: "button", class: "btn sm primary", on: { click: () => extraSlotSheet({ date: todayISO(), max: t.deadline, m: t.c ? t.c.m : t.cov ? t.cov.m : null, why: `Il manque ${fmtDur(t.min)} avant le ${fmtDay(t.deadline, { short: true })}.` }) } }, icon("plus", 15), "Ajouter une séance"),
        h("button", { type: "button", class: "btn sm", on: { click: congeSheet } }, "Poser un congé"),
        h("button", { type: "button", class: "btn sm ghost", on: { click: () => { P.acceptThreat(t.id); render(); } } }, "Laisser comme ça")))));
}

export default function planning() {
  const prof = S.profile(), sim = P.simulate();
  if (!prof || !sim) return h("div", { class: "view" });
  const d0 = V.plan.date < prof.jour1 ? prof.jour1 : V.plan.date;
  const week = V.plan.mode === "semaine", mon = mondayISO(d0);
  P.simulate(addDaysISO(mon, 13));
  const days = week ? [0, 1, 2, 3, 4, 5, 6].map((i) => addDaysISO(mon, i)) : [d0];
  const step = (n) => { V.plan.date = addDaysISO(d0, n * (week ? 7 : 1)); render(); };
  const noC = H.noCourse(prof, addDaysISO(mon, 3));
  const real = todayISO();
  return h("div", { class: "view planning" },
    phaseBanner(d0),
    h("div", { class: "pl-bar" },
      h("div", { class: "btns" },
        h("button", { type: "button", class: "icon-btn", "aria-label": week ? "Semaine précédente" : "Jour précédent", on: { click: () => step(-1) } }, icon("left")),
        h("b", { class: "pl-title" }, week ? `Semaine du ${fmtDay(mon, { short: true, weekday: false })}` : cap(fmtDay(d0))),
        h("button", { type: "button", class: "icon-btn", "aria-label": week ? "Semaine suivante" : "Jour suivant", on: { click: () => step(1) } }, icon("right")),
        h("button", { type: "button", class: "btn sm ghost", on: { click: () => { V.plan.date = real; render(); } } }, "Aujourd'hui")),
      h("div", { class: "btns" },
        seg([["jour", "Jour"], ["semaine", "Semaine"]], V.plan.mode, (v) => { V.plan.mode = v; render(); }, "Affichage"),
        h("label", { class: "mini-chk" }, h("input", { type: "checkbox", checked: V.plan.fixes, on: { change: (e) => { V.plan.fixes = e.target.checked; render(); } } }), "Repas, travail, sport"))),
    h("div", { class: "pl-actions btns" },
      real >= prof.jour1 ? h("button", { type: "button", class: "btn sm", on: { click: cantToday } }, "Je ne peux pas aujourd'hui") : null,
      h("button", { type: "button", class: "btn sm", on: { click: () => addControlSheet({}) } }, icon("plus", 15), "Ajouter un contrôle"),
      h("button", { type: "button", class: "btn sm", on: { click: profSheet } }, icon("book", 15), "Le prof a avancé"),
      h("button", { type: "button", class: "btn sm", on: { click: () => infoSheet() } }, icon("flag", 15), "Prof absent, info"),
      h("button", { type: "button", class: "btn sm", on: { click: congeSheet } }, icon("palm", 15), "Congé"),
      h("button", { type: "button", class: "btn sm" + (noC ? " on" : ""), "aria-pressed": String(noC), on: { click: () => toggleNoCourse(mon) } }, noC ? "Semaine sans cours ✓" : "Semaine sans cours")),
    overloadPanel(mon),
    coveragePanel(),
    h("div", { class: week ? "pl-week" : "pl-one" }, days.map((d) => dayCol(d, sim, week))),
    h("p", { class: "muted small" }, `${H.modelName(prof, d0)} · ${fmtDur(H.weekMinutes(prof, mon))} de séances cette semaine. Rien n'est placé pendant un repas, le sport ou la soirée libre.`));
}
