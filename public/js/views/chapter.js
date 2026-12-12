// Verdict · page d'un chapitre : maîtrise, fiche complète (blocs typés), cartes, « Déjà tombé »,
// points clés, séances du soir, erreurs du chapitre, points à vérifier, export PDF.
import * as S from "../state.js";
import * as K from "../srs.js";
import * as P from "../plan.js";
import { C, subjName, subjShort, loadSubject, contentOf, triedChapter, loadAnnales } from "../content.js";
import { toast, confirmBtn, openSheet, saveFile, foldAttrs, jumpTo } from "../ui.js";
import { h, icon, todayISO, daysBetween, fmtDay, plural } from "../util.js";
import { V, render, go, goBack, backLabel } from "./shared.js";
import { dot } from "./parts.js";
import { openStudy, openCardEditor } from "./cards.js";
import { addErrorSheet, errorRow } from "./carnet.js";
import { pdfPreview } from "../pdfview.js";
import * as J from "../jury.js";
import * as F12 from "./fiche12.js";

/** Onglet « Jury » : ce que le rapport du jury 2026 dit de ce chapitre, et la méthode attendue dans la matière. */
function juryTab(m, id, parent) {
  const u = J.UE[m];
  if (!u) return h("p", { class: "empty" }, "Rien dans le rapport du jury pour cette matière.");
  const note = J.chapterNote(id, parent);
  const part = (title, list) => [h("p", { class: "lab" }, title), h("ul", { class: "jury-list" }, list.map((t) => h("li", null, t)))];
  return h("section", { class: "panel jury-tab" },
    h("h3", null, icon("eye", 18), "Ce que le jury attend"),
    note ? h("p", { class: "jury-note" }, note) : null,
    part("Pour un sujet de " + subjName(m).toLowerCase(), J.sujetConsignes(m)),
    part("Dans la matière", u.attentes),
    h("p", { class: "small" }, h("b", null, "Tombé en 2026 : "), u.tombe2026),
    part("Dans toutes les épreuves", J.COMMUN),
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => exportPdf(`docs/jury-${m}.pdf`, `Verdict - ${subjShort(m)} - methode du jury.pdf`) } }, icon("download", 15), "Fiche méthode en PDF")),
    h("p", { class: "muted small" }, J.SOURCE + "."));
}

const TYPE_LABEL = { ...F12.TYPE_LABEL_12, definition: "Définition", formule: "Formule", exemple: "Exemple", retenir: "À retenir", piege: "Piège", regle: "Règle", etapes: "Schéma", conditions: "Conditions", liste: "À retenir", tableau: "Tableau" };

export function masteryBadge(id, withWhy) {
  const ms = K.mastery(id);
  const b = h("span", { class: "mast " + (ms.level || "none"), title: ms.why }, ms.level ? K.LEVELS[ms.level] : "Maîtrise à venir");
  return withWhy ? [b, h("p", { class: "mast-why" }, ms.why)] : b;
}
export const statePill = (id, s) => h("button", { type: "button", class: "pill s" + (s || 0), "aria-label": `État : ${S.STATE_NAMES[s || 0]}. Passer à l'étape suivante`, on: { click: () => { const was = S.chapState(id); S.setChapState(id, ((s || 0) + 1) % 4); toast(`Chapitre : ${S.STATE_NAMES[((s || 0) + 1) % 4].toLowerCase()}.`, { undo: () => S.restoreChapState(id, was) }); } } }, S.STATE_NAMES[s || 0]);

