// Verdict · horaires d'un profil : pour chaque date, les créneaux de travail (séances, annales…)
// et les blocs fixes (travail, cours, repas, sport, soirée libre). Aucune séance ne chevauche un bloc fixe.
// Un profil a une suite de périodes datées (« à partir du … ») : changer d'horaires ne touche jamais au passé.
import { C, isFreeDay, freeDayNote, noCourseCal, courseDays, sujetZeroOn, examOn, subjUE, subjName, exams } from "./content.js";
import * as S from "./state.js";
import * as Cl from "./classe.js";
import { hm, mm, dowISO, mondayISO, addDaysISO } from "./util.js";

export const KIND = {
  seance: "Séance", chaud: "À chaud", devoirs: "Devoirs", annales: "Annales", rattrapage: "Rattrapage", epreuve: "Épreuve",
  mix: "Mix", cartes: "Cartes", alternance: "Recherche d'alternance", blanc: "DST blanc", zero: "Sujet zéro", extra: "Séance en plus",
};
export const STUDY = new Set(Object.keys(KIND));
const FIXED_T = new Set(["bloc", "repas", "sport", "libre", "examen"]);

/** Période (modèle d'horaires) en vigueur à une date. */
export function periodAt(prof, d) {
  let cur = null;
  for (const p of prof.periodes) if (p.du <= d) cur = p;
  return cur || prof.periodes[0] || null;
}
export function modelAt(prof, d) {
  const p = periodAt(prof, d);
  if (!p) return null;
  return typeof p.modele === "string" ? prof.modeles[p.modele] || null : p.modele || null;
}
export const modelName = (prof, d) => { const m = modelAt(prof, d); return (m && m.nom) || "Mes horaires"; };

export const inConge = (prof, d) => prof.conges.find((c) => d >= c.du && d <= c.au) || null;
/** Semaine sans cours : calendrier de la classe, ou réglage personnel pour la semaine. */
export function noCourse(prof, d) {
  // Réglage de la classe d'abord, puis l'ancien réglage personnel, puis le calendrier.
  if (Cl.coursAnnules(d)) return true;
  const mon = mondayISO(d), cl = Cl.semaine(mon), ov = cl != null ? cl : (prof.cfg.sansCours || {})[mon];
  if (ov === 1) return true;
  if (ov === 0) return false;
  return noCourseCal(d);
}

/** Type de journée : libre, conge, cours, semaine, samedi, dimanche. */
export function dayType(prof, d) {
  if (isFreeDay(d) || (prof.cfg.libres || {})[d]) return "libre";
  const wd = dowISO(d);
  if (wd === 5) return "samedi";
  if (wd === 6) return "dimanche";
  if (inConge(prof, d)) return "conge";
  if (courseDays().includes(wd)) {
    // Journée déjà figée : une info de classe reçue en cours de route ne défait pas le plan du jour.
    const fz = Object.keys(S.dayRec(d).p || {});
    if (fz.some((k) => /^(chaud|devoirs)-/.test(k))) return "cours";
    if (!fz.length && !noCourse(prof, d)) return "cours";
  }
  return "semaine";
}
export const DAY_LABEL = { libre: "Jour libre", conge: "Congé", cours: "Cours", semaine: "Semaine", samedi: "Samedi", dimanche: "Dimanche" };

const mk = (x, d, i) => {
  const start = hm(x.debut), end = Math.max(start + 5, x.fin === "23:59" ? 24 * 60 - 1 : hm(x.fin));
  return { id: (x.id || x.t) + "-" + x.debut.replace(":", ""), t: x.t, kind: STUDY.has(x.t) ? x.t : null, titre: x.titre || KIND[x.t] || "", start, end, dur: end - start, date: d, leger: !!x.leger, m: x.m || null, i, extra: !!x.extraId, extraId: x.extraId || null };
};
const overlap = (a, b) => a.start < b.end && b.start < a.end;

