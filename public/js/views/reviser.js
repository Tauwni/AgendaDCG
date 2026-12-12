// Verdict · Réviser : en haut les quatre matières (ordre alphabétique), puis la liste des chapitres.
// Tout le reste (fiche en PDF, déjà tombé, sujet, carnet d'erreurs, cartes) est dans la page du chapitre.
// Le mode examen, le carnet complet et le calcul du jour restent accessibles par lien (bouton retour vers les chapitres).
import * as P from "../plan.js";
import * as S from "../state.js";
import * as K from "../srs.js";
import * as Timer from "../timer.js";
import { C, SUBJECTS, subjName, subjShort, phaseOf, loadAll, loadSubject, loadAnnales, tombeCount } from "../content.js";
import { seg, foldAttrs, toast } from "../ui.js";
import { h, icon, todayISO, daysBetween, uid, plural, fmtDur } from "../util.js";
import { V, render, go } from "./shared.js";
import { dot, courseSelect } from "./parts.js";
import { chapterPage, masteryBadge, statePill, tombeEntries, tombeItem } from "./chapter.js";
import { openStudy } from "./cards.js";
import { errorsTab } from "./carnet.js";
import { sujetsTab } from "./exam.js";
import { calcTab } from "./calcul.js";
import { openLexique, openGrille } from "./fiche12.js";
import * as X from "../calcul.js";

/** Les matières par ordre alphabétique : Comptabilité approfondie, Droit des sociétés, Droit fiscal, Finance d'entreprise. */
export const SUBJ_ORDER = () => SUBJECTS.slice().sort((a, b) => subjName(a).localeCompare(subjName(b), "fr"));
// Pages ouvertes par lien, hors des onglets : le bouton retour ramène aux chapitres.
const EXTRA = { tombe: "Déjà tombé", sujets: "Sujets et mode examen", erreurs: "Carnet d'erreurs", calcul: "Calcul du jour" };

function subtabs(m) {
  const inMatter = !V.rev.chapter && !EXTRA[V.rev.tab];
  return h("div", { class: "subtabs subj-tabs", role: "tablist", "aria-label": "Matières" }, SUBJ_ORDER().map((x) =>
    h("button", { type: "button", role: "tab", class: "m-" + x, "aria-selected": String(x === m && (inMatter || !!V.rev.chapter)), title: subjName(x),
      on: { click: () => { V.rev.back = null; V.__ch = 0; go("reviser", { tab: "chapitres", m: x }); } } },
      dot(x), h("span", { class: "st-l" }, subjName(x)), h("span", { class: "st-s" }, subjShort(x)))));
}

const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
export function subjPicker(m, onPick) {
  return h("div", { class: "chips subj" }, SUBJ_ORDER().map((x) => h("button", { type: "button", class: "chip m-" + x + (x === m ? " on" : ""), "aria-pressed": String(x === m), on: { click: () => onPick(x) } }, dot(x), subjShort(x))));
}

function chapterRow(m, ch, today, next) {
  const st = S.chapState(ch.id), learned = S.chapLearned(ch), dd = P.dueDaysOf(ch.id);
  const nT = tombeCount(ch.id), tb = nT ? `tombé ${nT} fois` : "jamais tombé";
  const age = st.s >= 2 && st.d ? daysBetween(st.d, today) : null, due = age != null && age >= dd;
  const subs = Array.isArray(ch.sous) && ch.sous.length;
  const units = subs ? ch.sous.map((x) => ({ ...x, m, parent: ch.id })) : [{ ...ch, m }];
  const unseen = units.filter((u) => K.notSeen(u)).length, allUnseen = unseen && unseen === units.length;
  return h("li", { class: "ch-row" + (next ? " next" : "") + (allUnseen ? " unseen" : "") },
    h("button", { type: "button", class: "ch-open", on: { click: () => go("reviser", { tab: "chapitres", chapter: ch.id }) } },
      h("span", { class: "ch-num" }, ch.num ? "Ch. " + ch.num : "Ch."),
      h("span", { class: "ch-t" }, ch.titre),
      h("span", { class: "ch-sub" + (due ? " due" : "") },
        K.mastery(ch.id).level ? [masteryBadge(ch.id), " "] : null,
        next ? h("span", { class: "badge go" }, "À travailler maintenant") : null, next ? " " : null,
        ch.perso ? "Ajouté par toi · " : "",
        allUnseen ? h("span", { class: "badge soft" }, "Pas encore vu en cours") : unseen ? h("span", { class: "badge soft" }, `${units.length - unseen}/${units.length} vus en cours`) : null, unseen ? " " : null,
        subs ? `${ch.sous.length} sous-chapitres${learned ? " · appris" : ""} · ${tb}` : age != null ? `${st.s === 3 ? "Revu" : "Appris"} il y a ${age} j${due ? " · à reprendre" : " · rappel dans " + (dd - age) + " j"}` : cap1(tb))),
    subs ? null : statePill(ch.id, st.s));
}

