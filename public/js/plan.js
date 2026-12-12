// Verdict · moteur du planning : type de chaque jour, modèles de journée, rotation équilibrée des matières,
// contrôles à venir, période chargée, reports des séances manquées, imprévus, série, bilan et prévision.
import { C, SUBJECTS, calDay, phaseOf, weekIndex, objectif, startDate, subjShort, subjName, tombeCount, examMode } from "./content.js";
import * as S from "./state.js";
import * as Store from "./store.js";
import * as K from "./srs.js";
import { METHODE_EPREUVE } from "./jury.js";
import { addDaysISO, dowISO, mondayISO, daysBetween, todayISO, nowMin, hm, mm, fh, fmtDay, relDay, sum, eachDay, maxISO, cap, uid, plural, fmtDur, iso, clone } from "./util.js";

const JKEY = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export const TYPES = { entreprise: "Entreprise", cours: "Cours", revision: "Journée révision", intensif: "Semaine finance", blanc: "Sujet complet", examen: "Examen", conge: "Congé", ferie: "Férié", repos: "Repos", charge: "Période chargée", samedi: "Samedi", dimanche: "Dimanche" };
export const SETTABLE = ["entreprise", "cours", "revision", "conge", "ferie", "repos", "charge"];
/** Les types de jour qui ont des matières (école, ou journée de révision d'une matière). */
export const WITH_SUBJECTS = new Set(["cours", "revision", "intensif", "blanc", "examen"]);
export const KIND_LABEL = { flashcards: "Flashcards", calcul: "Calcul du jour", seance: "Séance", rattrapage: "Rattrapage", devoirs: "Devoirs", exercices: "Exercices", chrono: "Chrono", autotest: "Auto-test", espacee: "Révision espacée", ciblee: "Révision ciblée", annale: "Annale", chaud: "À chaud", carnet: "Carnet d'erreurs", postit: "Préparation", repos: "Repos", mix: "Mix", cas: "Cas d'entrée", info: "" };
const CARRY = new Set(["seance", "rattrapage", "devoirs", "exercices", "chrono", "espacee", "ciblee", "annale"]);
const ACTIVE = new Set(["auto", "accepte", "manuel"]);
export const EVENING = 17 * 60;
export const DUE_DAYS = 21;
/** Un chapitre fragile revient en révision 7 jours après, au lieu de 21. */
export const dueDaysOf = (id) => (K.mastery(id).level === "fragile" ? 7 : DUE_DAYS);
const mod4 = (n) => ((n % 4) + 4) % 4;
/** Séance Mix : les deux matières de la semaine (paire : finance + sociétés ; impaire : fiscal + compta). */
export const mixPair = (d) => { const r = C.mod.mixRotation || [["fi", "so"], ["fs", "cp"]]; return r[((weekIndex(mondayISO(d)) % r.length) + r.length) % r.length].slice(); };
/** Finance en autonomie : la partie du programme et les dossiers d'annales de la période. */
export const financePeriod = (d) => ((C.cal && C.cal.financeAutonomie) || []).find((p) => d >= p.du && d <= p.au) || null;
/** Inventaire de départ (H1) : 4 cases par chapitre. Retard = vu en cours mais pas fiche + applications + annales. */
export const INV_KEYS = [["vu", "Vu en cours"], ["fiche", "Fiche faite"], ["app", "Applications du prof faites"], ["ann", "Dossiers d'annales faits"]];
const RETARD_ORDER = ["fi", "fs", "so", "cp"];
export function retardTasks() {
  return cached("retard", () => {
    // Tout ce qui est dans l'appli a été vu en cours : sans inventaire, tout entre dans la reprise.
    const inv = S.pref("inventaire", null) || {};
    const out = [];
    for (const m of RETARD_ORDER) for (const u of S.allChapters(m)) {
      // Chapitre absent de l'inventaire (arrivé après, « le prof a avancé ») : il entre dans la reprise dès qu'il est vu en cours.
      const r = inv[u.id] || {};
      if (u.id in inv ? !r.vu : K.notSeen({ ...u, m })) continue;
      if (m !== "cp" && !r.fiche) out.push({ m, u, kind: "fiche", label: "Fiche-parcours", min: 45 });
      if (!r.app) out.push({ m, u, kind: "app", label: "Applications du prof", min: 75 });
      if (!r.ann) out.push({ m, u, kind: "ann", label: "Dossier d'annale", min: 75 });
    }
    return out;
  });
}
/** Répartit les tâches de retard, dans l'ordre (finance, fiscal, sociétés, compta), sur les tampons à venir. */
export function retardAlloc() {
  return cached("ralloc", () => {
    const tasks = retardTasks().map((t) => ({ ...t, key: t.u.id + ":" + t.kind, left: t.min, parts: [] }));
    const bySlot = {}, queue = {};
    for (const t of tasks) (queue[t.m] = queue[t.m] || []).push(t);
    if (!tasks.length) return { bySlot, tasks };
    // Échéance de chaque matière : sa date limite de couverture (phase 2), sinon la fin de la phase 2.
    const ph = ((C.cal && C.cal.phases) || []).find((p) => p.limites) || {}, dec = S.pref("limitesDecal", {}) || {};
    const lim = (m) => addDaysISO((ph.limites || {})[m] || ph.au || objectif(), 7 * (Number(dec[m]) || 0));
    const left = (m) => sum((queue[m] || []).map((t) => t.left));
    // Créneau commun (week-end) : la matière la plus pressée = ce qui lui reste rapporté aux jours avant son échéance.
    const urgent = (d) => SUBJECTS.filter((m) => left(m) > 0).sort((a, b) => left(b) / Math.max(7, daysBetween(d, lim(b))) - left(a) / Math.max(7, daysBetween(d, lim(a))))[0] || null;
    const cp = controlPlan();
    const from = viewDay(), to = objectif();
    for (let d = from; d <= to && tasks.some((t) => t.left > 0); d = addDaysISO(d, 1)) {
      const { info, slots } = rawDay(d);
      if (info.type === "repos" || info.locked) continue;
      for (const s of slots.slice().sort((x, y) => x.start - y.start)) {
        if (s.removed || s.locked) continue;
        let m;
        if (s.spec === "retard") m = urgent(d);
        // Soirée d'une matière : elle avance la reprise de cette matière, sauf si elle prépare un contrôle.
        else if (s.reprise && SUBJECTS.includes(s.spec) && !(cp.slots[s.key] && !cp.slots[s.key].ign)) m = left(s.spec) > 0 ? s.spec : null;
        else continue;
        let cap = s.dur;
        const got = [];
        while (cap > 0 && m) {
          const t = queue[m].find((x) => x.left > 0);
          if (!t) { m = s.spec === "retard" ? urgent(d) : null; continue; }
          const use = Math.min(cap, t.left);
          t.left -= use; cap -= use; t.parts.push({ d, min: use }); got.push({ t, min: use });
          if (t.left <= 0) t.end = d;
        }
        if (got.length) bySlot[s.key] = got;
      }
    }
    return { bySlot, tasks };
  });
}
/** G3 : le retard dépasse ce que les tampons de la semaine absorbent → ce qui part la semaine suivante. */
export function weekOverload(monday = mondayISO(viewDay())) {
  const { tasks } = retardAlloc();
  if (!tasks.length) return null;
  const sun = addDaysISO(monday, 6), next = addDaysISO(monday, 7), nsun = addDaysISO(monday, 13);
  const inWeek = sum(tasks.flatMap((t) => t.parts.filter((p) => p.d >= monday && p.d <= sun).map((p) => p.min)));
  const total = sum(tasks.map((t) => t.min));
  if (total <= inWeek) return null;
  const nextList = tasks.filter((t) => t.parts.some((p) => p.d >= next && p.d <= nsun));
  return { cap: inWeek, total, next: nextList, later: tasks.filter((t) => !t.end || t.end > nsun).length - nextList.filter((t) => !t.end || t.end > nsun).length };
}
/** G3 : dates limites de couverture (phase 2) menacées, avec les heures qui manquent. Rien ne bouge sans choix. */
export function deadlineThreats(today = viewDay()) {
  const ph = ((C.cal && C.cal.phases) || []).find((p) => p.limites) || null;
  if (!ph) return [];
  const { tasks } = retardAlloc(), dec = S.pref("limitesDecal", {}) || {};
  const out = [];
  for (const [m, l] of Object.entries(ph.limites)) {
    const lim = addDaysISO(l, 7 * (Number(dec[m]) || 0));
    if (lim < today) continue;
    const miss = sum(tasks.filter((t) => t.m === m).map((t) => t.min - sum(t.parts.filter((p) => p.d <= lim).map((p) => p.min))));
    if (miss > 0) out.push({ m, lim, base: l, miss, shifted: Number(dec[m]) || 0 });
  }
  return out;
}
const nextSundays = (from, until) => { const o = []; let d = addDaysISO(mondayISO(addDaysISO(from, 1)), 6); for (; d <= until; d = addDaysISO(d, 7)) if (d > from) o.push(d); return o; };
/** Les trois choix de G3, faits par l'utilisateur. */
export function threatChoice(th, kind) {
  const today = viewDay();
  if (kind === "decaler") { const dec = S.pref("limitesDecal", {}) || {}; S.setPref("limitesDecal", { [th.m]: (Number(dec[th.m]) || 0) + 1 }); return "La date limite passe au " + addDaysISO(th.lim, 7).split("-").reverse().join("/") + "."; }
  const key = kind === "tampon" ? "tamponsPlus" : "mixTampon", cur = S.pref(key, []) || [];
  const d = nextSundays(today, th.lim).find((x) => !cur.includes(x) && dayInfo(x).type === "dimanche" && (kind === "tampon" || rawDay(x).slots.some((s) => s.id === "d-mix" && !s.removed)));
  if (!d) return null;
  Store.patch("prefs", { [key]: cur.concat(d) });
  return (kind === "tampon" ? "1 h de reprise ajoutée le dimanche " : "Séance Mix remplacée par 45 min de reprise le dimanche ") + d.split("-").reverse().join("/") + ".";
}
export const retardMinutes = () => { const o = {}; for (const t of retardTasks()) o[t.m] = (o[t.m] || 0) + t.min; return o; };
/** Premier jour suivi par Verdict : rien avant n'est compté comme manqué ou en retard. */
export const firstDay = () => maxISO(maxISO(startDate(), S.pref("premierJour", todayISO())), S.pref("reprise", "") || "0000-00-00");
/** Le jour que l'appli montre comme « aujourd'hui » : avant le départ, on fait comme si on était déjà au premier jour. */
export const viewDay = () => maxISO(todayISO(), firstDay());
/** Les reports faits avant le début du programme ne comptent plus. */
function liveMoves() {
  const f = firstDay(), out = {};
  for (const [k, mv] of Object.entries(S.moves() || {})) if (mv && (mv.from || mv.fromDate || "9999") >= f) out[k] = mv;
  return out;
}

/* ---------- Mémo : recalculé à chaque changement de données, de contenu ou de jour ---------- */
let memoKey = "";
const memo = new Map();
function cached(k, fn) {
  const key = Store.revision() + ":" + C.rev + ":" + todayISO();
  if (key !== memoKey) { memo.clear(); memoKey = key; }
  if (memo.has(k)) return memo.get(k);
  const v = fn();
  memo.set(k, v);
  return v;
}

