// Verdict · démarrage : données de l'appareil et du compte, contenu commun, choix du profil, navigation.
import * as Store from "./store.js";
import { loadBase, C, exams } from "./content.js";
import * as S from "./state.js";
import * as P from "./plan.js";
import * as G from "./signal.js";
import * as Cl from "./classe.js";
import * as Tro from "./trophees.js";
import * as K from "./srs.js";
import * as X from "./calcul.js";
import { toast, keepFocus, sheetOpen, downloadsReady, openSheet } from "./ui.js";
import { h, icon, todayISO, isDesktop, reducedMotion, daysBetween, fmtDay, plural } from "./util.js";
import { V, TABS, setRender, go, dot } from "./views/shared.js";
import home from "./views/home.js";
import planning from "./views/planning.js";
import reviser from "./views/reviser.js";
import progres from "./views/progres.js";
import reglages, { applyColor } from "./views/reglages.js";
import { pickerView } from "./views/profil.js";
import { openSearch } from "./views/search.js";
import { celebrate } from "./views/trophees.js";
import * as Ses from "./views/seance.js";
import { needsGate, gate } from "./views/auth.js";

const VIEWS = { aujourdhui: home, planning, reviser, progres, reglages };
let ready = false, tried = false, raf = 0, dailyDone = "";

