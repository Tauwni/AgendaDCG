// Verdict · Réviser : un onglet par matière (sociétés par forme juridique, fiscal par impôt, finance et compta par thème).
// Page d'un thème : Chapitres, Annales, Éval. Page d'un chapitre : Fiche, Feuille de route, Dossier annales, Cartes.
import * as P from "../plan.js";
import * as S from "../state.js";
import * as K from "../srs.js";
import { SUBJECTS, subj, subjName, subjShort, themesOf, chaptersOfTheme, chapterMeta, chapterData, themeMeta, themeData, stepsOf, themeExercises, themeEval } from "../content.js";
import { pdfPreview } from "../pdfview.js";
import { seg } from "../ui.js";
import { h, icon, fmtDur, plural, fmtDay } from "../util.js";
import { V, render, go, dot } from "./shared.js";
import * as Ses from "./seance.js";
import { openStudy, openCardEditor } from "./cards.js";
import { carnetPanel } from "./carnet.js";
import { calcPanel } from "./calcul.js";
import { signalBtn } from "./signaler.js";

const ST = { ok: ["réussi", "ok"], rate: ["raté", "late"], later: ["plus tard", "warn"], cours: ["en cours", "run"] };
const stepState = (k) => { const s = S.statusOf(k); return s && s.e ? s.e : null; };
const exState = (k) => { const e = stepState(k); return e === "ok" ? ["fait", "ok"] : e === "rate" ? ["à refaire", "late"] : ["à faire", "soft"]; };
const back = (label, fn) => h("button", { type: "button", class: "link-btn back", on: { click: fn } }, icon("left", 16), label);
const tabs = (list, cur, onPick) => h("div", { class: "tabs", role: "tablist" }, list.map(([k, l]) => h("button", { type: "button", role: "tab", class: "tab", "aria-selected": String(cur === k), on: { click: () => onPick(k) } }, l)));
const pdfOr = (path, empty) => (path ? pdfPreview(path) : h("p", { class: "empty" }, empty));

/* ---------- Matière ---------- */
function chapterRow(c) {
  const pr = P.chapterProgress(c.id), vu = P.isVu(c);
  return h("li", null, h("button", { type: "button", class: "ch-row", on: { click: () => go("reviser", { chapter: c.id }) } },
    h("span", { class: "ch-num" }, c.num || "·"),
    h("span", { class: "ch-t" }, h("b", null, c.titre), h("small", { class: "muted" }, pr.n ? `${pr.done}/${pr.n} étapes` : `Revu ${pr.done}/2 · feuille de route à venir`, vu ? "" : " · pas encore vu en cours")),
    pr.learned ? h("span", { class: "badge ok" }, "Appris") : pr.started ? h("span", { class: "badge run" }, "En cours") : h("span", { class: "badge soft" }, "À faire")));
}
function subjectPage(m) {
  const s = subj(m), themes = themesOf(m);
  return h("div", { class: "rev-subj" },
    h("p", { class: "muted small" }, `${s.ue} · rangé par ${s.rangement || "thème"}`),
    themes.length ? themes.map((t) => {
      const chs = chaptersOfTheme(t.id), learned = chs.filter((c) => P.isLearned(c.id)).length;
      return h("section", { class: "panel theme-card m-" + m },
        h("div", { class: "panel-head" },
          h("button", { type: "button", class: "theme-h", on: { click: () => go("reviser", { theme: t.id }) } }, h("h3", null, t.nom), icon("right", 16)),
          h("span", { class: "badge soft" }, chs.length ? `${learned}/${chs.length} appris` : "chapitres à venir")),
        chs.length ? h("ul", { class: "ch-list" }, chs.map(chapterRow)) : h("p", { class: "muted small" }, "Les chapitres arrivent avec tes Projets."),
        h("div", { class: "btns" },
          h("button", { type: "button", class: "btn sm ghost", on: { click: () => go("reviser", { theme: t.id, ttab: "annales" }) } }, "Annales"),
          h("button", { type: "button", class: "btn sm ghost", on: { click: () => go("reviser", { theme: t.id, ttab: "eval" }) } }, "Éval")));
    }) : h("section", { class: "panel" }, h("p", { class: "empty" }, `La liste des thèmes et des chapitres de ${subjName(m).toLowerCase()} arrive depuis le Projet de la matière (voir MAJ.md).`)));
}

