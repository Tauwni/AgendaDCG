// Verdict · morceaux d'interface du planning : ligne de séance, feuilles d'édition, imprévu, congés, contrôles.
import * as P from "../plan.js";
import * as S from "../state.js";
import * as Timer from "../timer.js";
import { C, SUBJECTS, subjName, subjShort } from "../content.js";
import { toast, openSheet, confirmBtn, seg, foldAttrs } from "../ui.js";
import { h, icon, fh, mm, hm, todayISO, nowMin, fmtDay, relDay, addDaysISO, uid, cap, plural, fmtDur, eachDay, daysBetween, clone, JOURS, fill, endStop } from "../util.js";
import { V, go, openActivity, setDayTypeOpener } from "./shared.js";
import { contentOf, loadSubject } from "../content.js";
import * as K from "../srs.js";
import * as X from "../calcul.js";
import { openStudy } from "./cards.js";

export const SUBJ_OPTS = () => [...SUBJECTS.map((m) => [m, subjName(m)]), ["mix", "Toutes matières"]];
export const dot = (m) => h("span", { class: "dot m-" + (SUBJECTS.includes(m) ? m : "mix"), "aria-hidden": "true" });
/** Le pourquoi d'une séance ; « au lieu de … » n'apparaît qu'une fois la séance cochée. */
export const whyOf = (s) => (s.why || "") + (s.v && s.whyRot ? s.whyRot : "");
export function isLate(s, today = todayISO(), now = nowMin()) {
  // Jamais en retard tant que le jour n'est pas réellement arrivé (avant le départ, l'accueil montre déjà lundi).
  if (s.date > todayISO()) return false;
  return s.core && !s.info && !s.opt && !s.removed && !s.away && !s.v && (s.date < today || (s.date === today && s.end <= now));
}
function field(label, input) { return h("label", { class: "field" }, h("span", null, label), input); }
/** « Ch. 7 », ou l'intitulé quand l'unité n'a pas de numéro. */
export const chLab = (u) => (u && u.num ? "Ch. " + u.num : (u && u.titre) || "Chapitre");
const WD_PL = ["lundis", "mardis", "mercredis", "jeudis", "vendredis", "samedis", "dimanches"];
/** Nom du modèle de journée modifié par « tous les jours de ce type » (le férié suit le modèle du congé). */
const typeScopeName = (info) => (info.type === "ferie" || info.type === "conge" ? "Congé et férié" : P.TYPES[info.type] || info.type);
function selectEl(opts, value, attrs = {}) {
  const sel = h("select", attrs, opts.map(([v, t]) => h("option", { value: v }, t)));
  sel.value = value;
  return sel;
}

/* ---------- Lancer le minuteur d'une ligne ---------- */
export function startSlot(s, min5) {
  const minutes = min5 ? 5 : s.timerMin || s.dur || 25;
  const go2 = () => Timer.start(s, minutes, { min5: min5 || !!s.ko, label: s.label + (min5 ? " (version minimum)" : "") });
  if (!min5 && (s.kind === "chrono" || s.kind === "annale")) Timer.checklistThen(s, minutes, go2);
  else go2();
}

/* ---------- L'action principale d'une ligne : l'activité elle-même quand l'appli la contient ---------- */
const timerAction = (s) => ({ label: "Lancer " + fmtDur(s.timerMin), short: "Lancer", ic: "play", timer: true, run: () => (s.kind === "autotest" ? autotestSheet(s) : startSlot(s, false)) });
export function primaryOf(s) {
  if (s.kind === "flashcards" && s.date === todayISO()) {
    const p = K.pile(), n = p.due.length + p.fresh.length;
    if (n) return { label: `Réviser ${plural(n, "carte")}`, short: "Réviser", ic: "cards", run: () => openStudy() };
    if (p.doneToday || (S.dayRec(s.date).fc || {}).r) return { label: "Pile finie : cocher", short: "Cocher", ic: "check", run: () => { S.setCheck(s.date, s, 1); toast("Ligne cochée.", { undo: () => S.setCheck(s.date, s, 0) }); } };
  }
  if (s.kind === "calcul" && s.date === todayISO()) {
    const pb = X.problem();
    if (pb && !pb.rec) return { label: "Faire le calcul", short: "Calcul", ic: "calc", run: () => go("reviser", { tab: "calcul" }) };
  }
  // Séance Mix : cartes de tous les chapitres déjà vus des deux matières, dans le désordre.
  if (s.kind === "mix" && s.subjects && s.subjects.length && !s.v) {
    const ids = s.subjects.flatMap((m) => K.seenUnits(m).map((u) => u.id));
    if (ids.length) return { label: "Lancer le Mix", short: "Mix", ic: "cards", run: () => mixSheet(s, ids) };
  }
  // Veille d'un contrôle (ou dernière séance juste avant) : révision express des cartes de ses chapitres.
  const ex = expressOf(s);
  if (ex) return ex;
  return timerAction(s);
}
/** Séance Mix (A6) : d'abord ce qui est à refaire (carnet d'erreurs, questions « À refaire »), puis des questions d'annales
 * des chapitres déjà vus, sans ordre (9 min par point), puis les cartes de tous ces chapitres. */
