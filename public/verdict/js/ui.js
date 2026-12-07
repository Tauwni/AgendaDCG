// Verdict · éléments d'interface partagés : message court, feuille, confirmation en deux temps, navigation.
import { h, icon, reducedMotion } from "./util.js";

/* ---------- Message court avec Annuler ---------- */
let toastT = null;
export function toast(msg, opts = {}) {
  const el = document.getElementById("toast");
  if (!el) return;
  clearTimeout(toastT);
  const kids = [h("span", null, msg)];
  if (opts.undo) kids.push(h("button", { type: "button", class: "tbtn", on: { click: () => { opts.undo(); hide(); } } }, "Annuler"));
  if (opts.action) kids.push(h("button", { type: "button", class: "tbtn", on: { click: () => { opts.action.fn(); hide(); } } }, opts.action.label));
  el.replaceChildren(h("div", { class: "toast-in" + (opts.error ? " err" : "") }, kids));
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add("on"));
  function hide() { el.classList.remove("on"); el.hidden = true; el.replaceChildren(); }
  // Pendant qu'un trophée s'affiche, le message attend : son « Annuler » reste disponible 4 s après la fermeture.
  let held = false;
  const wait = (ms) => { toastT = setTimeout(() => {
    if (document.querySelector(".tro-pop")) { held = true; wait(400); }
    else if (held) { held = false; wait(4000); }
    else hide();
  }, ms); };
  wait(opts.error ? 9000 : 6000);
}

/* ---------- Feuille (bas d'écran sur téléphone, fenêtre sur ordinateur) ---------- */
let sheetStack = [];
export function openSheet(title, body, opts = {}) {
  const root = document.getElementById("sheets");
  const close = () => {
    sheet.classList.remove("on");
    const done = () => { wrap.remove(); sheetStack = sheetStack.filter((x) => x !== wrap); if (opts.onClose) opts.onClose(); };
    if (reducedMotion()) done(); else setTimeout(done, 180);
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e) => { if (e.key === "Escape" && sheetStack[sheetStack.length - 1] === wrap) close(); };
  const sheet = h("div", { class: "sheet" + (opts.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "sheet-head" },
      h("h2", null, title),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Fermer", on: { click: close } }, icon("x"))),
    h("div", { class: "sheet-body" }, typeof body === "function" ? body(close) : body));
  const wrap = h("div", { class: "sheet-wrap" }, h("div", { class: "scrim", on: { click: close } }), sheet);
  root.append(wrap);
  sheetStack.push(wrap);
  document.addEventListener("keydown", onKey);
  requestAnimationFrame(() => { sheet.classList.add("on"); const f = sheet.querySelector("[autofocus], input, select, textarea, button:not(.icon-btn)"); if (f && opts.focus !== false) f.focus({ preventScroll: true }); });
  return close;
}
export const sheetOpen = () => sheetStack.length > 0;

/* ---------- Bouton à confirmer (les boîtes confirm() sont bloquées dans l'artefact) ---------- */
export function confirmBtn(label, confirmLabel, fn, cls = "btn sm warn") {
  let armed = false, t = null;
  const b = h("button", { type: "button", class: cls }, label);
  b.addEventListener("click", () => {
    if (!armed) {
      armed = true; b.textContent = confirmLabel; b.classList.add("armed");
      t = setTimeout(() => { armed = false; b.textContent = label; b.classList.remove("armed"); }, 4000);
    } else { clearTimeout(t); fn(); }
  });
  return b;
}

/* ---------- Contrôle segmenté ---------- */
export function seg(options, value, onPick, label) {
  return h("div", { class: "seg", role: "group", "aria-label": label || "Choix" },
    options.map(([v, text]) => h("button", { type: "button", "aria-pressed": String(v === value), on: { click: () => onPick(v) } }, text)));
}

/* ---------- Champ texte qui garde le focus pendant les rafraîchissements ---------- */
export function keepFocus(fn) {
  const a = document.activeElement, fk = a && a.dataset ? a.dataset.fk : null;
  const sel = fk && (a.type === "text" || a.tagName === "TEXTAREA") ? [a.selectionStart, a.selectionEnd] : null;
  fn();
  if (!fk) return;
  const el = document.querySelector('[data-fk="' + CSS.escape(fk) + '"]');
  if (el) { el.focus({ preventScroll: true }); if (sel && el.setSelectionRange) { try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* sans effet */ } } }
}