/* ---------- Barre du haut : compte à rebours, phase, chapitres appris, série, recherche ---------- */
function topBar() {
  const prof = S.profile();
  if (!prof) return [h("h1", { class: "top-t" }, "Verdict")];
  const t = todayISO(), ex = exams().find((e) => e.date >= t) || exams()[0];
  const ph = P.phaseLabel(t), lc = P.learnedCount(), sk = P.streak();
  const cd = ex ? h("button", { type: "button", class: "tb-chip cd", title: "Comptes à rebours par matière", on: { click: () => openSheet("Comptes à rebours", () => h("ul", { class: "cd-list" }, exams().map((e) => h("li", { class: "cd-row" }, dot(e.m), h("b", null, `${e.ue} · ${fmtDay(e.date, { short: true })}`), h("span", { class: "cd-j" }, "J-" + Math.max(0, daysBetween(t, e.date))))))) } },
    h("b", null, "J-" + Math.max(0, daysBetween(t, ex.date))), h("span", { class: "tb-sub" }, " · " + fmtDay(ex.date, { weekday: false }).replace(/ 20\d\d$/, ""))) : null;
  return [
    h("div", { class: "tb-l" },
      cd,
      h("button", { type: "button", class: "tb-chip ph", title: "Phase", on: { click: () => go("planning") } }, h("b", null, ph.nom), ph.txt ? h("span", { class: "tb-sub" }, " · " + ph.txt) : null),
      h("button", { type: "button", class: "tb-chip ch", title: "Chapitres appris sur le total", on: { click: learnedSheet } }, icon("book", 15), h("b", null, `${lc.n}/${lc.total}`), h("span", null, " appris")),
      h("span", { class: "tb-chip sk" + (sk.cur ? " on" : ""), title: `Série : ${plural(sk.cur, "jour")} de suite (record ${sk.best})` }, icon("flame", 15), h("b", null, String(sk.cur)))),
    h("div", { class: "top-r" },
      Store.Sync.status === "error" || Store.Sync.status === "offline" ? h("button", { type: "button", class: "sync-pill s-" + Store.Sync.status, title: Store.Sync.message, on: { click: Store.retry } }, h("span", { class: "sync-dot s-" + Store.Sync.status }), h("span", { class: "sync-t" }, Store.Sync.status === "error" ? "Erreur" : "Hors ligne")) : null,
      calcPill(),
      h("button", { type: "button", class: "icon-btn gear", "aria-label": "Réglages", title: "Réglages", "aria-current": V.tab === "reglages" ? "page" : null, on: { click: () => go("reglages") } }, icon("gear")),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Rechercher", title: "Rechercher (/)", on: { click: openSearch } }, icon("search"))),
  ];
}
/** Calcul fiscal du jour : toujours en haut à droite, lancé d'un clic (un point tant qu'il n'est pas fait). */
function calcPill() {
  let p = null;
  try { p = X.problem(); } catch (e) { p = null; }
  if (!p) return null;
  const done = !!p.rec || S.isDone(`fx:${todayISO()}:calcul`);
  return h("button", { type: "button", class: "calc-pill" + (done ? " done" : " todo"), title: "Calcul fiscal du jour · " + (done ? "fait" : "à faire"), "aria-label": "Calcul fiscal du jour : " + (done ? "fait" : "à faire"), on: { click: () => Ses.launch(P.calcTask()) } },
    icon(done ? "check" : "calc", 16), h("span", { class: "calc-t" }, "Calcul du jour"), done ? null : h("span", { class: "calc-dot", "aria-hidden": "true" }));
}
/** « 0/37 appris » : ce que ça compte, matière par matière. */
function learnedSheet() {
  openSheet("Chapitres appris", () => [
    h("p", { class: "muted" }, "Un chapitre est appris quand toute sa feuille de route est faite. Tant que sa feuille de route n'est pas arrivée de ton Projet, il compte comme appris quand tu as fait sa séance « Revoir »."),
    h("ul", { class: "cd-list" }, ["so", "fs", "fi", "cp"].map((m) => { const s = P.subjectStats(m); return h("li", { class: "cd-row" }, dot(m), h("b", null, P.subjName(m)), h("span", { class: "cd-j" }, `${s.learned}/${s.chapters}`)); })),
  ]);
}
function nav(cls) {
  const n = (() => { try { return K.pileCount(); } catch (e) { return 0; } })();
  return TABS.map(([k, label, ic]) => {
    const b = k === "reviser" && n ? n : 0;
    return h("button", { type: "button", class: cls, "aria-current": V.tab === k ? "page" : null, "aria-label": b ? `${label} : ${b} cartes` : label, title: label, on: { click: () => go(k) } },
      h("span", { class: "nav-ic" }, icon(ic, 22), b ? h("span", { class: "nbadge", "aria-hidden": "true" }, b > 99 ? "99+" : String(b)) : null),
      h("span", { class: "lbl" }, label),
      b && cls === "side-btn" ? h("span", { class: "nb-end", "aria-hidden": "true" }, b > 99 ? "99+" : String(b)) : null);
  });
}
function renderShell() {
  const prof = S.profile();
  document.body.classList.toggle("no-prof", !prof);
  document.getElementById("side").replaceChildren(...[
    h("div", { class: "brand" }, h("span", { class: "logo", "aria-hidden": "true" }, "V"), h("span", { class: "brand-t" }, "Verdict")),
    prof ? h("nav", { class: "side-nav", "aria-label": "Navigation" }, nav("side-btn")) : null,
    prof ? h("div", { class: "side-foot" }, h("button", { type: "button", class: "side-btn", "aria-current": V.tab === "reglages" ? "page" : null, on: { click: () => go("reglages") } }, h("span", { class: "nav-ic" }, icon("gear", 22)), h("span", { class: "lbl" }, "Réglages"))) : null].filter(Boolean));
  document.getElementById("bnav").replaceChildren(...(prof ? [h("div", { class: "bnav-in" }, nav("bnav-btn"))] : []));
  document.getElementById("top").replaceChildren(...topBar());
}
function renderNow() {
  raf = 0;
  if (!ready) return;
  applyColor();
  renderShell();
  const main = document.getElementById("main");
  // Compte pas encore lu : on attend, pour ne pas proposer de modèle à quelqu'un qui en a déjà un.
  if (!S.profile() && (!tried || (Store.Sync.kind !== "appareil" && !Store.Sync.loaded))) {
    const bad = Store.Sync.status === "offline" || Store.Sync.status === "error";
    main.replaceChildren(h("div", { class: "boot" }, h("span", { class: "logo", "aria-hidden": "true" }, "V"), h("p", null, bad ? Store.Sync.message || "Compte injoignable." : "Chargement de ton compte…"),
      bad ? h("button", { type: "button", class: "btn", on: { click: () => location.reload() } }, "Réessayer") : null));
    return;
  }
  if (!S.profile()) { main.replaceChildren(pickerView(() => { dailyDone = ""; daily(); go("aujourdhui"); })); return; }
  keepFocus(() => {
    let view;
    try { view = (VIEWS[V.tab] || home)(); }
    catch (e) { console.error(e); view = h("div", { class: "view" }, h("section", { class: "panel" }, h("h2", null, "Oups"), h("p", null, "Cet écran n'a pas pu s'afficher. Recharge la page ; si ça continue, signale-le."), h("p", { class: "muted small" }, String(e && e.message)))); }
    if (V.enter) { view.classList.add("enter"); V.enter = false; }
    main.replaceChildren(view);
  });
  if (V.restoreY != null) { const y = V.restoreY; V.restoreY = null; try { window.scrollTo(0, y); } catch (e) { /* sans effet */ } }
  Ses.renderBar();
  try { const fresh = Tro.tick(); if (fresh.length) celebrate(fresh); } catch (e) { console.warn("trophées", e); }
}
const render = () => { if (!raf) raf = requestAnimationFrame(renderNow); };
setRender(render);

function helpers() {
  const busy = () => sheetOpen() || document.body.classList.contains("no-scroll") || !!document.querySelector(".tro-pop");
  const btn = h("button", { type: "button", class: "to-top", "aria-label": "Revenir en haut de la page", hidden: true, on: { click: () => window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }) } }, icon("up", 22));
  document.body.append(btn);
  let tk = 0;
  window.addEventListener("scroll", () => { if (!tk) tk = requestAnimationFrame(() => { tk = 0; const show = window.scrollY > 900 && !busy(); if (btn.hidden === show) btn.hidden = !show; }); }, { passive: true });
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || busy() || !S.profile()) return;
    const a = document.activeElement, typing = a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
    if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) { e.preventDefault(); openSearch(); }
    else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); openSearch(); }
  });
}