function mixSheet(s, ids) {
  const subs = s.subjects || [];
  Promise.all(subs.map(loadSubject)).then(() => openSheet(s.title || "Séance Mix", (close) => {
    const errs = Object.entries(K.errors()).map(([id, e]) => ({ id, ...e })).filter((e) => e && !e.x && !e.ok && subs.includes(e.m))
      .sort((a, b) => (b.imp || 0) - (a.imp || 0) || String(a.retry || a.date || "").localeCompare(String(b.retry || b.date || ""))).slice(0, 6);
    const st = S.pref("dossier", null) || {}, seen = new Set(), qs = [];
    for (const m of subs) for (const u of K.seenUnits(m)) {
      const chId = u.parent || u.id, d = contentOf(chId);
      for (const q of (d && d.dossier_annales) || []) {
        const key = q.ref || `${chId}:${q.annee}:${q.dossier}:${q.question}`;
        if (q.hors_programme || seen.has(key)) continue;
        seen.add(key); qs.push({ q, m, chId, key, st: st[key] || "afaire" });
      }
    }
    // Les « À refaire » d'abord, puis un tirage du jour parmi les questions pas encore faites.
    const seed = Number(s.date.replace(/-/g, "")) % 997, mix = (a) => a.map((x, i) => [x, (i * 7919 + seed) % 101]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
    const pick = [...qs.filter((x) => x.st === "refaire"), ...mix(qs.filter((x) => x.st === "afaire"))].slice(0, 3);
    const openQ = (x) => { close(); V.rev.ctab = "annales"; go("reviser", { tab: "chapitres", chapter: x.chId }); setTimeout(() => { const el = document.getElementById("dq-" + String(x.key).replace(/[^\w-]/g, "_")); if (el) el.scrollIntoView({ block: "start" }); }, 300); };
    const pts = pick.reduce((n, x) => n + (Number(x.q.pts) || 0), 0);
    const t = timerAction(s);
    return [
      h("p", { class: "muted small" }, `${subs.map(subjName).join(" et ")} : tous les chapitres déjà vus, sans suivre l'ordre du cours. Au barème de l'examen : 9 minutes par point.`),
      errs.length ? [h("p", { class: "lab" }, "À refaire en priorité (carnet d'erreurs)"), h("ul", { class: "hist-list" }, errs.map((e) => h("li", null, h("div", null, h("b", null, e.txt || "Erreur"), h("p", { class: "muted small" }, `${subjShort(e.m)}${e.bon ? " · " + e.bon.slice(0, 120) : ""}`)))))] : null,
      pick.length ? [h("p", { class: "lab" }, `Questions d'annales${pts ? ` · ${pts} points, ${pts * 9} min` : ""}`), h("ul", { class: "hist-list" }, pick.map((x) => h("li", null,
        h("div", null, h("b", null, `${subjShort(x.m)} · Annale ${x.q.annee} · D${x.q.dossier} Q${x.q.question}${x.q.pts ? " · " + x.q.pts + " pts" : ""}`), h("p", { class: "muted small" }, (x.st === "refaire" ? "À refaire · " : "") + (x.q.notion || ""))),
        h("button", { type: "button", class: "btn sm", on: { click: () => openQ(x) } }, "Ouvrir"))))] : h("p", { class: "muted small" }, "Les questions d'annales arrivent avec le Dossier annales de chaque chapitre ; en attendant, les cartes."),
      h("div", { class: "btns" },
        h("button", { type: "button", class: "btn primary", on: { click: () => { close(); openStudy({ chapters: ids, slot: s }); } } }, icon("cards", 16), "Lancer les cartes"),
        t ? h("button", { type: "button", class: "btn", on: { click: () => { close(); t.run(); } } }, icon("timer", 16), "Minuteur") : null),
    ];
  }));
}
/** Express : 15 min, au plus 25 cartes ratées, « déjà tombé » ou dues sur les chapitres du contrôle. */
export function expressFor(c, slot = null) {
  const b = P.controlInfo(c.id), ids = b && b.units.length ? b.units : (c.ch || []);
  return () => { if (!ids.length) { toast("Choisis d'abord les chapitres du contrôle."); controlSheet(c); return; } openStudy({ chapters: ids, express: true, slot }); };
}
function expressOf(s) {
  const pp = s.prep;
  if (!pp || pp.type === "devoir" || s.v || s.removed) return null;
  if (pp.role !== "veille" && !(pp.role === "final" && daysBetween(s.date, pp.date) <= 1)) return null;
  const b = P.controlInfo(pp.ctrl);
  if (!b) return null;
  return { label: "Express 15 min", short: "Express", ic: "bolt", run: expressFor(b.c, pp.role === "veille" ? s : null) };
}

/* ---------- Suggestion de chapitre ---------- */
/** « Le cours en est à » : les chapitres d'après ne sont pas encore proposés ; ce qui vient d'être vu passe devant. Enregistré tout de suite. */
export function courseSelect(m, label = "Le cours en est à") {
  const units = K.unitsOf(m), cur = K.courseLimit(m) || "";
  const opts = [["", "Tout le programme est vu"], ...units.map((u) => [u.id, `Ch. ${u.num} · ${u.titre}`])];
  const sel = h("select", { "aria-label": `${label} (${subjName(m)})`, on: { change: (e) => {
    const v = e.target.value, prevLog = (S.pref("avanceLog", {}) || {})[m] || null, prev = K.setCourseLimit(m, v);
    const u = units.find((x) => x.id === v);
    toast(v ? `${subjShort(m)} : le cours en est au ch. ${u ? u.num : ""}. Le planning et les cartes suivent.` : `${subjShort(m)} : tout le programme est vu.`,
      { undo: () => { S.setPref("avance", { [m]: prev }); S.setPref("avanceLog", { [m]: prevLog }); } });
  } } }, opts.map(([v, t]) => h("option", { value: v }, t)));
  sel.value = units.some((u) => u.id === cur) ? cur : "";
  return h("label", { class: "course-at" }, h("span", null, label), sel);
}
/** Les jours de cours : mettre à jour l'avancement des matières du jour. */
export function courseSheet(subjects) {
  openSheet("Le cours a avancé ?", h("div", null,
    h("p", { class: "muted small" }, "Indique le dernier chapitre vu aujourd'hui. Ce qui vient d'être vu passe en tête de tes cartes et de tes séances pendant 14 jours : prêt pour une interro surprise."),
    subjects.filter((m) => SUBJECTS.includes(m)).map((m) => courseSelect(m, subjName(m)))));
}
/** Chapitre visé par une séance : celui choisi pour un créneau libéré, sinon le suivant de la matière. */
export function slotChapter(s) {
  const u = typeof s.chapter === "string" && s.chapter ? S.chapterById(s.chapter) : null;
  return u || P.nextChapter(s.subject);
}
/** Créneau libéré (devoir fini, contrôle préparé) : on propose quoi en faire selon la situation. */
export function offerBox(s) {
  if (s.v || s.removed || !s.freedBy) return null;
  const set = (v, msg) => { const prev = ((S.dayRec(s.date).o || {})[s.id] || {}).lib || null; S.overrideSlot(s.date, s.id, { lib: null }); if (v) S.overrideSlot(s.date, s.id, { lib: v }); toast(msg, { undo: () => { S.overrideSlot(s.date, s.id, { lib: null }); if (prev) S.overrideSlot(s.date, s.id, { lib: prev }); } }); };
  if (s.chosen) return h("p", { class: "offer-set" }, h("button", { type: "button", class: "link-btn", on: { click: () => set(null, "Créneau remis en révision au choix.") } }, "Remettre en révision au choix"));
  const f = s.offer;
  if (!f) return null;
  return h("div", { class: "offer" },
    h("p", null, icon("bolt", 14), h("span", null, "Proposé : ", h("b", null, f.title), " — ", f.txt.replace(/\.?$/, "."))),
    h("div", { class: "offer-b" },
      h("button", { type: "button", class: "btn sm primary", on: { click: () => set(f, `Remplacé : ${f.title}.`) } }, "Remplacer"),
      h("button", { type: "button", class: "btn sm ghost", on: { click: () => set({ k: "keep" }, "Gardé en révision au choix.") } }, "Garder au choix")));
}
export function hintFor(s, o = {}) {
  // Jour de cours : mettre à jour l'avancement des matières du jour (même après avoir coché « À chaud »).
  if (s.kind === "chaud" && !s.removed && Array.isArray(s.subjects) && s.subjects.length && s.date <= todayISO()) return h("div", { class: "hint" },
    h("button", { type: "button", class: "chip-btn", on: { click: () => courseSheet(s.subjects) } }, icon("flag", 14), "Le cours a avancé ? Mettre à jour"));
  if (s.removed || s.v) return null;
  if (s.prep) {
    const pp = s.prep, b = P.controlInfo(pp.ctrl), c = b ? b.c : null;
    if (!c || pp.type === "devoir") return null;
    if (pp.role === "debrief") return h("div", { class: "hint" }, icon("flag", 16), h("span", null, "Ensuite :"), h("button", { type: "button", class: "chip-btn", on: { click: () => controlNoteSheet(c) } }, icon("note", 14), c.res && c.res.note != null ? `Note : ${K.fmtNote(c.res.note)}/${c.res.sur}` : "Saisir ma note"));
    const ids = pp.units && pp.units.length ? pp.units : pp.unit ? [pp.unit] : b.units, chs = ids.map((id) => S.chapterById(id)).filter(Boolean);
    if (!chs.length) return h("div", { class: "hint" }, icon("flag", 16), h("span", null, "Chapitres à préciser :"), h("button", { type: "button", class: "chip-btn", on: { click: () => controlSheet(c) } }, "Choisir les chapitres du contrôle"));
    return h("div", { class: "hint" }, icon("flag", 16), h("span", null, pp.unit ? "Chapitre ciblé :" : "Au programme :"),
      chs.map((x) => { const lv = K.mastery(x.id).level; return h("button", { type: "button", class: "chip-btn", title: lv ? "Maîtrise : " + K.LEVELS[lv].toLowerCase() : "Pas encore révisé", on: { click: () => go("reviser", { tab: "chapitres", chapter: x.id }) } }, chLab(x), lv ? h("small", { class: "lv lv-" + lv }, " · " + K.LEVELS[lv].toLowerCase()) : null); }),
      chs.length > 1 ? h("button", { type: "button", class: "chip-btn", on: { click: () => openStudy({ chapters: ids }) } }, icon("cards", 14), "Leurs cartes") : null);
  }
  if (s.kind === "espacee" && s.spaced) {
    const p = s.spaced;
    if (!p.chapter) return h("div", { class: "hint" }, "Marque tes chapitres « Appris » : la révision espacée te proposera quoi reprendre.");
    return h("div", { class: "hint" }, h("span", null, `À reprendre : ch. ${p.chapter.num} · ${p.chapter.titre}`), h("small", null, ` · appris il y a ${p.age} j${p.due ? "" : " (pas encore dû)"}`));
  }
  if (["seance", "rattrapage", "ciblee"].includes(s.kind) && SUBJECTS.includes(s.subject)) {
    const ch = slotChapter(s);
    if (!ch) return h("div", { class: "hint" }, `Tous les chapitres de ${subjName(s.subject).toLowerCase()} sont appris.`);
    let label = `Ch. ${ch.num} · ${ch.titre}`;
    const data = contentOf(ch.id);
    if (!data && ch.contenu) loadSubject(ch.m || s.subject);
    if (data && Array.isArray(data.seances)) {
      const list = data.seances.filter((x) => !ch.parent || !x.sous || x.sous === ch.id), done = S.sessionsDone(ch.id);
      const k = list.findIndex((_, i) => !done[i]);
      if (k > -1) label = `Ch. ${ch.num} · séance ${k + 1}/${list.length} : ${list[k].titre}`;
    }
    return h("div", { class: "hint" }, h("span", null, o.open ? "À faire :" : "Prochain :"), h("button", { type: "button", class: "chip-btn", title: o.open ? "Ouvrir le chapitre" : "Noter comme sous-partie du jour", on: { click: () => (o.open ? go("reviser", { tab: "chapitres", chapter: ch.id }) : S.setNote(s.date, s.id, label)) } }, label));
  }
  return null;
}

/* ---------- Une ligne du planning ---------- */
export function slotRow(s, o = {}) {
  const today = todayISO(), now = nowMin();
  if (s.info || s.kind === "repos") {
    const edit = !o.editable ? null : s.ctrlEvent ? () => { const b = P.controlInfo(s.ctrlRef); if (b) controlSheet(b.c); } : () => editSlotSheet(s);
    return h("li", { class: "row info" + (s.kind === "repos" ? " repos" : "") + (s.ctrlEvent ? " ctrl-ev" : "") + (s.removed ? " gone" : "") },
      h("span", { class: "time" }, fh(s.start) + (s.end > s.start ? "–" + fh(s.end) : "")),
      h("span", { class: "info-t" }, s.ctrlEvent ? icon("flag", 15) : null, h("b", null, s.title), s.desc ? " · " + s.desc : "", s.removed ? h("small", null, " · retiré ce jour") : null),
      edit ? h("button", { type: "button", class: "icon-btn sm", "aria-label": "Modifier " + s.title, on: { click: edit } }, icon("pencil", 18)) : null);
  }
  const late = isLate(s, today, now), running = Timer.isRunning(s.key);
  const act = P.activityOf(s);
  const badges = [];
  if (s.v === 2) badges.push(h("span", { class: "badge" }, "Version minimum"));
  if (s.opt) badges.push(h("span", { class: "badge soft" }, "Facultatif"));
  if (s.ko && !s.v) badges.push(h("span", { class: "badge warn" }, "K.O. · 5 min"));
  if (s.locked) badges.push(h("span", { class: "badge soft", title: "Verrouillé : l'appli ne le déplace jamais" }, icon("lock", 13), "Verrouillé"));
  if (s.shifted && !s.v) badges.push(h("span", { class: "badge soft" }, "Décalé"));
  if (s.away) badges.push(h("span", { class: "badge soft" }, `Replacé ${relDay(s.moved.to)} à ${fh(s.moved.at)}`));
  if (s.removed) badges.push(h("span", { class: "badge soft" }, s.removedWhy === "imprevu" ? "Libéré (imprévu)" : s.removedWhy === "deplace" ? "Déplacé" : "Supprimé ce jour"));
  if (late) badges.push(h("span", { class: "badge late" }, "En retard"));
  const acts = [];
  const pa = !s.v && !s.removed && !s.away ? primaryOf(s) : null;
  if (pa && !running && !o.compact) {
    acts.push(h("button", { type: "button", class: "btn sm primary", on: { click: pa.run } }, icon(pa.ic, 15), pa.label));
    if (!pa.timer && pa.ic !== "check") acts.push(h("button", { type: "button", class: "btn sm", on: { click: () => startSlot(s, false) } }, icon("timer", 15), "Minuteur " + fmtDur(s.timerMin)));
    if (s.min5 && !s.ko) acts.push(h("button", { type: "button", class: "btn sm", on: { click: () => startSlot(s, true) } }, "Version minimum"));
  }
  if (running) acts.push(h("span", { class: "badge run" }, icon("timer", 14), "Minuteur en cours"));
  if (act && !o.compact && (!pa || pa.timer)) acts.push(h("button", { type: "button", class: "btn sm", on: { click: () => openActivity(act, () => autotestSheet(s)) } }, icon("open", 15), act.view === "chapitre" ? "Ouvrir le chapitre" : "Ouvrir"));
  if (o.editable) acts.push(h("button", { type: "button", class: "btn sm ghost", on: { click: () => editSlotSheet(s) } }, icon("pencil", 15), "Modifier"));
  const id = "c-" + s.key.replace(/[^a-z0-9]/gi, "-");
  return h("li", { class: `row task k-${s.kind} m-${SUBJECTS.includes(s.subject) ? s.subject : "mix"}${s.v ? " done" : ""}${late ? " late" : ""}${s.removed || s.away ? " gone" : ""}${o.compact ? " compact" : ""}` },
    h("input", { class: "chk", type: "checkbox", id, checked: s.v > 0, "aria-label": "Fait : " + s.label, "data-fk": "chk-" + s.key, on: { change: (e) => { S.setCheck(s.date, s, e.target.checked ? (s.ko ? 2 : 1) : 0); if (e.target.checked && Timer.isRunning(s.key)) Timer.stop(); if (e.target.checked) afterCheck(s); } } }),
    h("div", { class: "row-body" },
      h("div", { class: "meta" }, h("span", { class: "time" }, fh(s.start) + "–" + fh(s.end)), s.label.startsWith(P.KIND_LABEL[s.kind] || "§") ? null : h("span", { class: "tag" }, P.KIND_LABEL[s.kind] || "Séance"), badges),
      h("label", { class: "title", for: id }, dot(s.subject), s.label),
      s.why && !s.removed ? h("p", { class: "why" }, icon("sync", 14), whyOf(s)) : null,
      !o.compact && s.desc ? h("p", { class: "desc" }, s.desc) : null,
      !o.compact ? hintFor(s) : null,
      !o.compact ? offerBox(s) : null,
      !o.compact && s.notePh && !s.removed ? h("input", { class: "note", type: "text", value: s.noteText, placeholder: s.notePh, maxlength: "200", "aria-label": s.notePh, "data-fk": "note-" + s.key, on: { change: (e) => S.setNote(s.date, s.id, e.target.value.trim()) } }) : null,
      acts.length ? h("div", { class: "acts" }, acts) : null),
    o.compact && pa && !running ? h("button", { type: "button", class: "icon-btn sm go", "aria-label": `${pa.label} : ${s.label}`, title: pa.label, on: { click: pa.run } }, icon(pa.ic, 17)) : null);
}

/* ---------- Modifier un créneau : ce jour, ou la semaine type à partir de ce jour ---------- */
export function editSlotSheet(s) {
  const custom = s.src === "ajout" || s.src === "deplace";
  const rep = !!(s.fromMove && s.src === "report");
  const recur = s.src === "recurrent", tplSlot = s.src === "modele", auto = s.src === "ctrl" || s.src === "auto";
  const isInfo = s.info || s.kind === "repos";
  const info = P.dayInfo(s.date), wd = info.wd, future = s.date >= todayISO();
  const weekend = info.type === "samedi" || info.type === "dimanche";
  const scopes = tplSlot && future ? (weekend ? [["jour", "Ce jour"], ["type", "Tous les " + WD_PL[wd]]] : [["jour", "Ce jour"], ["wd", "Tous les " + WD_PL[wd]], ["type", `Tous les jours « ${typeScopeName(info)} »`]])
    : recur && future ? [["jour", "Ce jour"], ["suite", "Ce jour et les suivants"]] : null;
  openSheet(s.label || s.title || "Créneau", (close) => {
    let scope = "jour";
    const t = h("input", { type: "time", value: mm(s.start), step: "300" });
    const d = h("input", { type: "number", min: "5", max: "300", step: "5", value: String(s.dur || 25), inputmode: "numeric" });
    const f0 = s.end > s.start ? mm(s.end) : "";
    const fin = h("input", { type: "time", value: f0, step: "300" });
    const opts = SUBJ_OPTS();
    const tpl = tplSlot ? P.buildSlots(s.date, info).find((x) => x.id === s.id) : null;
    const rotable = tpl && tpl.spec === "rot";
    if (rotable) opts.unshift(["rot", "Rotation automatique"]);
    const m = selectEl(opts, s.userSubject ? s.subject : rotable ? "rot" : (s.subject || "mix"));
    const m0 = m.value;
    const ti = h("input", { type: "text", value: s.title, maxlength: "60" });
    const lk = h("input", { type: "checkbox", checked: !!s.locked });
    const scopeBox = h("div", { class: "scope" }), actBox = h("div");
    const scopeName = () => (scope === "wd" || (scope === "type" && weekend) ? "tous les " + WD_PL[wd] : scope === "type" ? `tous les jours « ${typeScopeName(info)} »` : scope === "suite" ? "ce jour et les suivants" : "ce jour");
    const since = " à partir du " + fmtDay(s.date, { short: true, weekday: false });
    const read = () => {
      const debut = t.value || mm(s.start);
      const dur = isInfo ? (fin.value && hm(fin.value) > hm(debut) ? hm(fin.value) - hm(debut) : 0) : Math.max(5, Math.min(300, Number(d.value) || s.dur || 25));
      const titre = ti.value.trim() && ti.value.trim() !== s.title ? ti.value.trim() : null;
      const mat = isInfo || auto || !m.value || m.value === m0 ? undefined : m.value === "rot" ? null : m.value;
      return { debut, dur, titre, mat };
    };
    const prevO = { ...((S.dayRec(s.date).o || {})[s.id] || {}) };
    const restoreDay = () => S.overrideSlot(s.date, s.id, { debut: prevO.debut || null, duree: prevO.duree != null ? prevO.duree : null, titre: prevO.titre || null, matiere: prevO.matiere || null, lk: prevO.lk || null });
    const save = () => {
      const { debut, dur, titre, mat } = read();
      if (scope === "jour") {
        if (custom) S.addCustomSlot(s.date, s.id, { debut, duree: dur, ...(titre ? { titre } : {}), ...(mat ? { matiere: mat } : {}), lk: lk.checked ? 1 : 0 });
        else if (rep) S.putMove(s.fromMove.id, { at: debut, dur: Math.min(dur, 45), added: Math.min(dur, 45) });
        else S.overrideSlot(s.date, s.id, { debut, duree: dur, ...(titre ? { titre } : {}), lk: lk.checked ? 1 : 0, matiere: mat === undefined ? (s.userSubject && !isInfo ? s.subject : null) : mat });
        close(); toast("Créneau modifié pour " + fmtDay(s.date, { short: true }) + ".");
        return;
      }
      if (scope === "suite") {
        const r = S.recurring()[s.id];
        if (!r) { close(); return; }
        const nv = { ...r, debut, duree: dur || Number(r.duree) || 0, ...(titre ? { titre } : {}), ...(mat ? { matiere: mat } : {}), lk: lk.checked ? 1 : 0 };
        if (r.du >= s.date) { S.putRecurring(s.id, nv); close(); toast("Modifié pour ce jour et les suivants.", { undo: () => S.putRecurring(s.id, { ...r, au: r.au || null }) }); return; }
        const nid = "r" + uid();
        S.putRecurring(s.id, { au: addDaysISO(s.date, -1) });
        S.putRecurring(nid, { ...nv, du: s.date, au: r.au || null });
        close(); toast("Modifié pour ce jour et les suivants.", { undo: () => { S.putRecurring(nid, { x: 1 }); S.putRecurring(s.id, { au: r.au || null }); } });
        return;
      }
      const ch = {};
      if (debut !== mm(s.start)) { ch.debut = debut; ch.apres = null; }
      if (isInfo) { if ((fin.value || "") !== f0) ch.fin = fin.value || null; }
      else if (dur !== s.dur) ch.duree = dur;
      if (titre) ch.titre = titre;
      if (mat !== undefined) ch.matiere = mat || "rot";
      if (!isInfo && lk.checked !== !!s.locked) ch.lk = lk.checked ? 1 : 0;
      if (!Object.keys(ch).length) { close(); toast("Rien n'a changé."); return; }
      const prevV = clone(S.tplVersions());
      P.editTemplateSlot(info.type, s.date, s.id, ch, scope === "wd" ? wd : null);
      S.overrideSlot(s.date, s.id, { debut: null, duree: null, titre: null, matiere: null, lk: null });
      close(); toast(endStop(`Modifié pour ${scopeName()}${since}`), { undo: () => { S.restoreTemplates(prevV); restoreDay(); } });
    };
    const remove = () => {
      if (scope === "wd" || scope === "type") {
        const prevV = clone(S.tplVersions());
        P.editTemplateSlot(info.type, s.date, s.id, null, scope === "wd" ? wd : null);
        close(); toast(endStop(`Retiré de ${scopeName()}${since}`), { undo: () => S.restoreTemplates(prevV) });
        return;
      }
      if (scope === "suite") {
        const r = S.recurring()[s.id];
        if (!r) { close(); return; }
        if (r.du >= s.date) S.putRecurring(s.id, { x: 1 }); else S.putRecurring(s.id, { au: addDaysISO(s.date, -1) });
        close(); toast("Arrêté à partir de ce jour.", { undo: () => S.putRecurring(s.id, { x: 0, au: r.au || null }) });
        return;
      }
      if (s.src === "ctrl") { S.setPref("ignoreCtrl", { [s.key]: 1 }); close(); toast("Retiré.", { undo: () => S.setPref("ignoreCtrl", { [s.key]: 0 }) }); return; }
      if (rep) S.putMove(s.fromMove.id, { status: "annule" });
      else if (custom) S.addCustomSlot(s.date, s.id, { x: 1 });
      else S.overrideSlot(s.date, s.id, { x: 1, why: "supprime" });
      close();
      toast("Créneau retiré de " + fmtDay(s.date, { short: true }) + ".", { undo: () => { if (rep) S.putMove(s.fromMove.id, { status: "manuel" }); else if (custom) S.addCustomSlot(s.date, s.id, { x: 0 }); else S.overrideSlot(s.date, s.id, { x: 0, why: null }); } });
    };
    const md = h("input", { type: "date", value: addDaysISO(s.date, 1), min: todayISO() });
    const mt = h("input", { type: "time", value: mm(s.start), step: "300" });
    const move = () => {
      if (!md.value) return;
      if (rep) { S.putMove(s.fromMove.id, { to: md.value, at: mt.value || mm(s.start), mode: "add", status: "manuel" }); close(); toast("Rattrapage déplacé " + relDay(md.value) + "."); return; }
      const id = "mv" + uid();
      S.addCustomSlot(md.value, id, { debut: mt.value || mm(s.start), duree: s.dur, titre: s.title, matiere: s.subject, type: s.kind, noyau: s.core, lourd: s.heavy, desc: s.desc, note: s.notePh, from: s.date });
      if (custom) S.addCustomSlot(s.date, s.id, { x: 1 }); else S.overrideSlot(s.date, s.id, { x: 1, why: "deplace" });
      close();
      toast("Déplacé " + relDay(md.value) + " à " + fh(mt.value) + ".", { undo: () => { S.addCustomSlot(md.value, id, { x: 1 }); if (custom) S.addCustomSlot(s.date, s.id, { x: 0 }); else S.overrideSlot(s.date, s.id, { x: 0, why: null }); } });
    };
    const removeLabel = () => (scope === "wd" || (scope === "type" && weekend) ? "Retirer tous les " + WD_PL[wd] : scope === "type" ? "Retirer de la semaine type" : scope === "suite" ? "Arrêter à partir de ce jour" : rep ? "Annuler ce report" : "Retirer ce jour-là");
    const drawScope = () => fill(scopeBox, ...(scopes ? [h("p", { class: "lab" }, "Modifier"), seg(scopes, scope, (v) => { scope = v; drawScope(); drawAct(); }, "Portée de la modification"),
      scope !== "jour" ? h("p", { class: "muted small" }, scope === "suite" ? "Les jours d'avant ne changent pas." : "Les jours passés et les pointages déjà faits ne changent pas ; un jour réglé à la main garde son réglage.") : null] : []));
    const drawAct = () => fill(actBox, 
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: save } }, scope === "jour" ? "Enregistrer pour ce jour" : "Enregistrer pour " + scopeName())),
      s.removed && scope === "jour" ? h("div", { class: "btns" }, h("button", { type: "button", class: "btn", on: { click: () => { if (custom) S.addCustomSlot(s.date, s.id, { x: 0 }); else S.overrideSlot(s.date, s.id, { x: 0, why: null }); close(); } } }, icon("undo", 16), "Rétablir ce créneau")) : null,
      scope === "jour" && !isInfo && !auto ? h("details", { class: "fold", ...foldAttrs("move:" + s.date + ":" + s.id) }, h("summary", null, "Déplacer à un autre jour"),
        h("div", { class: "grid2" }, field("Jour", md), field("Heure", mt)),
        h("div", { class: "btns" }, h("button", { type: "button", class: "btn", on: { click: move } }, icon("move", 16), "Déplacer"))) : null,
      h("div", { class: "btns split" },
        confirmBtn(removeLabel(), "Confirmer", remove),
        tplSlot && scope === "jour" ? h("button", { type: "button", class: "btn sm ghost", on: { click: () => { close(); go("plus", { section: "semaine" }); } } }, "Toute la semaine type…") : null));
    drawScope(); drawAct();
    const prepNote = s.prep && s.src === "modele" ? h("div", { class: "prep-note" },
      h("p", { class: "muted small" }, icon("flag", 14), " ", endStop(whyOf(s))),
      h("button", { type: "button", class: "btn sm ghost", on: { click: () => { S.setPref("ignoreCtrl", { [s.key]: 1 }); close(); toast("Ce créneau garde sa matière habituelle.", { undo: () => S.setPref("ignoreCtrl", { [s.key]: 0 }) }); } } }, "Garder la matière habituelle")) : null;
    // Les gestes les plus courants, en un toucher.
    const nudge = (k) => { t.value = mm(Math.max(0, Math.min(23 * 60 + 55, hm(t.value || mm(s.start)) + k))); save(); };
    const quick = !isInfo && !auto && !rep && future && !s.v ? h("div", { class: "quick-row", role: "group", "aria-label": "Gestes rapides" },
      h("button", { type: "button", class: "btn sm", on: { click: () => nudge(-30) } }, "− 30 min"),
      h("button", { type: "button", class: "btn sm", on: { click: () => nudge(30) } }, "+ 30 min"),
      h("button", { type: "button", class: "btn sm", on: { click: () => { md.value = addDaysISO(s.date, 1); mt.value = mm(s.start); move(); } } }, icon("move", 15), "Demain"),
      confirmBtn("Retirer ce jour", "Confirmer", () => { scope = "jour"; remove(); }, "btn sm ghost")) : null;
    return [
      rep ? h("p", { class: "muted" }, endStop(whyOf(s))) : null,
      prepNote,
      quick,
      isInfo ? h("div", { class: "grid2" }, field("Début", t), field("Fin", fin)) : h("div", { class: "grid2" }, field("Heure", t), field("Durée (min)", d)),
      rep || isInfo || auto ? null : field("Matière", m),
      scopeBox,
      actBox,
      rep ? null : h("details", { class: "fold" }, h("summary", null, "Plus d'options"),
        field("Intitulé", ti),
        isInfo || auto ? null : h("label", { class: "chk-row" }, lk, h("span", null, "Verrouiller : l'appli ne le déplace jamais"))),
    ];
  });
}