function chaptersTab() {
  const m = V.rev.m || "fi", today = todayISO(), list = S.allChapters(m);
  loadSubject(m).then((ok) => { if (ok && !V.__ch) { V.__ch = 1; render(); } });
  loadAnnales(m).then((x) => { if (x && !V["__an" + m]) { V["__an" + m] = 1; render(); } });
  const nx = P.nextChapter(m), nextId = nx ? (nx.parent || nx.id) : null;
  const learned = list.filter((c) => S.chapLearned(c)).length;
  const due = P.dueChapters(today).filter((x) => x.m === m).length;
  const prevus = Number(S.pref("prevus", {})[m]) || 0, total = Math.max(list.length, prevus);
  const inp = h("input", { type: "text", placeholder: "Ex. : Ch. 6 · La SA", "aria-label": "Ajouter un chapitre", maxlength: "90", "data-fk": "addch-" + m });
  const add = () => {
    const v = inp.value.trim(); if (!v) return;
    const mt = v.match(/^ch(?:apitre)?\.?\s*(\d+[a-z]?)\s*[·:\-–]?\s*(.*)$/i);
    S.addPersoChapter("p" + uid(), m, mt ? mt[2] || v : v, mt ? mt[1] : "");
    inp.value = "";
  };
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  return [
    h("section", { class: "panel" },
      h("div", { class: "panel-head" }, h("h3", null, subjName(m)),
        h("div", { class: "btns" },
          m === "fi" ? h("button", { type: "button", class: "btn sm", on: { click: () => openGrille() } }, icon("chart", 15), "Grille d'analyse") : null,
          h("button", { type: "button", class: "btn sm", on: { click: () => openLexique(m) } }, icon("search", 15), "Lexique"))),
      h("p", { class: "muted small" }, `${learned} appris ou revus sur ${total}${due ? " · " + plural(due, "chapitre") + " à reprendre" : ""}`),
      h("div", { class: "track" }, h("i", { style: { width: (total ? Math.round((100 * learned) / total) : 0) + "%" } })),
      courseSelect(m),
      list.length ? h("ul", { class: "ch-list" }, list.map((c) => chapterRow(m, c, today, c.id === nextId))) : h("p", { class: "empty" }, "Aucun chapitre pour l'instant."),
      h("div", { class: "add-row" }, inp, h("button", { type: "button", class: "btn sm", on: { click: add } }, icon("plus", 15), "Ajouter"))),
    h("details", { class: "how", ...foldAttrs("how:chapitres") }, h("summary", null, icon("alert", 16), "Comment ça marche ?"),
      h("p", { class: "muted small" }, `Chaque chapitre envoyé a été vu en cours. Touche son étiquette pour avancer : Vu en cours, En révision (celui que tu travailles), Appris (tu sais le refaire sans le cours), Revu. Les cartes de tous les chapitres vus entrent dans la pile, une matière après l'autre ; la maîtrise (Fragile, Moyen, Maîtrisé) se calcule avec les cartes noyau, les sujets et le carnet d'erreurs. Un chapitre appris revient en révision espacée après ${P.DUE_DAYS} jours, 7 jours s'il est fragile. Une carte est mûre quand son intervalle atteint ${K.matureDays()} jours (ce seuil baisse jusqu'à 7 jours en phase 4).`)),
  ];
}