/* ---------- Thème ---------- */
function exList(tid, list, keyOf) {
  return list.length ? h("ul", { class: "ex-list" }, list.map((x) => {
    const k = keyOf(x), [lab, cls] = exState(k), t = P.taskByKey(k) || { key: k, m: themeMeta(tid).m, src: "ex", theme: tid, dur: Number(x.temps) || 45, label: x.titre || `Annales ${x.source || x.id}`, pdf: x.pdf, corrige: x.corrige, enonce: x.enonce || "" };
    return h("li", { class: "ex-row" },
      h("div", null, h("b", null, x.titre || x.source || x.id), h("small", { class: "muted" }, [x.points ? x.points + " pts" : null, x.temps ? fmtDur(Number(x.temps)) : x.points ? fmtDur(Math.round(x.points * 9)) : null, (x.chapitres || []).map((id) => (chapterMeta(id) || {}).titre).filter(Boolean).join(", ")].filter(Boolean).join(" · "))),
      h("span", { class: "badge " + cls }, lab),
      h("button", { type: "button", class: "btn sm", on: { click: () => Ses.launch(t) } }, icon("play", 14), "Lancer"));
  })) : h("p", { class: "empty" }, "Liste à venir (Projets).");
}
function themePage(tid) {
  const t = themeMeta(tid);
  if (!t) return h("p", { class: "empty" }, "Thème introuvable.");
  const d = themeData(tid) || {}, an = d.annales || {}, ev = themeEval(tid);
  const tab = V.rev.ttab || "chapitres";
  let body;
  if (tab === "annales") {
    body = [
      h("section", { class: "panel" }, h("h3", null, "Sujets"), pdfOr(an.sujet, "Le PDF des sujets du thème arrive avec le Projet.")),
      h("section", { class: "panel" }, h("div", { class: "panel-head" }, h("h3", null, "Corrigé du thème"), an.corrige ? signalBtn("corrige:theme:" + tid, `Corrigé · ${t.nom}`) : null),
        an.corrige ? (V.rev.showCorr === tid ? pdfPreview(an.corrige) : h("button", { type: "button", class: "btn", on: { click: () => { V.rev.showCorr = tid; render(); } } }, icon("eye", 16), "Voir le corrigé")) : h("p", { class: "empty" }, "Corrigé à venir.")),
      h("section", { class: "panel" }, h("h3", null, "Exercices"), exList(tid, themeExercises(tid), (x) => `ex:${tid}:${x.id}`)),
    ];
  } else if (tab === "eval") {
    const sujets = ev.sujets || [];
    body = [
      h("section", { class: "panel" }, h("h3", null, "Exercices au style du prof"), exList(tid, (ev.exercices || []), (x) => `ev:${tid}:${x.id}`)),
      h("section", { class: "panel" }, h("h3", null, "Sujets d'évaluation"),
        sujets.length ? h("ul", { class: "ex-list" }, sujets.map((x) => h("li", { class: "ex-row ex-col" },
          h("div", null, h("b", null, x.titre || x.id), x.note ? h("small", { class: "muted" }, x.note) : null),
          x.pdf ? pdfPreview(x.pdf) : h("p", { class: "muted small" }, "PDF à venir."),
          x.corrige ? h("details", { class: "fold" }, h("summary", null, "Voir le corrigé"), signalBtn("corrige:eval:" + x.id, `Corrigé · ${x.titre || x.id}`), pdfPreview(x.corrige)) : null))) : h("p", { class: "empty" }, "Ajoute tes sujets d'évaluation via tes Projets (MAJ.md, partie Éval).")),
    ];
  } else {
    const chs = chaptersOfTheme(tid);
    body = [h("section", { class: "panel" }, chs.length ? h("ul", { class: "ch-list" }, chs.map(chapterRow)) : h("p", { class: "empty" }, "Les chapitres arrivent avec tes Projets."))];
  }
  return h("div", { class: "rev-theme" },
    back(subjName(t.m), () => go("reviser", { m: t.m })),
    h("h2", { class: "page-t" }, dot(t.m), t.nom),
    tabs([["chapitres", "Chapitres"], ["annales", "Annales"], ["eval", "Éval"]], tab, (k) => { V.rev.ttab = k; render(); }),
    body);
}

