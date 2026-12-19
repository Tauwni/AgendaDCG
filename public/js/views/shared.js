// Verdict · état de navigation partagé par les écrans.
import { todayISO, isDesktop, h } from "../util.js";

export const TABS = [
  ["aujourdhui", "Aujourd'hui", "home"],
  ["planning", "Planning", "calendar"],
  ["reviser", "Réviser", "cards"],
  ["progres", "Progrès", "chart"],
];
export const V = {
  tab: "aujourdhui",
  plan: { date: todayISO(), mode: isDesktop() ? "semaine" : "jour", fixes: false },
  rev: { m: "so", theme: null, chapter: null, ttab: "chapitres", ctab: "fiche", extra: null },
  prog: { tab: "carte", m: "so" },
  regl: { section: null },
  enter: true,
  restoreY: null,
};
let renderFn = () => {};
export const setRender = (f) => { renderFn = f; };
export const render = () => renderFn();

export function go(tab, opts = {}) {
  if (tab === "reviser") {
    if (!(V.tab === "reviser") || opts.theme || opts.chapter || opts.m || opts.extra !== undefined) V.rev.back = V.tab !== "reviser" ? { tab: V.tab, y: window.scrollY || 0 } : V.rev.back;
    if (opts.m) V.rev.m = opts.m;
    V.rev.theme = opts.theme || null;
    V.rev.chapter = opts.chapter || null;
    V.rev.extra = opts.extra || null;
    if (opts.ttab) V.rev.ttab = opts.ttab; else if (opts.theme) V.rev.ttab = "chapitres";
    if (opts.ctab) V.rev.ctab = opts.ctab; else if (opts.chapter) V.rev.ctab = "fiche";
  }
  if (tab === "planning" && opts.date) V.plan.date = opts.date;
  if (tab === "reglages") V.regl.section = opts.section || null;
  if (tab === "progres" && opts.tab) V.prog.tab = opts.tab;
  V.tab = tab;
  V.enter = true;
  try { if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab); } catch (e) { /* adresse non modifiable */ }
  render();
  try { window.scrollTo({ top: 0 }); document.getElementById("main").focus({ preventScroll: true }); } catch (e) { /* sans effet */ }
}
export const dot = (m) => h("span", { class: "dot m-" + m, "aria-hidden": "true" });
export const pill = (txt, cls = "") => h("span", { class: "badge " + cls }, txt);
