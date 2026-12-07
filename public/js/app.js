// Verdict · démarrage : données de l'appareil, contenu, compte, navigation (barre latérale ou barre du bas).
import { needsGate, gate } from "./views/auth.js";
import * as Store from "./store.js";
import { loadBase } from "./content.js";
import * as S from "./state.js";
import * as P from "./plan.js";
import * as Timer from "./timer.js";
import { toast, keepFocus, sheetOpen, downloadsReady, openSheet } from "./ui.js";
import { h, icon, todayISO, mondayISO, isDesktop, reducedMotion, relDay, cap, plural } from "./util.js";
import { tagline } from "./phrases.js";
import { V, TABS, setRender, go } from "./views/shared.js";
import home from "./views/home.js";
import planning from "./views/planning.js";
import reviser from "./views/reviser.js";
import progres from "./views/progres.js";
import plus from "./views/plus.js";
import { openSearch } from "./views/search.js";
import * as Tro from "./trophees.js";
import * as K from "./srs.js";
import * as X from "./calcul.js";
import { celebrate } from "./views/trophees.js";
import * as Rappels from "./rappels.js";

const VIEWS = { aujourdhui: home, planning, reviser, progres, plus };
const TITLES = { aujourdhui: "Aujourd'hui", planning: "Planning", reviser: "Réviser", progres: "Progrès", plus: "Plus" };
let ready = false, raf = 0, dailyDone = "";