/* ---------- Chapitre ---------- */
function badges(n) {
  const out = [];
  for (const t of n.tombe || []) out.push(h("span", { class: "badge hot" }, typeof t === "string" ? t.startsWith("Tombé") ? t : "Tombé " + t : `Tombé ${t.annee} · D${t.dossier} · Q${t.question}`));
  if (n.nouveau2027) out.push(h("span", { class: "badge new" }, "Nouveau 2027"));
  if (n.horsProgramme2027) out.push(h("span", { class: "badge soft" }, "Hors programme 2027"));
  return out;
}
function roadmap(c) {
  const steps = stepsOf(c.id), pr = P.chapterProgress(c.id);
  if (!steps.length) return h("p", { class: "empty" }, "La feuille de route de ce chapitre arrive avec le Projet de la matière.");
  const by = {};
  for (const s of steps) (by[s.seance] = by[s.seance] || []).push(s);
  return [
    h("div", { class: "md-prog" }, h("div", { class: "track" }, h("i", { style: { width: Math.round((100 * pr.done) / pr.n) + "%" } })), h("span", null, `${pr.done}/${pr.n} étapes`)),
    Object.entries(by).map(([n, list]) => h("section", { class: "fr-seance" },
      h("h4", null, `Séance ${n}`, list[0].seanceTitre ? " · " + list[0].seanceTitre : "", h("small", { class: "muted" }, " · " + fmtDur(list.reduce((a, s) => a + s.dur, 0)))),
      h("ul", { class: "fr-list" }, list.map((s) => {
        const k = `st:${c.id}:${s.id}`, e = stepState(k), lab = e ? ST[e] : ["à faire", "soft"];
        const t = P.taskByKey(k) || { key: k, m: c.m, src: "step", ch: c.id, theme: c.theme, dur: s.dur, type: s.type, label: s.titre || P.STEP_TYPES[s.type], pdf: s.pdf, corrige: s.corrige, enonce: s.enonce };
        return h("li", null, h("button", { type: "button", class: "fr-step" + (e === "ok" ? " done" : ""), on: { click: () => Ses.launch(t) } },
          h("span", { class: "fr-ic" }, icon(e === "ok" ? "check" : "play", 15)),
          h("span", { class: "fr-t" }, h("b", null, s.titre || P.STEP_TYPES[s.type]), h("small", { class: "muted" }, [P.STEP_TYPES[s.type] || s.type, s.source, fmtDur(s.dur)].filter(Boolean).join(" · "))),
          h("span", { class: "badge " + lab[1] }, lab[0])));
      })))),
  ];
}
function dossier(c) {
  const d = chapterData(c.id) || {}, list = d.deja_tombe || [];
  const th = themeMeta(c.theme);
  return [
    list.length ? h("ul", { class: "dt-list" }, list.map((x) => h("li", { class: "dt-row" },
      h("p", null, h("span", { class: "badge hot" }, `Tombé ${x.annee} · D${x.dossier} · Q${x.question || x.numero}`), x.regle ? h("b", null, " " + x.regle) : null),
      x.enonce || x.texte ? h("p", { class: "muted" }, x.enonce || x.texte) : null,
      h("div", { class: "dt-rep" }, h("p", { class: "lab" }, "Réponse type"), h("p", null, x.reponse || "Réponse type à venir.")))))
      : h("p", { class: "empty" }, d.deja_tombe_statut || "Le dossier annales du chapitre arrive avec le Projet."),
    th ? h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => go("reviser", { theme: th.id, ttab: "annales" }) } }, icon("open", 15), `Corrigé complet du thème ${th.nom}`)) : null,
  ];
}
function cardsTab(c) {
  const list = K.cardsOfChapter(c.id);
  return [
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn primary", disabled: !list.length, on: { click: () => openStudy({ ch: c.id, all: true, title: c.titre }) } }, icon("cards", 16), "Réviser les cartes du chapitre"),
      h("button", { type: "button", class: "btn", on: { click: () => openCardEditor({ m: c.m, ch: c.id }) } }, icon("plus", 15), "Créer une carte")),
    list.length ? h("ul", { class: "card-list" }, list.map((k) => {
      const st = K.cardState(k.id);
      return h("li", { class: "card-row" }, h("div", null, h("b", null, k.recto), h("p", { class: "muted small" }, k.verso), h("small", { class: "muted" }, st ? `Prochaine révision le ${fmtDay(st.due, { short: true })}` : "Nouvelle")),
        signalBtn("carte:" + k.id, `Carte · ${k.recto}`, { icon: true }));
    })) : h("p", { class: "empty" }, "Les 15 à 30 cartes du chapitre arrivent avec le Projet."),
  ];
}
function chapterPage(id) {
  const c = chapterMeta(id);
  if (!c) return h("p", { class: "empty" }, "Chapitre introuvable.");
  const d = chapterData(id) || {}, tab = V.rev.ctab || "fiche";
  let body;
  if (tab === "roadmap") body = roadmap(c);
  else if (tab === "annales") body = dossier(c);
  else if (tab === "cartes") body = cardsTab(c);
  else body = [
    h("div", { class: "panel-head" }, h("p", { class: "lab" }, "Fiche"), d.pdf && d.pdf.fiche ? signalBtn("fiche:" + id, `Fiche · ${c.titre}`) : null),
    pdfOr(d.pdf && d.pdf.fiche, "La fiche PDF de ce chapitre arrive avec le Projet."),
    (d.notions || []).length ? h("section", { class: "notions" }, h("h4", null, "Notions de la fiche"),
      h("ul", { class: "notion-list" }, d.notions.map((n) => h("li", null,
        h("div", null, h("b", null, n.terme), n.texte ? h("p", { class: "muted small" }, n.texte) : null, h("div", { class: "chips" }, badges(n))),
        n.gras !== false ? h("button", { type: "button", class: "btn sm ghost", title: "En faire une carte", on: { click: () => openCardEditor({ m: c.m, ch: id, recto: n.terme, verso: n.texte || "", source: "Fiche · " + c.titre }) } }, icon("cards", 14), "En carte") : null)))) : null,
  ];
  const cas = !P.isVu(c) && d.cas_entree;
  return h("div", { class: "rev-ch" },
    back(c.themeNom, () => go("reviser", { theme: c.theme })),
    h("h2", { class: "page-t" }, dot(c.m), c.titre),
    h("p", { class: "muted small" }, `${subjName(c.m)} · ${c.themeNom}${P.isVu(c) ? " · vu en cours" : " · pas encore vu en cours"}`),
    cas ? h("section", { class: "panel cas" }, h("h3", null, icon("target", 18), "Cas d'entrée"), h("p", null, cas.question || cas),
      cas.indice ? h("details", { class: "fold" }, h("summary", null, "Un indice"), h("p", null, cas.indice)) : null,
      cas.reponse ? h("details", { class: "fold" }, h("summary", null, "La réponse"), h("p", null, cas.reponse)) : null) : null,
    tabs([["fiche", "Fiche"], ["roadmap", "Feuille de route"], ["annales", "Dossier annales"], ["cartes", "Cartes"]], tab, (k) => { V.rev.ctab = k; render(); }),
    h("section", { class: "panel" }, body));
}

