// Verdict · outils communs : dates, formats, construction du DOM, icônes.

/* ---------- Dates (toujours en date locale, jamais toISOString) ---------- */
export const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISO = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addDaysISO = (s, n) => iso(addDays(parseISO(s), n));
export const dow = (d) => (d.getDay() + 6) % 7; // 0 = lundi … 6 = dimanche
export const dowISO = (s) => dow(parseISO(s));
export const mondayISO = (s) => addDaysISO(s, -dowISO(s));
export const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
export const todayISO = () => iso(new Date());
export const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export const hm = (s) => (s ? Number(String(s).slice(0, 2)) * 60 + Number(String(s).slice(3, 5)) : 0);
export const mm = (n) => `${pad(Math.floor(n / 60) % 24)}:${pad(((n % 60) + 60) % 60)}`;
export const fh = (n) => (typeof n === "number" ? mm(n) : String(n)).replace(":", "h");
export const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
export const maxISO = (a, b) => (a > b ? a : b);
export const minISO = (a, b) => (a < b ? a : b);
export function* eachDay(from, to) { for (let d = from; d <= to; d = addDaysISO(d, 1)) yield d; }

export const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const MOIS_C = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export const JOURS_C = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
export const JOURS_L = ["L", "M", "M", "J", "V", "S", "D"];

export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
export function fmtDay(s, o = {}) {
  const d = parseISO(s), n = d.getDate(), out = [];
  if (o.weekday !== false) out.push(o.shortDay ? JOURS_C[dow(d)] : JOURS[dow(d)]);
  out.push(n === 1 ? "1er" : String(n));
  out.push(o.short ? MOIS_C[d.getMonth()] : MOIS[d.getMonth()]);
  if (o.year) out.push(String(d.getFullYear()));
  return out.join(" ");
}
/** « aujourd'hui », « demain », « hier » ou la date courte. */
export function relDay(s, today = todayISO()) {
  const n = daysBetween(today, s);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return "demain";
  if (n === -1) return "hier";
  if (n > 1 && n < 7) return JOURS[dowISO(s)];
  return fmtDay(s, { short: true });
}
export const fmtDur = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? " " + pad(min % 60) : ""}`);
/** Termine une phrase par un point, sans doubler celui d'une abréviation (« déc. »). */
export const endStop = (s) => (/[.!?…]$/.test(String(s).trim()) ? String(s).trim() : String(s).trim() + ".");
export const plural = (n, one, many) => `${n} ${n > 1 ? many || one + "s" : one}`;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + f(x), 0);
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export const isObj = (o) => o !== null && typeof o === "object" && !Array.isArray(o);
export const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
/** Fusion récursive des objets (les tableaux et valeurs simples remplacent), comme la base du compte. */
export function deepMerge(t, p) {
  for (const k of Object.keys(p)) {
    const v = p[k];
    if (isObj(v)) { if (!isObj(t[k])) t[k] = {}; deepMerge(t[k], v); }
    else t[k] = Array.isArray(v) ? v.slice() : v;
  }
  return t;
}
export const reducedMotion = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
export const isDesktop = () => !!(window.matchMedia && matchMedia("(min-width: 900px)").matches);

/* ---------- DOM : construction sûre (jamais de HTML venant des données) ---------- */
export function h(tag, attrs, ...kids) {
  const e = tag === "svg" || tag === "path" ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.setAttribute("class", v);
    else if (k === "on") { for (const ev in v) if (v[ev]) e.addEventListener(ev, v[ev]); }
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k === "value" || k === "checked" || k === "disabled" || k === "hidden" || k === "selected" || k === "indeterminate") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  append(e, kids);
  return e;
}
/** Typographie française : espaces insécables avant « : ; ? ! % » et dans les guillemets, « J-9 » et « Ch. 2 » insécables. */
const NB = "\u00a0", WJ = "\u2060";
export function frTypo(t) {
  if (!/[«»:;?!%]|J-\d|Ch\. \d/.test(t)) return t;
  return t.replace(/« /g, "«" + NB).replace(/ »/g, NB + "»").replace(/ ([:;?!%])/g, NB + "$1")
    .replace(/\bJ-(\d)/g, "J" + WJ + "-" + WJ + "$1").replace(/\bCh\. (\d)/g, "Ch." + NB + "$1");
}
export function append(e, kids) {
  const raw = e.tagName === "TEXTAREA";
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    e.append(c.nodeType ? c : document.createTextNode(raw ? String(c) : frTypo(String(c))));
  }
  return e;
}

/** Remplace le contenu d'un élément : les valeurs vides sont ignorées, la typographie française est appliquée. */
export function fill(e, ...kids) { e.replaceChildren(); return append(e, kids); }

/* ---------- Icônes (tracés fixes, écrits ici : aucune donnée extérieure) ---------- */
const P = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  calendar: "M4 6h16v15H4zM4 10h16M8 3v4M16 3v4",
  cards: "M7 4h11a2 2 0 0 1 2 2v11M4 8h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5",
  play: "M7 4.5v15l12.5-7.5z",
  pause: "M8 5v14M16 5v14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  lock: "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  unlock: "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  download: "M12 4v11M7 10.5l5 5 5-5M5 20h14",
  flame: "M12 3c.8 3.2 4.8 5.2 4.8 10a4.8 4.8 0 0 1-9.6 0c0-2.3 1.1-3.6 2.2-4.6.2 1.9 1 2.9 1.9 3.2.3-3.1-.4-5.4.7-8.6z",
  x: "M6 6l12 12M18 6 6 18",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  up: "M5 15l7-7 7 7",
  down: "M5 9l7 7 7-7",
  paper: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z",
  palm: "M12 22V11M12 11C9 7 5 7 3 9M12 11c3-4 7-4 9-2M12 11c-1-4-4-7-8-7M12 11c1-4 4-7 8-7",
  pencil: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  move: "M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3",
  book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  sync: "M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4",
  alert: "M12 3 2 20h20zM12 10v4M12 17h.01",
  side: "M4 4h16v16H4zM9 4v16",
  timer: "M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 10v4M10 2h4M19 5l1.5 1.5",
  note: "M5 4h14v16H5zM8 9h8M8 13h8M8 17h5",
  trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  open: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  calc: "M6 3h12v18H6zM9 7h6M9 11h.01M12 11h.01M15 11h.01M9 15h.01M12 15h.01M15 15h.01M9 18h.01M12 18h3",
  formula: "M5 6h9l-5 6 5 6H5M16 9l4 6M20 9l-4 6",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  copy: "M8 8h12v12H8zM4 16V4h12",
  gear: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4 1 2-3.4z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  report: "M5 21V4M5 4h11l-2 4 2 4H5M12 7v2.5M12 11h.01",
  fullscreen: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  skip: "M5 5l9 7-9 7zM18 5v14",
  briefcase: "M4 8h16v12H4zM9 8V5h6v3M4 13h16",
};
export function icon(name, size = 20, cls) {
  const s = h("svg", { viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": "1.9", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: "ic" + (cls ? " " + cls : "") });
  const p = h("path", { d: P[name] || P.more });
  if (name === "play") { p.setAttribute("fill", "currentColor"); p.setAttribute("stroke", "none"); }
  s.append(p);
  return s;
}
