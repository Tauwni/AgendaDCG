// Verdict · Planning : vues jour, semaine et mois. Tout se modifie : type du jour, créneaux, congés, contrôles.
import * as P from "../plan.js";
import * as S from "../state.js";
import { SUBJECTS, subjShort, phaseOf } from "../content.js";
import { seg } from "../ui.js";
import { h, icon, todayISO, addDaysISO, mondayISO, fmtDay, fh, fmtDur, cap, parseISO, iso, MOIS, JOURS_L, JOURS_C, dowISO, daysBetween, plural } from "../util.js";
import { V, render, go } from "./shared.js";
import { slotRow, dayTypeSheet, addSlotSheet, rangeSheet, imprevuSheet, controlSheet, dot } from "./parts.js";
import { dayTone, forecastCard } from "./home.js";

const TONES = [["pro", "Entreprise"], ["ecole", "École"], ["we", "Week-end"], ["off", "Congé, férié"]];
const toneLegend = () => h("div", { class: "legend-tones", "aria-label": "Code couleur des jours" }, TONES.map(([k, t]) => h("span", { class: k }, h("i"), t)));

/** Rien avant le début du programme : on ne remonte pas avant le lundi du départ. */
const clampDate = (d) => (d < P.firstDay() ? P.firstDay() : d);
const setDate = (d) => { V.plan.date = clampDate(d); render(); };
const setMode = (m) => { V.plan.mode = m; render(); };

function shift(n) {
  const d = V.plan.date, mode = V.plan.mode;
  if (mode === "jour") return setDate(addDaysISO(d, n));
  if (mode === "semaine") return setDate(addDaysISO(d, 7 * n));
  const x = parseISO(d), m1 = iso(new Date(x.getFullYear(), x.getMonth() + n, 1));
  setDate(m1.slice(0, 7) === P.firstDay().slice(0, 7) ? P.firstDay() : m1);
}
/** Sur téléphone, glisser vers la gauche ou la droite change de jour, de semaine ou de mois. */
function swipe(el) {
  let x0 = null, y0 = 0, t0 = 0;
  el.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    x0 = null;
    if (e.touches.length !== 1 || t.clientX < 24 || t.clientX > window.innerWidth - 24) return; // bords : gestes du système
    if (e.target.closest && e.target.closest("input, textarea, select, .sheet")) return;
    for (let n = e.target; n && n !== el; n = n.parentElement) { // une zone qui défile en largeur garde son geste
      if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return;
    }
    x0 = t.clientX; y0 = t.clientY; t0 = Date.now();
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (x0 == null) return;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = null;
    if (Date.now() - t0 < 700 && Math.abs(dx) > 70 && Math.abs(dy) < 50 && Math.abs(dx) > 2 * Math.abs(dy)) shift(dx < 0 ? 1 : -1);
  }, { passive: true });
  return el;
}
function title() {
  const d = V.plan.date, mode = V.plan.mode;
  if (mode === "jour") return cap(fmtDay(d));
  if (mode === "semaine") { const m = mondayISO(d); return `Semaine du ${fmtDay(m, { weekday: false, short: true })} au ${fmtDay(addDaysISO(m, 6), { weekday: false, short: true })}`; }
  const x = parseISO(d);
  return cap(MOIS[x.getMonth()]) + " " + x.getFullYear();
}

function dayHead(day, opts = {}) {
  const info = day.info, counted = day.slots.filter(P.isCounted), done = counted.filter((s) => s.v).length;
  const ctrls = P.upcomingControls(day.date).filter((c) => c.date === day.date);
  return h("div", { class: "day-head" },
    h("div", { class: "day-title" },
      h(opts.small ? "h3" : "h2", null, opts.small ? cap(fmtDay(day.date, { short: true })) : cap(fmtDay(day.date))),
      day.date === todayISO() ? h("span", { class: "chip-today" }, "Aujourd'hui") : null),
    h("div", { class: "day-side" },
      h("button", { type: "button", class: "type-chip t-" + info.type, "aria-label": "Type du jour : " + P.typeLabel(info) + ". Modifier", on: { click: () => dayTypeSheet(day.date) } },
        info.locked ? icon("lock", 13) : null, P.typeLabel(info), P.WITH_SUBJECTS.has(info.type) && info.matieres.length ? " · " + info.matieres.map(subjShort).join(" + ") : ""),
      ctrls.map((c) => h("button", { type: "button", class: "type-chip ctrl", "aria-label": P.ctrlLabel(c) + (c.heure ? " à " + fh(c.heure) : "") + ". Modifier", on: { click: () => controlSheet(c) } }, icon("flag", 13), P.ctrlName(c) + " " + subjShort(c.m).toLowerCase() + (c.heure && !opts.small ? " · " + fh(c.heure) : ""))),
      counted.length ? h("span", { class: "count" }, `${done}/${counted.length}`) : null));
}