/** Calcul du jour : en haut, à côté de la synchronisation ; un point tant qu'il n'est pas fait. */
function calcPill() {
  let pb;
  try { pb = X.problem(); } catch (e) { return null; }
  if (!pb) return null;
  const done = !!pb.rec, on = V.tab === "reviser" && V.rev.tab === "calcul" && !V.rev.chapter;
  return h("button", { type: "button", class: "calc-pill" + (done ? " done" : " todo") + (on ? " on" : ""), "aria-label": "Calcul du jour : " + (done ? "fait aujourd'hui" : "à faire"), title: "Calcul du jour · " + (done ? "fait" : "à faire"), on: { click: () => go("reviser", { tab: "calcul" }) } },
    icon(done ? "check" : "calc", 16), h("span", { class: "calc-t" }, "Calcul du jour"), done ? null : h("span", { class: "calc-dot", "aria-hidden": "true" }));
}
function syncPill() {
  const s = Store.Sync;
  const txt = { local: "Sur cet appareil", loading: "Synchronisation…", ok: "Synchronisé", saving: "Enregistrement…", offline: "Hors ligne", error: "Erreur d'enregistrement" }[s.status] || "";
  return h("button", { type: "button", class: "sync-pill s-" + s.status, title: s.message || txt, on: { click: () => { if (s.status === "error" || s.status === "offline") Store.retry(); else go("plus", { section: "compte" }); } } },
    h("span", { class: "sync-dot s-" + s.status }), h("span", { class: "sync-t" }, txt));
}
/** Régularité : une petite pastille en haut (jours de suite) ; le détail s'ouvre au toucher. */
function streakPill() {
  let sk, miss = false;
  try { sk = P.streak(); miss = P.missedYesterday(); } catch (e) { return null; }
  if (todayISO() < P.firstDay()) return null;
  const open = () => openSheet("Régularité", () => {
    const late = P.lateLines(), today = todayISO();
    return [
      h("div", { class: "streak-big" }, icon("flame", 28), h("b", null, String(sk.cur)), h("span", null, sk.cur > 1 ? "jours de suite" : "jour de suite")),
      h("p", { class: "muted" }, sk.best > sk.cur ? `Record : ${plural(sk.best, "jour")}.` : sk.cur ? "C'est ton record. Continue." : "Une journée tenue lance la série."),
      h("p", { class: "muted small" }, "Une journée compte comme tenue quand toutes ses lignes importantes sont cochées (la version minimum compte)."),
      miss ? h("p", { class: "note-warm" }, "Hier, pause. Aujourd'hui, 5 minutes suffisent pour repartir : on ne rate pas deux jours de suite.") : null,
      late.length ? h("div", null, h("p", { class: "lab" }, plural(late.length, "ligne en retard", "lignes en retard")),
        h("ul", { class: "adj-list" }, late.slice(0, 6).map((s) => h("li", null, `${cap(relDay(s.date, today))} · ${s.label}`)))) : null,
    ];
  });
  return h("button", { type: "button", class: "streak-pill" + (miss ? " warn" : sk.cur ? " on" : ""), title: "Régularité", "aria-label": `Régularité : ${plural(sk.cur, "jour")} de suite`, on: { click: open } },
    icon("flame", 15), h("b", null, String(sk.cur)), h("span", { class: "sp-t" }, sk.cur > 1 ? " jours" : " jour"));
}
/** Pastille de la navigation : cartes à réviser aujourd'hui (le calcul du jour a sa propre pastille en haut). */
function navBadges() {
  const out = {};
  try {
    const p = K.pile(), n = p.due.length + p.fresh.length;
    if (n) out.reviser = { n, say: n > 1 ? `${n} cartes à réviser` : "1 carte à réviser" };
  } catch (e) { /* contenu pas encore prêt */ }
  return out;
}
function nav(cls, badges) {
  return TABS.map(([k, label, ic]) => {
    const b = badges[k];
    return h("button", { type: "button", class: cls, "aria-current": V.tab === k ? "page" : null, "aria-label": b ? `${label} : ${b.say}` : label, title: b ? `${label} · ${b.say}` : label, on: { click: () => go(k) } },
      h("span", { class: "nav-ic" }, icon(ic, 22), b ? h("span", { class: "nbadge" + (b.n ? "" : " dot"), "aria-hidden": "true" }, b.n ? (b.n > 99 ? "99+" : String(b.n)) : "") : null),
      h("span", { class: "lbl" }, label),
      // Barre dépliée : la pastille passe au bout de la ligne, à côté du mot, sans le recouvrir.
      b && cls === "side-btn" ? h("span", { class: "nb-end" + (b.n ? "" : " dot"), "aria-hidden": "true" }, b.n ? (b.n > 99 ? "99+" : String(b.n)) : "") : null);
  });
}
function renderShell() {
  const badges = navBadges();
  document.getElementById("side").replaceChildren(
    h("div", { class: "brand", title: tagline(todayISO()) }, h("span", { class: "logo", "aria-hidden": "true" }, "V"), h("span", { class: "brand-t" }, "Verdict")),
    h("nav", { class: "side-nav", "aria-label": "Navigation" }, nav("side-btn", badges)),
    h("div", { class: "side-foot" },
      h("button", { type: "button", class: "side-btn", "aria-label": "Rechercher", title: "Rechercher", on: { click: openSearch } }, icon("search", 22), h("span", { class: "lbl" }, "Rechercher"))));
  document.getElementById("bnav").replaceChildren(h("div", { class: "bnav-in" }, nav("bnav-btn", badges)));
  document.getElementById("top").replaceChildren(
    h("h1", { class: "top-t" }, TITLES[V.tab]),
    h("div", { class: "top-r" }, streakPill(), calcPill(), syncPill(),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Rechercher", on: { click: openSearch } }, icon("search"))));
}
function renderNow() {
  raf = 0;
  if (!ready) return;
  renderShell();
  const main = document.getElementById("main");
  keepFocus(() => {
    const view = (VIEWS[V.tab] || home)();
    if (V.enter) { view.classList.add("enter"); V.enter = false; }
    main.replaceChildren(view);
  });
  if (V.restoreY != null) { const y = V.restoreY; V.restoreY = null; try { window.scrollTo(0, y); } catch (e) { /* sans effet */ } }
  Timer.renderBar();
  try { const fresh = Tro.tick(); if (fresh.length) celebrate(fresh); } catch (e) { console.warn("trophées", e); }
}
const render = () => { if (!raf) raf = requestAnimationFrame(renderNow); };
setRender(render);

/** Bouton « haut de page » sur les longues pages, et raccourcis clavier (/ ou Ctrl+K pour chercher). */
function helpers() {
  const busy = () => sheetOpen() || document.body.classList.contains("no-scroll") || !!document.querySelector(".tro-pop");
  const btn = h("button", { type: "button", class: "to-top", "aria-label": "Revenir en haut de la page", title: "Haut de page", hidden: true, on: { click: () => { window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }); try { document.getElementById("main").focus({ preventScroll: true }); } catch (e) { /* sans effet */ } } } }, icon("up", 22));
  document.body.append(btn);
  let tk = 0;
  const upd = () => { tk = 0; const show = window.scrollY > 900 && !busy(); if (btn.hidden === show) btn.hidden = !show; };
  window.addEventListener("scroll", () => { if (!tk) tk = requestAnimationFrame(upd); }, { passive: true });
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || busy()) return;
    const a = document.activeElement, typing = a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
    if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) { e.preventDefault(); openSearch(); }
    else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); openSearch(); }
  });
}