/** Les créneaux d'une date pour le profil actif (triés par heure). */
export function frame(prof, d) {
  const type = dayType(prof, d);
  if (type === "libre") return { type, note: freeDayNote(d), items: [], slots: [], blocks: [] };
  const model = modelAt(prof, d);
  let raw = [];
  if (model && model.jours) {
    const j = model.jours;
    raw = (j[type] || (type === "cours" ? j.semaine : type === "conge" ? null : null) || []).map((x) => ({ ...x }));
    if (type === "conge" && !j.conge) raw = defaultConge();
  }
  // Cours annulés : on est libre dans la journée, seuls les créneaux du soir restent.
  if (type === "semaine" && Cl.coursAnnules(d)) raw = raw.filter((x) => x.t !== "bloc");
  const wd = dowISO(d);
  // Déjeuner du week-end modifiable.
  const dej = prof.cfg.dejWE;
  if (dej && (type === "samedi" || type === "dimanche")) raw = raw.map((x) => (x.t === "repas" && /déjeuner/i.test(x.titre || "") ? { ...x, debut: dej.debut, fin: dej.fin } : x));
  // Créneaux fixes communs à tous les modèles du profil (sport…).
  for (const f of prof.fixes) if ((!f.du || (f.du <= d && d < f.avant)) && (f.jours || []).includes(wd) && !raw.some((x) => x.t === f.t && x.debut === f.debut)) raw.push({ t: f.t, titre: f.titre, debut: f.debut, fin: f.fin });
  // Séances ajoutées à la main (semaine surchargée).
  for (const [id, x] of Object.entries((prof.cfg.extra || {})[d] || {})) if (x && !x.x) raw.push({ t: "extra", debut: x.debut, fin: x.fin, m: x.m || null, extraId: id });
  // Créneau « cartes » du soir : seulement si le profil a choisi d'y faire ses cartes (sinon elles vont dans une séance).
  if (S.pref("cartes", "debut") !== "soir") raw = raw.filter((x) => x.t !== "cartes");
  let items = raw.map((x, i) => mk(x, d, i));
  // Épreuve officielle ce jour-là : rien pendant l'épreuve.
  const ex = examOn(d);
  if (ex) {
    const b = mk({ t: "examen", titre: `Épreuve ${subjUE(ex.m)} · ${subjName(ex.m)}`, debut: ex.debut || "09:30", fin: ex.fin || "12:30" }, d, 99);
    items = items.filter((x) => !(x.kind && (overlap(x, b) || x.start < b.end))).concat(b);
  }
  // Sujet zéro 2027 : 3 h en conditions d'examen, le matin en semaine, à la place du créneau du week-end.
  const z = sujetZeroOn(d);
  if (z) {
    const host = items.find((x) => x.kind === "epreuve" || x.kind === "annales");
    const zs = host ? { ...host, id: "zero-" + host.id, kind: "zero", t: "zero", titre: KIND.zero, m: z.m, end: Math.max(host.end, host.start + 180) } : mk({ t: "zero", debut: "09:30", fin: "12:30", m: z.m }, d, 98);
    zs.dur = zs.end - zs.start; zs.m = z.m;
    items = items.filter((x) => x !== host && !(x.kind && overlap(x, zs))).concat(zs);
  }
  // Les séances ne chevauchent jamais un bloc fixe : on rogne, ou on retire.
  const blocks = items.filter((x) => FIXED_T.has(x.t) && !x.leger);
  const slots = [];
  for (const s of items.filter((x) => x.kind).sort((a, b) => a.start - b.start)) {
    let { start, end } = s;
    for (const b of blocks) if (start < b.end && b.start < end) { if (b.start <= start) start = b.end; else end = b.start; }
    if (end - start >= 10) slots.push({ ...s, start, end, dur: end - start });
  }
  items.sort((a, b) => a.start - b.start);
  return { type, model, items, slots, blocks: items.filter((x) => !x.kind) };
}
function defaultConge() {
  return [{ t: "seance", debut: "09:30", fin: "12:30" }, { t: "repas", titre: "Déjeuner", debut: "12:30", fin: "13:30" }, { t: "seance", debut: "14:30", fin: "16:00" }];
}
export const slotTime = (s) => `${mm(s.start).replace(":", "h")}-${mm(s.end).replace(":", "h")}`;
export const fmtH = (n) => { const t = mm(n); return t.endsWith(":00") ? t.slice(0, 2).replace(/^0/, "") + "h" : t.replace(/^0/, "").replace(":", "h"); };

