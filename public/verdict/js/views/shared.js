// Verdict · état de navigation partagé par les écrans.
import { todayISO, isDesktop } from "../util.js";

export const TABS = [
  ["aujourdhui", "Aujourd'hui", "home"],
  ["planning", "Planning", "calendar"],
  ["reviser", "Réviser", "cards"],
  ["progres", "Progrès", "chart"],
  ["plus", "Plus", "more"],
];
export const V = {
  tab: "aujourdhui",
  plan: { mode: isDesktop() ? "semaine" : "jour", date: todayISO() },
  rev: { tab: "chapitres", m: "fi", chapter: null },
  plus: { section: null },
  enter: true,
  restoreY: null,
};
let renderFn = () => {};
let openDayType = null;
export const setDayTypeOpener = (f) => { openDayType = f; };
export const setRender = (f) => { renderFn = f; };
export const render = () => renderFn();

export function go(tab, opts = {}) {
  // La pile du jour vit sur l'accueil.
  if (tab === "reviser" && opts.tab === "pile") { tab = "aujourdhui"; opts = {}; }
  // En ouvrant un chapitre depuis un autre écran, on retient d'où l'on vient et la position, pour le bouton retour.
  if (tab === "reviser" && opts.chapter && !(V.tab === "reviser" && V.rev.chapter)) {
    V.rev.back = { tab: V.tab, rtab: V.rev.tab, y: window.scrollY || 0 };
  }
  V.tab = tab;
  if (tab === "planning" && opts.date) V.plan.date = opts.date;
  if (tab === "planning" && opts.mode) V.plan.mode = opts.mode;
  if (tab === "reviser") {
    if (opts.tab) V.rev.tab = opts.tab;
    if (opts.m) V.rev.m = opts.m;
    V.rev.chapter = opts.chapter || null;
  }
  if (tab === "plus") V.plus.section = opts.section || null;
  V.enter = true;
  try { if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab); } catch (e) { /* adresse non modifiable */ }
  render();
  try { window.scrollTo({ top: 0 }); document.getElementById("main").focus({ preventScroll: true }); } catch (e) { /* sans effet */ }
}
const BACK_TAB = { aujourdhui: "Aujourd'hui", planning: "Planning", progres: "Progrès", plus: "Plus" };
const BACK_REV = { pile: "Pile du jour", tombe: "Déjà tombé", sujets: "Sujets", erreurs: "Carnet d'erreurs", calcul: "Calcul du jour" };
/** Libellé du bouton retour d'une page de chapitre. */
export function backLabel(fallback) {
  const b = V.rev.back;
  if (b && BACK_TAB[b.tab]) return BACK_TAB[b.tab];
  if (b && b.tab === "reviser" && BACK_REV[b.rtab]) return BACK_REV[b.rtab];
  return fallback;
}
/** Revient à l'écran d'où le chapitre a été ouvert, à la même position. */
export function goBack(m) {
  const b = V.rev.back;
  V.rev.back = null;
  if (b && BACK_TAB[b.tab]) go(b.tab);
  else go("reviser", { tab: b && b.tab === "reviser" ? b.rtab || "chapitres" : "chapitres", m });
  V.restoreY = b ? b.y : 0;
}
/** Ouvre l'activité d'une ligne du planning. */
export function openActivity(act, extra) {
  if (!act) return;
  if (act.view === "chapitre") return go("reviser", { tab: "chapitres", chapter: act.id });
  if (act.view === "reviser" && act.tab === "pile") return import("./cards.js").then((x) => x.openStudy());
  if (act.view === "reviser") return go("reviser", { tab: act.tab, m: act.m });
  if (act.view === "planning") return go("planning", { date: act.date, mode: "jour" });
  if (act.view === "autotest" && extra) return extra();
  if (act.view === "daytype" && openDayType) return openDayType(act.date);
}