/* ---------- Type d'un jour ---------- */
export function dayTypeSheet(d) {
  const info = P.dayInfo(d);
  openSheet(cap(fmtDay(d)), (close) => {
    let type = info.rec.t || null, mats = P.WITH_SUBJECTS.has(info.type) ? info.matieres.slice() : [];
    const box = h("div");
    const draw = () => {
      const eff = type || (P.dayInfo(d).fromCalendar ? P.dayInfo(d).type : info.natural);
      fill(box, 
        h("p", { class: "muted" }, info.fromCalendar && !info.rec.t ? `Calendrier de l'UFA : ${P.typeLabel(info).toLowerCase()}${info.note ? " (" + info.note + ")" : ""}.` : info.rec.t ? "Type choisi par toi." : "Type par défaut."),
        h("div", { class: "type-grid" },
          h("button", { type: "button", class: "type-btn" + (!type ? " on" : ""), on: { click: () => { type = null; draw(); } } }, "Par défaut"),
          P.SETTABLE.map((k) => h("button", { type: "button", class: "type-btn t-" + k + (type === k ? " on" : ""), on: { click: () => { type = k; if (k === "cours" && !mats.length) mats = P.courseDefaults(info.wd); draw(); } } }, P.TYPES[k]))),
        P.WITH_SUBJECTS.has(eff) ? h("div", null, h("p", { class: "lab" }, eff === "revision" ? "Matière(s) à réviser toute la journée" : "Matières du jour"), h("div", { class: "chips" }, SUBJECTS.map((m) => h("button", { type: "button", class: "chip m-" + m + (mats.includes(m) ? " on" : ""), "aria-pressed": String(mats.includes(m)), on: { click: () => { mats = mats.includes(m) ? mats.filter((x) => x !== m) : [...mats, m]; if (!type) type = eff === "revision" ? "revision" : "cours"; draw(); } } }, dot(m), subjShort(m))))) : null,
        h("p", { class: "muted small" }, {
          entreprise: "Flashcards le midi, calcul du jour, séance de 45 min à 19h.",
          cours: "À chaud à 18h30, devoirs à 19h, flashcards à 20h.",
          revision: "Six séances de 45 min (9h–11h35, 14h–16h35) sur la matière choisie : un contrôle proche est préparé, sinon l'appli prend tes points faibles.",
          conge: "2 rattrapages de 45 min, flashcards et calcul du jour.",
          ferie: "2 rattrapages de 45 min, flashcards et calcul du jour.",
          repos: "Rien n'est prévu.",
          charge: "Flashcards le midi, séance de 15 min au maximum le soir ; le reste passe au week-end.",
          intensif: "Semaine Finance : 9h30-12h30 deux dossiers de finance, 14h-15h30 la matière de droit choisie.",
          blanc: "Un sujet complet de 3 h le matin, en conditions réelles.",
          examen: "L'épreuve de 9h30 à 12h30 ; le soir, 1 h sur la matière choisie (sinon repos).",
        }[eff] || "Le modèle du week-end."));
    };
    draw();
    const lk = h("input", { type: "checkbox", checked: info.locked });
    return [box,
      h("label", { class: "chk-row" }, lk, h("span", null, "Verrouiller ce jour : l'appli n'y place ni n'en retire rien")),
      h("div", { class: "btns" },
        h("button", { type: "button", class: "btn primary", on: { click: () => {
          const prev = { t: info.rec.t || null, m: info.rec.m || null, lk: info.locked ? 1 : 0 };
          S.patchDay(d, { t: type, m: P.WITH_SUBJECTS.has(type) ? mats : null, lk: lk.checked ? 1 : 0 });
          close(); toast(cap(fmtDay(d, { short: true })) + " : " + (type ? P.TYPES[type].toLowerCase() : "type par défaut") + ".", { undo: () => S.patchDay(d, prev) });
        } } }, "Enregistrer"),
        h("button", { type: "button", class: "btn", on: { click: () => { close(); addSlotSheet(d); } } }, icon("plus", 16), "Ajouter un créneau"),
        h("button", { type: "button", class: "btn", on: { click: () => { close(); controlSheet(null, d); } } }, icon("flag", 16), "Contrôle ou DST ce jour")),
    ];
  });
}