/* ---------- Construire un emploi du temps à partir des réponses (« Créer mon profil ») ---------- */
// r = { prenom, situation: "entreprise" | "sans", travail: {debut, fin}, dejeuner: {debut, fin}, diner: {debut, fin},
//       dejWE: {debut, fin}, fixes: [{titre, jours, debut, fin}], soir: "18:00", libreSoir: "20:30", weMatin: "09:00", maxH: 15 }
export function buildModel(r) {
  const T = (m) => mm(Math.max(0, Math.min(24 * 60 - 1, m)));
  const travail = r.travail || { debut: "09:00", fin: "17:00" }, diner = r.diner || { debut: "19:30", fin: "20:30" };
  const dej = r.dejeuner || { debut: "12:30", fin: "13:30" }, dejWE = r.dejWE || dej;
  const libre = r.libreSoir ? hm(r.libreSoir) : 22 * 60;
  const eve = [{ t: "repas", titre: "Dîner", debut: diner.debut, fin: diner.fin }];
  if (libre < 24 * 60 - 30) eve.push({ t: "libre", titre: "Soirée libre", debut: T(libre), fin: "23:59" });
  // Séance du soir : au créneau préféré, au moins 30 min après le travail, avant ou après le dîner.
  const pref = hm(r.soir || "18:00");
  const evening = (endWork, len) => {
    let st = Math.max(pref, endWork + 30), en = st + len;
    const dS = hm(diner.debut), dE = hm(diner.fin);
    if (st < dE && dS < en) { if (dS - st >= 40) en = dS; else { st = dE + 10; en = st + len; } }
    if (en > libre) { en = libre; }
    return en - st >= 30 ? { debut: T(st), fin: T(en) } : null;
  };
  const sem = [];
  if (r.situation === "sans") {
    sem.push({ t: "seance", debut: "09:30", fin: "12:30" }, { t: "repas", titre: "Déjeuner", debut: dej.debut, fin: dej.fin }, { t: "seance", debut: T(Math.max(hm(dej.fin), 14 * 60)), fin: "17:00" }, { t: "alternance", debut: "17:00", fin: "17:45" });
    const c = evening(17 * 60 + 45, 15); if (c) sem.push({ t: "cartes", debut: c.debut, fin: T(hm(c.debut) + 15) });
  } else {
    sem.push({ t: "bloc", titre: "Travail", debut: travail.debut, fin: travail.fin });
    const s = evening(hm(travail.fin), 60); if (s) sem.push({ t: "seance", ...s });
  }
  const cfin = hm((C.cal && C.cal.cours && C.cal.cours.fin) || "17:00");
  const cours = [{ t: "bloc", titre: "Cours", debut: (C.cal && C.cal.cours && C.cal.cours.debut) || "09:00", fin: T(cfin) }];
  const ch = evening(cfin, 60);
  if (ch) { cours.push({ t: "chaud", debut: ch.debut, fin: T(hm(ch.debut) + 15) }); if (hm(ch.fin) - hm(ch.debut) >= 40) cours.push({ t: "devoirs", debut: T(hm(ch.debut) + 15), fin: ch.fin }); }
  const am = hm(r.weMatin || "09:00");
  const sam = [{ t: "annales", debut: T(am), fin: T(am + 210) }, { t: "repas", titre: "Déjeuner", debut: dejWE.debut, fin: dejWE.fin }, { t: "rattrapage", debut: T(Math.max(14 * 60 + 30, hm(dejWE.fin) + 15)), fin: T(Math.max(14 * 60 + 30, hm(dejWE.fin) + 15) + 90) }];
  const dim = [{ t: "epreuve", debut: T(Math.max(am, 9 * 60 + 30)), fin: T(Math.max(am, 9 * 60 + 30) + 180) }, { t: "repas", titre: "Déjeuner", debut: dejWE.debut, fin: dejWE.fin }, { t: "rattrapage", debut: T(Math.max(15 * 60, hm(dejWE.fin) + 15)), fin: T(Math.max(15 * 60, hm(dejWE.fin) + 15) + 60) }, { t: "mix", debut: "17:30", fin: "18:30" }];
  const conge = [{ t: "seance", debut: "09:30", fin: "12:30" }, { t: "repas", titre: "Déjeuner", debut: dej.debut, fin: dej.fin }, { t: "seance", debut: T(Math.max(14 * 60 + 30, hm(dej.fin) + 15)), fin: "16:00" }];
  const jours = { semaine: [...sem, ...eve], cours: [...cours, ...eve], samedi: [...sam, ...eve], dimanche: [...dim, ...eve], conge: [...conge, ...eve] };
  // Créneaux fixes (sport, activités) : blocs aux jours donnés.
  const fixes = (r.fixes || []).filter((f) => f && f.debut && f.fin && (f.jours || []).length).map((f) => ({ t: "sport", titre: f.titre || "Créneau fixe", jours: f.jours, debut: f.debut, fin: f.fin }));
  // Plafond d'heures par semaine : on retire d'abord les rattrapages, puis on raccourcit les séances.
  const maxMin = Math.max(3, Number(r.maxH) || 20) * 60;
  const weekMin = () => {
    const per = (arr) => arr.filter((x) => STUDY.has(x.t)).reduce((a, x) => a + hm(x.fin) - hm(x.debut), 0);
    return 3 * per(jours.semaine) + 2 * per(jours.cours) + per(jours.samedi) + per(jours.dimanche);
  };
  const cut = [
    () => { jours.dimanche = jours.dimanche.filter((x) => x.t !== "rattrapage"); },
    () => { jours.samedi = jours.samedi.filter((x) => x.t !== "rattrapage"); },
    () => { const a = jours.samedi.find((x) => x.t === "annales"); if (a) a.fin = T(hm(a.debut) + 150); },
    () => { for (const x of jours.semaine) if (x.t === "seance" && hm(x.fin) - hm(x.debut) > 45) x.fin = T(hm(x.debut) + 45); },
    () => { const a = jours.samedi.find((x) => x.t === "annales"); if (a) a.fin = T(hm(a.debut) + 120); },
    () => { jours.dimanche = jours.dimanche.filter((x) => x.t !== "mix"); },
  ];
  for (const f of cut) { if (weekMin() <= maxMin) break; f(); }
  return { model: { nom: r.situation === "sans" ? "Sans entreprise" : "Mes horaires", situation: r.situation === "sans" ? "sans" : "entreprise", jours }, fixes, weekMin: weekMin() };
}
/** Minutes de séances prévues dans une semaine (affichage). */
export function weekMinutes(prof, monday) {
  let n = 0;
  for (let i = 0; i < 7; i++) n += frame(prof, addDaysISO(monday, i)).slots.reduce((a, s) => a + s.dur, 0);
  return n;
}
export { exams };