function weekStrip(date) {
  const mon = mondayISO(date), today = todayISO();
  return h("div", { class: "strip", role: "group", "aria-label": "Jours de la semaine" },
    [...Array(7)].map((_, i) => {
      const d = addDaysISO(mon, i), day = P.planDay(d), c = day.slots.filter(P.isCounted), dn = c.filter((s) => s.v).length;
      return h("button", { type: "button", class: "strip-d t-" + day.info.type + " tone-" + dayTone(day.info.type) + (d === today ? " today" : ""), "aria-pressed": String(d === date), "aria-label": `${fmtDay(d)}, ${dn} sur ${c.length}`, on: { click: () => setDate(d) } },
        h("span", { class: "sl" }, JOURS_L[i]), h("span", { class: "sn" }, String(parseISO(d).getDate())),
        h("span", { class: "sp" }, h("i", { style: { width: (c.length ? Math.round((100 * dn) / c.length) : 0) + "%" } })));
    }));
}

function dayView() {
  const d = V.plan.date, day = P.planDay(d), ph = phaseOf(d);
  const rows = day.slots.filter((s) => !s.removed || s.removedWhy === "imprevu" || s.removedWhy === "supprime");
  return h("div", { class: "plan-day" },
    weekStrip(d),
    h("section", { class: "panel day tone-" + dayTone(day.info.type) + (d === todayISO() ? " today" : "") },
      dayHead(day),
      h("p", { class: "muted small" }, ph.nom + " · " + ph.court.toLowerCase() + (day.info.note ? " · " + day.info.note : "")),
      rows.length ? h("ul", { class: "rows" }, rows.map((s) => slotRow(s, { editable: true }))) : h("p", { class: "empty" }, day.info.type === "repos" ? "Repos : rien n'est prévu." : "Aucun créneau."),
      h("div", { class: "btns" },
        h("button", { type: "button", class: "btn sm", on: { click: () => addSlotSheet(d) } }, icon("plus", 15), "Ajouter un créneau"),
        h("button", { type: "button", class: "btn sm ghost", on: { click: () => dayTypeSheet(d) } }, icon("pencil", 15), "Type du jour"))));
}

function weekView() {
  const mon = mondayISO(V.plan.date), today = todayISO(), st = P.weekStats(mon);
  const warn = mon > mondayISO(today) ? P.weekWarning(mon) : null;
  const pct = st.total ? Math.round((100 * st.done) / st.total) : 0;
  return h("div", { class: "plan-week" },
    h("div", { class: "week-sum" },
      h("span", null, h("b", null, `${st.done}/${st.total}`), " lignes · ", pct + " %"),
      h("span", null, "Prévu : " + fmtDur(P.weekLoad(mon))),
      h("span", null, "Fait : " + fmtDur(st.minutes))),
    warn ? h("p", { class: "note-warm" }, `Semaine chargée : ${fmtDur(warn.load)} prévues, au-dessus de ${warn.rythme ? "ton rythme (" + fmtDur(warn.avg) + ")" : "la semaine type"}. Allège-la avant qu'elle commence.`) : null,
    h("div", { class: "week-grid" }, [...Array(7)].map((_, i) => {
      const d = addDaysISO(mon, i), day = P.planDay(d);
      const rows = day.slots.filter((s) => !s.removed && !s.info);
      return h("section", { class: "panel wday tone-" + dayTone(day.info.type) + (d === today ? " today" : "") },
        dayHead(day, { small: true }),
        rows.length ? h("ul", { class: "rows" }, rows.map((s) => slotRow(s, { compact: true }))) : h("p", { class: "empty small" }, day.info.type === "repos" ? "Repos" : "Rien de prévu"),
        h("button", { type: "button", class: "link-btn", on: { click: () => { V.plan.mode = "jour"; setDate(d); } } }, "Détail du jour"));
    })));
}