/* ---------- Type du jour ---------- */
export function courseDefaults(wd) {
  const p = S.pref("coursDefaut", {}), k = JKEY[wd];
  const v = p[k] !== undefined && p[k] !== null ? p[k] : (C.cal.matieresCours || {})[k];
  return Array.isArray(v) ? v.slice() : [];
}
export function dayInfo(d) {
  return cached("info:" + d, () => {
    const rec = S.dayRec(d), base = calDay(d), wd = dowISO(d);
    const natural = wd === 5 ? "samedi" : wd === 6 ? "dimanche" : "entreprise";
    const type = rec.t || (base && base.type) || natural;
    let matieres = rec.t ? rec.m : (rec.m || (base && base.matieres));
    if (type === "cours" && !(matieres && matieres.length)) matieres = courseDefaults(wd);
    // Un jour du calendrier peut avoir son propre déroulé (« modele »), tant qu'on n'a pas changé son type à la main.
    const modele = !rec.t && base && base.modele && C.mod.modeles[base.modele] ? base.modele : null;
    return { date: d, wd, type, natural, matieres: matieres || [], locked: !!rec.lk, note: (base && base.note) || "", fromCalendar: !rec.t && !!base, energy: rec.en || null, rec, modele };
  });
}
export const typeLabel = (info) => TYPES[info.type] || info.type;

/* ---------- Modèles (semaine type datée : jamais appliquée aux jours passés) ---------- */
export const templateKey = (type) => (C.mod.alias && C.mod.alias[type]) || type;
export function templateFor(type, d) {
  const key = templateKey(type), vers = S.tplVersions();
  // Nouveaux modèles (programme v12) : une semaine type enregistrée avant leur date ne s'applique plus après.
  const dep = C.mod.depuis && d >= C.mod.depuis ? C.mod.depuis : "";
  const dates = Object.keys(vers).filter((k) => k <= d && k >= dep && vers[k] && vers[k][key] !== undefined).sort();
  const v = dates.length ? vers[dates[dates.length - 1]][key] : null;
  return Array.isArray(v) ? v : (C.mod.modeles[key] || []);
}
/** Les créneaux du modèle pour ce jour : réglages propres à un jour de la semaine (parJour), puis variante de la phase. */
export function buildSlots(d, info) {
  const ph = phaseOf(d), wd = dowISO(d);
  const variants = (C.mod.variantes && C.mod.variantes[String(ph.n)]) || {};
  const out = [], byId = {};
  let prevEnd = null, jour = 0;
  const base = info.modele ? C.mod.modeles[info.modele] : templateFor(info.type, d);
  // Choix faits pour tenir une date limite (G3) : un tampon de plus le dimanche, ou la séance Mix remplacée par un tampon.
  const plus = info.type === "dimanche" && (S.pref("tamponsPlus", []) || []).includes(d) ? [{ id: "t-plus", type: "rattrapage", debut: "14:00", duree: 60, matiere: "retard", titre: "Reprise du programme (en plus)", desc: "Ajouté pour tenir une date limite de couverture.", noyau: true }] : [];
  const mixT = (S.pref("mixTampon", []) || []).includes(d);
  for (const raw0 of base.concat(plus)) {
    const raw = mixT && raw0 && raw0.id === "d-mix" ? { ...raw0, type: "rattrapage", matiere: "retard", titre: "Reprise du programme (à la place de la séance Mix)", desc: "Choisi pour tenir une date limite de couverture." } : raw0;
    if (!raw || !raw.id) continue;
    const pj = raw.parJour ? raw.parJour[wd] || null : null;
    const t = { ...raw, ...(variants[raw.id] || {}), ...(pj || {}) };
    const skip = t.x || (t.jours && !t.jours.includes(wd)) || (t.phases && !t.phases.includes(ph.n));
    const dur = t.duree === "phase" ? ph.chronoMin : Number(t.duree) || 0;
    let start;
    // « Après » un créneau absent : on enchaîne sur le précédent plutôt que de partir de minuit.
    const after = t.apres ? byId[t.apres] || (prevEnd != null && !t.debut ? { end: prevEnd } : null) : null;
    if (after) {
      let gap = Number(t.ecart) || 0;
      if (ph.n >= 3 && t.ecartPhase3 != null) gap = Number(t.ecartPhase3);
      start = after.end + gap;
      if (t.auPlusTot) start = Math.max(start, hm(t.auPlusTot));
    } else start = hm(t.debut || "00:00");
    const end = t.fin ? Math.max(start, hm(t.fin)) : start + dur;
    // Un créneau retiré ce jour-là ne laisse pas de trou : ceux qui le suivent démarrent à sa place.
    if (skip || (t.matiere === "jour" && info.type === "examen" && !info.matieres.length)) { byId[t.id] = { end: start }; continue; }
    const s = {
      id: t.id, date: d, key: d + "|" + t.id, start, end, dur: t.info ? Math.max(0, end - start) : dur,
      kind: t.info ? "info" : t.type || "seance", info: !!t.info, spec: t.matiere === "jour" ? (info.matieres.length ? info.matieres[jour++ % info.matieres.length] : info.type === "examen" ? "aucun" : "faible") : t.matiere || "", subject: "",
      title: t.titre === "phase" ? ph.chrono : t.titre || "", desc: t.desc === "phase" ? ph.chronoDesc : t.desc || "",
      core: !!t.noyau, reprise: !!t.reprise, heavy: !!t.lourd, min5: !!t.min5, opt: !!t.opt, notePh: t.note || "", src: "modele", locked: !!t.lk, perDay: !!pj,
    };
    out.push(s); byId[s.id] = s; prevEnd = s.end;
  }
  return out;
}
function customSlot(d, id, c) {
  const start = hm(c.debut || "18:00"), dur = Number(c.duree) || 0;
  const info = !!c.info || c.type === "repos";
  return {
    id, date: d, key: d + "|" + id, start, end: start + (dur || (info ? 60 : 0)), dur: dur || (info ? 60 : 0),
    kind: c.type === "repos" ? "repos" : info ? "info" : c.type || "seance", info, spec: c.matiere || "", subject: c.matiere || "",
    title: c.titre || (c.type === "repos" ? "Repos" : "Créneau"), desc: c.desc || "", core: !!c.noyau, heavy: !!c.lourd, min5: !!c.min5, opt: !!c.opt,
    notePh: c.note || "", src: c.from ? "deplace" : "ajout", movedFrom: c.from || null, locked: !!c.lk || c.type === "repos", userSubject: !!c.matiere,
  };
}

/* ---------- Créneaux ajoutés une fois pour toutes (chaque mardi…) ---------- */
function recurOn(c, d, info) {
  if (!c || c.x || !c.du || d < c.du || (c.au && d > c.au)) return false;
  if (!Array.isArray(c.jours) || !c.jours.includes(info.wd)) return false;
  return !(info.type === "repos" && !c.info && c.type !== "repos");
}

/* ---------- Semaine type : une modification part d'une date, jamais avant, et suit dans les versions plus récentes ---------- */
function laterVersions(key, from) {
  const vers = S.tplVersions();
  return Object.keys(vers).filter((k) => k > from && vers[k] && vers[k][key] !== undefined).sort();
}
export function saveTemplateFrom(type, from, slots) {
  const key = templateKey(type);
  for (const d of [from, ...laterVersions(key, from)]) S.saveTemplate(d, key, slots ? clone(slots) : null);
}
/** change : champs du créneau, ou null pour le retirer ; wd : un jour de la semaine (0 = lundi), ou null pour tous les jours du type. */
export function editTemplateSlot(type, from, id, change, wd = null) {
  const key = templateKey(type);
  for (const d of [from, ...laterVersions(key, from)]) {
    const list = clone(templateFor(type, d)) || [], i = list.findIndex((x) => x && x.id === id);
    if (i < 0) continue;
    const s = list[i];
    if (wd == null) {
      if (change === null) list.splice(i, 1);
      else {
        Object.assign(s, change);
        if (s.parJour) for (const k in s.parJour) if (s.parJour[k]) for (const f in change) delete s.parJour[k][f];
      }
    } else {
      s.parJour = s.parJour || {};
      s.parJour[wd] = change === null ? { x: 1 } : { ...(s.parJour[wd] || {}), ...change };
    }
    S.saveTemplate(d, key, list);
  }
}
export function addTemplateSlot(type, from, slot) {
  const key = templateKey(type);
  for (const d of [from, ...laterVersions(key, from)]) S.saveTemplate(d, key, [...(clone(templateFor(type, d)) || []), slot]);
}

/* Journée brute : modèle + matières choisies à la main (sert à la rotation et aux contrôles). */
function rawDay(d) {
  return cached("raw:" + d, () => {
    const info = dayInfo(d), o = info.rec.o || {};
    const slots = buildSlots(d, info);
    for (const s of slots) {
      const ov = o[s.id];
      if (!ov) continue;
      if (ov.matiere) { s.spec = ov.matiere; s.userSubject = true; }
      if (ov.x) s.removed = true;
      if (ov.lk) s.locked = true;
    }
    return { info, slots };
  });
}

/* ---------- Temps réellement fait, par matière ---------- */
export function doneBySubject(from, to) {
  const out = { so: 0, fs: 0, fi: 0, cp: 0, mix: 0, dev: 0 };
  if (from > to) return out;
  for (const d of eachDay(from, to)) {
    const c = S.dayRec(d).c;
    if (!c) continue;
    for (const k in c) { const r = c[k]; if (r && r.v) out[out[r.m] !== undefined ? r.m : "mix"] += Number(r.min) || 0; }
  }
  return out;
}

/* ---------- Rotation équilibrée selon le temps fait (figée pour la semaine en cours) ---------- */
export function weekRotation(monday) {
  return cached("rot:" + monday, () => {
    const stored = S.rotStored(monday) || {};
    const base = doneBySubject(maxISO(startDate(), addDaysISO(monday, -28)), addDaysISO(monday, -1));
    const days = [];
    for (let i = 0; i < 7; i++) days.push(rawDay(addDaysISO(monday, i)));
    // Ce que la semaine donne déjà à chaque matière : créneaux fixes, préparations de contrôle (elles prennent des créneaux de la rotation), chrono du week-end.
    const cp = controlPlan(), prepOf = (s) => { const p = cp.slots[s.key]; return p && !p.ign ? p : null; };
    for (const { slots } of days) for (const s of slots) {
      if (s.removed || s.opt) continue;
      const p = prepOf(s);
      if (p && SUBJECTS.includes(p.m)) base[p.m] += s.dur;
      else if (s.core && SUBJECTS.includes(s.spec)) base[s.spec] += s.dur;
      else if (s.spec === "chrono") { const m = chronoSubject(s.date || monday); if (SUBJECTS.includes(m)) base[m] += Number(s.dur) || 0; }
    }
    // Équilibre réel : chaque matière avance au même rythme vers la fin du programme, donc un peu plus de temps
    // pour celle à qui il reste le plus de chapitres à apprendre (entre 0,9 et 1,2 fois la part égale : les chapitres n'ont pas tous la même taille).
    const left = {};
    for (const m of SUBJECTS) left[m] = K.unitsOf(m).filter((u) => (S.chapState(u.id).s || 0) < 2).length || 0.5;
    const avg = SUBJECTS.reduce((a, m) => a + left[m], 0) / SUBJECTS.length || 1;
    const w = {};
    for (const m of SUBJECTS) w[m] = Math.min(1.2, Math.max(0.9, 0.75 + 0.25 * (left[m] / avg)));
    const load = (m) => base[m] / w[m];
    const order = ["fi", "so", "cp", "fs"];
    const shift = mod4(weekIndex(monday));
    const tie = order.slice(shift).concat(order.slice(0, shift));
    const map = {};
    let prevEvening = null;
    for (const { slots } of days) {
      const used = new Set();
      const rots = slots.filter((s) => s.spec === "rot" && !s.removed && !prepOf(s)).sort((a, b) => a.start - b.start);
      for (const s of rots) {
        let m = stored[s.key];
        if (!SUBJECTS.includes(m)) {
          const cands = SUBJECTS.slice().sort((a, b) => (load(a) - load(b)) || (tie.indexOf(a) - tie.indexOf(b)));
          m = cands.find((x) => !used.has(x) && !(s.start >= EVENING && x === prevEvening)) || cands[0];
        }
        map[s.key] = m;
        if (!s.opt) base[m] += s.dur;
        used.add(m);
        if (s.start >= EVENING) prevEvening = m;
      }
    }
    return map;
  });
}
/** Fige la rotation de la semaine en cours (une seule écriture, au démarrage). */
export function freezeWeek(monday) {
  const stored = S.rotStored(monday) || {}, map = weekRotation(monday), add = {};
  for (const k in map) if (!stored[k]) add[k] = map[k];
  if (Object.keys(add).length) S.setRot(monday, add);
}
export const chronoSubject = (d) => C.mod.chronoRotation[mod4(weekIndex(mondayISO(d)))];

