// Verdict · minuteur lié à une ligne du planning : il ne tourne que lorsqu'il sert,
// sonne à la fin, garde l'écran allumé si possible et coche la ligne tout seul.
import * as S from "./state.js";
import { C, subjName, loadSubject } from "./content.js";
import { toast, openSheet } from "./ui.js";
import { h, icon, pad } from "./util.js";

const LS = "verdict-minuteur-v1";
let T = null, tickId = null, actx = null, wake = null;
const listeners = new Set();
export const onTimer = (fn) => listeners.add(fn);
export const current = () => T;
const changed = () => listeners.forEach((f) => f());

function save() { try { if (T) localStorage.setItem(LS, JSON.stringify(T)); else localStorage.removeItem(LS); } catch (e) { /* stockage bloqué */ } }
export const secondsLeft = () => (!T ? 0 : T.end ? Math.max(0, Math.ceil((T.end - Date.now()) / 1000)) : T.left || 0);
export function clock(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
export const isRunning = (key) => !!(T && !T.done && (!key || T.date + "|" + T.id === key));

export function load() {
  try { const r = JSON.parse(localStorage.getItem(LS) || "null"); if (r && r.total > 0) T = r; } catch (e) { T = null; }
  if (T && T.end && !T.done) { if (Date.now() >= T.end) finish(); else ensureTick(); }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") { clearInterval(tickId); tickId = null; return; }
    if (T && T.end && !T.done) { if (Date.now() >= T.end) finish(); else { ensureTick(); takeWake(); } }
  });
}

/* ---------- Son, vibration, écran allumé ---------- */
function unlockAudio() {
  try {
    if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) actx = new AC(); }
    if (actx && actx.state === "suspended") actx.resume();
  } catch (e) { actx = null; }
}
export function beep() {
  if (S.pref("son", 1) && actx) {
    try {
      [0, 0.3, 0.6].forEach((dt) => {
        const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime + dt;
        o.type = "sine"; o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
        o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + 0.26);
      });
    } catch (e) { /* son indisponible */ }
  }
  try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { /* vibration indisponible */ }
}
export function testSound() { unlockAudio(); beep(); }
async function takeWake() {
  if (!S.pref("ecran", 1) || wake || document.visibilityState !== "visible") return;
  try {
    if (!("wakeLock" in navigator)) throw new Error("indisponible");
    wake = await navigator.wakeLock.request("screen");
    wake.addEventListener("release", () => { wake = null; });
    if (T) T.noWake = false;
  } catch (e) { wake = null; if (T && !T.noWake) { T.noWake = true; changed(); } }
}
function dropWake() { try { if (wake) wake.release(); } catch (e) { /* déjà libéré */ } wake = null; }

/* ---------- Commandes ---------- */
export function start(slot, minutes, opts = {}) {
  unlockAudio();
  T = { date: slot.date, id: slot.id, subject: slot.subject, dur: slot.dur, kind: slot.kind, label: opts.label || slot.label, total: minutes * 60, end: Date.now() + minutes * 60000, left: null, min5: !!opts.min5, done: false };
  save(); ensureTick(); takeWake(); changed();
}
export function pause() { if (!T || T.done || !T.end) return; T.left = secondsLeft(); T.end = null; save(); dropWake(); changed(); }
export function resume() { if (!T || T.done || T.end) return; unlockAudio(); T.end = Date.now() + T.left * 1000; T.left = null; save(); ensureTick(); takeWake(); changed(); }
export function addMinutes(n) { if (!T || T.done) return; if (T.end) T.end += n * 60000; else T.left += n * 60; T.total += n * 60; save(); changed(); }
export function stop() { T = null; save(); dropWake(); updateTitle(); changed(); }
export function done() { if (!T) return; finish(true); }
function finish(early) {
  if (!T || T.done) return;
  const slot = { id: T.id, subject: T.subject, dur: T.dur }, d = T.date, v = T.min5 ? 2 : 1;
  T.done = true; T.end = null; T.left = 0; save(); dropWake();
  if (!early) beep();
  if (!S.checkOf(d, T.id)) {
    S.setCheck(d, slot, v);
    toast(early ? "Ligne cochée." : "Minuteur terminé : la ligne est cochée.", { undo: () => S.setCheck(d, slot, 0) });
  } else toast("Minuteur terminé.");
  updateTitle(); changed();
}
function ensureTick() { if (!tickId) tickId = setInterval(tick, 500); }
function tick() {
  if (!T || T.done || !T.end) { clearInterval(tickId); tickId = null; updateTitle(); return; }
  if (Date.now() >= T.end) { finish(); return; }
  const el = document.getElementById("tclock"), txt = clock(secondsLeft());
  if (el && el.textContent !== txt) el.textContent = txt;
  updateTitle();
}
const BASE_TITLE = "Verdict";
function updateTitle() { document.title = T && !T.done && T.end ? clock(secondsLeft()) + " · Verdict" : BASE_TITLE; }

