// Verdict · mode séance. « Lancer » ouvre la séance : le minuteur démarre et le PDF de l'exercice s'affiche
// (sujet, documents, annexes), sinon l'énoncé en texte. L'écran reste allumé.
// Pause · Voir le corrigé (masqué jusqu'au clic) · Réussi · Raté (carnet d'erreurs, retour dans 3 jours) · Plus tard (À rattraper).
// À la fin du minuteur, un son retentit et l'étape se coche, sauf si Raté ou Plus tard a été choisi.
import * as S from "../state.js";
import * as P from "../plan.js";
import * as X from "../calcul.js";
import { subjName, subjShort, themeMeta, chapterMeta } from "../content.js";
import { pdfPreview } from "../pdfview.js";
import { toast } from "../ui.js";
import { h, icon, pad, fill, fmtDur, todayISO } from "../util.js";
import { render, dot } from "./shared.js";
import { openStudy, confetti } from "./cards.js";
import { addErrorSheet, errorRow } from "./carnet.js";
import { signalBtn } from "./signaler.js";
import { calcBody } from "./calcul.js";
import * as K from "../srs.js";

const LS = "verdict-seance-v13";
let T = null, tickId = null, actx = null, wake = null, root = null, minimized = false;

const snap = (t) => ({ key: t.key, src: t.src, kd: t.kd, m: t.m, dur: t.dur, label: t.label, sub: t.sub || "", type: t.type || null, ch: t.ch || null, theme: t.theme || null, pdf: t.pdf || null, corrige: t.corrige || null, enonce: t.enonce || "", mix: t.mix || null, exos: t.exos || null, base: t.base || null, part: t.part || null, ctrl: t.ctrl || null, points: t.points || null });
function save() { try { if (T) localStorage.setItem(LS, JSON.stringify({ ...T, showCorr: false })); else localStorage.removeItem(LS); } catch (e) { /* bloqué */ } }
export const current = () => T;
const cur = () => (T ? T.tasks[T.i] : null);
const secondsLeft = () => (!T ? 0 : T.end ? Math.max(0, Math.ceil((T.end - Date.now()) / 1000)) : T.left || 0);
const clock = (sec) => { const m = Math.floor(sec / 60), s = sec % 60; return m >= 60 ? `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(s)}` : `${pad(m)}:${pad(s)}`; };

/* ---------- Son, vibration, écran allumé ---------- */
function unlockAudio() { try { if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) actx = new AC(); } if (actx && actx.state === "suspended") actx.resume(); } catch (e) { actx = null; } }
export function beep() {
  if (S.pref("son", 1) && actx) {
    try {
      [0, 0.3, 0.6].forEach((dt) => {
        const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime + dt;
        o.type = "sine"; o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
        o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + 0.26);
      });
    } catch (e) { /* son indisponible */ }
  }
  try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { /* indisponible */ }
}
export function testSound() { unlockAudio(); beep(); }
async function takeWake() {
  if (wake || document.visibilityState !== "visible") return;
  try { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } catch (e) { wake = null; }
}
function dropWake() { try { if (wake) wake.release(); } catch (e) { /* libéré */ } wake = null; }

/* ---------- Marquer une tâche ---------- */
export function mark(t, e) {
  const extra = { m: t.m, dur: t.dur, ty: t.type || t.kd || t.src };
  const was = S.setStatus(t.key, e, extra);
  // Tâche coupée en deux : l'étape est faite quand les deux moitiés le sont.
  if (t.part && t.base && e === "ok") { const other = t.base + "#" + (t.part === "a" ? "b" : "a"); if (S.isDone(other)) S.setStatus(t.base, "ok", extra); }
  if (t.rv && t.base && e === "ok") { /* la date de réussite est gardée sur rv:… */ }
  // Épreuve : les dossiers d'annales choisis suivent.
  if (t.exos && (e === "ok" || e === "rate")) for (const k of t.exos) S.setStatus(k, e, { m: t.m, ty: "annale" });
  return was;
}
export function toggleDone(t) {
  if (S.isDone(t.key)) { S.restoreStatus(t.key, null); toast("Décochée."); }
  else { const was = mark(t, "ok"); toast("Cochée.", { undo: () => S.restoreStatus(t.key, was) }); }
  render();
}

