// Verdict · Progrès > Notes (v12, H5) et Carte du programme (E1).
import * as S from "../state.js";
import * as K from "../srs.js";
import * as Carte from "../carte.js";
import { SUBJECTS, subjName, subjShort } from "../content.js";
import { seg } from "../ui.js";
import { h, icon, fmtDay } from "../util.js";
import { render } from "./shared.js";
import { dot } from "./parts.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, String(v)); for (const c of kids.flat()) if (c) e.append(c); return e; };
const isFull = (x) => !!x.complet || Number(x.duree) >= 180;
const TAG = Object.fromEntries(K.ERR_LABELS);
const fmtN = (n) => K.fmtNote(n);

/* ---------- H5 : la courbe des sujets complets, lignes à 14 et à 17, sans pronostic ---------- */
function curve(list) {
  const W = 320, H = 150, L = 26, R = 8, T = 8, B = 18;
  const x = (i) => L + (list.length > 1 ? (i * (W - L - R)) / (list.length - 1) : (W - L - R) / 2);
  const y = (n) => T + ((20 - n) * (H - T - B)) / 20;
  const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "curve", role: "img", "aria-label": "Notes : " + list.map((n) => fmtN(n.note)).join(", ") });
  for (const [v, cls] of [[10, "c-ax"], [14, "c-14"], [17, "c-17"]]) {
    g.append(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: cls }), svg("text", { x: 2, y: y(v) + 4, class: "c-lab" }, document.createTextNode(String(v))));
  }
  if (list.length > 1) g.append(svg("polyline", { points: list.map((n, i) => `${x(i)},${y(n.note)}`).join(" "), class: "c-line" }));
  list.forEach((n, i) => g.append(svg("circle", { cx: x(i), cy: y(n.note), r: 3.5, class: "c-dot" }), svg("text", { x: x(i), y: y(n.note) - 7, "text-anchor": "middle", class: "c-val" }, document.createTextNode(fmtN(n.note)))));
  return g;
}
export function notesPage() {
  const all = K.history().filter(isFull).sort((a, b) => (a.date + a.at).localeCompare(b.date + b.at));
  return [
    h("p", { class: "muted small" }, "Les sujets complets (3 h, ou cochés « Sujet complet » en ajoutant un résultat), notés avec le barème du corrigé. Ligne à 14 et ligne à 17. Aucun pronostic."),
    SUBJECTS.map((m) => {
      const list = all.filter((x) => x.m === m).slice(-12);
      const last = list.filter((x) => x.perdus && Object.keys(x.perdus).length).slice(-3).reverse();
      return h("section", { class: "panel" },
        h("h3", null, dot(m), subjName(m)),
        list.length ? curve(list) : h("p", { class: "empty" }, "Pas encore de sujet complet noté."),
        last.length ? h("div", null, h("p", { class: "lab" }, "Points perdus par type d'erreur"),
          h("ul", { class: "hist-list" }, last.map((x) => h("li", null,
            h("div", null, h("b", null, x.titre), h("p", { class: "muted small" }, Object.entries(x.perdus).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${TAG[k] || k} : ${String(v).replace(".", ",")} pt`).join(" · "))),
            h("span", { class: "hist-n" }, fmtN(x.note), h("small", null, "/20")))))) : null);
    }),
  ];
}

/* ---------- E1 : la Carte du programme ---------- */
const cst = { m: "fi" };
export function cartePage() {
  const m = cst.m;
  Carte.loadProgramme(m).then((x) => { if (x && !cst["l" + m]) { cst["l" + m] = 1; render(); } });
  const ls = Carte.lines(m), sm = Carte.summary(m);
  const lastFull = K.history().filter((x) => x.m === m && isFull(x)).sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at)).slice(0, 2);
  const groups = [];
  for (const l of ls) { let g = groups.find((x) => x.t === l.theme); if (!g) groups.push((g = { t: l.theme, ls: [] })); g.ls.push(l); }
  return [
    seg(SUBJECTS.map((x) => [x, subjShort(x)]), m, (v) => { cst.m = v; render(); }, "Matière"),
    h("section", { class: "panel" },
      h("h3", null, icon("list", 18), "Carte du programme · " + subjName(m)),
      h("div", { class: "kv" }, Carte.LEVELS.slice(1).map((t, i) => h("div", null, h("strong", null, sm.at[i] + " %"), h("span", null, t)))),
      h("p", { class: "muted small" }, lastFull.length ? "Derniers sujets complets : " + lastFull.map((x) => `${fmtN(x.note)}/20 (${fmtDay(x.date, { short: true })})`).join(" · ") + "." : "Pas encore de sujet complet noté."),
      h("p", { class: "muted small" }, Carte.official(m)
        ? `Programme officiel 2027 (arrêté du 4 août 2025) : ${sm.n} lignes${sm.hors ? `, dont ${sm.hors} pas encore dans ton cours` : ""}. Les niveaux montent tout seuls (inventaire, chapitre appris, sujet réussi sans notes, « À toi » réussi) ; tu peux aussi les cocher.`
        : "En attendant la liste officielle des lignes du programme 2027 (envoyée par le Projet de la matière), une ligne par chapitre de ton cours. Réussi : un sujet ou un « À toi » réussi sans notes ; Maîtrisé : réussi à nouveau au moins 21 jours plus tard.")),
    groups.map((g) => h("section", { class: "panel carte-grp" },
      g.t ? h("h4", null, g.t) : null,
      h("ul", { class: "carte-list" }, g.ls.map((l) => {
        const lv = Carte.lineLevel(l), hors = l.official && !l.chapitres.length;
        return h("li", { class: "carte-row lv" + lv.level },
          h("span", { class: "carte-l" }, l.libelle, hors ? h("span", { class: "badge warn" }, "Pas encore dans ton cours") : null),
          h("div", { class: "chips carte-lv", role: "group", "aria-label": "Niveau" }, [1, 2, 3, 4].map((k) => h("button", { type: "button", class: "chip" + (lv.level >= k ? " on" : "") + (lv.auto >= k ? " auto" : ""), title: lv.auto >= k ? "Atteint tout seul" : "Cocher à la main", "aria-pressed": String(lv.level >= k),
            on: { click: () => { Carte.setManual(l.id, lv.man === k ? k - 1 : k); render(); } } }, Carte.LEVELS[k]))));
      })))),
  ];
}