const TINY = { entreprise: "Ent.", cours: "Cours", conge: "Congé", ferie: "Férié", repos: "Repos", charge: "Charg.", samedi: "W-E", dimanche: "W-E" };
const SHORT = { entreprise: "Entreprise", cours: "Cours", conge: "Congé", ferie: "Férié", repos: "Repos", charge: "Chargée", samedi: "Week-end", dimanche: "Week-end" };
function monthView() {
  const x = parseISO(V.plan.date), first = iso(new Date(x.getFullYear(), x.getMonth(), 1));
  // Les semaines d'avant le départ ne s'affichent pas : la grille commence au lundi du premier jour.
  const f0 = mondayISO(P.firstDay()), start = mondayISO(first) < f0 ? f0 : mondayISO(first), today = todayISO(), month = x.getMonth();
  const ctrl = {};
  for (const c of P.upcomingControls(addDaysISO(start, -1))) (ctrl[c.date] = ctrl[c.date] || []).push(c);
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDaysISO(start, i), dd = parseISO(d);
    if (i % 7 === 0 && d > first && dd.getMonth() !== month) break; // semaine entière hors du mois : on s'arrête
    const info = P.dayInfo(d), out = dd.getMonth() !== month;
    if (d < P.firstDay()) { cells.push(h("span", { class: "mcell pre", "aria-hidden": "true" }, h("span", { class: "mn" }, String(dd.getDate())))); continue; }
    cells.push(h("button", { type: "button", class: `mcell t-${info.type} tone-${dayTone(info.type)}${out ? " out" : ""}${d === today ? " today" : ""}${d < today ? " past" : ""}`, "aria-label": `${fmtDay(d)} : ${P.typeLabel(info)}${info.locked ? ", verrouillé" : ""}${(ctrl[d] || []).map((c) => ", " + P.ctrlLabel(c)).join("")}. Modifier`, on: { click: () => dayTypeSheet(d) } },
      h("span", { class: "mn" }, String(dd.getDate())),
      h("span", { class: "mt" }, SHORT[info.type] || ""),
      h("span", { class: "ms", "aria-hidden": "true" }, TINY[info.type] || ""),
      P.WITH_SUBJECTS.has(info.type) && info.matieres.length ? h("span", { class: "mm" }, info.matieres.map((m) => dot(m))) : null,
      h("span", { class: "mi" }, info.locked ? icon("lock", 12) : null, (ctrl[d] || []).length ? icon("flag", 12) : null)));
  }
  return h("div", { class: "plan-month" },
    h("div", { class: "mgrid head" }, JOURS_C.map((j) => h("span", null, j))),
    h("div", { class: "mgrid" }, cells),
    h("ul", { class: "legend" }, ["entreprise", "cours", "conge", "ferie", "repos", "charge", "samedi"].map((k) => h("li", { class: "t-" + k }, h("i"), SHORT[k]))),
    h("p", { class: "muted small" }, "Touche un jour pour changer son type, ses matières ou le verrouiller. Changer le type applique tout de suite le bon modèle de journée."));
}

export default function planning() {
  if (V.plan.date < P.firstDay()) V.plan.date = P.firstDay();
  const mode = V.plan.mode, today = P.viewDay(), f = P.firstDay();
  const atStart = mode === "jour" ? V.plan.date <= f : mode === "semaine" ? mondayISO(V.plan.date) <= mondayISO(f) : V.plan.date.slice(0, 7) <= f.slice(0, 7);
  const isToday = mode === "jour" ? V.plan.date === today : mode === "semaine" ? mondayISO(V.plan.date) === mondayISO(today) : V.plan.date.slice(0, 7) === today.slice(0, 7);
  return swipe(h("div", { class: "view planning" },
    h("div", { class: "plan-head" },
      seg([["jour", "Jour"], ["semaine", "Semaine"], ["mois", "Mois"]], mode, setMode, "Affichage"),
      h("div", { class: "plan-nav" },
        h("button", { type: "button", class: "icon-btn", "aria-label": "Précédent", disabled: atStart, on: { click: () => shift(-1) } }, icon("left")),
        h("strong", { class: "plan-title" }, title()),
        h("button", { type: "button", class: "icon-btn", "aria-label": "Suivant", on: { click: () => shift(1) } }, icon("right")),
        !isToday ? h("button", { type: "button", class: "btn sm", on: { click: () => setDate(today) } }, today > todayISO() ? "Départ" : "Aujourd'hui") : null)),
    h("div", { class: "tools" },
      h("button", { type: "button", class: "btn sm", on: { click: imprevuSheet } }, icon("bolt", 15), "Imprévu"),
      h("button", { type: "button", class: "btn sm", on: { click: () => rangeSheet(mode === "jour" ? V.plan.date : undefined) } }, icon("palm", 15), "Je suis en congé"),
      h("button", { type: "button", class: "btn sm", on: { click: () => controlSheet(null, mode === "jour" ? V.plan.date : undefined) } }, icon("flag", 15), "Contrôle ou DST"),
      h("button", { type: "button", class: "btn sm ghost", on: { click: () => go("plus", { section: "semaine" }) } }, icon("list", 15), "Semaine type")),
    mode === "jour" ? dayView() : mode === "semaine" ? weekView() : monthView(),
    toneLegend(),
    forecastCard(today)));
}