/* ---------- Ajouter un créneau ou une plage de repos : ce jour, chaque semaine, ou dans la semaine type ---------- */
export function addSlotSheet(d) {
  const info = P.dayInfo(d), wd = info.wd, future = d >= todayISO(), weekend = info.type === "samedi" || info.type === "dimanche";
  openSheet("Ajouter · " + fmtDay(d, { short: true }), (close) => {
    let rep = "non";
    const t = h("input", { type: "time", value: "18:00", step: "300" });
    const dur = h("input", { type: "number", min: "5", max: "600", step: "5", value: "45", inputmode: "numeric" });
    const m = selectEl(SUBJ_OPTS(), "fi");
    const mBox = field("Matière", m);
    const ti = h("input", { type: "text", placeholder: "Intitulé (facultatif)", maxlength: "60" });
    const kinds = [["seance", "Séance"], ["rattrapage", "Rattrapage"], ["exercices", "Exercices"], ["flashcards", "Flashcards"], ["devoirs", "Devoirs"], ["repos", "Repos ou activité (sport, rendez-vous…)"]];
    const k = selectEl(kinds, "seance", { on: { change: () => { mBox.hidden = k.value === "repos"; } } });
    const since = fmtDay(d, { short: true, weekday: false });
    const repOpts = future ? [["non", "Ce jour seulement"], ["wd", "Chaque " + JOURS[wd]], ...(weekend ? [] : [["type", `Tous les jours « ${typeScopeName(info)} »`]])] : null;
    const repBox = h("div", { class: "scope" });
    const drawRep = () => fill(repBox, ...(repOpts ? [h("p", { class: "lab" }, "Répéter"), seg(repOpts, rep, (v) => { rep = v; drawRep(); }, "Répéter"),
      rep !== "non" ? h("p", { class: "muted small" }, rep === "wd" ? `Chaque ${JOURS[wd]} à partir du ${since}, quel que soit le type du jour (sauf les jours de repos).` : endStop(`Ajouté à la semaine type des jours « ${typeScopeName(info)} » à partir du ${since}`)) : null] : []));
    drawRep();
    return [
      field("Type", k),
      h("div", { class: "grid2" }, field("Heure", t), field("Durée (min)", dur)),
      mBox, field("Intitulé", ti),
      repBox,
      h("p", { class: "muted small" }, "Une plage de repos ou une activité est verrouillée : aucune séance n'y sera placée automatiquement."),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => {
        const kv = k.value, repos = kv === "repos", debut = t.value || "18:00", duree = Math.max(5, Math.min(600, Number(dur.value) || 45));
        const titre = ti.value.trim() || (repos ? "Repos" : P.KIND_LABEL[kv]);
        const c = { type: kv, debut, duree, matiere: repos ? "" : m.value, titre, noyau: !repos && kv !== "flashcards", lourd: ["seance", "rattrapage", "exercices", "devoirs"].includes(kv), lk: repos ? 1 : 0, info: repos };
        if (rep === "wd") {
          const rid = "r" + uid();
          S.putRecurring(rid, { ...c, jours: [wd], du: d, au: null });
          close(); toast(endStop(`Ajouté chaque ${JOURS[wd]} à partir du ${since}`), { undo: () => S.putRecurring(rid, { x: 1 }) });
        } else if (rep === "type") {
          const prevV = clone(S.tplVersions());
          const slot = repos ? { id: "u" + uid(), info: true, debut, fin: mm(Math.min(hm(debut) + duree, 23 * 60 + 55)), titre, lk: 1 }
            : { id: "u" + uid(), type: kv, debut, duree, matiere: c.matiere, titre, noyau: c.noyau, lourd: c.lourd, min5: c.noyau && c.lourd };
          P.addTemplateSlot(info.type, d, slot);
          close(); toast(endStop(`Ajouté à tous les jours « ${typeScopeName(info)} » à partir du ${since}`), { undo: () => S.restoreTemplates(prevV) });
        } else {
          const id = "u" + uid();
          S.addCustomSlot(d, id, c);
          close(); toast("Ajouté " + relDay(d) + ".", { undo: () => S.addCustomSlot(d, id, { x: 1 }) });
        }
      } } }, "Ajouter")),
    ];
  });
}