/* ---------- Démarrer ---------- */
/** Lance une séance sur une liste de tâches (celles d'un créneau, ou une seule). */
export function launch(tasks, i = 0) {
  const list = (Array.isArray(tasks) ? tasks : [tasks]).filter(Boolean).map(snap);
  if (!list.length) return;
  let k = i;
  while (k < list.length && S.isDone(list[k].key) && k !== i) k++;
  T = { tasks: list, i: Math.min(k, list.length - 1), end: null, left: null, total: 0, decided: false, done: false, showCorr: false };
  minimized = false;
  startTask();
}
function startTask() {
  const t = cur();
  if (!t) return finishAll();
  T.decided = false; T.done = false; T.showCorr = false;
  if (t.kd === "cartes" || t.kd === "mix") {
    // Cartes : la pile prend tout l'écran ; le Mix ajoute les erreurs du carnet.
    stopTick(); closeOverlay(); save();
    const ms = t.mix || null;
    openStudy({ m: ms || undefined, all: !!ms, limit: ms ? 40 : undefined, title: ms ? t.label : "Cartes du jour", onEnd: (finished) => {
      if (finished) { mark(t, "ok"); if (ms) return mixErrors(t); toast("Cartes du jour cochées."); }
      next(true);
    } });
    return;
  }
  T.total = Math.max(1, t.dur) * 60; T.end = Date.now() + T.total * 1000; T.left = null;
  unlockAudio(); takeWake(); ensureTick(); save(); draw();
}
function mixErrors(t) {
  const errs = K.mixErrors(t.mix);
  if (!errs.length) { toast("Mix coché."); next(true); return; }
  T.mixErr = true; T.total = 0; T.end = null; T.left = 0; T.done = true; T.decided = true;
  save(); draw();
}
function next(fromStudy) {
  if (!T) return;
  T.mixErr = false;
  let k = T.i + 1;
  while (k < T.tasks.length && S.isDone(T.tasks[k].key)) k++;
  if (k >= T.tasks.length) return finishAll(fromStudy);
  T.i = k; startTask();
}
function finishAll() {
  const n = T ? T.tasks.length : 0;
  stop();
  if (n) { confetti(); toast(n > 1 ? "Séance terminée." : "Étape terminée."); }
  render();
}
export function stop() { T = null; stopTick(); dropWake(); save(); closeOverlay(); renderBar(); document.title = "Verdict"; }

/* ---------- Minuteur ---------- */
function ensureTick() { if (!tickId) tickId = setInterval(tick, 500); }
function stopTick() { clearInterval(tickId); tickId = null; }
function tick() {
  if (!T || T.done || !T.end) { stopTick(); return; }
  if (Date.now() >= T.end) return timeUp();
  const txt = clock(secondsLeft());
  for (const id of ["ses-clock", "tclock"]) { const el = document.getElementById(id); if (el && el.textContent !== txt) el.textContent = txt; }
  const bar = document.getElementById("ses-track"); if (bar) bar.style.width = Math.round(100 * (1 - secondsLeft() / T.total)) + "%";
  document.title = txt + " · Verdict";
}
function timeUp() {
  const t = cur();
  T.end = null; T.left = 0; T.done = true; stopTick(); dropWake(); beep();
  if (!T.decided && t && !S.isDone(t.key)) {
    const was = mark(t, "ok");
    toast("Temps écoulé : l'étape est cochée.", { undo: () => S.restoreStatus(t.key, was) });
  }
  T.decided = true; save(); document.title = "Verdict"; draw(); render();
}
export function pause() { if (!T || T.done || !T.end) return; T.left = secondsLeft(); T.end = null; stopTick(); dropWake(); save(); draw(); }
export function resume() { if (!T || T.done || T.end) return; unlockAudio(); T.end = Date.now() + T.left * 1000; T.left = null; ensureTick(); takeWake(); save(); draw(); }
const addMin = (n) => { if (!T || T.done) return; if (T.end) T.end += n * 60000; else T.left += n * 60; T.total += n * 60; save(); draw(); };

/* ---------- Réussi, Raté, Plus tard ---------- */
function decide(e) {
  const t = cur();
  if (!t) return;
  const was = mark(t, e);
  T.decided = true;
  stopTick(); dropWake(); T.end = null; T.left = 0; T.done = true; save();
  if (e === "rate") {
    addErrorSheet({ m: t.m, ch: t.ch, key: t.key, label: t.label }, () => { draw(); });
    toast("Raté : l'exercice revient dans 3 jours.", { undo: () => S.restoreStatus(t.key, was) });
  } else if (e === "later") toast("Plus tard : la tâche part dans « À rattraper ».", { undo: () => S.restoreStatus(t.key, was) });
  else { confetti(); toast("Réussi.", { undo: () => S.restoreStatus(t.key, was) }); }
  draw(); render();
}