/** Une fois par jour : figer la rotation de la semaine et replacer les séances manquées. */
function daily() {
  const today = todayISO();
  if (dailyDone === today) return;
  dailyDone = today;
  try {
    if (!S.pref("premierJour", null)) S.setPref("premierJour", today);
    P.freezeWeek(mondayISO(today));
    // Après une vraie pause, on propose de repartir d'aujourd'hui plutôt que de tout replacer d'un coup.
    const pause = P.pauseInfo();
    if (pause) { V.reprise = pause; render(); }
    else {
      V.reprise = null;
      const n = P.adaptMissed();
      if (n) toast(n > 1 ? `${n} séances manquées ont été replacées : détail sur l'accueil.` : "Une séance manquée a été replacée : détail sur l'accueil.");
    }
    P.prune();
  } catch (e) { console.error(e); }
}

async function boot() {
  if (needsGate()) await gate();
  const main = document.getElementById("main");
  Store.loadLocal();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* stockage durable refusé */ }
  Store.setAnnouncer((msg) => toast(msg, { error: true, action: { label: "Réessayer", fn: Store.retry } }));
  Timer.load();
  try { await loadBase(render); }
  catch (e) {
    main.replaceChildren(h("div", { class: "view" }, h("section", { class: "panel" }, h("h2", null, "Contenu introuvable"), h("p", null, "Les fichiers de Verdict n'ont pas pu être chargés. Vérifie ta connexion puis recharge la page."))));
    return;
  }
  const hash = (location.hash || "").replace("#", "");
  if (VIEWS[hash]) V.tab = hash;
  ready = true;
  helpers();
  Store.onChange(() => { if (Store.Sync.loaded && dailyDone !== todayISO()) daily(); render(); });
  Timer.onTimer(() => { Timer.renderBar(); render(); });
  render();
  downloadsReady();
  const connected = await Store.connect();
  // Sans réponse du compte, on n'écrit rien d'automatique : les reports partent de données à jour.
  if (!connected) daily();
  window.addEventListener("hashchange", () => { const t = (location.hash || "").replace("#", ""); if (VIEWS[t] && t !== V.tab) go(t); });
  let lastDay = todayISO(), lastWide = isDesktop();
  setInterval(() => {
    const d = todayISO();
    try { Rappels.tick(() => go("aujourdhui")); } catch (e) { /* un rappel raté ne bloque rien */ }
    if (d !== lastDay) { lastDay = d; if (V.plan.date < d) V.plan.date = d; daily(); render(); return; }
    const a = document.activeElement;
    if (sheetOpen() || (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT"))) return;
    if (V.tab === "aujourdhui" || V.tab === "planning") render();
  }, 60000);
  window.addEventListener("resize", () => { const w = isDesktop(); if (w !== lastWide) { lastWide = w; render(); } });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (todayISO() !== dailyDone) daily(); render(); } });
}
boot();