/* ---------- « Déjà tombé » : les questions d'annales liées ---------- */
export function tombeEntries(m, chId) {
  const out = [];
  const data = contentOf(chId);
  for (const t of (data && data.deja_tombe) || []) if (!t.sous || t.sous === chId || data.id === chId) out.push({ ...t });
  const idx = C.annales[m];
  if (idx && Array.isArray(idx.questions)) {
    for (const q of idx.questions) {
      if (!Array.isArray(q.chapitres) || !q.chapitres.includes(chId)) continue;
      if (out.some((x) => x.ref === q.id)) continue;
      out.push({ regle: (q.regles || []).join(" ; "), question: q.question, annee: q.annee, dossier: q.dossier, numero: q.numero, ref: q.id, fois: 1 });
    }
  }
  const fois = {};
  for (const t of out) fois[t.regle] = (fois[t.regle] || 0) + 1;
  return out.map((t) => ({ ...t, fois: Math.max(t.fois || 1, fois[t.regle]) })).sort((a, b) => b.fois - a.fois || (b.annee || 0) - (a.annee || 0));
}
export function tombeItem(t) {
  return h("li", { class: "tombe" },
    h("p", { class: "tombe-r" }, h("b", null, t.regle), t.fois > 1 ? h("span", { class: "badge hot" }, `Tombé ${t.fois} fois`) : null),
    h("p", { class: "muted" }, `${t.question} `, h("span", { class: "tombe-ref" }, `DCG ${t.annee} · dossier ${t.dossier} · question ${t.numero}`)));
}
function openTombe(refs, m) {
  const idx = C.annales[m];
  const qs = (refs || []).map((r) => (idx && idx.questions || []).find((q) => q.id === r)).filter(Boolean);
  openSheet("Tombé à l'examen", qs.length ? h("ul", { class: "tombe-list" }, qs.map((q) => tombeItem({ regle: (q.regles || []).join(" ; "), question: q.question, annee: q.annee, dossier: q.dossier, numero: q.numero, fois: 1 })))
    : h("p", { class: "muted" }, "Questions : " + (refs || []).join(", ")));
}

/* ---------- « Déjà tombé » : chaque notion en entier, puis les années ---------- */
function tombeNotions(data, m, unitId) {
  const f = data && data.fiche;
  if (!f) return null;
  const idx = C.annales[m], qs = (idx && idx.questions) || [];
  const keep = (b) => !unitId || unitId === data.id || !b.sous || b.sous === unitId;
  const secs = Array.isArray(f.sections) ? f.sections : [{ titre: "", blocs: f.blocs || [] }];
  const list = [];
  for (const s of secs) for (const b of s.blocs || []) if (Array.isArray(b.tombe) && b.tombe.length && keep(b)) list.push({ b, sec: s.titre, q: b.tombe.map((r) => qs.find((x) => x.id === r)).filter(Boolean) });
  if (!list.length) return null;
  list.sort((a, b) => b.b.tombe.length - a.b.tombe.length);
  const yr = (q) => (q.annee === 0 || q.annee === "zero" ? "sujet zéro" : String(q.annee));
  return h("div", { class: "fiche tombe-notions" },
    h("p", { class: "muted small" }, `${list.length} notions de ce chapitre sont déjà tombées aux sujets officiels. Les plus fréquentes d'abord.`),
    list.map(({ b, sec, q }) => {
      const years = [...new Set(q.map(yr))];
      return h("section", { class: "tn" },
        h("p", { class: "tn-h" }, h("span", { class: "badge hot" }, icon("target", 13), b.tombe.length > 1 ? `Tombé ${b.tombe.length} fois` : "Tombé 1 fois"), years.length ? h("span", { class: "tn-y" }, years.join(" · ")) : null, sec ? h("span", { class: "muted small" }, sec) : null),
        bloc({ ...b, tombe: null }, m),
        q.length ? h("details", { class: "tn-q" }, h("summary", null, "Les questions posées"), h("ul", null, q.map((x) => h("li", null, x.question, " ", h("span", { class: "tombe-ref" }, `${yr(x)} · dossier ${x.dossier} · question ${x.numero}`))))) : null);
    }));
}