/* ---------- Affichage ---------- */
function closeOverlay() { if (root) { root.remove(); root = null; document.body.classList.remove("no-scroll"); document.removeEventListener("keydown", onKey); } }
function onKey(e) { if (e.key === "Escape") minimize(); }
function minimize() { minimized = true; closeOverlay(); renderBar(); render(); }
export function reopen() { if (!T) return; minimized = false; if (T.end) ensureTick(); draw(); }

function body(t) {
  if (t.kd === "calcul") return calcBody(() => { if (!S.isDone(t.key)) mark(t, "ok"); T.decided = true; T.done = true; T.end = null; T.left = 0; stopTick(); dropWake(); save(); document.title = "Verdict"; draw(); render(); });
  if (T.mixErr) {
    const errs = K.mixErrors(t.mix);
    return h("div", { class: "ses-txt" }, h("h3", null, "Tes erreurs à revoir"), h("p", { class: "muted small" }, "Relis chaque erreur, refais la question de tête, puis marque-la « Revue »."),
      h("ul", { class: "err-list" }, errs.map((e) => errorRow(e, { noCard: true }))));
  }
  if (t.pdf) return pdfPreview(t.pdf);
  const lines = [t.enonce, ...(t.exos || []).map((k) => { const x = P.taskByKey(k); return x ? `${x.label}${x.points ? ` (${x.points} pts)` : ""}` : null; })].filter(Boolean);
  return h("div", { class: "ses-txt" },
    h("p", { class: "lab" }, "Énoncé"),
    lines.length ? lines.map((x) => h("p", null, x)) : h("p", null, defaultText(t)),
    h("p", { class: "muted small" }, "Aucun PDF rattaché à cette étape : l'énoncé s'affiche en texte. Les Projets peuvent ajouter le PDF (voir MAJ.md)."));
}
function defaultText(t) {
  const m = { chaud: "Relis le cours de la journée pendant qu'il est frais : surligne, complète, note tes questions pour le prof.", alternance: "Envoie tes candidatures et relance celles en attente.", devoirs: "Fais les devoirs donnés aujourd'hui en cours.", blanc: "Sujet en temps réel, sans pause, documents autorisés seulement : annales et Éval du thème.", zero: "Le sujet zéro 2027, en conditions d'examen : 3 heures, sans interruption.", corr: "Reprends ta copie avec le corrigé : note chaque erreur au carnet.", sujet: "Un sujet complet en 3 heures, comme le jour de l'examen.", epreuve: "1 ou 2 dossiers d'annales chronométrés : 9 minutes par point." };
  return m[t.kd] || t.sub || "Travaille l'étape prévue, puis indique si c'est réussi.";
}
function corrige(t) {
  if (t.kd === "calcul" || T.mixErr) return null;
  if (!T.showCorr) return h("div", { class: "btns" }, h("button", { type: "button", class: "btn", on: { click: () => { T.showCorr = true; draw(); } } }, icon("eye", 16), "Voir le corrigé"));
  return h("section", { class: "ses-corr" },
    h("div", { class: "panel-head" }, h("h3", null, "Corrigé"), signalBtn("corrige:" + t.key, `Corrigé · ${t.label}`)),
    t.corrige ? pdfPreview(t.corrige) : h("p", { class: "empty" }, "Pas de corrigé rattaché à cette étape."));
}
function draw() {
  if (!T || minimized) { renderBar(); return; }
  const t = cur();
  if (!t) return;
  if (!root) {
    root = h("div", { class: "ses", role: "dialog", "aria-modal": "true", "aria-label": "Mode séance" });
    document.body.append(root); document.body.classList.add("no-scroll");
    document.addEventListener("keydown", onKey);
  }
  const running = !!T.end && !T.done;
  const where = t.theme ? themeMeta(t.theme) : null, ch = t.ch ? chapterMeta(t.ch) : null;
  const ctx = [subjName(t.m) || (t.m === "mix" ? "Toutes matières" : ""), where ? where.nom : null, ch ? ch.titre : null].filter(Boolean).join(" · ");
  const nextT = T.tasks.slice(T.i + 1).find((x) => !S.isDone(x.key));
  fill(root,
    h("div", { class: "ses-top" },
      h("button", { type: "button", class: "btn sm ghost", on: { click: minimize } }, icon("down", 16), "Réduire"),
      h("p", { class: "ses-ctx" }, dot(t.m), ctx),
      T.tasks.length > 1 ? h("span", { class: "badge soft" }, `${T.i + 1} / ${T.tasks.length}`) : h("span"),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Arrêter la séance", title: "Arrêter la séance", on: { click: () => { stop(); render(); } } }, icon("x"))),
    h("div", { class: "ses-main" },
      h("div", { class: "ses-head" },
        h("p", { class: "ses-kind" }, P.taskTypeLabel(t), " · ", fmtDur(t.dur)),
        h("h2", { class: "ses-t" }, t.label),
        t.sub ? h("p", { class: "muted" }, t.sub) : null),
      h("div", { class: "ses-timer" + (T.done ? " done" : running ? " run" : " paused") },
        h("span", { class: "ses-clock", id: "ses-clock", role: "timer" }, T.mixErr ? "Erreurs" : clock(secondsLeft())),
        h("div", { class: "track" }, h("i", { id: "ses-track", style: { width: (T.total ? Math.round(100 * (1 - secondsLeft() / T.total)) : 100) + "%" } })),
        T.done ? h("p", { class: "ses-st" }, S.isDone(t.key) ? "Étape cochée." : (S.statusOf(t.key) || {}).e === "rate" ? "Raté : retour dans 3 jours." : (S.statusOf(t.key) || {}).e === "later" ? "Partie dans « À rattraper »." : "Terminé.") : null),
      h("div", { class: "ses-body" }, body(t)),
      corrige(t)),
    h("div", { class: "ses-foot" }, T.done
      ? [nextT ? h("button", { type: "button", class: "btn primary big", on: { click: () => next() } }, icon("play", 16), "Étape suivante : " + nextT.label) : null,
        h("button", { type: "button", class: "btn big" + (nextT ? "" : " primary"), on: { click: () => { stop(); render(); } } }, nextT ? "Terminer la séance" : "Terminer")]
      : [h("button", { type: "button", class: "btn", on: { click: running ? pause : resume } }, icon(running ? "pause" : "play", 16), running ? "Pause" : "Reprendre"),
        h("button", { type: "button", class: "btn ghost", on: { click: () => addMin(5) } }, "+5 min"),
        h("span", { class: "ses-sp" }),
        h("button", { type: "button", class: "btn ok", on: { click: () => decide("ok") } }, icon("check", 16), "Réussi"),
        h("button", { type: "button", class: "btn warn", on: { click: () => decide("rate") } }, icon("x", 16), "Raté"),
        h("button", { type: "button", class: "btn ghost", on: { click: () => decide("later") } }, icon("clock", 16), "Plus tard")]));
  renderBar();
}

/** Barre du bas quand la séance est réduite. */
export function renderBar() {
  const bar = document.getElementById("timerbar");
  if (!bar) return;
  if (!T || !minimized) { bar.hidden = true; bar.replaceChildren(); document.documentElement.style.setProperty("--tb", "0px"); return; }
  const t = cur(), running = !!T.end && !T.done;
  bar.hidden = false;
  bar.className = "timerbar" + (T.done ? " done" : "");
  bar.replaceChildren(h("div", { class: "timerbar-in" },
    h("span", { class: "tclock", id: "tclock" }, T.done ? "00:00" : clock(secondsLeft())),
    h("span", { class: "tlabel" }, (T.done ? "Terminé · " : !running ? "En pause · " : "") + (t ? t.label : "")),
    h("button", { type: "button", class: "tbtn", on: { click: reopen } }, icon("up", 16), "Reprendre la séance"),
    h("button", { type: "button", class: "tbtn ghost", "aria-label": "Arrêter", on: { click: () => { stop(); render(); } } }, icon("x", 16))));
  document.documentElement.style.setProperty("--tb", bar.offsetHeight + "px");
}

/** Au démarrage : une séance en cours reprend où elle en était. */
export function restore() {
  try { const r = JSON.parse(localStorage.getItem(LS) || "null"); if (r && Array.isArray(r.tasks) && r.tasks.length) T = r; } catch (e) { T = null; }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && T && T.end && !T.done) { if (Date.now() >= T.end) timeUp(); else { ensureTick(); takeWake(); } } });
  if (!T) return;
  minimized = true;
  if (T.end && !T.done) { if (Date.now() >= T.end) timeUp(); else ensureTick(); }
  renderBar();
}
export { todayISO };