/* ---------- Révision espacée : le chapitre appris le plus ancien ---------- */
export function spacedPick(d) {
  const list = [];
  for (const m of SUBJECTS) for (const ch of K.unitsOf(m)) {
    const st = S.chapState(ch.id);
    if (st.s >= 2 && st.d) list.push({ m, ch, age: daysBetween(st.d, d), over: daysBetween(st.d, d) - dueDaysOf(ch.id) });
  }
  list.sort((a, b) => b.over - a.over || b.age - a.age);
  const due = list.find((x) => x.over >= 0);
  if (due) return { subject: due.m, chapter: due.ch, age: due.age, due: true };
  const fb = C.mod.espaceeRotation[mod4(weekIndex(mondayISO(d)))];
  const any = list.find((x) => x.m === fb) || list[0];
  return { subject: any ? any.m : fb, chapter: any ? any.ch : null, age: any ? any.age : null, due: false };
}
/** Le chapitre à travailler : celui « En révision », sinon, parmi ceux vus en cours, celui qui tombe le plus à l'examen (à égalité, l'ordre du cours). */
export function nextChapter(m) {
  const list = K.seenUnits(m); // jamais un chapitre que le cours n'a pas encore abordé
  const cur = list.find((c) => S.chapState(c.id).s === 1);
  if (cur) return cur;
  // Ce que le cours vient d'aborder passe devant : prêt pour une interro surprise.
  const fresh = list.find((c) => K.justSeen(c));
  if (fresh) return fresh;
  const todo = list.map((c, i) => ({ c, i, t: S.chapState(c.id).s ? -1 : tombeCount(c.id) })).filter((x) => x.t >= 0);
  todo.sort((a, b) => b.t - a.t || a.i - b.i);
  return todo.length ? todo[0].c : null;
}
export function dueChapters(d = todayISO()) {
  const out = [];
  for (const m of SUBJECTS) for (const ch of K.unitsOf(m)) {
    const st = S.chapState(ch.id);
    if (st.s >= 2 && st.d && daysBetween(st.d, d) >= dueDaysOf(ch.id)) out.push({ m, ch, age: daysBetween(st.d, d) });
  }
  return out.sort((a, b) => b.age - a.age);
}

/* ---------- Contrôles, DST et examens blancs de l'UFA : une vraie préparation les jours d'avant ---------- */
export const CTRL_TYPES = { controle: "Contrôle", dst: "DST", blanc: "Examen blanc", devoir: "Devoir à rendre" };
export const CTRL_DUR = { controle: 120, dst: 180, blanc: 180, devoir: 0 };
/** Séances de préparation : combien, et sur combien de jours avant l'épreuve. */
export const PREP = { controle: { days: 7, n: 3 }, dst: { days: 10, n: 4 }, blanc: { days: 14, n: 5 }, devoir: { days: 6, n: 3 } };
/** Préparation d'un contrôle : celle du calendrier (ex. tout un thème) l'emporte sur celle du type. */
export const prepOf = (c) => ({ ...PREP[ctrlType(c)], ...(c && c.prep && typeof c.prep === "object" ? c.prep : {}) });
const ART = { controle: ["le contrôle", "du contrôle"], dst: ["le DST", "du DST"], blanc: ["l'examen blanc", "de l'examen blanc"], devoir: ["le devoir", "du devoir"] };
export const ctrlType = (c) => (c && CTRL_TYPES[c.type] ? c.type : "controle");
export const ctrlName = (c) => CTRL_TYPES[ctrlType(c)];
export const ctrlLabel = (c) => ctrlType(c) === "devoir" ? `Devoir de ${subjName(c.m).toLowerCase()}` : `${ctrlName(c)} de ${subjName(c.m).toLowerCase()}`;
export const ctrlArt = (c) => ART[ctrlType(c)][0];
export const ctrlDu = (c) => ART[ctrlType(c)][1];
/** « demain », « vendredi », « le jeudi 18 déc. » */
export function whenTxt(d, today = todayISO()) {
  const n = daysBetween(today, d);
  return n >= -1 && n < 7 ? relDay(d, today) : "le " + fmtDay(d, { short: true });
}
/** « d'aujourd'hui », « de demain », « de vendredi », « du vendredi 18 déc. » : de quel contrôle il s'agit. */
export function ofWhen(d, today = todayISO()) {
  const n = daysBetween(today, d);
  if (n === 0) return "d'aujourd'hui";
  if (n === 1) return "de demain";
  if (n > 1 && n < 7) return "de " + relDay(d, today);
  return "du " + fmtDay(d, { short: true });
}
// Date de saisie : seulement pour un contrôle ajouté dans l'appli (un réglage perso d'un contrôle du calendrier ne compte pas).
const createdTs = (c) => Number(c.cr) || (c.cal ? 0 : Number(c.at)) || 0;
const createdISO = (c) => { const t = createdTs(c); return t > 0 ? iso(new Date(t)) : "0000-00-00"; };
/** Les contrôles communs du calendrier de l'UFA (pour toute la classe), puis ceux saisis dans l'appli ; un réglage perso l'emporte. */
export function allControls() {
  return cached("ctrls", () => {
    const all = S.controlsMerged();
    return Object.entries(all).filter(([, c]) => c && !c.x && c.date && SUBJECTS.includes(c.m))
    .map(([id, c]) => ({ ...c, id })).sort((a, b) => a.date.localeCompare(b.date) || String(a.heure || "").localeCompare(String(b.heure || "")));
  });
}
export const upcomingControls = (from = todayISO()) => allControls().filter((c) => c.date >= from);
/** Contrôles passés depuis au plus 10 jours (ou terminés aujourd'hui) dont la note n'est pas encore saisie. */
export function controlsToGrade(today = todayISO(), now = nowMin()) {
  return allControls().filter((c) => {
    if (c.res || ctrlType(c) === "devoir" || c.date > today || daysBetween(c.date, today) > 10) return false;
    if (c.date < today) return true;
    return now >= (c.heure ? hm(c.heure) + (Number(c.duree) || CTRL_DUR[ctrlType(c)]) : 17 * 60);
  });
}

const PREP_KINDS = new Set(["seance", "rattrapage", "ciblee", "exercices", "annale"]);
const BIG_KINDS = new Set(["chrono", "espacee"]); // un thème entier peut aussi prendre le chrono et la révision espacée du week-end
const LEVEL_RANK = { fragile: 1, moyen: 2, maitrise: 3 };
/** Points faibles : les unités vues en cours, de la plus fragile à la plus solide (jamais travaillée = juste après « fragile »).
 *  Un contrôle dans les 10 jours fait passer ses chapitres devant. salt varie le choix parmi les 3 premiers (deux séances ≠ même chapitre). */
export function weakList(d, only = null) {
  return cached("weak:" + d + ":" + (only || ""), () => {
    const soon = new Set();
    for (const c of allControls()) { const n = daysBetween(d, c.date); if (n >= 0 && n <= 10 && ctrlType(c) !== "devoir") for (const id of c.ch || []) soon.add(id); }
    const list = [];
    for (const m of only ? [only] : SUBJECTS) K.seenUnits(m).forEach((u, i) => {
      const lv = K.mastery(u.id).level, worked = !!(S.chapState(u.id).s || (u.parent && S.chapState(u.parent).s));
      const r = lv ? LEVEL_RANK[lv] || 1 : worked ? 1 : 1.5;
      list.push({ m, u, lv, sc: r - (soon.has(u.id) || (u.parent && soon.has(u.parent)) ? 3 : 0) + i / 1000 });
    });
    return list.sort((a, b) => a.sc - b.sc);
  });
}
export function weakPick(d, salt = 0, only = null) {
  const list = weakList(d, only);
  return list.length ? list[Math.abs(salt) % Math.min(3, list.length)] : null;
}
/** Une séance libre devient une révision du point faible choisi par l'appli (plus de « révision au choix »). */
function applyWeak(s, w) {
  s.kind = "ciblee";
  if (!w) { s.subject = "mix"; s.title = "Point faible"; s.desc = "Tes cartes ratées et « Mes pièges »."; return; }
  s.subject = w.m; s.chapter = w.u.id; s.weak = true;
  s.title = "Point faible · " + subjShort(w.m);
  s.desc = `${w.u.num ? "Ch. " + w.u.num + " · " : ""}${w.u.titre}${w.lv === "fragile" ? " (fragile)" : !w.lv ? " (pas encore travaillé)" : ""} : la fiche, les cartes ratées, une question « déjà tombé », puis un exercice sans le corrigé.`;
}
/** Les unités au programme, de la plus fragile à la plus solide (une unité jamais commencée passe en premier). */
export function ctrlUnits(c, ranked = true) {
  const want = new Set(c.ch || []);
  const list = K.unitsOf(c.m).filter((u) => want.has(u.id) || (u.parent && want.has(u.parent)));
  if (!ranked) return list;
  const rank = (u) => {
    const lv = K.mastery(u.id).level;
    if (lv) return LEVEL_RANK[lv] || 1;
    return S.chapState(u.id).s || (u.parent && S.chapState(u.parent).s) ? 1 : 0;
  };
  return list.map((u, i) => ({ u, r: rank(u), i })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.u);
}
/** Choisit n jours parmi les candidats, le dernier toujours compris, en les espaçant le plus possible. */
function spreadPick(cands, n) {
  const L = cands.length;
  if (!n || !L) return [];
  if (n >= L) return cands.map((_, i) => i);
  if (n === 1) return [L - 1];
  // Trop de combinaisons : on répartit régulièrement, le dernier compris.
  let combos = 1;
  for (let i = 0; i < n - 1; i++) combos = (combos * (L - 1 - i)) / (i + 1);
  if (combos > 30000) { const out = []; for (let j = 0; j < n; j++) out.push(Math.round((j * (L - 1)) / (n - 1))); return [...new Set(out)]; }
  const t = cands.map((x) => daysBetween(cands[0].d, x.d));
  let best = null, bk = null;
  const walk = (from, left, acc) => {
    if (!left) {
      const idx = [...acc, L - 1];
      let gap = Infinity, same = 0, late = 0;
      idx.forEach((k, j) => { if (j) gap = Math.min(gap, t[k] - t[idx[j - 1]]); if (cands[k].same) same++; late += t[k]; });
      if (!bk || gap > bk[0] || (gap === bk[0] && (same > bk[1] || (same === bk[1] && late > bk[2])))) { bk = [gap, same, late]; best = idx; }
      return;
    }
    for (let i = from; i <= L - 1 - left; i++) walk(i + 1, left - 1, [...acc, i]);
  };
  walk(0, n - 1, []);
  return best;
}
/**
 * Le plan de chaque contrôle, stable d'un jour à l'autre (calculé sur toute la fenêtre depuis sa saisie) :
 * séances de préparation espacées, prises sur la rotation ou sur un créneau de la même matière ;
 * la veille, 15 min facultatives si aucune séance n'y tombe ; le jour J, l'épreuve et un débrief.
 */