function tombeTab() {
  const m = V.rev.m || "fi";
  loadSubject(m).then((ok) => { if (ok && !V.__tb) { V.__tb = 1; render(); } });
  loadAnnales(m).then((x) => { if (x && !V.__ann) { V.__ann = 1; render(); } });
  const idx = C.annales[m];
  const groups = K.unitsOf(m).map((u) => ({ u, list: tombeEntries(m, u.id) })).filter((g) => g.list.length).sort((a, b) => b.list[0].fois - a.list[0].fois);
  const status = (C.index.annales || {})[m] ? (idx ? `Index des annales : sessions ${(idx.sessions || []).join(", ")}${idx.manquantes && idx.manquantes.length ? " · manquantes : " + idx.manquantes.join(", ") : ""}.` : "Chargement de l'index des annales…")
    : `L'index des annales officielles de ${subjName(m).toLowerCase()} n'est pas encore construit : il le sera avec les sujets 2020 à 2026, envoyés avec « Ajoute ça à Verdict ».`;
  return [
    subjPicker(m, (x) => { V.rev.m = x; V.__tb = 0; V.__ann = 0; render(); }),
    h("section", { class: "panel" },
      h("h3", null, icon("target", 18), "Déjà tombé · " + subjName(m)),
      h("p", { class: "muted small" }, "Seulement les sujets officiels du DCG depuis la réforme (sessions 2020 et après). Les notions tombées plusieurs fois passent en premier. Les sujets inventés n'entrent jamais ici."),
      h("p", { class: "muted small" }, status),
      groups.length ? groups.map((g) => h("div", { class: "tombe-grp" }, h("button", { type: "button", class: "link-btn", on: { click: () => go("reviser", { tab: "chapitres", chapter: g.u.id }) } }, `Ch. ${g.u.num} · ${g.u.titre}`), h("ul", { class: "tombe-list" }, g.list.map(tombeItem))))
        : h("p", { class: "empty" }, "Aucune question indexée pour l'instant.")),
  ];
}

function freeChrono() {
  const today = todayISO(), ph = phaseOf(today);
  let m = V.rev.m || "fi", min = ph.chronoMin;
  const out = h("output", null, fmtDur(min));
  const range = h("input", { type: "range", min: "15", max: "240", step: "15", value: String(min), "aria-label": "Durée du chrono", on: { input: (e) => { min = Number(e.target.value); out.textContent = fmtDur(min); } } });
  const go2 = () => {
    const slot = { date: today, id: "libre-" + uid(), subject: m, dur: min, kind: "chrono", label: "Chrono libre · " + subjShort(m) };
    Timer.checklistThen(slot, min, () => Timer.start(slot, min, { label: slot.label }));
  };
  return h("section", { class: "panel" },
    h("h3", null, icon("timer", 18), "Chrono libre · " + subjShort(m)),
    h("p", { class: "muted small" }, `${ph.nom} : ${ph.chrono.toLowerCase()} de ${fmtDur(ph.chronoMin)} conseillé, sur papier. Le temps compte dans ton bilan ; ajoute ensuite ta note avec « Ajouter un résultat ».`),
    h("div", { class: "range-row" }, range, out),
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn", on: { click: go2 } }, icon("play", 16), "Préparer le chrono")));
}


export default function reviser() {
  const tab = V.rev.chapter ? "chapitres" : EXTRA[V.rev.tab] ? V.rev.tab : "chapitres";
  const m = SUBJECTS.includes(V.rev.m) ? V.rev.m : SUBJ_ORDER()[0];
  let body;
  if (V.rev.chapter) body = chapterPage(V.rev.chapter) || chaptersTab();
  else if (tab === "chapitres") body = chaptersTab();
  else {
    const back = h("button", { type: "button", class: "link-btn back", on: { click: () => go("reviser", { tab: "chapitres", m }) } }, icon("left", 16), "Chapitres de " + subjShort(m).toLowerCase());
    const page = tab === "tombe" ? tombeTab() : tab === "sujets" ? sujetsTab(freeChrono, subjPicker) : tab === "erreurs" ? errorsTab() : calcTab();
    body = [back, page];
  }
  return h("div", { class: "view reviser" + (V.rev.chapter ? " in-chapter" : "") },
    subtabs(m),
    body);
}