/* ---------- « Je suis en congé » : une période d'un coup ---------- */
export function rangeSheet(initial) {
  openSheet("Je suis en congé", (close) => {
    const today = todayISO();
    const du = h("input", { type: "date", value: initial || today });
    const au = h("input", { type: "date", value: addDaysISO(initial || today, 4) });
    const types = [["conge", "Congé"], ["repos", "Repos"], ["charge", "Période chargée"], ["entreprise", "Entreprise"], ["cours", "Cours"], ["", "Annuler : revenir au calendrier"]];
    const ty = selectEl(types, "conge");
    const lk = h("input", { type: "checkbox" });
    return [
      h("p", { class: "muted" }, "Tous les jours de la période changent d'un coup. Les pointages déjà faits ne bougent pas."),
      h("div", { class: "grid2" }, field("Du", du), field("Au", au)),
      field("Ces jours deviennent", ty),
      h("label", { class: "chk-row" }, lk, h("span", null, "Verrouiller ces jours")),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => {
        if (!du.value || !au.value || au.value < du.value) { toast("Choisis une date de fin après la date de début."); return; }
        if (daysBetween(du.value, au.value) > 120) { toast("120 jours au maximum d'un coup."); return; }
        const prev = {};
        for (const d of eachDay(du.value, au.value)) { const r = S.dayRec(d); prev[d] = { t: r.t || null, m: r.m || null, lk: r.lk || 0 }; }
        for (const d of eachDay(du.value, au.value)) S.patchDay(d, { t: ty.value || null, m: null, lk: lk.checked ? 1 : ty.value ? prev[d].lk : 0 });
        close();
        const n = daysBetween(du.value, au.value) + 1;
        toast(`${plural(n, "jour")} : ${ty.value ? P.TYPES[ty.value].toLowerCase() : "calendrier rétabli"}.`, { undo: () => { for (const d in prev) S.patchDay(d, prev[d]); } });
      } } }, "Appliquer")),
    ];
  });
}