export function controlPlan() {
  return cached("ctrlplan", () => {
    const out = { slots: {}, extra: {}, added: {}, byCtrl: {}, freedBy: {} };
    const ign = S.pref("ignoreCtrl", {}), today = todayISO(), claimed = new Set();
    const addExtra = (d, x, min) => { (out.extra[d] = out.extra[d] || []).push(x); if (min) out.added[d] = (out.added[d] || 0) + min; };
    // Les devoirs d'abord (date de rendu ferme), puis les contrôles par date.
    const order = allControls().map((c, i) => ({ c, i, w: ctrlType(c) === "devoir" ? 1 : 0 })).sort((a, b) => b.w - a.w || a.i - b.i).map((x) => x.c);
    for (const c of order) {
      if (daysBetween(c.date, today) > 60) continue;
      const type = ctrlType(c), pr = prepOf(c), created = createdISO(c), cts = createdTs(c);
      const w0 = maxISO(maxISO(addDaysISO(c.date, -pr.days), created), firstDay()), w1 = addDaysISO(c.date, -1);
      // Une séance d'une matière qui a elle-même un contrôle proche reste à cette matière.
      const busySubj = new Set(allControls().filter((x) => x.id !== c.id && ctrlType(x) !== "devoir" && x.date >= today && daysBetween(today, x.date) <= 14).map((x) => x.m));
      const cands = [];
      let extra = 0;
      for (const d of eachDay(w0, w1)) {
        const { info, slots } = rawDay(d);
        if (info.locked) continue;
        let best = null, bs = -1;
        // Journée de révision de la matière du contrôle : toutes ses séances le préparent.
        const revDay = info.type === "revision" && info.matieres.includes(c.m), per = revDay ? 99 : pr.perDay > 1 ? pr.perDay : 1;
        const day = [], ckOf = (s) => (info.rec.c || {})[s.id] || {}, done = (s) => !!ckOf(s).v, doneAt = (s) => Number(ckOf(s).at) || 0;
        for (const s of slots) {
          if (s.info || s.opt || s.removed || s.locked || claimed.has(s.key)) continue;
          // La veille d'un contrôle, le créneau des devoirs de la soirée sert à le préparer.
          const eve = type !== "devoir" && d === w1 && s.kind === "devoirs";
          // Dans la dernière semaine, un créneau d'une autre matière peut aussi servir (le week-end surtout).
          const near = type !== "devoir" && info.type !== "revision" && PREP_KINDS.has(s.kind) && daysBetween(d, c.date) <= 7 && !(SUBJECTS.includes(s.spec) && s.spec !== c.m && busySubj.has(s.spec));
          if (!eve && !PREP_KINDS.has(s.kind) && !(type === "devoir" && s.kind === "devoirs") && !(pr.perDay > 1 && BIG_KINDS.has(s.kind))) continue;
          if (!eve && !near && s.spec !== "rot" && s.spec !== c.m && !(type === "devoir" && s.kind === "devoirs") && !(pr.perDay > 1 && BIG_KINDS.has(s.kind))) continue;
          const ck = (info.rec.c || {})[s.id];
          if (ck && ck.v && cts && (Number(ck.at) || 0) < cts) continue; // déjà fait avant la saisie du contrôle
          const sc = (s.spec === c.m ? 1000 : 0) + 2 * s.dur + (s.start >= EVENING ? 1 : 0);
          if (sc > bs) { bs = sc; best = s; }
          if (per > 1) day.push({ s, sc });
        }
        // Un gros contrôle (tout un thème) peut prendre plusieurs créneaux d'un même jour, le week-end surtout.
        if (revDay) extra += Math.max(0, day.filter((x) => x.s.spec === c.m).length - (pr.perDay > 1 ? pr.perDay : 1));
        if (per > 1) day.sort((a, b) => b.sc - a.sc).slice(0, per).sort((a, b) => a.s.start - b.s.start).forEach((x) => cands.push({ d, s: x.s, same: x.s.spec === c.m, done: done(x.s), at: doneAt(x.s) }));
        else if (best) cands.push({ d, s: best, same: best.spec === c.m, done: done(best), at: doneAt(best) });
      }
      const pick0 = spreadPick(cands, Math.min(pr.n + extra, cands.length)).map((i) => cands[i]);
      // Devoir fini (ou préparation terminée) en avance : les séances qui restent redeviennent des séances normales de la rotation.
      // Un devoir est fini dès qu'une de ses séances est cochée (sauf « Pas fini » : fini === false).
      // « Pas fini » ne vaut que pour les coches d'avant : une séance cochée après redit « fini ».
      const nf = c.fini === false ? Number(c.nf) || 1 : 0;
      const autoFini = type === "devoir" ? pick0.filter((p) => p.done && p.d < c.date && (!nf || p.at > nf)).map((p) => p.d).sort()[0] || null : null;
      const fini = typeof c.fini === "string" && c.fini < c.date ? c.fini : autoFini;
      const pick = fini ? pick0.filter((p) => p.d < fini || p.done) : pick0;
      const freed = fini ? pick0.filter((p) => !pick.includes(p)).map((p) => p.s.key) : [];
      const units = c.date >= today ? ctrlUnits(c) : ctrlUnits(c, false);
      const keys = [];
      // La révision d'ensemble seulement si la dernière séance tombe dans les 2 jours d'avant ; sinon chaque séance cible un chapitre.
      const lastNear = pick.length > 0 && daysBetween(pick[pick.length - 1].d, c.date) <= 2;
      // Plus de chapitres que de séances : chaque séance en prend plusieurs, dans l'ordre (le plus fragile d'abord).
      const nPrep = pick.length - (lastNear ? 1 : 0);
      pick.forEach((p, k) => {
        const final = lastNear && k === pick.length - 1;
        let list = [];
        if (final) list = units.length === 1 ? [units[0].id] : [];
        else if (units.length > nPrep) list = units.slice(Math.floor((k * units.length) / nPrep), Math.floor(((k + 1) * units.length) / nPrep)).map((u) => u.id);
        else if (units.length) list = [units[k % units.length].id];
        out.slots[p.s.key] = { ctrl: c.id, m: c.m, date: c.date, type, role: final ? "final" : "prep", unit: list[0] || null, units: list, idx: k + 1, of: pick.length, ign: !!ign[p.s.key] };
        claimed.add(p.s.key); keys.push(p.s.key);
      });
      let veille = null, debrief = null;
      if (type !== "devoir" && !fini && w1 >= created && !pick.some((p) => p.d === w1)) {
        const vi = dayInfo(w1), key = w1 + "|veille-" + c.id;
        if (!vi.locked && vi.type !== "repos") { veille = { date: w1, key, ign: !!ign[key] }; if (!veille.ign) addExtra(w1, { kind: "veille", c, key }, 15); }
      }
      const dkey = c.date + "|debrief-" + c.id;
      if (type !== "devoir" && c.date >= created && !dayInfo(c.date).locked) { debrief = { date: c.date, key: dkey, ign: !!ign[dkey] }; if (!debrief.ign) addExtra(c.date, { kind: "debrief", c, key: dkey }, 15); }
      addExtra(c.date, { kind: "event", c, key: c.date + "|ctrl-" + c.id }, 0);
      for (const k of freed) out.freedBy[k] = c.id;
      out.byCtrl[c.id] = { c, type, keys, units: units.map((u) => u.id), w0, w1, veille, debrief, fini, auto: !!fini && fini === autoFini && typeof c.fini !== "string", freed };
    }
    return out;
  });
}
export const controlInfo = (id) => controlPlan().byCtrl[id] || null;
/** Une séance choisie pour préparer un contrôle : sa matière, un chapitre ciblé, la consigne. */
function applyPrep(s, pp) {
  const c = { ...(allControls().find((x) => x.id === pp.ctrl) || {}), m: pp.m, type: pp.type };
  if (s.subject !== pp.m) { s.rotSubject = s.subject; s.subject = pp.m; }
  s.prep = pp; s.kind = "ciblee";
  const u = pp.unit ? S.chapterById(pp.unit) : null;
  const us = (pp.units || []).map((id) => S.chapterById(id)).filter(Boolean);
  s.chapter = pp.unit || null;
  if (pp.type === "devoir") {
    s.kind = s.kind === "devoirs" ? "devoirs" : "devoirs";
    s.title = pp.role === "final" ? "Finir le devoir" : "Devoir à rendre";
    s.desc = (c.titre ? c.titre + ". " : "") + (pp.role === "final" ? "Termine les dernières applications et relis tout avant de le rendre." : "Avance-le application par application, sans regarder de corrigé.");
    s.why = `Séance ${pp.idx}/${pp.of} · à rendre ${whenTxt(pp.date)}`;
    s.whyRot = s.rotSubject ? ` (au lieu de ${subjShort(s.rotSubject).toLowerCase()})` : "";
    return;
  }
  s.title = pp.role === "final" ? "Dernière révision avant " + ctrlArt(c) : "Préparation " + ctrlDu(c);
  s.desc = pp.role === "final"
    ? "Tous les chapitres au programme : relis les fiches et « Mes pièges », refais les cartes ratées et les questions « déjà tombé ». Pas de nouveau chapitre."
    : us.length > 1 ? `${us.map((x) => `Ch. ${x.num} · ${x.titre}`).join(", puis ")}. Pour chacun : la fiche, les cartes, les questions « déjà tombé », puis un exercice refait sans le corrigé.`
    : u ? `Ch. ${u.num} · ${u.titre} : la fiche, les cartes et les questions « déjà tombé », puis un exercice refait sans le corrigé.`
      : "Les chapitres au programme : fiche, cartes et « déjà tombé ». Précise-les dans le contrôle pour que chaque séance cible le plus fragile.";
  s.why = `Préparation ${pp.idx}/${pp.of} ${ctrlDu(c)} ${ofWhen(pp.date)}`;
  // La matière remplacée ne s'affiche qu'une fois la séance cochée (voir whyOf).
  s.whyRot = s.rotSubject ? ` (au lieu de ${subjShort(s.rotSubject).toLowerCase()})` : "";
}
/** L'épreuve elle-même (quand l'heure est connue), la veille et le débrief : des lignes ajoutées par l'appli. */
function ctrlSlot(x, d, slots, ov) {
  const c = x.c, id = x.key.slice(d.length + 1), type = ctrlType(c);
  const evStart = c.heure ? hm(c.heure) : null, evDur = Number(c.duree) || CTRL_DUR[type];
  const base = { id, date: d, key: x.key, spec: c.m, subject: c.m, core: false, heavy: false, min5: false, opt: false, notePh: "", src: "ctrl", ctrlRef: c.id };
  if (x.kind === "event") {
    if (evStart == null) return null;
    return { ...base, start: evStart, end: evStart + evDur, dur: evDur, kind: "info", info: true, title: ctrlLabel(c), desc: c.titre || "", ctrlEvent: true };
  }
  const dur = 15, from = x.kind === "debrief" ? Math.max(evStart != null ? evStart + evDur : 0, 18 * 60 + 30) : 18 * 60 + 30;
  let at = ov && ov.debut ? hm(ov.debut) : freeStart(slots, dur, from, 22 * 60);
  if (at == null) at = freeStart(slots, dur, 12 * 60, 22 * 60);
  if (at == null) return null;
  const pp = { ctrl: c.id, m: c.m, date: c.date, type, role: x.kind, unit: null };
  const s = x.kind === "debrief"
    ? { ...base, start: at, end: at + dur, dur, kind: "carnet", info: false, title: "Débrief " + ctrlDu(c), desc: "Pendant que c'est frais : note dans le carnet d'erreurs les questions ratées ou hésitantes, avec la bonne réponse. Saisis ta note dès que tu l'as.", notePh: "Ce qui a coincé ?", prep: pp, why: cap(ctrlLabel(c)) + " aujourd'hui" }
    : { ...base, start: at, end: at + dur, dur, kind: "ciblee", info: false, opt: true, title: "Veille " + ctrlDu(c), desc: "Relis les fiches et « Mes pièges », refais les cartes ratées. Pas de nouveau chapitre.", prep: pp, why: cap(ctrlLabel(c)) + " demain" };
  applyOverride(s, ov);
  return s;
}