/** Une fois par jour (contenu et compte chargés) : figer le plan du jour ; les créneaux manqués passent en retard. */
function daily() {
  const today = todayISO();
  if (dailyDone === today || !S.profile() || !C.details) return;
  if (!tried || (Store.Sync.kind !== "appareil" && !Store.Sync.loaded)) return;
  dailyDone = today;
  try { P.freezeToday(); } catch (e) { console.error(e); }
  render();
}

async function boot() {
  // Sur le site (hors claude.ai) : connexion par pseudo et mot de passe avant tout.
  if (needsGate()) await gate();
  const main = document.getElementById("main");
  Store.loadLocal();
  Store.setAnnouncer((msg) => toast(msg, { error: true, action: { label: "Réessayer", fn: Store.retry } }));
  try { await loadBase(() => { daily(); render(); }); }
  catch (e) {
    main.replaceChildren(h("div", { class: "view" }, h("section", { class: "panel" }, h("h2", null, "Contenu introuvable"), h("p", null, "Les fichiers de Verdict n'ont pas pu être chargés. Vérifie ta connexion puis recharge la page."))));
    return;
  }
  const hash = (location.hash || "").replace("#", "");
  if (VIEWS[hash]) V.tab = hash;
  ready = true;
  helpers();
  Ses.restore();
  G.start();
  Cl.start();
  Cl.onClasse(render);
  G.onSignals(render);
  Store.onChange(() => { daily(); render(); });
  render();
  downloadsReady();
  await Store.connect();
  tried = true;
  daily(); render();
  window.addEventListener("hashchange", () => { const t = (location.hash || "").replace("#", ""); if (VIEWS[t] && t !== V.tab) go(t); });
  let lastDay = todayISO(), lastWide = isDesktop();
  setInterval(() => {
    const d = todayISO();
    if (d !== lastDay) { lastDay = d; if (V.plan.date < d) V.plan.date = d; daily(); render(); return; }
    const a = document.activeElement;
    if (sheetOpen() || document.body.classList.contains("no-scroll") || (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT"))) return;
    if (V.tab === "aujourdhui" || V.tab === "planning") render();
  }, 60000);
  window.addEventListener("resize", () => { const w = isDesktop(); if (w !== lastWide) { lastWide = w; render(); } });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { daily(); render(); } });
}
boot();