/* ---------- Imprévu : ce soir, aujourd'hui, demain, un autre jour, quelques heures, ou « je rentre plus tard » ---------- */
export function imprevuSheet(initial) {
  openSheet("Imprévu", (close) => {
    const box = h("div"), today = todayISO();
    const back = () => h("div", { class: "btns" }, h("button", { type: "button", class: "btn", on: { click: step1 } }, "Retour"));
    const head = (pv) => h("p", { class: "lab" }, pv.scope === "soir" ? "Ce soir" : pv.scope === "jour" ? "Aujourd'hui" : pv.scope === "semaine" ? "Cette semaine"
      : cap(P.whenTxt(pv.date)) + (pv.from && pv.to ? ` de ${fh(pv.from)} à ${fh(pv.to)}` : pv.from ? ` à partir de ${fh(pv.from)}` : pv.to ? ` jusqu'à ${fh(pv.to)}` : ""));
    function step1() {
      const od = h("input", { type: "date", value: addDaysISO(today, 1), min: today });
      const of = h("input", { type: "time", step: "300" }), ot = h("input", { type: "time", step: "300" });
      const rd = h("input", { type: "date", value: today, min: today });
      const rt = h("input", { type: "time", value: "21:00", step: "300" });
      fill(box, 
        h("p", { class: "muted" }, "Qu'est-ce qui saute ? L'appli libère les créneaux et propose où replacer les séances importantes. Les flashcards ne sont jamais reportées : les cartes dues restent dans la pile."),
        h("div", { class: "type-grid" }, [["soir", "Ce soir"], ["jour", "Aujourd'hui"], ["demain", "Demain"], ["semaine", "Cette semaine"]].map(([k, t]) =>
          h("button", { type: "button", class: "type-btn", on: { click: () => step2(k === "demain" ? P.imprevuPreview("date", { date: addDaysISO(today, 1) }) : P.imprevuPreview(k)) } }, t))),
        h("details", { class: "fold", ...foldAttrs("imp:autre", initial === "date") }, h("summary", null, "Un autre jour, ou quelques heures"),
          field("Jour", od),
          h("div", { class: "grid2" }, field("De (facultatif)", of), field("À (facultatif)", ot)),
          h("p", { class: "muted small" }, "Sans heures, toute la journée saute."),
          h("div", { class: "btns" }, h("button", { type: "button", class: "btn", on: { click: () => { if (!od.value) { toast("Choisis le jour."); return; } step2(P.imprevuPreview("date", { date: od.value, from: of.value || null, to: ot.value || null })); } } }, "Voir ce qui saute"))),
        h("details", { class: "fold", ...foldAttrs("imp:tard", initial === "tard") }, h("summary", null, "Je rentre plus tard"),
          h("div", { class: "grid2" }, field("Jour", rd), field("Disponible à", rt)),
          h("p", { class: "muted small" }, "La soirée glisse à partir de cette heure. Ce qui ne tient plus avant 23 h est libéré, et les séances importantes sont replacées."),
          h("div", { class: "btns" }, h("button", { type: "button", class: "btn", on: { click: () => { if (!rd.value || !rt.value) { toast("Choisis le jour et l'heure."); return; } stepShift(P.shiftPreview(rd.value, rt.value)); } } }, icon("clock", 16), "Décaler ma soirée"))));
    }
    function propRows(pv) {
      return pv.proposals.map((p) => {
        const md = h("input", { type: "date", value: p.target ? p.target.to : addDaysISO(todayISO(), 1), min: todayISO() });
        const mt = h("input", { type: "time", value: p.target ? p.target.at : "17:30", step: "300" });
        const manual = h("div", { class: "grid2", hidden: true }, field("Jour", md), field("Heure", mt));
        const sync = () => { if (p.decision === "manuel") p.target = P.manualTarget(p.slot, md.value, mt.value); };
        md.addEventListener("change", sync); mt.addEventListener("change", sync);
        const segBox = h("div");
        const drawSeg = () => fill(segBox, seg([["accepte", "Accepter"], ["manuel", "Autre jour"], ["abandon", "Abandonner"]], p.decision, (v) => { p.decision = v; manual.hidden = v !== "manuel"; if (v === "manuel") sync(); drawSeg(); }, "Décision"));
        drawSeg();
        if (!p.target) p.decision = "abandon";
        return h("div", { class: "prop" },
          h("div", { class: "prop-t" }, dot(p.slot.subject), h("b", null, p.slot.label), h("small", { class: "prop-m" }, `${cap(relDay(p.slot.date))} ${fh(p.slot.start)} · ${fmtDur(p.slot.dur)}`)),
          h("p", { class: "muted small" }, p.target ? `Proposé : ${relDay(p.target.to)} à ${fh(p.target.at)}${p.target.mode === "slot" ? " (créneau de rattrapage)" : ""}.`
            : p.slot.prep ? `Aucune place libre avant ${P.ctrlArt(p.slot.prep)} (au plus 45 min ajoutées par jour) : les autres séances de préparation restent prévues.` : "Aucune place libre dans les 15 jours (au plus 45 min ajoutées par jour)."),
          segBox, manual);
      });
    }
    const othersLine = (pv) => { const o = pv.freed.filter((s) => !pv.proposals.some((p) => p.slot === s)); return o.length ? h("p", { class: "muted small" }, "Libérés sans report : " + o.map((s) => s.label).join(", ") + ".") : null; };
    function step2(pv) {
      if (!pv.freed.length) { fill(box, head(pv), h("p", { class: "empty" }, "Rien à libérer sur cette période : tout est fait, verrouillé ou déjà passé."), back()); return; }
      const rows = propRows(pv);
      fill(box, head(pv),
        rows.length ? h("div", { class: "props" }, rows) : null,
        othersLine(pv),
        h("div", { class: "btns" },
          h("button", { type: "button", class: "btn primary", on: { click: () => {
            const impId = P.imprevuApply(pv);
            close(); toast("Créneaux libérés" + (pv.proposals.some((p) => p.decision !== "abandon" && p.target) ? ", séances replacées." : "."), { undo: () => P.imprevuUndo(today, impId) });
          } } }, "Valider"),
          h("button", { type: "button", class: "btn", on: { click: step1 } }, "Retour")));
    }
    function stepShift(pv) {
      const hd = h("p", { class: "lab" }, `${cap(P.whenTxt(pv.date))} : disponible à ${fh(pv.at)}`);
      if (!pv.moved.length && !pv.freed.length) { fill(box, hd, h("p", { class: "empty" }, "Rien à décaler : la soirée commence déjà après cette heure, ou tout est fait."), back()); return; }
      const rows = propRows(pv);
      fill(box, hd,
        pv.moved.length ? h("ul", { class: "shift-list" }, pv.moved.map(({ s, start }) => h("li", null, dot(s.subject), h("span", { class: "sh-t" }, s.label), h("span", { class: "sh-h" }, fh(s.start), " → ", h("b", null, fh(start)))))) : null,
        rows.length ? h("p", { class: "lab" }, "Ne tient plus avant 23 h") : null,
        rows.length ? h("div", { class: "props" }, rows) : null,
        othersLine(pv),
        h("div", { class: "btns" },
          h("button", { type: "button", class: "btn primary", on: { click: () => { const impId = P.shiftApply(pv); close(); toast("Soirée décalée.", { undo: () => P.imprevuUndo(today, impId) }); } } }, "Valider"),
          h("button", { type: "button", class: "btn", on: { click: step1 } }, "Retour")));
    }
    step1();
    return box;
  });
}