/* ---------- Période chargée : le reste est reporté au week-end ---------- */
function carryForWeek(monday) {
  return cached("carry:" + monday, () => {
    if (S.pref("noCarry", {})[monday]) return null;
    let deficit = 0;
    const days = [];
    for (let i = 0; i < 5; i++) {
      const d = addDaysISO(monday, i), info = dayInfo(d);
      if (info.type !== "charge") continue;
      days.push(d);
      const coreMin = (slots) => sum(slots.filter((s) => s.core && !s.info && !s.opt), (s) => s.dur);
      deficit += Math.max(0, coreMin(buildSlots(d, { ...info, type: "entreprise" })) - coreMin(buildSlots(d, info)));
    }
    if (!deficit) return null;
    const out = {};
    let rest = deficit;
    for (const d of [addDaysISO(monday, 5), addDaysISO(monday, 6)]) {
      const info = dayInfo(d);
      if (info.locked || info.type === "repos") continue;
      const take = Math.min(45, rest);
      if (take >= 10) { out[d] = take; rest -= take; }
      if (rest <= 0) break;
    }
    return { deficit, days, out, rest: Math.max(0, rest) };
  });
}

/* ---------- Reports ---------- */
function movesIndex() {
  return cached("moves", () => {
    const to = {}, from = {};
    for (const [id, mv] of Object.entries(liveMoves())) {
      if (!mv || !mv.from) continue;
      const r = { id, ...mv };
      (from[mv.from] = from[mv.from] || []).push(r);
      if (ACTIVE.has(mv.status) && mv.to) (to[mv.to] = to[mv.to] || []).push(r);
    }
    return { to, from };
  });
}
const moveAlive = (mv) => ACTIVE.has(mv.status) && (!S.checkOf(mv.fromDate, mv.slotId) || S.checkOf(mv.to, mv.mode === "slot" ? mv.target : "rep-" + mv.id));

/* ---------- La journée complète ---------- */
export function slotLabel(s) {
  const base = s.title || KIND_LABEL[s.kind] || "Créneau";
  if (SUBJECTS.includes(s.subject) && !base.includes(subjShort(s.subject))) return base + " · " + subjShort(s.subject);
  return base;
}
/** Réglages d'un créneau pour ce jour seulement : heure, durée, matière, intitulé, verrou, retrait. */
function applyOverride(s, ov) {
  if (!ov) return;
  if (ov.matiere) { s.spec = ov.matiere; s.userSubject = true; }
  if (ov.debut) s.start = hm(ov.debut);
  if (ov.duree != null) s.dur = Number(ov.duree);
  if (!s.info || ov.duree != null || ov.debut) s.end = s.start + s.dur;
  if (ov.titre) s.title = ov.titre;
  if (ov.lk) s.locked = true;
  if (ov.dec && ov.debut && !ov.x) s.shifted = true;
  if (ov.x) { s.removed = true; s.removedWhy = ov.why || "supprime"; s.imp = ov.imp || null; }
}
/** Ce qu'on propose de faire sur une séance libérée, selon la situation : le contrôle ou DST le plus proche, sinon un autre devoir, sinon la matière la moins travaillée. */
export function freeOffer(d, except = null) {
  const cp = controlPlan();
  const ups = allControls().filter((c) => c.id !== except && c.date > d && daysBetween(d, c.date) <= 14 && !(cp.byCtrl[c.id] || {}).fini);
  const pick = ups.find((c) => ctrlType(c) !== "devoir") || ups.find((c) => ctrlType(c) === "devoir");
  if (pick) {
    const dev = ctrlType(pick) === "devoir", u = (dev ? [] : ctrlUnits(pick))[0] || null;
    return { k: dev ? "dev" : "ctrl", ctrl: pick.id, m: pick.m, unit: u ? u.id : null,
      title: dev ? `Avancer le devoir · ${subjShort(pick.m)}` : `Préparation ${ctrlDu(pick)} · ${subjShort(pick.m)}`,
      txt: `${ctrlLabel(pick).replace(/^./, (x) => x.toLowerCase())} ${whenTxt(pick.date, d)}${u ? `, en commençant par ${u.num ? "le ch. " + u.num : u.titre}` : ""}` };
  }
  const t = doneBySubject(maxISO(firstDay(), addDaysISO(d, -14)), addDaysISO(d, -1));
  const m = SUBJECTS.slice().sort((a, b) => t[a] - t[b])[0], ch = nextChapter(m);
  return { k: "m", m, unit: ch ? ch.id : null, title: `Séance · ${subjShort(m)}`, txt: `${subjName(m).toLowerCase()} est la matière la moins travaillée ces deux dernières semaines${ch ? ` (ch. ${ch.num})` : ""}` };
}
function applyFreeChoice(s, ch) {
  s.kind = "seance"; s.subject = ch.m; s.spec = ch.m; s.title = ch.title; s.chapter = ch.unit || null;
  const u = ch.unit ? S.chapterById(ch.unit) : null;
  s.desc = ch.k === "dev" ? "Avance le devoir application par application, sans regarder de corrigé." : u ? `Ch. ${u.num} · ${u.titre}` : s.desc;
  s.chosen = true;
}
export function planDay(d) {
  return cached("day:" + d, () => {
    // Avant le début du programme : rien à faire, rien en retard.
    if (d < firstDay()) return { date: d, info: { ...dayInfo(d), pre: true }, phase: phaseOf(d), slots: [] };
    const info = dayInfo(d), rec = info.rec, o = rec.o || {};
    const slots = buildSlots(d, info);
    for (const [id, c] of Object.entries(rec.a || {})) if (c && !c.x) slots.push(customSlot(d, id, c));
    for (const [id, c] of Object.entries(S.recurring())) if (recurOn(c, d, info)) slots.push({ ...customSlot(d, id, c), src: "recurrent" });
    const monday = mondayISO(d);
    const rot = weekRotation(monday), cp = controlPlan();
    for (const s of slots) {
      applyOverride(s, o[s.id]);
      // Matière
      if (s.spec === "rot") s.subject = rot[s.key] || "fi";
      else if (s.spec === "chrono") s.subject = chronoSubject(d);
      else if (s.spec === "old") {
        const p = spacedPick(d);
        s.subject = p.subject; s.chapter = p.chapter ? p.chapter.id : null; s.spaced = p;
      } else if (s.spec === "cours") { s.subject = "mix"; s.subjects = info.matieres.slice(); }
      else if (s.spec === "mixsem") { s.subject = "mix"; s.subjects = mixPair(d); s.title = "Séance Mix · " + s.subjects.map(subjShort).join(" + "); }
      else if (s.spec === "demain") { const n = dayInfo(addDaysISO(d, 1)); s.subject = "mix"; s.subjects = n.type === "cours" ? n.matieres.slice() : []; if (s.subjects.length) s.title += " · " + s.subjects.map(subjShort).join(" + "); else s.removed = true; }
      else if (s.spec === "retard") { const got = retardAlloc().bySlot[s.key] || [], t = got.length ? got[0].t : null; if (got.length > 1) s.retardMore = got.slice(1).map((x) => x.t); s.subject = t ? t.m : "mix"; if (t) { s.chapter = t.u.id; s.retard = t; const lab = (x) => `${x.label} · ${subjShort(x.m)} · ${x.u.num ? "Ch. " + x.u.num + " · " : ""}${x.u.titre}`; s.desc = lab(t) + (s.retardMore ? ", puis " + s.retardMore.map(lab).join(", puis ") : "") + `. ${s.desc}`; } }
      else if (s.spec === "faible") { const w = weakPick(d, slots.indexOf(s)); s.subject = w ? w.m : "mix"; }
      else s.subject = s.spec || "";
      // Contrôle à venir : cette séance le prépare (matière du contrôle, chapitre le plus fragile)
      const pp = cp.slots[s.key];
      if (pp && !pp.ign && !info.locked && !s.locked && !s.removed && s.src === "modele") applyPrep(s, pp);
      // Soirée de la matière : la reprise du programme passe avant (sauf contrôle à préparer).
      else if (s.reprise && s.src === "modele" && !s.removed && !s.locked && !s.userSubject && retardAlloc().bySlot[s.key]) {
        const got = retardAlloc().bySlot[s.key], t = got[0].t, lab = (x) => `${x.label} · ${x.u.num ? "ch. " + x.u.num + " · " : ""}${x.u.titre}`;
        s.subject = t.m; s.chapter = t.u.id; s.retard = t; s.title = "Reprise · " + subjShort(t.m);
        s.desc = lab(t) + (got.length > 1 ? ", puis " + got.slice(1).map((x) => lab(x.t)).join(", puis ") : "") + ". Fiche refaite sans le cours, puis l'exercice sans le corrigé.";
      }
      // Journée de révision sans contrôle à préparer : chaque séance prend un point faible de la matière.
      else if (info.type === "revision" && s.kind === "ciblee" && s.src === "modele" && !s.removed && !s.locked) applyWeak(s, weakPick(d, slots.indexOf(s), SUBJECTS.includes(s.subject) ? s.subject : null));
      // Créneau libéré par un devoir (ou une préparation) fini en avance : créneau « Devoirs » ou séance de préparation rendue.
      const doneDev = !pp && s.kind === "devoirs" && s.src === "modele" && !s.locked && !s.removed ? Object.values(cp.byCtrl).find((b) => b.type === "devoir" && b.fini && d >= b.fini && d <= b.c.date) : null;
      const fb = cp.freedBy[s.key] ? cp.byCtrl[cp.freedBy[s.key]] : null, src = doneDev || fb;
      if (src && !s.removed && !s.locked) {
        const lib = `Libérée : ${ctrlLabel(src.c).replace(/^./, (x) => x.toLowerCase())} ${src.type === "devoir" ? "fini" : "préparé"}`;
        s.freedBy = src.c.id;
        if (pp && !pp.ign) s.why = s.why ? `${s.why} · ${lib}` : lib; // déjà reprise par la préparation d'un contrôle
        else {
          const choice = (o[s.id] || {}).lib;
          if (choice && choice.k && choice.k !== "keep") applyFreeChoice(s, choice);
          else if (s.kind === "devoirs") applyWeak(s, weakPick(d, slots.indexOf(s)));
          s.why = lib;
          if (!choice) { const off = freeOffer(d, src.c.id); if (off && !(off.k === "m" && s.kind === "seance" && s.subject === off.m)) s.offer = off; }
        }
      }
      // Mode examens (J-15) : les séances de la rotation deviennent des annales ciblées, sans nouveau chapitre.
      if (!pp && examMode(d) && s.src === "modele" && !s.removed && !s.locked && ["seance", "exercices", "rattrapage", "espacee", "ciblee"].includes(s.kind) && SUBJECTS.includes(s.subject)) {
        s.kind = "annale"; s.exam = true; s.title = "Annale ciblée · " + subjShort(s.subject);
        s.desc = "Mode examens : une question déjà tombée en temps limité, puis la correction en rouge. Pas de nouveau chapitre.";
        if (!s.why) s.why = "Mode examens : J-" + daysBetween(d, objectif());
      }
      if (s.id === "ex" && info.type === "examen") { const e = ((C.cal && C.cal.epreuves) || []).find((x) => x.date === d); if (e) { s.title = `Examen ${e.ue || ""} · ${subjName(e.m)}`; s.desc = "9h30-12h30. Lis tout le sujet 10 min sans écrire, 9 min par point, garde 10 min pour relire."; s.spec = e.m; } }
      if (s.id === "b1" && info.type === "blanc" && info.note) s.title = "Sujet complet · " + info.note;
      // Finance en autonomie (D5) : la partie du programme et ses dossiers d'annales.
      if (s.subject === "fi" && !s.prep && !s.retard && ["seance", "annale"].includes(s.kind) && s.src === "modele") { const fp = financePeriod(d); if (fp) { s.finance = fp; s.desc = `${fp.partie} : ${fp.detail}. Dossiers : ${fp.dossiers.join(" · ")}. ${s.kind === "annale" ? "9 min par point, puis la correction." : "Puis le dossier d'annale correspondant."}`; } }
      if (s.id === "ecole" && info.type === "cours") s.desc = info.matieres.length ? info.matieres.map(subjName).join(" et ") : "Matières du jour à préciser";
      if (s.kind === "chaud") { s.title = "À chaud" + (info.matieres.length ? " · " + info.matieres.map(subjShort).join(" + ") : ""); if (!info.matieres.length) { s.desc = "Matières du jour à préciser : touche le type du jour pour les choisir. " + s.desc; s.needSubjects = true; } }
    }
    // Soir K.O. : la séance du soir passe en version minimum
    if (info.energy === "ko") for (const s of slots) if (!s.info && !s.removed && !s.locked && s.start >= EVENING && s.min5) { s.ko = true; s.why = "Soir K.O. : version minimum"; }
    // Période chargée reportée au week-end
    const carry = carryForWeek(monday);
    if (carry && carry.out[d] && !info.locked) {
      const dur = carry.out[d];
      const at = freeStart(slots, dur, 14 * 60);
      if (at != null) slots.push({ id: "report-charge", date: d, key: d + "|report-charge", start: at, end: at + dur, dur, kind: "rattrapage", info: false, spec: "mix", subject: "mix", title: "Rattrapage de la période chargée", desc: `${fmtDur(dur)} reportées des jours chargés de la semaine : une sous-partie en retard.`, core: true, heavy: true, min5: true, opt: false, notePh: "Quelle sous-partie ?", src: "auto", why: "Période chargée reportée" });
    }
    for (const s of slots) if (s.src === "auto") applyOverride(s, o[s.id]);
    // Contrôle : l'épreuve, la veille (facultative) et le débrief du jour J
    for (const x of cp.extra[d] || []) { const s = ctrlSlot(x, d, slots, o[x.key.slice(d.length + 1)]); if (s) slots.push(s); }
    // Séances replacées ici
    const mi = movesIndex();
    for (const mv of mi.to[d] || []) {
      if (!moveAlive(mv)) continue;
      const why = `Rattrapage de « ${mv.title} » du ${fmtDay(mv.fromDate, { short: true, shortDay: true })}${mv.cause === "imprevu" ? " (imprévu)" : ""}`;
      if (mv.mode === "slot") {
        const t = slots.find((x) => x.id === mv.target);
        if (t) { Object.assign(t, { subject: mv.subject, spec: mv.subject, title: "Rattrapage", desc: `Reprends ${mv.title.toLowerCase()} : une sous-partie, puis un exercice refait sans le corrigé.`, opt: false, core: true, heavy: true, fromMove: mv, why }); t.dur = Math.max(t.dur, Math.min(mv.dur, 45)); t.end = t.start + t.dur; }
      } else {
        const start = hm(mv.at);
        slots.push({ id: "rep-" + mv.id, date: d, key: d + "|rep-" + mv.id, start, end: start + mv.dur, dur: mv.dur, kind: mv.kind === "devoirs" ? "devoirs" : "rattrapage", info: false, spec: mv.subject, subject: mv.subject, title: mv.kind === "devoirs" ? "Devoirs (rattrapage)" : "Rattrapage", desc: `Reprends ${mv.title.toLowerCase()} : une sous-partie, puis un exercice refait sans le corrigé.`, core: true, heavy: true, min5: true, opt: false, notePh: "Quelle sous-partie ?", src: "report", fromMove: mv, why });
      }
    }
    for (const s of slots) {
      const out = mi.from[s.key];
      if (out) { const live = out.find(moveAlive); s.moved = live || out.find((mv) => ACTIVE.has(mv.status)) || out[out.length - 1]; s.away = !!live; }
    }
    for (const s of slots) if (s.src === "report") { const ov = o[s.id]; if (ov && ov.x) { s.removed = true; s.removedWhy = ov.why || "supprime"; s.imp = ov.imp || null; } if (ov && ov.lk) s.locked = true; }
    // Post-it de lundi
    for (const s of slots) if (s.kind === "postit") {
      const mon = addDaysISO(d, 1), next = dowISO(mon) === 0 ? planDay(mon) : null;
      const eve = next && next.slots.find((x) => x.start >= EVENING && (x.kind === "seance" || x.kind === "ciblee" || x.kind === "devoirs") && !x.removed);
      const nph = phaseOf(mon), ph = phaseOf(d);
      s.desc = (eve ? `Lundi soir : ${slotLabel(eve)}. ` : "") + "Écris la sous-partie de lundi sur un post-it et laisse le cours ouvert sur ton bureau." + (nph.n !== ph.n ? ` Semaine prochaine : ${nph.court.toLowerCase()}.` : "");
      s.nextDate = mon;
    }
    for (const s of slots) {
      // Annales et épreuves en temps limité : la méthode demandée par le jury, à chaque fois.
      if ((s.kind === "annale" || s.kind === "chrono") && !s.removed && !(s.desc || "").includes("Méthode du jury")) s.desc = ((s.desc || "") + " " + METHODE_EPREUVE).trim();
      s.v = S.checkOf(d, s.id);
      s.noteText = S.noteOf(d, s.id);
      s.timerMin = s.ko ? 5 : s.dur;
      s.label = slotLabel(s);
    }
    slots.sort((a, b) => a.start - b.start || (a.info ? -1 : 1));
    return { date: d, info, phase: phaseOf(d), slots };
  });
}
export const isCounted = (s) => !s.info && !s.opt && !s.removed && !s.away;