/* ---------- Écran ---------- */
export default function reviser() {
  if (V.rev.chapter) return h("div", { class: "view reviser" }, chapterPage(V.rev.chapter));
  if (V.rev.theme) return h("div", { class: "view reviser" }, themePage(V.rev.theme));
  const x = V.rev.extra, n = K.pileCount();
  const quick = h("div", { class: "quick btns" },
    h("button", { type: "button", class: "btn sm" + (n ? " primary" : ""), on: { click: () => openStudy({}) } }, icon("cards", 15), `Cartes du jour${n ? " · " + n : ""}`),
    h("button", { type: "button", class: "btn sm" + (x === "carnet" ? " on" : ""), on: { click: () => go("reviser", { extra: x === "carnet" ? null : "carnet" }) } }, icon("note", 15), "Carnet d'erreurs"),
    h("button", { type: "button", class: "btn sm" + (x === "calcul" ? " on" : ""), on: { click: () => go("reviser", { extra: x === "calcul" ? null : "calcul" }) } }, icon("calc", 15), "Calcul fiscal du jour"));
  return h("div", { class: "view reviser" },
    h("div", { class: "subj-tabs tabs", role: "tablist" }, SUBJECTS.map((m) => h("button", { type: "button", role: "tab", class: "tab", "aria-selected": String(!x && V.rev.m === m), on: { click: () => go("reviser", { m }) } }, dot(m), subjShort(m)))),
    quick,
    x === "carnet" ? carnetPanel() : x === "calcul" ? calcPanel() : subjectPage(V.rev.m));
}
