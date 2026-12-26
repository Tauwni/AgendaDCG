// Verdict · couleur de l'appli : une teinte choisie sur la roue, et toute la palette (fonds, boutons, barres, dégradés,
// mode clair et mode sombre) calculée à partir d'elle. La luminosité est réglée toute seule pour que le texte reste lisible.
import { h } from "./util.js";

export const PRESETS = { vert: "#13604a", violet: "#6b3fa0", bleu: "#1f5fa8", bordeaux: "#9b2a4a", ambre: "#9a5b10", ardoise: "#3d5566" };
export const hexOf = (c) => PRESETS[c] || (/^#[0-9a-f]{6}$/i.test(c || "") ? c.toLowerCase() : PRESETS.vert);

function hslToRgb(H, s, l) {
  const f = (n) => { const k = (n + H / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
export const hslHex = (H, s, l) => "#" + hslToRgb(((H % 360) + 360) % 360, s, l).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
export function hexHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (!d) return [0, 0, l];
  const H = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [H * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
const lum = (rgb) => { const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** La couleur de cette teinte qui a exactement cette luminance (0 noir, 1 blanc) : même lisibilité pour toutes les teintes. */
function at(H, s, target) {
  H = ((H % 360) + 360) % 360;
  let a = 0, b = 1;
  for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (lum(hslToRgb(H, s, m)) < target) a = m; else b = m; }
  return hslHex(H, s, (a + b) / 2);
}
export function palette(hex) {
  const [H, s0] = hexHsl(hex), s = Math.min(0.85, s0), n = s * 0.45;
  const mk = (o) => Object.entries(o).map(([k, [dh, sat, l]]) => `--${k}:${at(H + dh, sat, l)}`).join(";");
  return {
    light: mk({ brand: [0, s, 0.03], brand2: [0, s, 0.1], brand3: [28, s, 0.13], jade: [0, s, 0.3], mint: [0, s, 0.77], "on-brand": [0, s, 0.92], bg: [0, n, 0.89], card2: [0, n, 0.8], line: [0, n, 0.68], line2: [0, n, 0.79], ink: [0, n, 0.014], ink2: [0, n * 0.6, 0.11], ink3: [0, n * 0.6, 0.18] }),
    dark: mk({ brand: [0, s, 0.02], brand2: [0, s, 0.19], brand3: [28, s, 0.15], jade: [0, s, 0.5], mint: [0, s, 0.04], "on-brand": [0, s, 0.88], bg: [0, n, 0.006], card: [0, n, 0.011], card2: [0, n, 0.018], line: [0, n, 0.036], line2: [0, n, 0.023], ink: [0, n, 0.82], ink2: [0, n * 0.6, 0.46], ink3: [0, n * 0.6, 0.3] }),
    brand: at(H, s, 0.03),
  };
}
let last = "";
/** Applique une couleur : nom d'origine (vert, violet…) ou #rrggbb. */
export function applyTheme(c) {
  c = c || "vert";
  if (c === last) return;
  last = c;
  const root = document.documentElement, custom = !PRESETS[c];
  let st = document.getElementById("theme-css");
  if (!st) { st = h("style", { id: "theme-css" }); document.head.append(st); }
  let brand = { vert: "#0f3d2e", violet: "#2e1a47", bleu: "#0f2a4a", bordeaux: "#3d0f1f", ambre: "#3d2606", ardoise: "#1c2a33" }[c];
  if (custom) {
    const p = palette(hexOf(c)), sel = 'html:root[data-accent="perso"]';
    st.textContent = `${sel}{${p.light}}@media (prefers-color-scheme:dark){${sel}:not([data-theme="light"]){${p.dark}}}`;
    brand = p.brand;
  } else st.textContent = "";
  root.dataset.accent = custom ? "perso" : c;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", brand);
}

/* ---------- La roue : l'angle donne la teinte, la distance au centre donne l'intensité ---------- */
let W = null;
/** Le même élément d'un rendu à l'autre (un rafraîchissement ne coupe pas le geste). onSave(hex) à la fin du geste. */
export function wheel(value, onSave) {
  if (!W) {
    const knob = h("span", { class: "cw-knob", "aria-hidden": "true" });
    const disc = h("div", { class: "cw", role: "slider", tabindex: "0", "aria-label": "Roue de couleur : teinte et intensité", "aria-valuemin": "0", "aria-valuemax": "360" }, knob);
    const hexIn = h("input", { type: "text", maxlength: "7", spellcheck: "false", autocomplete: "off", class: "cw-hex", "aria-label": "Code couleur" });
    W = { disc, knob, hexIn, H: 0, s: 0, drag: false, onSave, el: h("div", { class: "cw-wrap" }, disc, h("div", { class: "cw-side" }, h("div", { class: "cw-prev", "aria-hidden": "true" }), h("label", { class: "field" }, h("span", null, "Code couleur"), hexIn))) };
    const hex = () => hslHex(W.H, W.s, 0.42);
    W.show = () => {
      const a = (W.H * Math.PI) / 180, r = Math.min(1, W.s / 0.85) * 50;
      knob.style.left = 50 + r * Math.sin(a) + "%"; knob.style.top = 50 - r * Math.cos(a) + "%"; knob.style.background = hslHex(W.H, W.s, 0.5);
      disc.setAttribute("aria-valuenow", String(Math.round(W.H))); disc.setAttribute("aria-valuetext", `teinte ${Math.round(W.H)} degrés, intensité ${Math.round((W.s / 0.85) * 100)} %`);
      if (document.activeElement !== hexIn) hexIn.value = hex();
    };
    const pick = (e) => {
      const b = disc.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5;
      W.H = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360; W.s = Math.min(1, Math.hypot(x, y) * 2) * 0.85;
      W.show(); applyTheme(hex());
    };
    disc.addEventListener("pointerdown", (e) => { W.drag = true; try { disc.setPointerCapture(e.pointerId); } catch (x) { /* sans effet */ } pick(e); });
    disc.addEventListener("pointermove", (e) => { if (W.drag) pick(e); });
    const end = () => { if (W.drag) { W.drag = false; W.onSave(hex()); } };
    disc.addEventListener("pointerup", end); disc.addEventListener("pointercancel", end);
    disc.addEventListener("keydown", (e) => {
      const d = { ArrowRight: [5, 0], ArrowLeft: [-5, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
      if (!d) return;
      e.preventDefault(); W.H = (W.H + d[0] + 360) % 360; W.s = Math.max(0, Math.min(0.85, W.s + d[1])); W.show(); applyTheme(hex()); W.onSave(hex());
    });
    hexIn.addEventListener("change", () => {
      let v = hexIn.value.trim().toLowerCase(); if (v && v[0] !== "#") v = "#" + v;
      if (/^#[0-9a-f]{6}$/.test(v)) { W.set(v); W.onSave(v); } else W.show();
    });
    W.set = (v) => { const [H, s] = hexHsl(v); W.H = H; W.s = Math.min(0.85, s); W.show(); };
  }
  W.onSave = onSave;
  if (!W.drag && W.value !== value) { W.value = value; W.set(hexOf(value)); }
  return W.el;
}
export const wheelBusy = () => !!(W && W.drag);