/* ---------- Trouver une place pour une séance ---------- */
function busy(slots) { return slots.filter((s) => !s.removed && !s.away && s.dur > 0 && (s.kind === "repos" || !s.info || s.dur < 300)).map((s) => [s.start, s.end]); }
function freeStart(slots, dur, from, until = 20 * 60, extra = []) {
  const b = busy(slots).concat(extra);
  let t = Math.ceil(from / 5) * 5;
  for (; t + dur <= until; t += 5) if (!b.some(([a, e]) => t < e + 5 && t + dur > a - 5)) return t;
  return null;
}
/** Séances du soir déjà prises dans le lot en cours (ajouts et créneaux de rattrapage réservés). */
function eveningExtra(day, d, extra, taken) {
  let n = (extra[d] || []).filter(([a]) => a >= EVENING).length;
  for (const k of taken) { if (!k.startsWith(d + "|")) continue; const t = day.slots.find((x) => x.id === k.slice(d.length + 1)); if (t && t.start >= EVENING && !t.fromMove) n++; }
  return n;
}
const heavyEvening = (slots, except) => slots.filter((s) => s !== except && !s.removed && !s.info && s.heavy && s.start >= EVENING).length;
function capacityMap() {
  const capm = {}, taken = new Set(), today = todayISO();
  for (const [id, mv] of Object.entries(liveMoves())) {
    if (!mv || !ACTIVE.has(mv.status) || !mv.to || mv.to < today) continue;
    if (!moveAlive({ id, ...mv })) continue;
    capm[mv.to] = (capm[mv.to] || 0) + (Number(mv.added) || 0);
    if (mv.mode === "slot") taken.add(mv.to + "|" + mv.target);
  }
  for (let i = 0; i < 3; i++) {
    const c = carryForWeek(addDaysISO(mondayISO(today), 7 * i));
    if (c) for (const d in c.out) capm[d] = (capm[d] || 0) + c.out[d];
  }
  const cp = controlPlan();
  for (const d in cp.added) if (d >= today) capm[d] = (capm[d] || 0) + cp.added[d];
  return { capm, taken };
}
function findTarget(s, fromDay, minStartFirst, capm, taken, extra = {}) {
  const dur = Math.min(s.dur, 45);
  // Une séance qui prépare un contrôle n'a de sens qu'avant lui.
  const until = s.prep && s.prep.date ? s.prep.date : null;
  for (let i = 0; i <= 14; i++) {
    const d = addDaysISO(fromDay, i), day = planDay(d), info = day.info;
    if (until && d >= until) break;
    if (info.locked || !["conge", "ferie", "samedi", "dimanche"].includes(info.type)) continue;
    const minStart = i === 0 ? minStartFirst : 0;
    for (const t of day.slots) {
      if (t.removed || t.locked || t.v || t.userSubject || t.fromMove || t.start < minStart) continue;
      if (taken.has(d + "|" + t.id)) continue;
      const congeR = (info.type === "conge" || info.type === "ferie") && t.spec === "rot" && t.kind === "rattrapage" && !t.opt;
      const optR = t.opt && t.kind === "rattrapage";
      if (!congeR && !optR) continue;
      const added = optR ? t.dur : 0;
      if ((capm[d] || 0) + added > 45) continue;
      if (t.start >= EVENING && heavyEvening(day.slots, t) + eveningExtra(day, d, extra, taken) >= 1) continue;
      return { to: d, mode: "slot", target: t.id, at: mm(t.start), added };
    }
    if ((capm[d] || 0) + dur > 45) continue;
    const at = freeStart(day.slots, dur, Math.max(minStart, 14 * 60), 20 * 60, extra[d] || []);
    if (at == null) continue;
    if (at >= EVENING && heavyEvening(day.slots) + eveningExtra(day, d, extra, taken) >= 1) continue;
    return { to: d, mode: "add", at: mm(at), added: dur };
  }
  return null;
}
function moveBase(s) {
  return { from: s.key, fromDate: s.date, slotId: s.id, kind: s.kind, subject: SUBJECTS.includes(s.subject) ? s.subject : "mix", title: slotLabel(s), dur: Math.min(s.dur, 45), gen: s.fromMove ? (s.fromMove.gen || 1) + 1 : 1 };
}

/** Replace les séances importantes manquées (au démarrage et chaque matin). */
/** Séances importantes manquées pas encore replacées (sans rien écrire). */
export function missedPending() {
  const today = todayISO(), all = liveMoves(), out = [];
  for (const d of eachDay(maxISO(firstDay(), addDaysISO(today, -10)), addDaysISO(today, -1))) {
    const day = planDay(d);
    if (day.info.locked) continue;
    for (const s of day.slots) {
      if (!s.core || s.info || s.opt || s.removed || s.locked || s.v || !CARRY.has(s.kind)) continue;
      if (s.fromMove && (s.fromMove.gen || 1) >= 2) continue;
      const ex = all[d + "~" + s.id];
      if (!ex) out.push(s);
    }
  }
  return out;
}
/** Retour après une pause : au moins 3 jours sans rien cocher et au moins 3 séances manquées. */
export function pauseInfo() {
  const today = todayISO(), first = firstDay();
  let last = null;
  for (let i = 1; i <= 45; i++) { const d = addDaysISO(today, -i); if (d < first) break; if (dayHeld(d) === true) { last = d; break; } }
  const from = last || addDaysISO(first, -1), gap = daysBetween(from, today) - 1;
  if (gap < 3) return null;
  const missed = missedPending();
  if (missed.length < 3) return null;
  return { gap, since: last, missed: missed.length };
}
/** Repartir de zéro : rien d'avant aujourd'hui n'est plus compté en retard ni replacé. */
export function restartToday() {
  const prev = S.pref("reprise", null);
  S.setPref("reprise", todayISO());
  return prev;
}
export function adaptMissed() {
  const today = todayISO(), now = nowMin(), all = liveMoves();
  const { capm, taken } = capacityMap();
  const writes = {}, extra = {};
  for (const d of eachDay(maxISO(firstDay(), addDaysISO(today, -10)), addDaysISO(today, -1))) {
    const day = planDay(d);
    if (day.info.locked) continue;
    for (const s of day.slots) {
      if (!s.core || s.info || s.opt || s.removed || s.locked || s.v || !CARRY.has(s.kind)) continue;
      if (s.fromMove && (s.fromMove.gen || 1) >= 2) continue;
      const id = d + "~" + s.id, ex = all[id];
      if (ex && ex.status !== "sans-place") continue;
      const t = findTarget(s, today, now + 30, capm, taken, extra);
      if (!t) { if (!ex) writes[id] = { ...moveBase(s), cause: "manque", status: "sans-place", created: Date.now() }; continue; }
      writes[id] = { ...moveBase(s), ...t, cause: "manque", status: "auto", created: Date.now() };
      capm[t.to] = (capm[t.to] || 0) + t.added;
      if (t.mode === "slot") taken.add(t.to + "|" + t.target);
      else (extra[t.to] = extra[t.to] || []).push([hm(t.at), hm(t.at) + t.added]);
    }
  }
  if (Object.keys(writes).length) S.putMoves(writes);
  return Object.keys(writes).length;
}