/* ---------- Fiche : blocs typés ---------- */
function table(t) {
  return h("div", { class: "tbl-wrap" }, h("table", { class: "tbl" },
    t.colonnes ? h("thead", null, h("tr", null, t.colonnes.map((c) => h("th", { scope: "col" }, c)))) : null,
    h("tbody", null, (t.lignes || []).map((l) => h("tr", null, l.map((c, i) => (i === 0 ? h("th", { scope: "row" }, c) : h("td", null, c))))))));
}
export function bloc(b, m, chId) {
  // Une pastille « Tombé » ouvre la question dans le Dossier annales quand elle y est, sinon la liste « Déjà tombé ».
  const dossier = ((chId && contentOf(chId)) || {}).dossier_annales || [];
  const openRef = (refs, mm) => { const r = refs[0]; if (dossier.some((q) => q.ref === r)) { V.rev.ctab = "annales"; render(); setTimeout(() => { const el = document.getElementById("dq-" + String(r).replace(/[^\w-]/g, "_")); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); }, 60); } else openTombe(refs, mm); };
  const head = h("div", { class: "bl-head" }, h("span", { class: "bl-type" }, TYPE_LABEL[b.type] || "Note"), b.titre ? h("b", { class: "bl-t" }, b.titre) : null, F12.badges(b, openRef, m));
  const body = [];
  if (b.texte) body.push(h("p", null, b.texte));
  if (b.formule) body.push(h("div", { class: "formula" }, b.formule));
  if (b.termes) body.push(h("p", { class: "bl-terms" }, b.termes));
  if (b.exemple) body.push(h("p", { class: "bl-ex" }, h("b", null, "Exemple du cours : "), b.exemple));
  if (b.interpretation) body.push(h("p", { class: "bl-int" }, h("b", null, "Interprétation : "), b.interpretation));
  if (b.article) body.push(h("p", { class: "bl-art" }, b.article));
  if (Array.isArray(b.etapes)) body.push(h("ol", { class: "flow" }, b.etapes.map((e) => h("li", null, e))));
  if (Array.isArray(b.items)) body.push(h("ul", { class: "bl-list" }, b.items.map((e) => h("li", null, e))));
  if (b.colonnes || b.lignes) body.push(table(b));
  body.push(...F12.extraBody(b, m, chId));
  const el = h("div", { class: "bloc t-" + (b.type || "note") + (b.hors_programme ? " off27" : "") }, head, body, b.source && b.type !== "a_toi" ? h("p", { class: "bl-src" }, "Cours, " + b.source) : null);
  // Hors programme 2027 : grisé et replié par défaut.
  return b.hors_programme ? h("details", { class: "off27-wrap" }, h("summary", null, "Hors programme 2027 · ", b.titre || TYPE_LABEL[b.type] || ""), el) : el;
}
export function fiche(data, m, unitId) {
  const f = data.fiche;
  if (!f) return null;
  const flt = V.rev.ffilter || "tout";
  const pass = (b) => flt === "tout" || ["a_toi", "mot_juste", "phrase", "pourquoi"].includes(b.type) || (flt === "tombe" ? (b.tombe || []).length > 0 : flt === "jamais" ? !(b.tombe || []).length : flt === "nouveau" ? !!b.nouveau : true);
  const keep = (b) => (!unitId || unitId === data.id || !b.sous || b.sous === unitId) && pass(b);
  const sections = Array.isArray(f.sections) ? f.sections : [{ titre: "", blocs: f.blocs || [] }];
  const chId = unitId || data.id;
  // Fiche-parcours (F1) : une étape = une notion + son « À toi ». L'étape suivante est grisée tant que l'exercice n'est pas réussi (on montre, on ne bloque pas).
  let stepN = 0, prevOk = true;
  const secs = sections.map((s) => {
    const bl = (s.blocs || []).filter(keep);
    if (!bl.length) return null;
    const et = F12.isEtape(s), locked = et && !prevOk;
    if (et) { stepN++; prevOk = F12.stepDone(s, chId); }
    return { titre: s.titre, el: h("section", { class: "fiche-sec" + (et ? " etape" : "") + (locked ? " step-locked" : "") },
      s.titre ? h("h4", null, et ? h("span", { class: "step-n" }, "Étape " + stepN) : null, s.titre) : null,
      locked ? h("p", { class: "muted small" }, "Exercice de l'étape précédente à faire.") : null,
      bl.map((b) => bloc(b, m, chId))) };
  }).filter(Boolean);
  const all = sections.flatMap((s) => s.blocs || []);
  const pc = F12.parcours(sections, chId);
  const filterBar = all.some((b) => (b.tombe || []).length || b.nouveau || b.jamais) ? h("div", { class: "chips fiche-flt", role: "group", "aria-label": "Filtrer la fiche" },
    [["tout", "Tout"], ["tombe", "Déjà tombé"], ["jamais", "Jamais tombé"], ["nouveau", "Nouveau 2027"]].map(([k, t]) => h("button", { type: "button", class: "chip" + (flt === k ? " on" : ""), "aria-pressed": String(flt === k), on: { click: () => { V.rev.ffilter = k; render(); } } }, t))) : null;
  const prog = pc.total ? h("div", { class: "parcours" }, h("span", null, `Parcours : ${pc.ok}/${pc.total} ${pc.total > 1 ? "étapes validées" : "étape validée"}`), h("div", { class: "bar" }, h("i", { style: `width:${Math.round((pc.ok / pc.total) * 100)}%` }))) : null;
  if (Array.isArray(f.chiffres) && f.chiffres.length) secs.push({ titre: "Les chiffres du chapitre", el: h("section", { class: "fiche-sec" }, h("h4", null, "Les chiffres du chapitre"), table({ colonnes: ["", "Valeur", "Source"], lignes: f.chiffres.map((c) => [c.libelle, c.valeur, c.source || ""]) })) });
  const titled = secs.filter((x) => x.titre);
  const toc = titled.length >= 3 ? h("nav", { class: "fiche-toc", "aria-label": "Sommaire de la fiche" }, h("p", { class: "lab" }, "Sommaire"),
    h("ul", null, titled.map((x) => h("li", null, h("button", { type: "button", class: "link-btn", on: { click: () => jumpTo(x.el) } }, x.titre))))) : null;
  return h("div", { class: "fiche" }, F12.casEntree(data), prog, filterBar, toc, secs.map((x) => x.el));
}
function ecritures(data) {
  if (!Array.isArray(data.ecritures) || !data.ecritures.length) return null;
  return h("div", { class: "fiche" }, data.ecritures.map((e) => h("div", { class: "bloc t-regle" },
    h("div", { class: "bl-head" }, h("span", { class: "bl-type" }, "Écriture type"), h("b", { class: "bl-t" }, e.titre || "")),
    h("ul", { class: "ecr" }, (e.lignes || []).map((l) => h("li", { class: l.sens === "C" ? "cr" : "db" }, h("span", { class: "ecr-s" }, l.sens === "C" ? "Crédit" : "Débit"), h("b", null, l.compte), " ", l.intitule || "", l.montant ? h("span", { class: "muted" }, " · " + l.montant) : null))),
    e.justification ? h("p", { class: "bl-int" }, e.justification) : null)));
}