/** Garde l'état ouvert ou fermé d'un <details> d'un rendu à l'autre (sinon tout se referme à chaque enregistrement). */
const FOLDS = new Map();
export function foldAttrs(key, dflt = false) {
  return { open: (FOLDS.has(key) ? FOLDS.get(key) : dflt) || null, "data-fold": key, on: { toggle: (e) => FOLDS.set(key, e.currentTarget.open) } };
}
export const setFold = (key, open) => FOLDS.set(key, !!open);
/** Ouvre un pli (ou une section) et le fait défiler en haut de l'écran. */
export function jumpTo(el) {
  if (!el) return;
  if (el.tagName === "DETAILS") { el.open = true; if (el.dataset.fold) FOLDS.set(el.dataset.fold, true); }
  // Défilement doux pour un saut court ; immédiat pour un long saut (traverser toute une fiche désoriente).
  const far = Math.abs(el.getBoundingClientRect().top) > window.innerHeight * 1.5;
  el.scrollIntoView({ behavior: reducedMotion() || far ? "auto" : "smooth", block: "start" });
  const f = el.querySelector("summary, h4, h3");
  if (f) { if (!f.hasAttribute("tabindex") && f.tagName !== "SUMMARY") f.setAttribute("tabindex", "-1"); try { f.focus({ preventScroll: true }); } catch (e) { /* sans effet */ } }
}

/** Petite barre de progression circulaire (anneau). */
export function ring(pct, size = 120, stroke = 10, label, sub) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, pct)));
  const svg = h("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: "ring", role: "img", "aria-label": label || Math.round(pct * 100) + " %" });
  const mk = (cls, o) => { const e = document.createElementNS("http://www.w3.org/2000/svg", "circle"); e.setAttribute("cx", size / 2); e.setAttribute("cy", size / 2); e.setAttribute("r", r); e.setAttribute("class", cls); e.setAttribute("stroke-width", stroke); e.setAttribute("fill", "none"); e.setAttribute("stroke-dasharray", c.toFixed(2)); e.setAttribute("stroke-dashoffset", o.toFixed(2)); e.setAttribute("transform", `rotate(-90 ${size / 2} ${size / 2})`); return e; };
  const track = mk("ring-track", 0), bar = mk("ring-bar", reducedMotion() ? off : c);
  svg.append(track, bar);
  if (!reducedMotion()) requestAnimationFrame(() => requestAnimationFrame(() => bar.setAttribute("stroke-dashoffset", off.toFixed(2))));
  return h("div", { class: "ring-wrap", style: { width: size + "px", height: size + "px" } }, svg,
    h("div", { class: "ring-txt" }, h("b", null, Math.round(pct * 100) + " %"), sub ? h("span", null, sub) : null));
}

/* ---------- Enregistrer un fichier (capacité « downloads » de l'artefact, sinon lien de téléchargement) ---------- */
let dlP = null;
export function downloadsReady() {
  if (!dlP) dlP = (window.claude && typeof window.claude.use === "function" ? window.claude.use("downloads") : Promise.resolve(null)).catch(() => null);
  return dlP;
}
/** data : texte, Blob, ou chemin d'un fichier de l'appli (docs/…). Renvoie true si enregistré, false si refusé. */
export async function saveFile(filename, data) {
  if (typeof data === "string" && /^docs\/[\w.\-]+$/.test(data)) {
    const r = await fetch(data);
    if (!r.ok) throw new Error("Fichier introuvable : réessaie avec du réseau.");
    data = await r.blob();
  }
  const dl = await downloadsReady();
  if (dl && typeof dl.save === "function") {
    try { await dl.save({ filename, data }); return true; }
    catch (e) {
      const c = e && e.code;
      if (c === "declined") return false;
      if (c === "rate_limited") throw new Error("Un enregistrement est déjà en cours : réessaie dans un instant.");
      if (c === "host_unavailable") throw new Error("Cette appli ne peut pas enregistrer de fichier ici : ouvre Verdict dans un navigateur ou sur ordinateur.");
      if (c !== "unavailable" && c !== "not_granted" && c !== "capability_disabled" && c !== "capability_removed") throw new Error("Enregistrement impossible.");
    }
  }
  const blob = data instanceof Blob ? data : new Blob([data], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