/* ---------- Imprévu : libérer puis proposer un replacement ---------- */
/**
 * scope : « soir » (ce soir), « jour » (aujourd'hui), « semaine » (le reste de la semaine),
 * ou « date » : un autre jour, entier ou sur une plage horaire (o.date, o.from, o.to).
 */
export function imprevuPreview(scope, o = {}) {
  const today = todayISO(), now = nowMin();
  let days = [today], from = 0, to = 24 * 60;
  if (scope === "semaine") days = [...eachDay(today, addDaysISO(mondayISO(today), 6))];
  else if (scope === "date") {
    days = [maxISO(o.date || today, today)];
    if (o.from) from = hm(o.from);
    if (o.to) to = hm(o.to);
    if (to <= from) to = 24 * 60;
  } else if (scope === "soir") from = EVENING;
  const freed = [];
  for (const d of days) for (const s of planDay(d).slots) {
    if (s.info || s.removed || s.away || s.v || s.locked || s.kind === "repos") continue;
    if (d === today && s.end <= now) continue;
    if (s.end <= from || s.start >= to) continue;
    freed.push(s);
  }
  const last = days[days.length - 1];
  let after = scope === "semaine" ? addDaysISO(mondayISO(today), 7) : addDaysISO(last, 1), minFirst = 0;
  // Quelques heures seulement : la séance peut encore trouver sa place plus tard le même jour.
  if (scope === "date" && to <= 21 * 60) { after = last; minFirst = Math.max(to + 15, last === today ? now + 30 : 0); }
  return { scope, date: scope === "date" ? last : null, from: scope === "date" && o.from ? o.from : null, to: scope === "date" && o.to ? o.to : null, freed, proposals: proposeFor(freed, after, minFirst) };
}
function proposeFor(freed, after, minFirst = 0) {
  const { capm, taken } = capacityMap();
  const list = freed.filter((s) => s.core && CARRY.has(s.kind)), extra = {}, found = new Map();
  // Les séances qui préparent un contrôle passent d'abord : elles ont une date limite.
  const order = list.slice().sort((a, b) => (a.prep ? a.prep.date : "9999").localeCompare(b.prep ? b.prep.date : "9999"));
  for (const s of order) {
    const t = findTarget(s, after, minFirst, capm, taken, extra);
    if (t) { capm[t.to] = (capm[t.to] || 0) + t.added; if (t.mode === "slot") taken.add(t.to + "|" + t.target); else (extra[t.to] = extra[t.to] || []).push([hm(t.at), hm(t.at) + t.added]); }
    found.set(s, t);
  }
  return list.map((s) => { const t = found.get(s) || null; return { slot: s, target: t, decision: t ? "accepte" : "abandon" }; });
}
function writeProposals(pv, impId) {
  const writes = {}, ids = [];
  for (const p of pv.proposals) {
    if (p.decision === "abandon" || !p.target) continue;
    const id = p.slot.date + "~" + p.slot.id;
    writes[id] = { ...moveBase(p.slot), ...p.target, cause: "imprevu", status: p.decision === "manuel" ? "manuel" : "accepte", imp: impId, created: Date.now() };
    ids.push(id);
  }
  if (ids.length) S.putMoves(writes);
  return ids;
}
export function imprevuApply(pv) {
  const impId = uid(), today = todayISO();
  for (const s of pv.freed) S.overrideSlot(s.date, s.id, { x: 1, why: "imprevu", imp: impId });
  const moveIds = writeProposals(pv, impId);
  S.patchDay(today, { imp: { [impId]: { at: Date.now(), scope: pv.scope, date: pv.date || null, from: pv.from || null, to: pv.to || null, slots: pv.freed.map((s) => s.key), moves: moveIds } } });
  return impId;
}

/* ---------- « Je rentre plus tard » : la soirée glisse ; ce qui ne tient plus avant 23 h est libéré ---------- */
export const LATEST = 23 * 60;
export function shiftPreview(d, at) {
  const today = todayISO(), t = hm(at), now = d === today ? nowMin() : 0;
  const list = planDay(d).slots.filter((s) => !s.info && !s.removed && !s.away && !s.v && !s.locked && s.kind !== "repos" && s.end > now && s.start >= 16 * 60)
    .sort((a, b) => a.start - b.start);
  const moved = [], freed = [];
  let cur = t;
  for (const s of list) {
    const start = Math.max(s.start, cur);
    if (start + s.dur > LATEST) { freed.push(s); continue; }
    if (start !== s.start) moved.push({ s, start });
    cur = start + s.dur + 5;
  }
  return { scope: "decale", date: d, at, moved, freed, proposals: proposeFor(freed, addDaysISO(d, 1)) };
}
function setStart(s, hhmm) {
  if (s.src === "report" && s.fromMove) S.putMove(s.fromMove.id, { at: hhmm });
  else if (s.src === "ajout" || s.src === "deplace") S.addCustomSlot(s.date, s.id, { debut: hhmm });
  else S.overrideSlot(s.date, s.id, { debut: hhmm, dec: 1 });
}
export function shiftApply(pv) {
  const impId = uid(), today = todayISO(), prev = {};
  for (const { s, start } of pv.moved) {
    const ov = (S.dayRec(s.date).o || {})[s.id] || {};
    prev[s.id] = { src: s.src, mv: s.src === "report" && s.fromMove ? s.fromMove.id : null, debut: mm(s.start), ov: ov.debut || null };
    setStart(s, mm(start));
  }
  for (const s of pv.freed) S.overrideSlot(s.date, s.id, { x: 1, why: "imprevu", imp: impId });
  const moveIds = writeProposals(pv, impId);
  S.patchDay(today, { imp: { [impId]: { at: Date.now(), scope: "decale", date: pv.date, ret: pv.at, slots: pv.freed.map((s) => s.key), moves: moveIds, prev } } });
  return impId;
}
export function imprevuUndo(dayISO, impId) {
  const r = (S.dayRec(dayISO).imp || {})[impId];
  if (!r) return;
  for (const key of r.slots || []) { const [d, id] = key.split("|"); S.overrideSlot(d, id, { x: 0, why: null, imp: null }); }
  for (const [id, p] of Object.entries(r.prev || {})) {
    if (!p) continue;
    if (p.mv) S.putMove(p.mv, { at: p.debut });
    else if (p.src === "ajout" || p.src === "deplace") S.addCustomSlot(r.date, id, { debut: p.debut });
    else S.overrideSlot(r.date, id, { debut: p.ov, dec: 0 });
  }
  const w = {};
  for (const id of r.moves || []) w[id] = { status: "annule" };
  if (Object.keys(w).length) S.putMoves(w);
  S.patchDay(dayISO, { imp: { [impId]: { undone: 1 } } });
}
/** Choisir soi-même un autre jour pour une séance (proposition modifiée ou séance en retard). */
export function manualTarget(s, dayISO, at) {
  return { to: dayISO, mode: "add", at, added: Math.min(s.dur, 45) };
}
export function placeManually(s, dayISO, at, cause = "manque") {
  S.putMove(s.date + "~" + s.id, { ...moveBase(s), ...manualTarget(s, dayISO, at), cause, status: "manuel", created: Date.now() });
}

/* ---------- Lignes en retard, série ---------- */
export function lateLines() {
  const today = todayISO(), now = nowMin(), out = [];
  for (const d of eachDay(maxISO(firstDay(), addDaysISO(today, -7)), today)) {
    for (const s of planDay(d).slots) {
      if (!s.core || s.info || s.opt || s.removed || s.v) continue;
      if (d === today && s.end > now) continue;
      if (s.moved && ACTIVE.has(s.moved.status)) continue;
      out.push(s);
    }
  }
  return out;
}
/** Coche la première ligne d'aujourd'hui de ce type qui ne l'est pas encore (fin de pile, calcul du jour fait). */
export function checkKindToday(kind) {
  const today = todayISO(), s = planDay(today).slots.find((x) => x.kind === kind && isCounted(x) && !x.v);
  if (s) S.setCheck(today, s, 1);
  return s || null;
}
export function dayHeld(d) {
  const c = S.dayRec(d).c || {};
  if (Object.values(c).some((r) => r && r.v)) return true;
  if (d < firstDay()) return null;
  return planDay(d).slots.some(isCounted) ? false : null;
}
export function streak() {
  const today = todayISO(), start = startDate();
  let cur = 0, d = today;
  if (dayHeld(d) !== true) d = addDaysISO(d, -1);
  while (d >= start) { const x = dayHeld(d); if (x === false) break; if (x) cur++; d = addDaysISO(d, -1); }
  let best = 0, run = 0;
  for (const x of eachDay(start, today)) { const v = dayHeld(x); if (v) { run++; best = Math.max(best, run); } else if (v === false && x !== today) run = 0; }
  return { cur, best: Math.max(best, cur) };
}
export function missedYesterday() {
  const today = todayISO(), y = addDaysISO(today, -1);
  return y >= firstDay() && dayHeld(y) === false && dayHeld(today) !== true;
}

/* ---------- Bilan ---------- */
export function weekStats(monday) {
  return cached("ws:" + monday, () => {
    const mins = { so: 0, fs: 0, fi: 0, cp: 0, mix: 0, dev: 0 };
    let done = 0, total = 0, planned = 0;
    const byDay = [];
    for (let i = 0; i < 7; i++) {
      const d = addDaysISO(monday, i);
      let dd = 0, dt = 0;
      for (const s of planDay(d).slots) if (isCounted(s)) { dt++; planned += s.dur; if (s.v) dd++; }
      const c = S.dayRec(d).c || {};
      for (const k in c) { const r = c[k]; if (r && r.v) mins[mins[r.m] !== undefined ? r.m : "mix"] += Number(r.min) || 0; }
      byDay.push({ d, done: dd, total: dt });
      done += dd; total += dt;
    }
    return { done, total, planned, mins, byDay, minutes: sum(Object.values(mins)) };
  });
}
/** Avancement de la semaine sur les lignes déjà passées (ou déjà cochées) : un lundi matin ne compte pas comme un échec. */
export function weekSoFar(monday) {
  const today = todayISO(), now = nowMin();
  let done = 0, due = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDaysISO(monday, i);
    for (const s of planDay(d).slots) {
      if (!isCounted(s)) continue;
      if (d < today || s.v || (d === today && s.start <= now)) { due++; if (s.v) done++; }
    }
  }
  return { done, due };
}
export function financeLag(today = todayISO()) {
  const t = doneBySubject(maxISO(startDate(), addDaysISO(today, -27)), today);
  const others = ["so", "fs", "cp"].map((m) => t[m]), avg = sum(others) / 3;
  return avg >= 60 && t.fi < 0.7 * avg ? { fi: t.fi, avg: Math.round(avg) } : null;
}
export function weekLoad(monday) {
  return cached("load:" + monday, () => {
    let m = 0;
    for (let i = 0; i < 7; i++) for (const s of planDay(addDaysISO(monday, i)).slots) if (isCounted(s)) m += s.timerMin || s.dur;
    return m;
  });
}
export function standardLoad(monday) {
  const types = ["entreprise", "entreprise", "entreprise", "cours", "cours", "samedi", "dimanche"];
  let m = 0;
  types.forEach((type, i) => {
    const d = addDaysISO(monday, i);
    for (const s of buildSlots(d, { type, matieres: [] })) if (!s.info && !s.opt) m += s.dur;
  });
  return m;
}
/** Semaine irréaliste : prévue nettement au-dessus de ce que tu tiens d'habitude. */
export function weekWarning(monday) {
  const load = weekLoad(monday), hist = [];
  for (let i = 1; i <= 4; i++) {
    const m = addDaysISO(monday, -7 * i);
    if (m < mondayISO(startDate())) break;
    const st = weekStats(m);
    if (st.minutes > 0) hist.push(st.minutes);
  }
  const rythme = hist.length >= 2;
  const limit = rythme ? Math.max(240, Math.round((sum(hist) / hist.length) * 1.3)) : standardLoad(monday) + 90;
  return load > limit ? { load, limit, rythme, avg: rythme ? Math.round(sum(hist) / hist.length) : null } : null;
}

