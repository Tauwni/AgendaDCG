// Verdict · la seule recherche de l'appli (en haut à droite) : thèmes, chapitres, notions, cartes, contrôles.
import * as K from "../srs.js";
import * as P from "../plan.js";
import { SUBJECTS, subjShort, themesOf, allChapters, chapterData, chapterMeta } from "../content.js";
import { openSheet } from "../ui.js";
import { h, icon, fmtDay } from "../util.js";
import { go, dot } from "./shared.js";

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function openSearch() {
  openSheet("Rechercher", (close) => {
    const out = h("div", { class: "search-res" });
    const inp = h("input", { type: "search", class: "search-f", placeholder: "Chapitre, notion, carte, contrôle…", autofocus: true, "aria-label": "Rechercher" });
    const row = (m, title, sub, fn) => h("li", null, h("button", { type: "button", class: "res-row", on: { click: () => { close(); fn(); } } }, dot(m), h("span", null, h("b", null, title), sub ? h("small", { class: "muted" }, " · " + sub) : null)));
    const run = () => {
      const q = norm(inp.value.trim());
      if (q.length < 2) { out.replaceChildren(h("p", { class: "muted small" }, "Tape au moins 2 lettres.")); return; }
      const has = (...xs) => xs.some((x) => norm(x).includes(q));
      const groups = [];
      const th = SUBJECTS.flatMap((m) => themesOf(m)).filter((t) => has(t.nom));
      if (th.length) groups.push(["Thèmes", th.map((t) => row(t.m, t.nom, subjShort(t.m), () => go("reviser", { theme: t.id })))]);
      const chs = allChapters().filter((c) => has(c.titre, c.themeNom));
      if (chs.length) groups.push(["Chapitres", chs.slice(0, 20).map((c) => row(c.m, c.titre, c.themeNom, () => go("reviser", { chapter: c.id })))]);
      const notions = allChapters().flatMap((c) => ((chapterData(c.id) || {}).notions || []).filter((n) => has(n.terme, n.texte)).map((n) => [c, n]));
      if (notions.length) groups.push(["Notions", notions.slice(0, 20).map(([c, n]) => row(c.m, n.terme, c.titre, () => go("reviser", { chapter: c.id })))]);
      const cards = K.allCards().filter((c) => has(c.recto, c.verso));
      if (cards.length) groups.push(["Cartes", cards.slice(0, 20).map((c) => row(c.m, c.recto, c.ch ? (chapterMeta(c.ch) || {}).titre : "Ma carte", () => go("reviser", c.ch ? { chapter: c.ch, ctab: "cartes" } : { m: c.m })))]);
      const ctl = P.controls().filter((c) => has(P.ctrlLabel(c), c.note));
      if (ctl.length) groups.push(["Contrôles et devoirs", ctl.map((c) => row(c.m, P.ctrlLabel(c), c.date ? fmtDay(c.date, { short: true }) : "date à saisir", () => go("planning", { date: c.date || undefined })))]);
      out.replaceChildren(...(groups.length ? groups.map(([t, rows]) => h("div", { class: "res-g" }, h("h4", null, t), h("ul", { class: "res-l" }, rows))) : [h("p", { class: "muted small" }, "Rien trouvé.")]));
    };
    inp.addEventListener("input", run);
    run();
    return [inp, out];
  });
}