/* ---------- Avant un chrono : la checklist de la matière ---------- */
const CALC = { fs: "Aucune calculatrice : elle est interdite en droit fiscal (maintenu en 2027).", fi: "Calculatrice en mode examen (ou type collège).", cp: "Calculatrice en mode examen : autorisée à partir de 2027.", so: "Pas de calcul en droit des sociétés." };
const METHOD = {
  so: "Pour chaque question : le problème de droit, la règle avec l'article, l'application aux faits qualifiés, une conclusion en une phrase.",
  fs: "La règle avant chaque calcul, puis l'application. Les calculs comptent pour environ la moitié des points : soigne aussi la rédaction.",
  fi: "Ordonne tes calculs avant de remplir les tableaux, puis interprète : à quoi sert le calcul pour le diagnostic ou la décision ?",
  cp: "Justifie chaque écriture, vérifie qu'il ne manque ni compte ni montant, et commente les données comptables.",
};
export function checklistThen(slot, minutes, go) {
  const m = slot.subject, items = [
    "Documents autorisés prêts, et seulement eux.",
    "Brouillons, et une copie séparée par dossier.",
    "Téléphone en mode avion, hors de portée.",
    CALC[m] || "Calculatrice selon la matière.",
  ];
  openSheet("Avant le chrono", (close) => [
    h("p", { class: "muted" }, `${slot.label} · ${minutes} min${C.index ? " · " + (subjName(m) || "") : ""}`),
    h("div", { class: "checklist" }, items.map((t, i) => h("label", { class: "chk-row" }, h("input", { type: "checkbox", "data-fk": "cl" + i }), h("span", null, t)))),
    h("ul", { class: "tips" },
      h("li", null, "Lis le sujet pendant les 10 premières minutes."),
      h("li", null, "Répartis ton temps selon les points de chaque dossier."),
      h("li", null, "Garde 10 minutes pour te relire."),
      METHOD[m] ? h("li", null, METHOD[m]) : null),
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => { close(); go(); } } }, icon("play", 18), "C'est parti")),
  ]);
}

/* ---------- Mémo formules (finance et compta approfondie) ---------- */
export async function openMemo(m) {
  try { await loadSubject(m); } catch (e) { /* hors ligne : on montre ce qui est déjà chargé */ }
  const list = [];
  for (const id in C.chapters) {
    const ch = C.chapters[id];
    if (!ch || ch.matiere !== m || !Array.isArray(ch.formules)) continue;
    for (const f of ch.formules) list.push({ ch: ch.titre, ...f });
  }
  openSheet("Mémo formules · " + subjName(m), list.length
    ? h("div", { class: "memo" }, list.map((f) => h("div", { class: "memo-row" }, h("b", null, f.nom || ""), h("div", { class: "formula" }, f.formule || ""), f.termes ? h("p", { class: "muted" }, f.termes) : null, h("small", { class: "muted" }, f.ch))))
    : h("p", { class: "empty" }, "Le mémo se remplit tout seul avec les formules de tes chapitres de " + subjName(m).toLowerCase() + ", dès qu'ils sont ajoutés à Verdict."));
}

/* ---------- Barre du minuteur ---------- */
export function renderBar() {
  const bar = document.getElementById("timerbar");
  if (!bar) return;
  if (!T) { bar.hidden = true; bar.replaceChildren(); document.documentElement.style.setProperty("--tb", "0px"); return; }
  bar.hidden = false;
  bar.className = "timerbar" + (T.done ? " done" : "");
  const running = !!T.end && !T.done;
  const memo = (T.subject === "fi" || T.subject === "cp") && ["exercices", "chrono", "annale", "seance", "rattrapage"].includes(T.kind);
  const kids = [
    h("span", { class: "tclock", id: "tclock", role: "timer", "aria-live": "off" }, T.done ? "00:00" : clock(secondsLeft())),
    h("span", { class: "tlabel" }, (T.done ? "Terminé · " : !running ? "En pause · " : "") + T.label + (T.noWake && running ? " · écran : pense à le garder allumé" : "")),
  ];
  if (T.done) kids.push(h("button", { type: "button", class: "tbtn", on: { click: stop } }, "Fermer"));
  else kids.push(
    h("button", { type: "button", class: "tbtn", on: { click: running ? pause : resume } }, running ? icon("pause", 16) : icon("play", 16), running ? "Pause" : "Reprendre"),
    h("button", { type: "button", class: "tbtn", on: { click: () => addMinutes(5) } }, "+5 min"),
    memo ? h("button", { type: "button", class: "tbtn", on: { click: () => openMemo(T.subject) } }, "Mémo formules") : null,
    h("button", { type: "button", class: "tbtn", on: { click: done } }, icon("check", 16), "Fait"),
    h("button", { type: "button", class: "tbtn ghost", "aria-label": "Arrêter le minuteur", on: { click: stop } }, icon("x", 16)));
  bar.replaceChildren(h("div", { class: "timerbar-in" }, kids));
  document.documentElement.style.setProperty("--tb", bar.offsetHeight + "px");
}