/* ---------- Prévision « À ce rythme » ---------- */
export function programme() {
  let total = 0, learned = 0;
  const prev = S.pref("prevus", {}), per = {};
  for (const m of SUBJECTS) {
    const list = S.allChapters(m), n = Math.max(list.length, Number(prev[m]) || 0);
    const l = list.filter((c) => S.chapLearned(c)).length;
    per[m] = { total: n, learned: l };
    total += n; learned += l;
  }
  return { total, learned, per, pct: total ? learned / total : 0 };
}
/** Pour être à jour : tous les chapitres vus en cours appris avant les épreuves blanches (fin de la phase 2). */
export function catchUp(today = todayISO()) {
  const p = programme(), ph = (C.cal && C.cal.phases) || [];
  const target = (ph.find((x) => x.n === 2) || ph[ph.length - 1] || { au: objectif() }).au;
  const from = maxISO(today, firstDay()), weeks = Math.max(1, daysBetween(from, target) / 7);
  const remaining = p.total - p.learned;
  return { target, remaining, perWeek: remaining / weeks, weeks };
}
export function forecast() {
  const today = todayISO(), p = programme(), first = S.pref("premierJour", today);
  const since = daysBetween(first, today);
  const remaining = p.total - p.learned;
  if (!remaining) return { ...p, remaining, done: true };
  if (since < 7) return { ...p, remaining, wait: 7 - since };
  let recent = 0;
  for (const m of SUBJECTS) for (const c of S.allChapters(m)) { const st = S.chapState(c.id); if (st.s >= 2 && st.ap && st.ap > first && daysBetween(st.ap, today) < 28) recent++; }
  const weeks = Math.min(4, since / 7), perWeek = recent / weeks;
  if (!perWeek) return { ...p, remaining, perWeek: 0 };
  const finish = addDaysISO(today, Math.ceil((remaining / perWeek) * 7));
  return { ...p, remaining, perWeek, finish, margin: daysBetween(finish, objectif()) };
}

/* ---------- « Pourquoi ça a changé » ---------- */
export function adjustments() {
  const today = todayISO(), vu = S.pref("vu", {}), out = [];
  for (const [id, mv] of Object.entries(liveMoves())) {
    if (!mv || vu["mv:" + id] || !mv.created || Date.now() - mv.created > 8 * 864e5) continue;
    const r = { id, ...mv };
    if (ACTIVE.has(mv.status) && mv.to >= today && moveAlive(r)) {
      out.push({ id: "mv:" + id, kind: "move", mv: r, text: `${mv.cause === "imprevu" ? "Libéré par un imprévu" : "Pas fait"} le ${fmtDay(mv.fromDate, { short: true })} : « ${mv.title} ». Nouvelle place : ${relDay(mv.to)} à ${fh(mv.at)}.` });
    } else if (mv.status === "sans-place" && !S.checkOf(mv.fromDate, mv.slotId)) {
      out.push({ id: "mv:" + id, kind: "noplace", mv: r, text: `Pas fait le ${fmtDay(mv.fromDate, { short: true })} : « ${mv.title} ». Aucune place libre dans les 15 jours (au plus 45 min ajoutées par jour) : la ligne reste en retard.` });
    }
  }
  const info = dayInfo(today);
  if (info.energy === "ko" && !vu["ko:" + today]) out.push({ id: "ko:" + today, kind: "ko", text: "Ce soir : version minimum de 5 min (K.O.). Elle compte comme une séance tenue." });
  const cp = controlPlan();
  for (const id in cp.byCtrl) {
    const b = cp.byCtrl[id], c = b.c;
    // Devoir fini en avance : on dit ce qui a été libéré, avec Annuler.
    if (b.fini) {
      const fid = "fini:" + id + ":" + b.fini, fr = b.freed.filter((k) => k.slice(0, 10) >= today);
      if (!vu[fid] && c.date >= today) out.push({ id: fid, kind: "fini", ctrl: id, text: `${cap(ctrlLabel(c))} ${b.auto ? `noté fini (séance cochée le ${fmtDay(b.fini, { shortDay: true, short: true })})` : ctrlType(c) === "devoir" ? "fini en avance" : "préparé en avance"}${fr.length ? ` : ${plural(fr.length, "séance libérée", "séances libérées")} (${fr.map((k) => fmtDay(k.slice(0, 10), { shortDay: true, short: true })).join(", ")}), ${fr.length > 1 ? "qui redeviennent des séances" : "qui redevient une séance"} de révision` : ""}.` });
      continue;
    }
    const vid = "ctrl:" + id + ":" + (c.at || 0);
    if (vu[vid] || c.date < today || daysBetween(today, c.date) > prepOf(c).days) continue;
    const live = b.keys.filter((k) => !cp.slots[k].ign && k.slice(0, 10) >= today);
    const vei = b.veille && !b.veille.ign && b.veille.date >= today ? b.veille : null, deb = b.debrief && !b.debrief.ign ? b.debrief : null;
    if (!live.length && !vei && !deb) continue;
    const sw = live.filter((k) => { const s = planDay(k.slice(0, 10)).slots.find((x) => x.key === k); return s && s.rotSubject; }).length;
    const parts = [];
    if (live.length) parts.push(`${plural(live.length, "séance")} de préparation (${live.map((k) => fmtDay(k.slice(0, 10), { shortDay: true, short: true })).join(", ")})${sw ? `, dont ${sw} prise${sw > 1 ? "s" : ""} sur la rotation` : ""}`);
    if (vei) parts.push("la veille, 15 min facultatives pour relire");
    if (deb) parts.push("le jour J, un débrief de 15 min");
    out.push({ id: vid, kind: "ctrl", keys: [...live, ...[vei, deb].filter(Boolean).map((x) => x.key)], text: `${cap(ctrlLabel(c))} ${whenTxt(c.date)} : ${parts.join(" ; ")}.` });
  }
  const mon = mondayISO(today), cr = carryForWeek(mon);
  if (cr && Object.keys(cr.out).length && !vu["carry:" + mon]) out.push({ id: "carry:" + mon, kind: "carry", monday: mon, text: `Période chargée : ${fmtDur(sum(Object.values(cr.out)))} reportées au week-end${cr.rest ? `, ${fmtDur(cr.rest)} abandonnées (au plus 45 min ajoutées par jour)` : ""}.` });
  for (const [impId, r] of Object.entries(info.rec.imp || {})) {
    if (!r || r.undone || vu["imp:" + impId]) continue;
    const n = (r.slots || []).length, k = (r.moves || []).length;
    const when = r.scope === "soir" ? "ce soir" : r.scope === "semaine" ? "cette semaine" : (r.scope === "date" || r.scope === "decale") && r.date ? whenTxt(r.date) + (r.from && r.to ? ` de ${fh(r.from)} à ${fh(r.to)}` : r.from ? ` à partir de ${fh(r.from)}` : "") : "aujourd'hui";
    const nm = Object.keys(r.prev || {}).length, tail = `${k ? `, ${plural(k, "séance replacée", "séances replacées")}` : ""}.`;
    out.push({ id: "imp:" + impId, kind: "imp", impId, day: today, text: r.scope === "decale"
      ? `${cap(when)} : retour à ${fh(r.ret)}${nm ? `, ${plural(nm, "créneau décalé", "créneaux décalés")}` : ""}${n ? `, ${plural(n, "créneau libéré", "créneaux libérés")}` : ""}${tail}`
      : `Imprévu ${when} : ${plural(n, "créneau libéré", "créneaux libérés")}${tail}` });
  }
  const lag = financeLag(today);
  if (lag && !vu["lag:" + mon]) out.push({ id: "lag:" + mon, kind: "lag", text: `La finance reste en retrait (${fmtDur(lag.fi)} sur 4 semaines contre ${fmtDur(lag.avg)} en moyenne pour les autres matières) : la rotation lui donne la priorité.` });
  return out;
}

/* ---------- Ménage : les vieux reports et les messages déjà vus ne s'accumulent pas toute l'année ---------- */
export function prune() {
  const today = todayISO(), lim = addDaysISO(today, -30), out = { moves: 0, vu: 0 };
  const mv = liveMoves(), keys = Object.keys(mv);
  if (keys.length > 120) {
    const keep = {};
    for (const k of keys) { const r = mv[k]; if (r && ((r.fromDate || "") >= lim || (r.to || "") >= addDaysISO(today, -7))) keep[k] = r; }
    out.moves = keys.length - Object.keys(keep).length;
    if (out.moves) Store.replace("moves", { m: keep });
  }
  const pr = S.prefs(), vu = pr.vu || {}, vk = Object.keys(vu);
  if (vk.length > 200) {
    const keep = {};
    for (const k of vk) { const m = k.match(/\d{4}-\d{2}-\d{2}/); if (!m || m[0] >= lim) keep[k] = vu[k]; }
    out.vu = vk.length - Object.keys(keep).length;
    if (out.vu) Store.replace("prefs", { ...pr, vu: keep });
  }
  return out;
}

/* ---------- Activité ouverte par chaque ligne ---------- */
export function activityOf(s) {
  if (s.prep && s.kind !== "carnet") return s.chapter ? { view: "chapitre", id: s.chapter } : { view: "reviser", tab: "chapitres", m: SUBJECTS.includes(s.subject) ? s.subject : null };
  switch (s.kind) {
    case "flashcards": return { view: "reviser", tab: "pile" };
    case "calcul": return { view: "reviser", tab: "calcul" };
    case "seance": case "rattrapage": case "ciblee": case "espacee": {
      const m = SUBJECTS.includes(s.subject) ? s.subject : null;
      const ch = s.chapter || (m && nextChapter(m) ? nextChapter(m).id : null);
      return ch ? { view: "chapitre", id: ch } : { view: "reviser", tab: "chapitres", m };
    }
    case "exercices": case "annale": case "chrono": return { view: "reviser", tab: "sujets", m: s.subject };
    case "autotest": return { view: "autotest", date: s.date };
    case "carnet": return { view: "reviser", tab: "erreurs" };
    case "chaud": return s.needSubjects ? { view: "daytype", date: s.date } : null;
    case "postit": return { view: "planning", date: s.nextDate };
    default: return null;
  }
}

/** « C'est fini » : un devoir rendu prêt (ou une préparation terminée) avant la date libère les séances qui restaient. */
export function finishControl(id, on = true, date = null) {
  // « Pas fini » enregistre false : cocher une séance ne le marque plus fini tout seul. Renvoie l'ancienne valeur (pour Annuler).
  const prev = (allControls().find((c) => c.id === id) || {}).fini;
  S.putControl(id, on ? { fini: date || todayISO(), nf: null } : { fini: false, nf: Date.now() });
  return prev === undefined ? null : prev;
}
export const setFini = (id, v) => S.putControl(id, { fini: v === undefined ? null : v });
/** Après avoir coché une séance de devoir : le devoir passe « fini » tout seul ; on le dit, avec « Pas fini ». */
export function finishedByCheck(s) {
  const pp = s && s.prep;
  if (!pp || pp.type !== "devoir") return null;
  const b = controlInfo(pp.ctrl);
  if (!b || !b.auto) return null;
  return { ctrl: pp.ctrl, c: b.c, freed: b.freed.filter((k) => k > s.key).length };
}