/* ---------- Contrôle, DST ou examen blanc de l'UFA ---------- */
function readNote(noteEl, surEl) {
  const n = Number(String(noteEl.value).replace(",", ".")), s = Number(String(surEl.value).replace(",", ".")) || 20;
  if (noteEl.value === "" || !(n >= 0) || !(s > 0) || n > s) { toast(`Indique une note entre 0 et ${K.fmtNote(s)}.`); return null; }
  return { note: n, sur: s };
}
const noteInputs = (c) => [
  h("input", { type: "number", min: "0", step: "0.25", inputmode: "decimal", value: c.res && c.res.note != null ? String(c.res.note) : "", placeholder: "Note", "aria-label": "Note obtenue", class: "note-in" }),
  h("input", { type: "number", min: "1", step: "1", inputmode: "numeric", value: c.res && c.res.sur ? String(c.res.sur) : "20", "aria-label": "Noté sur", class: "note-in" }),
];
/** La note d'un contrôle : gardée avec lui et ajoutée à l'historique (ramenée sur 20), donc à la maîtrise de ses chapitres. */
export function saveControlNote(c, note, sur) {
  if (c.res && c.res.hid) K.removeAttempt(c.res.hid);
  const n20 = Math.round((note / sur) * 200) / 10;
  const hid = K.saveAttempt({ sid: "ctrl-" + c.id, m: c.m, ch: [...(c.ch || [])], titre: P.ctrlLabel(c) + (c.titre ? " · " + c.titre : ""), invente: false, papier: true, date: c.date, duree: Number(c.duree) || P.CTRL_DUR[P.ctrlType(c)], note: n20, sur: 20, cond: "chrono" });
  S.putControl(c.id, { res: { note, sur, n20, hid, at: Date.now() } });
  return { hid, n20 };
}
export function undoControlNote(c, prev, hid) {
  K.removeAttempt(hid);
  if (prev && prev.hid) K.restoreAttempt(prev.hid);
  S.putControl(c.id, { res: prev || null });
}
export function controlNoteSheet(c) {
  openSheet("Note · " + P.ctrlLabel(c), (close) => {
    const [note, sur] = noteInputs(c);
    return [
      h("p", { class: "muted small" }, "Elle compte dans la maîtrise des chapitres au programme et dans tes progrès (ramenée sur 20)."),
      h("div", { class: "grade-row" }, note, h("span", { class: "grade-sep" }, "sur"), sur),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => {
        const r = readNote(note, sur);
        if (!r) return;
        const prev = c.res ? { ...c.res } : null, out = saveControlNote(c, r.note, r.sur);
        close(); toast(`Note enregistrée : ${K.fmtNote(out.n20)}/20.`, { undo: () => undoControlNote(c, prev, out.hid) });
      } } }, "Enregistrer")),
    ];
  });
}
export function controlSheet(existing, date) {
  const c = existing || { id: "k" + uid(), date: date || addDaysISO(todayISO(), 7), m: "fi", type: "controle", titre: "", ch: [] };
  let type = P.ctrlType(c);
  openSheet(existing ? "Modifier " + P.ctrlArt(c) : "Contrôle, DST ou examen blanc", (close) => {
    const d = h("input", { type: "date", value: c.date });
    let m = c.m, chosen = new Set(c.ch || []);
    const ti = h("input", { type: "text", value: c.titre || "", placeholder: "Intitulé (facultatif)", maxlength: "80" });
    const heure = h("input", { type: "time", value: c.heure || "", step: "300" });
    const dur = h("input", { type: "number", min: "15", max: "480", step: "15", inputmode: "numeric", value: c.duree ? String(c.duree) : "", placeholder: String(P.CTRL_DUR[type]) });
    const typeBox = h("div"), expl = h("div");
    const drawType = () => {
      fill(typeBox, seg(Object.entries(P.CTRL_TYPES), type, (v) => { type = v; dur.placeholder = String(P.CTRL_DUR[v]); drawType(); }, "Type d'épreuve"));
      const pr = P.prepOf({ ...c, type });
      fill(expl, h("p", { class: "muted small" }, type === "devoir"
        ? `Le devoir est découpé en ${pr.n} séances sur les ${pr.days} jours d'avant, sur tes créneaux « devoirs ». Pas de veille ni de note.`
        : `Préparation : ${pr.n} séances sur les ${pr.days} jours d'avant, prises sur la rotation, en commençant par le chapitre le plus fragile. La veille, 15 min facultatives pour relire ; le jour J, un débrief de 15 min, puis ta note. Ses cartes passent en priorité dans la pile.`));
    };
    drawType();
    const chBox = h("div", { class: "checklist" });
    const drawCh = () => fill(chBox, ...(S.allChapters(m).length ? S.allChapters(m).map((x) => h("label", { class: "chk-row" }, h("input", { type: "checkbox", checked: chosen.has(x.id), on: { change: (e) => { if (e.target.checked) chosen.add(x.id); else chosen.delete(x.id); } } }), h("span", null, `Ch. ${x.num} · ${x.titre}`))) : [h("p", { class: "muted small" }, "Aucun chapitre dans cette matière pour l'instant.")]));
    const ms = selectEl(SUBJECTS.map((x) => [x, subjName(x)]), m, { on: { change: (e) => { m = e.target.value; chosen = new Set(); drawCh(); } } });
    drawCh();
    const past = !!existing && c.date <= todayISO();
    const [note, sur] = noteInputs(c);
    return [
      typeBox,
      h("div", { class: "grid2" }, field("Date", d), field("Matière", ms)),
      h("div", { class: "grid2" }, field("Heure (facultatif)", heure), field("Durée (min)", dur)),
      field("Intitulé", ti),
      h("p", { class: "lab" }, "Chapitres au programme"), chBox,
      expl,
      past ? h("div", null, h("p", { class: "lab" }, "Ta note"), h("div", { class: "grade-row" }, note, h("span", { class: "grade-sep" }, "sur"), sur)) : null,
      h("div", { class: "btns split" },
        h("button", { type: "button", class: "btn primary", on: { click: () => {
          if (!d.value) { toast("Choisis la date."); return; }
          let r = null;
          if (past && note.value !== "") { r = readNote(note, sur); if (!r) return; }
          const rec = { date: d.value, m, type, titre: ti.value.trim(), ch: [...chosen], heure: heure.value || null, duree: Number(dur.value) || null, at: Date.now(), cr: c.cr || c.at || Date.now(), x: 0 };
          S.putControl(c.id, rec);
          if (r && (!c.res || c.res.note !== r.note || c.res.sur !== r.sur)) saveControlNote({ ...c, ...rec, id: c.id }, r.note, r.sur);
          close();
          const b = P.controlInfo(c.id), n = b ? b.keys.length : 0, nm = P.CTRL_TYPES[type];
          toast(d.value < todayISO() ? `${nm} enregistré.` : `${nm} enregistré pour ${fmtDay(d.value, { short: true })} : ${n ? `${plural(n, "séance")} de préparation ${n > 1 ? "prévues" : "prévue"}` : "aucun créneau libre avant, ajoute une séance à la main"}.`);
        } } }, "Enregistrer"),
        existing && c.date >= todayISO() ? ((P.controlInfo(c.id) || {}).fini
          ? h("button", { type: "button", class: "btn", on: { click: () => { P.finishControl(c.id, false); close(); toast("Séances remises en place."); } } }, icon("undo", 15), P.ctrlType(c) === "devoir" ? "Pas encore fini" : "Pas encore prêt")
          : h("button", { type: "button", class: "btn", title: "Les séances qui restent redeviennent des séances de révision", on: { click: () => { const prev = P.finishControl(c.id, true); close(); toast(P.ctrlType(c) === "devoir" ? "Devoir fini : les séances qui restaient redeviennent des séances de révision." : "Préparation finie : les séances qui restaient redeviennent des séances de révision.", { undo: () => P.setFini(c.id, prev) }); } } }, icon("check", 15), P.ctrlType(c) === "devoir" ? "C'est fini" : "Je suis prêt")) : null,
        existing ? confirmBtn("Supprimer", "Confirmer", () => { S.putControl(c.id, { x: 1 }); close(); toast(P.CTRL_TYPES[type] + " supprimé.", { undo: () => S.putControl(c.id, { x: 0 }) }); }) : null),
    ];
  });
}