export async function exportPdf(path, name) {
  try { const r = await saveFile(name, path); if (r) toast("PDF enregistré."); }
  catch (e) { toast(e && e.message ? e.message : "Téléchargement impossible.", { error: true }); }
}

/** Les sujets en PDF d'un chapitre (ou d'un sous-chapitre) : sujet du chapitre, applications, gros sujets. */
export function docItems(data, ch, id) {
  const p = (data && data.pdf) || {}, all = (data && data.sujets) || [], out = [];
  if (p.sujet || p.corrige) { const own = all.find((s) => !s.pdf); out.push({ key: "chap", titre: own ? own.titre : "Sujet du chapitre", sujet: p.sujet || null, corrige: p.corrige || null, duree: own ? own.duree : null }); }
  for (const s of all) {
    if (!s.pdf || !(s.pdf.sujet || s.pdf.corrige)) continue;
    if (ch.parent && !(String(s.id).startsWith(id + "-") || s.sous === id || (s.chapitres || []).includes(id))) continue;
    if (out.some((o) => o.sujet && o.sujet === s.pdf.sujet)) continue;
    out.push({ key: s.id, titre: s.titre, sujet: s.pdf.sujet || null, corrige: s.pdf.corrige || null, duree: s.duree || null });
  }
  return out;
}
// La fiche complète en PDF d'abord, puis déjà tombé, sujet (et son corrigé), carnet d'erreurs du chapitre, cartes, suivi.
const CTABS = [["fiche", "Fiche", "book"], ["tombe", "Déjà tombé", "target"], ["annales", "Dossier annales", "list"], ["cours", "Mode cours", "note"], ["sujet", "Sujet", "flag"], ["erreurs", "Carnet d'erreurs", "note"], ["cartes", "Cartes", "cards"], ["suivi", "Suivi", "list"], ["jury", "Jury", "eye"]];

/* ---------- La page ---------- */
const fold = (key, title, ic, open, body, extra) => h("details", { class: "panel fold-panel", ...foldAttrs(key, open) }, h("summary", null, icon(ic, 18), h("span", null, title), extra || null), h("div", { class: "fold-body" }, body));

