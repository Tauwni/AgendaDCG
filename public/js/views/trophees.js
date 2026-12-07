// Verdict · page Trophées (dans Progrès) et animation de déblocage, plus spectaculaire pour le platine.
import * as T from "../trophees.js";
import { ring } from "../ui.js";
import { h, icon, fmtDay, reducedMotion, plural } from "../util.js";
import { confetti } from "./cards.js";

const num = (n) => new Intl.NumberFormat("fr-FR").format(n).replace(/ /g, " ");
const MEDAL = {
  bronze: ["#f0b27a", "#b46a2c", "#7a4316"],
  argent: ["#f2f5f7", "#a9b6bf", "#6b7a85"],
  or: ["#ffe08a", "#e0a823", "#9a6b06"],
  platine: ["#eafcff", "#8fd8e6", "#3d8fa3"],
  off: ["#e3e9e5", "#c4cfc8", "#9aa8a0"],
};
let gid = 0;
// Un dessin par trophée, au centre de la médaille (traits, zone 22–42 × 28–48).
const GLYPH = {
  flame: "M32 28c4 5 7 8 7 12a7 7 0 0 1-14 0c0-3 2-5 3-7 1 3 2 4 4 4-1-4-1-6 0-9z",
  book: "M22 31c4-1 7 0 10 2 3-2 6-3 10-2v14c-4-1-7 0-10 2-3-2-6-3-10-2zM32 33v14",
  books: "M23 30h5v17h-5zM29 30h5v17h-5zM35 31l4.5-1.2 4 16.4-4.5 1.2z",
  cards: "M23 33h12v14H23zM28 29h12v14h-5",
  calc: "M25 28h14v20H25zM28 31h8v4h-8zM28.5 39h1M34.5 39h1M28.5 43h1M34.5 43h1M31.5 39h1M31.5 43h1",
  watch: "M32 31a8 8 0 1 0 .01 0zM32 31v-3M29.5 28h5M32 39l3-3",
  notebook: "M25 28h14v20H25zM28 33h8M28 37h8M28 41h5",
  four: "M24 30h7v7h-7zM33 30h7v7h-7zM24 39h7v7h-7zM33 39h7v7h-7z",
  loop: "M40 38a8 8 0 1 1-3-6.2M40 29v5h-5",
  calendar: "M24 31h16v15H24zM24 35.5h16M28.5 28.5v5M35.5 28.5v5",
  calcheck: "M24 31h16v15H24zM24 35.5h16M28.5 28.5v5M35.5 28.5v5M28 41l3 3 5-5",
  bolt: "M34 27l-8 12h6l-2 10 8-12h-6z",
  trend: "M23 45l7-7 4 4 8-9M36 33h6v6",
  hundred: "M23.5 33l2-1.5V45M29 32h4v13h-4zM35.5 32h4v13h-4z",
  crown: "M23 45h18M23.5 42l-1.5-11 6 5 4-7 4 7 6-5-1.5 11z",
  paper: "M26 28h9l5 5v15H26zM35 28v5h5M29 40l2.5 2.5 5-5",
  target: "M32 30a8 8 0 1 0 .01 0zM32 34a4 4 0 1 0 .01 0zM32 38h.01",
  cap: "M21 35l11-5.5L43 35l-11 5.5zM26.5 37.7v5c3.5 2.3 7.5 2.3 11 0v-5M43 35v6",
  mountain: "M21 46l8-12 4.5 6.5 3-4L43 46z",
  check: "M32 30a9 9 0 1 0 .01 0zM27.5 38.5l3 3 6-6",
  gavel: "M27 30l7 7M30 27l7 7M28.5 28.5l-3 3 7 7 3-3M33.5 35.5l-8 8M30 48h12",
  star: "M32 28l3 6.3 6.9.9-5 4.8 1.2 6.9L32 43.6l-6.1 3.3 1.2-6.9-5-4.8 6.9-.9z",
};
/** Médaille en SVG (dessin original) : ruban, disque à dégradé, trophée au centre. */
export function medal(tier, size = 56, off = false, glyph = null) {
  const [a, b, c] = MEDAL[off ? "off" : tier], id = "md" + ++gid;
  const el = h("span", { class: "medal" + (off ? " off" : " t-" + tier), "aria-hidden": "true", style: { width: size + "px", height: size + "px" } });
  el.innerHTML = `<svg viewBox="0 0 64 64" width="${size}" height="${size}"><defs><radialGradient id="${id}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${a}"/><stop offset=".6" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient></defs>`
    + `<path d="M20 2h10l4 16h-10zM44 2H34l-4 16h10z" fill="${off ? "#cfd8d2" : tier === "platine" ? "#3d8fa3" : "#13604a"}"/>`
    + `<circle cx="32" cy="38" r="22" fill="url(#${id})" stroke="${c}" stroke-width="2"/><circle cx="32" cy="38" r="16.5" fill="none" stroke="${a}" stroke-opacity=".7" stroke-width="1.5"/>`
    + (GLYPH[glyph] ? `<path d="${GLYPH[glyph]}" fill="none" stroke="${off ? "#9aa8a0" : c}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<path d="M25 29h14v4a7 7 0 0 1-14 0zM25 31h-3a3 3 0 0 0 3 4M39 31h3a3 3 0 0 1-3 4M30 40h4v3h3v2H27v-2h3z" fill="${off ? "#9aa8a0" : c}"/>`)
    + (tier === "platine" && !off ? `<path d="M48 18l1.6 3.4L53 23l-3.4 1.6L48 28l-1.6-3.4L43 23l3.4-1.6z" fill="#fff"/>` : "") + `</svg>`;
  return el;
}