/* ---------- Auto-test du dimanche (sur papier ; l'appli lance le minuteur) ---------- */
export function autotestSheet(s) {
  const week = [...eachDay(addDaysISO(s.date, -6), s.date)];
  const list = [];
  for (const m of SUBJECTS) for (const ch of K.unitsOf(m)) { const st = S.chapState(ch.id); if ((st.s >= 1 && st.d && week.includes(st.d)) || st.s === 1) list.push({ m, ch }); }
  for (const { m } of list) loadSubject(m);
  const pk = S.dayRec(s.date).pk || {};
  openSheet("Auto-test de la semaine", (close) => [
    h("p", { class: "muted" }, "Sur papier, cours fermé : environ 10 minutes par matière. Ensuite, coche les points clés que tu avais retrouvés."),
    list.length ? h("div", { class: "checklist" }, list.map(({ m, ch }) => {
      const data = contentOf(ch.id), pts = data && Array.isArray(data.points_cles) ? data.points_cles.filter((p) => !ch.parent || !p.sous || p.sous === ch.id) : [];
      const got = pk[ch.id] || {};
      return h("div", { class: "at-ch" }, h("p", { class: "lab" }, dot(m), `${subjShort(m)} · ch. ${ch.num} · ${ch.titre}`),
        pts.length ? pts.map((p, i) => h("label", { class: "chk-row" }, h("input", { type: "checkbox", checked: !!got[i], on: { change: (e) => S.patchDay(s.date, { pk: { [ch.id]: { [i]: e.target.checked ? 1 : 0 } } }) } }), h("span", null, p.texte)))
          : h("p", { class: "muted small" }, "Les points clés de ce chapitre s'afficheront ici dès que son contenu sera ajouté à Verdict."));
    }))
      : h("p", { class: "empty" }, "Aucun chapitre en révision ou appris cette semaine : touche l'étiquette d'un chapitre dans Réviser pour le faire avancer."),
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => { close(); startSlot(s, false); } } }, icon("play", 16), "Lancer " + fmtDur(s.dur))),
  ]);
}

setDayTypeOpener((d) => dayTypeSheet(d));

/** Une séance de devoir cochée : le devoir est noté fini, les séances suivantes redeviennent des révisions. Renvoie true si un message a été affiché. */
export function afterCheck(s) {
  const f = P.finishedByCheck(s);
  if (!f) return false;
  const what = f.freed ? `${plural(f.freed, "séance suivante devient", "séances suivantes deviennent")} des révisions.` : "plus de séance de devoir prévue.";
  toast(`${P.ctrlLabel(f.c)} noté fini : ${what}`, { action: { label: "Pas fini", fn: () => { P.finishControl(f.ctrl, false); toast("D'accord : les séances de devoir restent prévues."); } } });
  return true;
}