export function chapterPage(id) {
  const ch = S.chapterById(id);
  if (!ch) { V.rev.chapter = null; return null; }
  const st = S.chapState(id), today = todayISO();
  if (ch.contenu && !triedChapter(ch.parent || id)) loadSubject(ch.m).then(render);
  loadAnnales(ch.m).then((x) => { if (x && !V.__ann) { V.__ann = 1; render(); } });
  const data = contentOf(id);
  const age = st.s >= 2 && st.d ? daysBetween(st.d, today) : null;
  const stats = K.chapterCardStats(id);
  const send = "Envoie le cours de ce chapitre dans ton Projet Claude avec « Ajoute ça à Verdict » : fiche, cartes, « Déjà tombé », points clés et sujet inventé arrivent ici.";
  const noFiche = (C.index.matieres.find((x) => x.id === ch.m) || {}).fiches === false;
  const cards = K.cardsOf(ch.m).filter((c) => c.ch === id || c.chapter === id || (ch.sous || []).some((s) => s.id === c.ch));
  const bonusLocked = cards.some((c) => c.niveau === "bonus") && !K.bonusOpen(id);
  const tombe = data ? tombeEntries(ch.m, id) : [];
  const errs = Object.entries(K.errors()).filter(([, e]) => e && !e.x && (e.ch === id || (ch.sous || []).some((s) => s.id === e.ch) || (ch.parent && e.ch === ch.parent))).map(([eid, e]) => ({ id: eid, ...e }));
  const sessions = data && Array.isArray(data.seances) ? data.seances.filter((s) => !ch.parent || !s.sous || s.sous === id) : [];
  const done = S.sessionsDone(id);
  const pts = data && Array.isArray(data.points_cles) ? data.points_cles.filter((p) => !ch.parent || !p.sous || p.sous === id) : [];
  const pdf = data && data.pdf ? data.pdf : null;
  const loading = ch.contenu && !data && !triedChapter(ch.parent || id);
  const sujets = data && Array.isArray(data.sujets) ? data.sujets : [];
  const F = {
    fiche: fold(id + ":fiche", noFiche ? "Écritures types" : "Fiche", "book", true,
      data ? (noFiche ? ecritures(data) || h("p", { class: "empty" }, "Pas encore d'écritures types.") : fiche(data, ch.m, id) || h("p", { class: "empty" }, "Pas de fiche pour ce chapitre.")) : h("p", { class: "empty" }, noFiche ? "Pas de fiche en comptabilité approfondie : seulement les écritures types, les cartes et les points clés. " + send : send)),
    cartes: fold(id + ":cartes", "Cartes", "cards", true, [
      h("p", { class: "muted small" }, `${stats.total} cartes · ${stats.seen} déjà vues · ${stats.due} à revoir aujourd'hui${stats.bonus ? ` · ${stats.bonus} bonus ${bonusLocked ? "(débloquées quand le noyau est maîtrisé)" : "débloquées"}` : ""}.`),
      cards.length ? h("ul", { class: "card-list" }, cards.map((c) => {
        const cs = K.cardState(c.m, c.id);
        return h("li", null, h("details", { class: "cardrow", ...foldAttrs("card:" + c.m + ":" + c.id) },
          h("summary", null, h("span", { class: "cr-r" }, c.recto), h("span", { class: "cr-b" }, c.niveau === "bonus" ? h("span", { class: "badge soft" }, "Bonus") : null, c.tombe ? h("span", { class: "badge hot" }, "Tombé") : null, cs && cs.s ? h("span", { class: "badge" }, cs.i >= K.matureDays() ? "Mûre" : `${cs.i} j`) : h("span", { class: "badge soft" }, "Nouvelle"))),
          h("div", { class: "cr-v" }, h("p", null, c.verso), h("p", { class: "bl-src" }, c.perso ? "Ma carte" : "Source : " + (c.source || "cours") + (c.edited ? " · modifiée par toi" : "")),
            h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => openCardEditor(c) } }, icon("pencil", 15), "Modifier"),
              h("button", { type: "button", class: "btn sm ghost", on: { click: () => addErrorSheet({ m: c.m, ch: c.ch || id, txt: c.recto, bon: c.verso, src: "Carte" }) } }, icon("note", 15), "Au carnet")))));
      })) : h("p", { class: "empty" }, "15 à 30 cartes par chapitre, avec leur source dans le cours. " + (ch.contenu ? "" : send)),
      h("div", { class: "btns" },
        h("button", { type: "button", class: "btn sm", on: { click: () => openCardEditor(null, { m: ch.m, ch: id }) } }, icon("plus", 15), "Créer une carte"),
        bonusLocked ? confirmBtn("Débloquer le bonus maintenant", "Confirmer", () => { S.setPref("bonus", { [ch.parent || id]: 1 }); toast("Cartes bonus débloquées."); }, "btn sm ghost") : null),
    ], h("span", { class: "fold-n" }, String(stats.total))),
    tombe: fold(id + ":tombe", "Déjà tombé à l'examen", "target", false, [
      tombe.length ? h("ul", { class: "tombe-list" }, tombe.map(tombeItem))
        : h("p", { class: "empty" }, data ? (data.deja_tombe_statut || "Rien n'est jamais tombé sur ce chapitre aux sujets officiels du DCG (depuis 2020).") : "Les questions des sujets officiels du DCG (depuis 2020) sur ce chapitre."),
      pdf && pdf.tombe ? h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => exportPdf(pdf.tombe, `Verdict - ${subjShort(ch.m)} ch ${ch.num} - deja tombe.pdf`) } }, "« Déjà tombé » en PDF")) : null,
    ], tombe.length ? h("span", { class: "fold-n" }, String(tombe.length)) : null),
    pts: fold(id + ":pts", "Points clés de l'auto-test", "list", false, pts.length ? h("ul", { class: "bl-list" }, pts.map((p) => h("li", null, p.texte))) : h("p", { class: "empty" }, "Ils s'afficheront ici et pendant l'auto-test du dimanche.")),
    seances: fold(id + ":seances", "Séances du soir", "clock", false, sessions.length ? [
      h("p", { class: "muted small" }, "Le découpage du cours pour les séances du soir. Coche une séance quand elle est faite : la suivante est proposée dans le planning."),
      h("div", { class: "checklist" }, sessions.map((s, i) => h("label", { class: "chk-row" }, h("input", { type: "checkbox", checked: !!done[i], on: { change: (e) => S.setSessionDone(id, i, e.target.checked) } }), h("span", null, h("b", null, `${i + 1}. ${s.titre}`), s.parties ? h("span", { class: "muted" }, " · " + s.parties) : null))))] : h("p", { class: "empty" }, "Le découpage arrive avec le contenu du chapitre."),
      sessions.length ? h("span", { class: "fold-n" }, `${sessions.filter((x, i) => done[i]).length}/${sessions.length}`) : null),
    errs: fold(id + ":errs", "Mes erreurs sur ce chapitre", "note", false, [
      errs.length ? h("ul", { class: "err-list" }, errs.map(errorRow)) : h("p", { class: "empty" }, "Aucune erreur notée sur ce chapitre."),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => addErrorSheet({ m: ch.m, ch: id }) } }, icon("plus", 15), "Noter une erreur")),
    ], errs.length ? h("span", { class: "fold-n" }, String(errs.length)) : null),
    verif: data && Array.isArray(data.signalements) && data.signalements.length ? fold(id + ":verif", "À vérifier dans le cours", "alert", false, [
      h("p", { class: "muted small" }, "Points signalés en préparant la fiche : rien n'a été corrigé dans le contenu."),
      h("ul", { class: "bl-list" }, data.signalements.map((s) => h("li", null, s.texte, s.raison ? h("span", { class: "muted" }, " " + s.raison) : null)))]) : null,
  };
  // Un onglet à la fois : la fiche, le sujet et son corrigé, le « Déjà tombé » en aperçu PDF ; les cartes et le suivi à côté.
  const items = data ? docItems(data, ch, id) : [];
  const nm = (k) => `Verdict - ${subjShort(ch.m)} ch ${ch.num} - ${k}.pdf`;
  if (V.rev.ctab === "corrige") { V.rev.ctab = "sujet"; V.rev.cdoc = "corrige"; }
  const tab = CTABS.some(([k]) => k === V.rev.ctab) ? V.rev.ctab : "fiche";
  const tabs = h("div", { class: "subtabs ch-tabs", role: "tablist", "aria-label": "Contenu du chapitre" }, CTABS.map(([k, t, ic]) => {
    const n = k === "cartes" ? stats.total : k === "erreurs" ? errs.length : k === "tombe" ? tombe.length : 0;
    return h("button", { type: "button", role: "tab", "aria-selected": tab === k ? "true" : "false", on: { click: () => { V.rev.ctab = k; render(); } } }, icon(ic, 16), k === "fiche" && noFiche && !(pdf && pdf.fiche) ? "Écritures" : k === "erreurs" ? [h("span", { class: "st-l" }, t), h("span", { class: "st-s" }, "Carnet")] : t, n ? h("span", { class: "st-n" }, String(n)) : null);
  }));
  const pick = items.find((x) => x.key === V.rev.csuj) || items[0] || null;
  const chooser = (kind) => items.filter((x) => x[kind]).length > 1 ? h("div", { class: "chips doc-pick", role: "group", "aria-label": "Choisir le sujet" }, items.filter((x) => x[kind]).map((x) => h("button", { type: "button", class: "chip" + (pick && pick.key === x.key ? " on" : ""), "aria-pressed": pick && pick.key === x.key ? "true" : "false", on: { click: () => { V.rev.csuj = x.key; render(); } } }, x.titre.replace(/^Sujet inventé · |^Application · /, ""), x.duree ? h("small", null, " · " + (x.duree >= 60 ? Math.round(x.duree / 60 * 10) / 10 + " h" : x.duree + " min")) : null))) : null;
  const none = (t) => h("p", { class: "empty" }, t);
  let body;
  if (!data) body = loading ? none("Chargement du contenu…") : none(send);
  else if (tab === "fiche") {
    // La fiche-parcours (v12) est interactive : elle passe avant le PDF ; on peut basculer.
    const v12 = data.fiche && (data.cas_entree || (Array.isArray(data.fiche.sections) && data.fiche.sections.some((s) => F12.isEtape(s) || (s.blocs || []).some((b) => b.mots || b.type === "interpreter"))));
    const usePdf = pdf && pdf.fiche && (!v12 || V.rev.fview === "pdf");
    const sw = pdf && pdf.fiche && v12 ? h("div", { class: "chips doc-kind" }, [["appli", "Parcours"], ["pdf", "PDF"]].map(([k, t]) => h("button", { type: "button", class: "chip" + ((usePdf ? "pdf" : "appli") === k ? " on" : ""), on: { click: () => { V.rev.fview = k; render(); } } }, t))) : null;
    body = [sw, usePdf ? pdfPreview(pdf.fiche, nm("fiche")) : F.fiche];
  }
  else if (tab === "annales") body = F12.dossierAnnales(data, ch.m, id);
  else if (tab === "cours") body = F12.modeCours(data, ch);
  else if (tab === "sujet") {
    // Le sujet, puis son corrigé (à lire après l'avoir fait) : un choix en haut, un seul PDF à l'écran.
    const kind = V.rev.cdoc === "corrige" ? "corrige" : "sujet";
    const cur = pick && pick[kind] ? pick : items.find((x) => x[kind]);
    const sw = h("div", { class: "chips doc-kind", role: "group", "aria-label": "Sujet ou corrigé" }, [["sujet", "Sujet"], ["corrige", "Corrigé"]].map(([k, t]) =>
      h("button", { type: "button", class: "chip" + (kind === k ? " on" : ""), "aria-pressed": String(kind === k), on: { click: () => { V.rev.cdoc = k; render(); } } }, icon(k === "sujet" ? "flag" : "check", 14), t)));
    body = cur ? [sw, chooser(kind), h("div", { class: "doc-head" }, h("b", null, cur.titre), cur.duree ? h("span", { class: "muted small" }, ` · ${cur.duree} min`) : null,
      kind === "sujet" ? h("button", { type: "button", class: "btn sm primary", on: { click: () => go("reviser", { tab: "sujets", m: ch.m }) } }, icon("timer", 15), "Le faire en chrono") : h("span", { class: "muted small" }, " · à lire après avoir fait le sujet")),
      pdfPreview(cur[kind], nm(kind))]
      : [sw, none(kind === "sujet" ? "Pas encore de sujet en PDF pour ce chapitre." : "Pas encore de corrigé en PDF pour ce chapitre.")];
  } else if (tab === "tombe") { const tn = tombeNotions(data, ch.m, id); body = tn ? [tn, pdf && pdf.tombe ? h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => exportPdf(pdf.tombe, nm("deja tombe")) } }, "« Déjà tombé » en PDF")) : null] : pdf && pdf.tombe ? pdfPreview(pdf.tombe, nm("deja tombe")) : F.tombe; }
  else if (tab === "erreurs") body = h("section", { class: "panel" },
    h("div", { class: "panel-head" }, h("h3", null, icon("note", 18), "Carnet d'erreurs · ce chapitre"), h("button", { type: "button", class: "btn sm primary", on: { click: () => addErrorSheet({ m: ch.m, ch: id }) } }, icon("plus", 15), "Noter une erreur")),
    errs.length ? h("ul", { class: "err-list" }, errs.map(errorRow)) : h("p", { class: "empty" }, "Aucune erreur sur ce chapitre. Le carnet se remplit tout seul : une carte ratée deux fois, une question de sujet ratée."),
    h("div", { class: "btns" }, h("button", { type: "button", class: "link-btn", on: { click: () => go("reviser", { tab: "erreurs", m: ch.m }) } }, "Voir tout le carnet")));
  else if (tab === "cartes") body = F.cartes;
  else if (tab === "jury") body = juryTab(ch.m, id, ch.parent);
  else body = [h("p", { class: "mast-why" }, K.mastery(id).why), F.seances, F.pts, F.verif];
  const toc = null;
  return [
    h("button", { type: "button", class: "link-btn back", on: { click: () => { if (ch.parent) { V.rev.chapter = ch.parent; V.rev.m = ch.m; V.restoreY = 0; render(); } else goBack(ch.m); } } }, icon("left", 16), ch.parent ? "Chapitre " + (S.chapterById(ch.parent) || {}).num : backLabel("Chapitres de " + subjShort(ch.m).toLowerCase())),
    h("section", { class: "chapter-head m-" + ch.m },
      h("p", { class: "muted" }, dot(ch.m), `${subjName(ch.m)} · ${ch.num ? "chapitre " + ch.num : "chapitre"}`),
      h("h2", null, ch.titre),
      K.notSeen({ ...ch, m: ch.m }) ? h("p", { class: "unseen-note" }, "Pas encore vu en cours : tu peux le lire, mais il n'entre ni dans ton planning ni dans tes cartes avant que le cours l'aborde (réglage « Le cours en est à », dans la liste des chapitres).") : null,
      h("div", { class: "btns" }, statePill(id, st.s), masteryBadge(id)),
      h("p", { class: "muted small" }, st.ap ? `Appris le ${fmtDay(st.ap, { short: true })}` : "Pas encore appris", age != null ? ` · ${st.s === 3 ? "revu" : "vu"} il y a ${age} j · révision espacée après ${P.dueDaysOf(id)} j` : ""),
      h("div", { class: "btns" },
        // Un seul bouton : toutes les cartes du chapitre (celles à revoir d'abord).
        stats.total ? h("button", { type: "button", class: "btn primary", on: { click: () => openStudy({ chapter: id, all: true }) } }, icon("cards", 18), `Flashcards · ${plural(stats.total, "carte")}`) : null,
        ch.m === "fi" ? h("button", { type: "button", class: "btn", on: { click: () => F12.openGrille() } }, icon("chart", 18), "Grille d'analyse") : null,
        h("button", { type: "button", class: "btn", on: { click: () => F12.openLexique(ch.m) } }, icon("search", 18), "Lexique"))),
    toc,
    tabs,
    h("div", { class: "ch-tab-body", role: "tabpanel" }, body),
    Array.isArray(ch.sous) && ch.sous.length ? h("section", { class: "panel" }, h("h3", null, icon("list", 18), "Sous-chapitres"),
      h("ul", { class: "ch-list" }, ch.sous.map((s) => h("li", { class: "ch-row" },
        h("button", { type: "button", class: "ch-open", on: { click: () => go("reviser", { tab: "chapitres", chapter: s.id }) } }, h("span", { class: "ch-num" }, "Ch. " + s.num), h("span", { class: "ch-t" }, s.titre), h("span", { class: "ch-sub" }, masteryBadge(s.id))),
        statePill(s.id, S.chapState(s.id).s))))) : null,
    ch.perso ? h("div", { class: "btns" }, confirmBtn("Retirer ce chapitre", "Confirmer", () => { S.removePersoChapter(id); V.rev.chapter = null; render(); toast("Chapitre retiré."); })) : null,
  ];
}