function trophyCard(r) {
  const secret = r.hidden && !r.done;
  return h("li", { class: "tro" + (r.done ? " done" : "") + " t-" + r.tier },
    medal(r.tier, 52, !r.done, secret ? null : r.g),
    h("div", { class: "tro-b" },
      h("b", null, secret ? "Trophée caché" : r.titre),
      h("p", { class: "muted small" }, secret ? "Il se débloque tout seul, en avançant." : r.desc),
      r.done ? h("p", { class: "tro-d" }, icon("check", 14), "Obtenu le " + fmtDay(r.date, { weekday: false }))
        : secret ? null : h("div", { class: "tro-p" }, h("div", { class: "track" }, h("i", { style: { width: Math.round((100 * r.v) / r.max) + "%" } })), h("span", null, `${num(r.v)} / ${num(r.max)}`))));
}

export function trophiesPage() {
  const s = T.status(), by = { bronze: [], argent: [], or: [] };
  for (const r of s.rows) by[r.tier].push(r);
  const got = (t) => by[t].filter((r) => r.done).length;
  return [
    h("section", { class: "panel tro-head" },
      ring(s.count / s.total, 116, 10, `${s.count} trophées sur ${s.total}`, `${s.count}/${s.total}`),
      h("div", null,
        h("h3", null, icon("trophy", 18), "Trophées"),
        h("div", { class: "chips" }, ["bronze", "argent", "or"].map((t) => h("span", { class: "chip static tchip t-" + t }, medal(t, 22), `${T.TIERS[t]} · ${got(t)}/${by[t].length}`))),
        h("p", { class: "muted small" }, "Chaque trophée récompense un vrai progrès ou ta régularité. Pas d'XP, pas de niveaux, pas de pénalité après un jour manqué."))),
    h("section", { class: "panel tro-plat" + (s.plat.done ? " done" : "") },
      medal("platine", 72, !s.plat.done, "gavel"),
      h("div", null, h("b", { class: "plat-t" }, s.plat.titre), h("p", { class: "muted small" }, s.plat.done ? "Obtenu le " + fmtDay(s.plat.date, { weekday: false }) + ". Prêt pour le 20 mai." : s.plat.desc),
        s.plat.done ? null : h("div", { class: "tro-p" }, h("div", { class: "track" }, h("i", { style: { width: Math.round((100 * s.plat.v) / s.plat.max) + "%" } })), h("span", null, `${s.plat.v} / ${s.plat.max}`)))),
    ["or", "argent", "bronze"].map((t) => h("section", { class: "panel" }, h("h3", null, medal(t, 24), T.TIERS[t]), h("ul", { class: "tro-list" }, by[t].map(trophyCard)))),
  ];
}

/* ---------- Animation de déblocage (une à la fois) ---------- */
const queue = [];
let showing = false;
export function celebrate(list) {
  if (!list || !list.length) return;
  if (list.length > 3) queue.push({ group: list }); else queue.push(...list);
  if (!showing) next();
}
function next() {
  const t = queue.shift();
  if (!t) { showing = false; return; }
  showing = true;
  const plat = t.tier === "platine", reduce = reducedMotion();
  const prevFocus = document.activeElement;
  const close = () => { root.classList.add("out"); setTimeout(() => { root.remove(); try { prevFocus && prevFocus.focus({ preventScroll: true }); } catch (e) { /* sans effet */ } next(); }, reduce ? 0 : 180); };
  const body = t.group
    ? [h("div", { class: "pop-medals" }, t.group.slice(0, 6).map((x) => medal(x.tier, 54, false, x.g))), h("p", { class: "pop-k" }, plural(t.group.length, "trophée débloqué", "trophées débloqués")), h("ul", { class: "pop-list" }, t.group.map((x) => h("li", null, `${T.TIERS[x.tier]} · ${x.titre}`)))]
    : [h("div", { class: "pop-medal" }, plat ? h("div", { class: "rays", "aria-hidden": "true" }) : null, medal(t.tier, plat ? 148 : 116, false, t.g)), h("p", { class: "pop-k" }, `Trophée ${T.TIERS[t.tier].toLowerCase()} débloqué`), h("h2", { class: "pop-t" }, t.titre), h("p", { class: "pop-d" }, t.desc)];
  const btn = h("button", { type: "button", class: "btn primary big", on: { click: close } }, plat ? "Je suis prêt" : "Continuer");
  const root = h("div", { class: "tro-pop" + (plat ? " plat" : " t-" + (t.tier || "or")), role: "dialog", "aria-modal": "true", "aria-label": "Trophée débloqué", on: { keydown: (e) => { if (e.key === "Escape") close(); } } },
    h("div", { class: "pop-card" }, body, h("div", { class: "btns center" }, btn)));
  document.body.append(root);
  btn.focus({ preventScroll: true });
  if (!reduce) { confetti(); if (plat) { setTimeout(confetti, 350); setTimeout(confetti, 800); } }
}
