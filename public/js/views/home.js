// Verdict · écran Aujourd'hui : compte à rebours et phrase du jour, carte « Prochaine étape »,
// programme de la semaine (jours, avancement) et checklist du jour avec « Lancer » sur chaque ligne.
import * as P from "../plan.js";
import * as S from "../state.js";
import * as Timer from "../timer.js";
import * as K from "../srs.js";
import { C, SUBJECTS, subjName, subjShort, objectif, phaseOf, loadAll, examWindow, examMode } from "../content.js";
import { ring, toast, jumpTo } from "../ui.js";
import * as Tro from "../trophees.js";
import * as X from "../calcul.js";
import { h, icon, todayISO, nowMin, daysBetween, fmtDay, relDay, fh, fmtDur, mondayISO, addDaysISO, cap, plural, maxISO, dowISO } from "../util.js";
import { motivation } from "../phrases.js";
import { startDate } from "../content.js";
import { V, go, openActivity, render } from "./shared.js";
import { openStudy } from "./cards.js";
import { courseSheet } from "./parts.js";
import { startSlot, imprevuSheet, dot, autotestSheet, controlSheet, primaryOf, hintFor, chLab, saveControlNote, undoControlNote, isLate, afterCheck, expressFor, offerBox, slotChapter, whyOf } from "./parts.js";

export function examDates() {
  const p = S.pref("epreuves", {});
  return (C.cal.epreuves || []).map((e) => { const mine = p[e.m] && p[e.m].date; return { m: e.m, date: mine || e.date || null, duree: (p[e.m] && p[e.m].duree) || e.duree || 180, provisoire: !mine && !!e.provisoire }; });
}

function examChips(today) {
  const exams = examDates().filter((e) => e.date && e.date >= today);
  if (!exams.length) return null;
  const w = examWindow(), until = daysBetween(today, w.start);
  const mode = examMode(today) ? h("span", { class: "exam-chip on", title: "Annales ciblées et déjà tombé à la place des séances ; plus de nouvelles cartes." }, icon("bolt", 13), "Mode examens")
    : until > 0 && until <= 45 ? h("span", { class: "exam-chip", title: "15 jours avant les épreuves : plus de nouveau chapitre, des annales ciblées et le déjà tombé." }, icon("bolt", 13), `Mode examens dans ${plural(until, "jour")}`) : null;
  // Même date pour toutes (date provisoire) : une seule puce discrète.
  if (exams.length > 1 && exams.every((e) => e.date === exams[0].date)) {
    const e = exams[0];
    return h("div", { class: "exams" }, mode, h("span", { class: "exam-chip" }, icon("flag", 13), `Épreuves · ${fmtDay(e.date, { short: true, weekday: false })} · J-${daysBetween(today, e.date)}${exams.some((x) => x.provisoire) ? " · date provisoire" : ""}`));
  }
  return h("div", { class: "exams" }, mode, exams.map((e) => h("span", { class: "exam-chip m-" + e.m }, dot(e.m), `${subjShort(e.m)} · J-${daysBetween(today, e.date)}${e.provisoire ? " (prov.)" : ""}`)));
}
function hero(today) {
  const first = examWindow().first, left = Math.max(0, daysBetween(today, first)), firstTxt = fmtDay(first, { weekday: false });
  const ph = phaseOf(today), prog = P.programme();
  return h("section", { class: "hero" },
    h("div", { class: "hero-l" },
      h("p", { class: "hero-ph" }, ph.nom + " · " + ph.court.toLowerCase()),
      h("div", { class: "cd" }, h("b", null, String(left)), h("span", null, left > 1 ? `jours avant le ${firstTxt}` : left === 1 ? `jour avant le ${firstTxt}` : "C'est le jour J")),
      h("p", { class: "hero-q" }, motivation(today)),
      examChips(today)),
    h("div", { class: "hero-r" }, ring(prog.pct, 132, 11, `${prog.learned} chapitres appris sur ${prog.total}`, `${prog.learned}/${prog.total} appris`)));
}
function energyBanner(day, now) {
  if (now < 17 * 60 || day.info.energy) return null;
  const eve = day.slots.find((s) => P.isCounted(s) && !s.v && s.start >= P.EVENING);
  if (!eve) return null;
  const pick = (e) => { S.setEnergy(day.date, e); if (e === "ko") toast("Ce soir : version minimum de 5 min. Elle compte comme une séance tenue.", { undo: () => S.setEnergy(day.date, null) }); };
  return h("section", { class: "energy" },
    h("p", null, h("b", null, "Ce soir, comment ça va ?")),
    h("div", { class: "energy-btns" },
      h("button", { type: "button", class: "btn", on: { click: () => pick("forme") } }, icon("sun", 18), "En forme"),
      h("button", { type: "button", class: "btn", on: { click: () => pick("normal") } }, "Normal"),
      h("button", { type: "button", class: "btn", on: { click: () => pick("ko") } }, icon("moon", 18), "K.O.")));
}

function nextUp(today) {
  for (let i = 1; i <= 7; i++) {
    const d = addDaysISO(today, i), t = P.planDay(d).slots.find(P.isCounted);
    if (t) return `${cap(relDay(d))} : ${t.label}, à ${fh(t.start)}.`;
  }
  return "";
}
/** La ligne « maintenant » du programme : celle en cours, sinon la prochaine, sinon la plus en retard.
 *  On peut revenir sur un créneau d'avant pas fini (V.nowFocus), et un minuteur lancé garde sa ligne. */
function nowTarget(day, now) {
  const left = day.slots.filter((s) => P.isCounted(s) && !s.v);
  if (!left.length) return null;
  let t = left.find((s) => s.end > now), late = false;
  if (!t) { t = left[0]; late = true; }
  const cur = t;
  const pinned = left.find((s) => Timer.isRunning(s.key)) || (V.nowFocus && V.nowFocus.date === day.date ? left.find((s) => s.key === V.nowFocus.key) : null);
  if (pinned && pinned !== cur) return { t: pinned, late: pinned.end <= now, back: cur, before: null };
  const before = left.filter((s) => s.start < t.start && s.end <= now);
  return { t, late, back: null, before: before[before.length - 1] || null };
}
const slotTag = (s) => { const u = s.chapter ? S.chapterById(s.chapter) : null; return fh(s.start) + " · " + (u ? "Ch. " + u.num : s.label); };
/** La ligne « maintenant », dépliée dans le programme : ce qu'il faut faire et les boutons pour le faire. */
function nowRow(nw, day, today, now) {
  const { t, late } = nw;
  const running = Timer.isRunning(t.key);
  const act = P.activityOf(t), pa = primaryOf(t), trig = S.ruleFor(day.info.type);
  const done = () => { S.setCheck(t.date, t, t.ko ? 2 : 1); if (running) Timer.stop(); if (!afterCheck(t)) toast("Ligne cochée.", { undo: () => S.setCheck(t.date, t, 0) }); };
  const id = "cl-" + t.key.replace(/[^a-z0-9]/gi, "-");
  return h("li", { class: `cl-row now-row m-${SUBJECTS.includes(t.subject) ? t.subject : "mix"}${late ? " late" : ""}` },
    h("input", { class: "chk", type: "checkbox", id, checked: false, "aria-label": "Fait : " + t.label, on: { change: (e) => { if (e.target.checked) done(); } } }),
    h("div", { class: "cl-body" },
      h("p", { class: "now-lab" }, nw.back ? "Créneau d'avant" : late ? "En retard" : t.start <= now ? "En ce moment" : "Prochaine étape", " · ", fh(t.start), "–", fh(t.end)),
      h("label", { class: "cl-t now-t", for: id }, dot(t.subject), h("span", { class: "cl-l" }, t.label)),
      t.why ? h("p", { class: "why" }, icon("sync", 13), whyOf(t)) : null,
      h("p", { class: "cl-sub" }, t.ko ? "Version minimum : 5 minutes, ou 10 flashcards. Elle compte comme une séance tenue." : subOf(t, today) || t.desc),
      t.ko ? null : hintFor(t, { open: true }),
      t.ko ? null : offerBox(t),
      h("div", { class: "acts" },
        running ? h("span", { class: "badge run" }, icon("timer", 14), "Minuteur en cours") : h("button", { type: "button", class: "btn primary", on: { click: pa.run } }, icon(pa.ic, 16), pa.label),
        !running && !pa.timer && pa.ic !== "check" ? h("button", { type: "button", class: "btn sm", on: { click: () => startSlot(t, false) } }, icon("timer", 15), "Minuteur " + fmtDur(t.timerMin)) : null,
        !running && t.min5 && !t.ko ? h("button", { type: "button", class: "btn sm", on: { click: () => startSlot(t, true) } }, "Version 5 min") : null,
        act && (pa.timer || running) ? h("button", { type: "button", class: "btn sm", on: { click: () => openActivity(act, () => autotestSheet(t)) } }, icon("open", 15), act.view === "chapitre" ? "Ouvrir le chapitre" : "Ouvrir") : null,
        pa.ic !== "check" ? h("button", { type: "button", class: "btn sm", on: { click: done } }, icon("check", 15), "C'est fait") : null,
        h("button", { type: "button", class: "btn sm ghost", on: { click: imprevuSheet } }, icon("bolt", 15), "Imprévu")),
      nw.before ? h("p", { class: "now-nav" }, h("button", { type: "button", class: "link-btn", on: { click: () => { V.nowFocus = { date: day.date, key: nw.before.key }; render(); } } }, icon("sync", 13), `Revenir au créneau d'avant (${slotTag(nw.before)})`)) : null,
      nw.back && !running ? h("p", { class: "now-nav" }, h("button", { type: "button", class: "link-btn", on: { click: () => { V.nowFocus = null; render(); } } }, icon("sync", 13), `Revenir au créneau actuel (${slotTag(nw.back)})`)) : null,
      trig ? h("p", { class: "trig" }, h("button", { type: "button", class: "link-btn trig-b", title: "Modifier mes règles de départ", on: { click: () => go("plus", { section: "regle" }) } }, icon("bolt", 13), trig)) : null));
}

/** Retard restant (H3) et note du jour (rappels du calendrier), en une ligne. */
function retardCard(today) {
  const note = (P.dayInfo(today).note || "").trim();
  const filled = Object.keys(S.pref("inventaire", null) || {}).length > 0;
  const mins = P.retardMinutes(), tot = Object.values(mins).reduce((a, b) => a + b, 0);
  const fmt = (m) => (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") : "") : m + " min");
  const parts = [];
  if (note) parts.push(h("p", { class: "day-note" }, icon("flag", 14), note));
  // Jour de cours (A5) : le Mode cours du chapitre en cours, et « le cours a avancé ».
  const di = P.dayInfo(today);
  if (di.type === "cours" && di.matieres.length) {
    const chOf = (m) => { const lim = K.courseLimit(m), u = lim ? S.chapterById(lim) : null; return u ? (u.parent ? S.chapterById(u.parent) : u) : P.nextChapter(m); };
    parts.push(h("p", { class: "day-note" }, icon("book", 14), h("b", null, "Cours aujourd'hui : "),
      di.matieres.map((m) => { const c = chOf(m); return c ? h("button", { type: "button", class: "link-btn", on: { click: () => { V.rev.ctab = "cours"; go("reviser", { tab: "chapitres", chapter: c.id }); } } }, `Mode cours · ${subjShort(m)} ch. ${c.num || ""}`) : null; }),
      " ", h("button", { type: "button", class: "link-btn", on: { click: () => courseSheet(di.matieres) } }, "Le cours a avancé ?")));
  }
  if (tot) parts.push(h("p", { class: "day-note" }, icon("sync", 14), h("b", null, "Reprise de tout le programme : "), Object.entries(mins).map(([m, v]) => `${subjShort(m)} ${fmt(v)}`).join(" · "), " ", h("button", { type: "button", class: "link-btn", on: { click: () => go("plus", { section: "inventaire" }) } }, filled ? "Mettre à jour" : "Cocher ce qui est déjà fait")));
  // G3 : des faits et des choix, pas de conseil.
  const ov = P.weekOverload();
  if (ov) {
    const lab = (t) => `${subjShort(t.m)} · ${t.u.num ? "ch. " + t.u.num : t.u.titre} · ${t.label.toLowerCase()}`;
    parts.push(h("details", { class: "day-note over" }, h("summary", null, icon("sync", 14), h("b", null, "Reprise cette semaine : "), `${ov.cap ? fmt(ov.cap) : "rien (pas de créneau Reprise libre)"} sur ${fmt(ov.total)} restantes.`),
      ov.next.length ? h("p", { class: "small" }, "Part la semaine prochaine : " + ov.next.map(lab).join(" ; ") + (ov.later > 0 ? ` ; puis ${ov.later} autre${ov.later > 1 ? "s" : ""} tâche${ov.later > 1 ? "s" : ""} après.` : ".")) : null));
  }
  for (const th of P.deadlineThreats()) {
    const act = (k) => { const r = P.threatChoice(th, k); toast(r || "Plus de dimanche libre avant la date limite."); };
    parts.push(h("div", { class: "day-note over" }, icon("flag", 14),
      h("span", null, h("b", null, `Reprise ${subjShort(th.m).toLowerCase()} pas finie à la date limite : `), `${fmtDay(th.lim, { short: true })}${th.shifted ? ` (décalée de ${th.shifted} sem.)` : ""}, il manque ${fmt(th.miss)}. Ton choix :`),
      h("div", { class: "btns" },
        h("button", { type: "button", class: "btn sm", on: { click: () => act("tampon") } }, "1 h de reprise en plus le dimanche"),
        h("button", { type: "button", class: "btn sm", on: { click: () => act("mix") } }, "Alléger une séance Mix (cartes)"),
        h("button", { type: "button", class: "btn sm ghost", on: { click: () => act("decaler") } }, "Décaler la date d'une semaine"))));
  }
  return parts.length ? h("div", { class: "day-notes" }, parts) : null;
}

function adjustCard() {
  const items = P.adjustments();
  if (!items.length) return null;
  const undo = (it) => {
    if (it.kind === "move") S.putMove(it.mv.id, { status: "annule" });
    else if (it.kind === "ko") S.setEnergy(todayISO(), "normal");
    else if (it.kind === "ctrl") S.setPref("ignoreCtrl", Object.fromEntries((it.keys || []).map((k) => [k, 1])));
    else if (it.kind === "carry") S.setPref("noCarry", { [it.monday]: 1 });
    else if (it.kind === "imp") P.imprevuUndo(it.day, it.impId);
    else if (it.kind === "fini") P.finishControl(it.ctrl, false);
  };
  // Discret : une ligne repliée en bas de l'accueil ; on déplie pour voir le détail ou annuler.
  const all = () => S.setPref("vu", Object.fromEntries(items.map((it) => [it.id, 1])));
  return h("details", { class: "adjust-mini" },
    h("summary", null, icon("sync", 13), plural(items.length, "changement automatique", "changements automatiques"), " dans ton planning"),
    h("ul", { class: "adj-list" }, items.map((it) => h("li", null,
      h("span", null, it.text),
      ["move", "ko", "ctrl", "carry", "imp", "fini"].includes(it.kind) ? h("button", { type: "button", class: "link-btn", on: { click: () => { undo(it); S.setPref("vu", { [it.id]: 1 }); toast("Annulé."); } } }, "Annuler") : null))),
    h("button", { type: "button", class: "link-btn", on: { click: all } }, "Masquer"));
}

/** À venir : devoirs et contrôles des 5 prochaines semaines, en bref (date, préparation, « C'est fini »). */
function upcomingCard(today) {
  const list = P.upcomingControls(today).filter((c) => daysBetween(today, c.date) <= 35).slice(0, 5);
  const row = (c) => {
    const b = P.controlInfo(c.id), n = daysBetween(today, c.date), dev = P.ctrlType(c) === "devoir";
    const sess = (b ? b.keys : []).map((k) => P.planDay(k.slice(0, 10)).slots.find((x) => x.key === k)).filter((s) => s && s.prep);
    const done = sess.filter((s) => s.v).length, fini = !!(b && b.fini);
    const undo = () => { P.finishControl(c.id, false); toast("Séances remises en place."); };
    const finish = () => { const prev = P.finishControl(c.id, true); const fr = (P.controlInfo(c.id) || { freed: [] }).freed.filter((k) => k.slice(0, 10) >= today).length; toast(fr ? `${plural(fr, "séance libérée", "séances libérées")} : place à la révision.` : dev ? "Devoir noté comme fini." : "Préparation notée comme finie.", { undo: () => P.setFini(c.id, prev) }); };
    return h("li", { class: "up-row m-" + c.m + (fini ? " fini" : "") },
      h("button", { type: "button", class: "up-main", title: "Voir ou modifier", on: { click: () => controlSheet(c) } },
        h("span", { class: "up-d" }, h("b", null, String(Number(c.date.slice(8)))), h("small", null, fmtDay(c.date, { short: true, weekday: false }).replace(/^\d+\s*/, ""))),
        h("span", { class: "up-t", title: P.ctrlLabel(c) }, h("span", { class: "up-l" }, dot(c.m), `${dev ? "Devoir" : cap(P.ctrlName(c))} · ${subjShort(c.m)}`),
          h("small", { class: "muted" }, `${n <= 1 ? cap(relDay(c.date, today)) : "J-" + n}${fini ? (dev ? " · fini" : " · prêt") : sess.length ? ` · prépa ${done}/${sess.length}` : ""}`))),
      !dev && !fini && n <= 3 && n >= 0 ? h("button", { type: "button", class: "btn sm", title: "Révision express : 15 min sur les cartes ratées et « déjà tombé » de ses chapitres", on: { click: expressFor(c) } }, icon("bolt", 14), "Express") : null,
      fini ? h("button", { type: "button", class: "btn sm ghost", on: { click: undo } }, "Annuler")
        : h("button", { type: "button", class: "btn sm", title: dev ? "Devoir terminé : les séances qui restent redeviennent des séances de révision" : "Préparation terminée : les séances qui restent redeviennent des séances de révision", on: { click: finish } }, icon("check", 14), dev ? "C'est fini" : "Prêt"));
  };
  return h("section", { class: "panel upcoming" },
    h("div", { class: "panel-head" }, h("h3", null, icon("flag", 18), "À venir"), h("button", { type: "button", class: "link-btn small", on: { click: () => controlSheet(null) } }, "+ Ajouter")),
    list.length ? h("ul", { class: "up-list" }, list.map(row)) : h("p", { class: "empty" }, "Aucun devoir ni contrôle dans les 5 semaines."));
}
/** Bilan de la semaine : le dimanche à partir de 14 h (et le lundi pour la semaine passée), une fois, puis on valide. */
function recapCard(today, now) {
  const dw = dowISO(today);
  if (!(dw === 6 && now >= 14 * 60) && dw !== 0) return null;
  const mon = dw === 6 ? mondayISO(today) : addDaysISO(mondayISO(today), -7);
  if (mon < mondayISO(P.firstDay()) || S.pref("vu", {})["bilan:" + mon]) return null;
  const ws = P.weekStats(mon), next = addDaysISO(mon, 7), days = Array.from({ length: 7 }, (_, i) => addDaysISO(mon, i));
  const cards = days.reduce((n, d) => n + ((S.dayRec(d).fc || {}).r || 0), 0);
  const calcs = X.stats(today).last.filter((x) => x.d >= mon && x.d < next && x.ok).length;
  let appris = 0;
  for (const m of SUBJECTS) for (const c of S.allChapters(m)) { const st = S.chapState(c.id); if (st.ap && st.ap >= mon && st.ap < next) appris++; }
  const pct = ws.total ? ws.done / ws.total : 0;
  const top = SUBJECTS.filter((m) => ws.mins[m] > 0).sort((a, b) => ws.mins[b] - ws.mins[a]);
  const low = SUBJECTS.filter((m) => !ws.mins[m]);
  const ups = P.upcomingControls(next).filter((c) => c.date < addDaysISO(next, 7));
  const warn = P.weekWarning(next);
  const mot = pct >= 0.8 ? "Grosse semaine. Garde ce rythme, c'est lui qui fait la différence en mai." : pct >= 0.5 ? "Une semaine correcte. La suivante peut être un cran au-dessus." : ws.done ? "Semaine difficile : ce n'est pas grave, la suivante repart de zéro." : "Pas de séance cochée cette semaine : on repart lundi, une séance à la fois.";
  const tile = (v, l) => h("div", { class: "rc-t" }, h("b", null, v), h("span", null, l));
  const ok = () => S.setPref("vu", { ["bilan:" + mon]: 1 });
  return h("section", { class: "panel recap" },
    h("div", { class: "panel-head" }, h("h3", null, icon("chart", 18), `Ta semaine du ${fmtDay(mon, { short: true, weekday: false })}`), h("button", { type: "button", class: "link-btn small", on: { click: ok } }, "Fermer")),
    h("div", { class: "rc-grid" }, tile(`${ws.done}/${ws.total}`, "séances tenues"), tile(fmtDur(ws.minutes), "de travail"), tile(String(cards), cards > 1 ? "cartes revues" : "carte revue"), tile(String(calcs), calcs > 1 ? "calculs justes" : "calcul juste"), appris ? tile(String(appris), appris > 1 ? "chapitres appris" : "chapitre appris") : null),
    h("p", null, mot),
    top.length || low.length ? h("p", { class: "muted small" }, [top.length ? `Le plus travaillé : ${subjName(top[0]).toLowerCase()} (${fmtDur(ws.mins[top[0]])}).` : "", low.length ? ` Rien en ${low.map((m) => subjShort(m).toLowerCase()).join(", ")} : à remettre en tête la semaine prochaine.` : ""].join("")) : null,
    h("p", { class: "small" }, h("b", null, "La semaine prochaine : "), ups.length ? (ups.map((c) => `${P.ctrlLabel(c).toLowerCase()} ${fmtDay(c.date, { short: true })}`).join(", ") + ".").replace(/\.\.$/, ".") : "pas de devoir ni de contrôle.", warn ? ` Elle est chargée (${fmtDur(warn.load)} prévues) : allège-la dès maintenant.` : ""),
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn primary", on: { click: () => { ok(); go("planning", { date: next, mode: "semaine" }); } } }, icon("calendar", 16), "Voir la semaine prochaine"),
      h("button", { type: "button", class: "btn", on: { click: () => { ok(); toast("Semaine validée. Bonne reprise lundi."); } } }, icon("check", 16), "C'est noté")));
}
/** Après l'épreuve : la note, en deux gestes. */
function gradeCards(today) {
  const vu = S.pref("vu", {});
  return P.controlsToGrade(today).filter((c) => !vu["note:" + c.id + ":" + today]).slice(0, 2).map((c) => {
    const note = h("input", { type: "number", min: "0", step: "0.25", inputmode: "decimal", placeholder: "Note", "aria-label": "Note obtenue", class: "note-in" });
    const sur = h("input", { type: "number", min: "1", step: "1", inputmode: "numeric", value: "20", "aria-label": "Noté sur", class: "note-in" });
    const save = () => {
      const n = Number(String(note.value).replace(",", ".")), s = Number(String(sur.value).replace(",", ".")) || 20;
      if (note.value === "" || !(n >= 0) || n > s) { toast(`Indique une note entre 0 et ${K.fmtNote(s)}.`); return; }
      const out = saveControlNote(c, n, s);
      toast(`Note enregistrée : ${K.fmtNote(out.n20)}/20. Elle compte dans la maîtrise des chapitres.`, { undo: () => undoControlNote(c, null, out.hid) });
    };
    return h("section", { class: "panel note-card m-" + c.m },
      h("h3", null, icon("flag", 18), `${P.ctrlLabel(c)} : ta note ?`),
      h("p", { class: "muted small" }, `${cap(relDay(c.date, today))}. Elle compte dans la maîtrise des chapitres au programme et dans tes progrès.`),
      h("div", { class: "grade-row" }, note, h("span", { class: "grade-sep" }, "sur"), sur, h("button", { type: "button", class: "btn primary", on: { click: save } }, "Enregistrer")),
      h("div", { class: "btns" },
        h("button", { type: "button", class: "btn sm ghost", on: { click: () => S.setPref("vu", { ["note:" + c.id + ":" + today]: 1 }) } }, "Plus tard"),
        h("button", { type: "button", class: "btn sm ghost", on: { click: () => { S.putControl(c.id, { res: { skip: 1, at: Date.now() } }); toast("D'accord, pas de note pour celui-ci.", { undo: () => S.putControl(c.id, { res: null }) }); } } }, "Pas de note")));
  });
}

/* ---------- Programme de la semaine : les 7 jours, leur avancement, puis la checklist du jour choisi ---------- */
/** Famille de couleur d'un jour : entreprise, école, week-end, congé. */
export const dayTone = (t) => (t === "cours" ? "ecole" : t === "samedi" || t === "dimanche" ? "we" : t === "conge" || t === "ferie" || t === "repos" ? "off" : "pro");

/** Ce qu'il y a précisément à faire sur la ligne : chapitres, nombre de cartes, calcul. */
function subOf(s, today) {
  if (s.kind === "flashcards") {
    if (s.date !== today) return "La pile du jour, toutes matières.";
    if (!V.__all) return "Chargement des cartes…";
    const p = K.pile(), n = p.due.length + p.fresh.length, r = (S.dayRec(today).fc || {}).r || 0;
    return n ? `${plural(n, "carte")} : ${plural(p.due.length, "à revoir")}, ${plural(p.fresh.length, "nouvelle", "nouvelles")}` : r ? "Pile terminée pour aujourd'hui. Bravo." : "Aucune carte à revoir aujourd'hui.";
  }
  if (s.kind === "calcul") {
    if (s.date !== today) return "Obligatoire : un calcul posé à la main, sans calculatrice.";
    const pb = X.problem();
    return pb ? (pb.rec ? "Fait aujourd'hui." : `Obligatoire · ${pb.titre}`) : s.desc;
  }
  if (s.prep && s.prep.type !== "devoir" && (s.prep.role === "prep" || s.prep.role === "final")) {
    const ids = s.prep.units && s.prep.units.length ? s.prep.units : s.prep.unit ? [s.prep.unit] : [];
    const us = ids.map((id) => S.chapterById(id)).filter(Boolean);
    if (us.length) return us.map((u) => `${chLab(u)} · ${u.titre}`).join(", puis ");
    if (s.prep.role === "final") return "Tous les chapitres du contrôle : fiches, « Mes pièges », cartes ratées.";
  }
  if (s.kind === "espacee" && s.spaced && s.spaced.chapter) return `À reprendre : ${chLab(s.spaced.chapter)} · ${s.spaced.chapter.titre}`;
  if (!s.prep && ["seance", "rattrapage", "ciblee", "exercices"].includes(s.kind) && SUBJECTS.includes(s.subject)) {
    const ch = slotChapter(s);
    if (ch) return `${chLab(ch)} · ${ch.titre}`;
  }
  const d = s.desc || "";
  return d.length > 120 ? d.slice(0, 118).replace(/\s+\S*$/, "") + "…" : d;
}
/** « Lancer » : la tâche elle-même (pile, calcul, chapitre avec son minuteur), en un geste. */
function launchOf(s) {
  const pa = primaryOf(s);
  if (!pa) return null;
  const act = P.activityOf(s);
  if (pa.timer && act) return { ...pa, run: () => { startSlot(s, false); openActivity(act, () => autotestSheet(s)); } };
  return pa;
}
function clRow(s, today, o = {}) {
  if (s.info || s.kind === "repos") return h("li", { class: "cl-row info" + (s.ctrlEvent ? " ctrl-ev" : "") }, h("span", { class: "cl-time" }, fh(s.start)), h("span", { class: "cl-info" }, s.ctrlEvent ? icon("flag", 14) : null, s.title, s.desc ? " · " + s.desc : ""));
  const late = isLate(s, today), canCheck = s.date <= today && !s.away;
  const pa = !s.v && !s.away && (s.date === today || late) ? launchOf(s) : null;
  const running = Timer.isRunning(s.key);
  const id = "cl-" + s.key.replace(/[^a-z0-9]/gi, "-"), sub = subOf(s, today);
  return h("li", { class: `cl-row${s.freedBy ? " freed" : ""} k-${s.kind} m-${SUBJECTS.includes(s.subject) ? s.subject : "mix"}${s.v ? " done" : ""}${late ? " late" : ""}${s.opt ? " opt" : ""}${s.away ? " gone" : ""}` },
    h("input", { class: "chk", type: "checkbox", id, checked: s.v > 0, disabled: !canCheck, "aria-label": "Fait : " + s.label, "data-fk": "cl-" + s.key, on: { change: (e) => { S.setCheck(s.date, s, e.target.checked ? (s.ko ? 2 : 1) : 0); if (e.target.checked && running) Timer.stop(); if (e.target.checked) afterCheck(s); } } }),
    h("div", { class: "cl-body" },
      h("label", { class: "cl-t", for: id }, h("span", { class: "cl-time" }, o.day ? cap(relDay(s.date, today)) + " · " : "", fh(s.start)), dot(s.subject), h("span", { class: "cl-l" }, s.label), s.opt ? h("small", { class: "muted" }, " · facultatif") : null, s.away ? h("small", { class: "muted" }, ` · replacé ${relDay(s.moved.to)}`) : null),
      sub ? h("p", { class: "cl-sub" }, sub) : null,
      s.why ? h("p", { class: "why" }, icon("sync", 13), whyOf(s)) : null,
      s.kind === "chaud" ? hintFor(s) : null),
    running ? h("span", { class: "badge run" }, icon("timer", 13), "En cours")
      : pa ? h("button", { type: "button", class: "btn sm cl-go" + (o.first ? " primary" : ""), "aria-label": `${pa.label} : ${s.label}`, title: pa.label, on: { click: pa.run } }, icon(pa.ic, 15), pa.ic === "check" ? "Cocher" : pa.ic === "bolt" ? "Express" : "Lancer") : null,
    offerBox(s));
}
/** À faire une seule fois (ex-« Pour bien démarrer ») : en bas de la checklist, cochés tout seuls quand c'est possible. */
function onceRows(today) {
  if (S.pref("demarrage", 0)) return null;
  let rows;
  try {
    const once = S.pref("once", {}) || {}, t = Tro.status().rows, v = (id) => (t.find((r) => r.id === id) || { v: 0 }).v;
    const ups = P.upcomingControls(today).slice(0, 3).map((c) => `${P.ctrlLabel(c).toLowerCase()} ${relDay(c.date, today)}`);
    const mark = (k, fn) => () => { S.setPref("once", { [k]: 1 }); fn(); };
    rows = [
      ["ctrl", "Vérifier tes contrôles et devoirs", ups.length ? cap(ups.join(", ")).replace(/\.$/, "") + "." : "Ajoute-les dans le planning.", !!once.ctrl, mark("ctrl", () => go("planning", { date: today, mode: "semaine" }))],
      ["semaine", "Ajuster ta semaine type", "Heures du soir, école, week-end.", !!once.semaine, mark("semaine", () => go("plus", { section: "semaine" }))],
      ["regle", "Choisir tes règles de départ", "Une pour le soir, une pour l'école, une pour le week-end.", !!once.regle, mark("regle", () => go("plus", { section: "regle" }))],
      ["tel", "Ouvrir Verdict sur ton téléphone", "Même lien, même compte Claude : tout suit.", !!once.tel, mark("tel", () => go("plus", { section: "compte" }))],
      ["pile", "Réviser une première pile de cartes", "", v("cartes-200") >= 1, () => openStudy()],
      ["calc", "Faire un premier calcul du jour", "", X.stats().all > 0, () => go("reviser", { tab: "calcul" })],
    ];
  } catch (e) { return null; }
  const done = rows.filter((r) => r[3]).length;
  if (done === rows.length) return null;
  return h("div", { class: "cl-group once" },
    h("div", { class: "cl-gh" }, h("h4", null, "À faire une fois"), h("span", { class: "badge soft" }, `${done}/${rows.length}`),
      h("button", { type: "button", class: "link-btn small", on: { click: () => { S.setPref("demarrage", 1); toast("Liste « À faire une fois » masquée.", { undo: () => S.setPref("demarrage", 0) }); } } }, "Masquer")),
    h("ul", { class: "cl" }, rows.map(([k, t, sub, ok, fn]) => h("li", { class: "cl-row" + (ok ? " done" : "") },
      h("input", { class: "chk", type: "checkbox", checked: ok, id: "once-" + k, "aria-label": "Fait : " + t, on: { change: (e) => S.setPref("once", { [k]: e.target.checked ? 1 : 0 }) } }),
      h("div", { class: "cl-body" }, h("label", { class: "cl-t", for: "once-" + k }, h("span", { class: "cl-l" }, t)), sub ? h("p", { class: "cl-sub" }, sub) : null),
      ok ? null : h("button", { type: "button", class: "btn sm cl-go", "aria-label": "Lancer : " + t, on: { click: fn } }, h("span", { class: "cl-go-t" }, "Lancer"), icon("right", 15))))));
}
function dayChecklist(d, today, o = {}) {
  const pd = P.planDay(d), isToday = d === today;
  const nw = isToday && o.now != null && !pd.info.pre ? nowTarget(pd, o.now) : null;
  const list = pd.slots.filter((s) => !s.removed);
  const counted = pd.slots.filter(P.isCounted), done = counted.filter((s) => s.v).length;
  const late = isToday ? P.lateLines().filter((s) => s.date < today) : [];
  const firstTodo = list.find((s) => !s.info && !s.v && !s.away && s.kind !== "repos");
  const tone = dayTone(pd.info.type);
  return h("section", { class: "panel prog checklist-day tone-" + tone },
    h("div", { class: "panel-head" },
      h("h3", null, isToday && d === todayISO() ? "Programme du jour" : "Programme · " + fmtDay(d)),
      h("button", { type: "button", class: "type-chip t-" + pd.info.type, title: "Changer le type de ce jour", on: { click: () => go("planning", { date: d, mode: "jour" }) } }, P.typeLabel(pd.info), P.WITH_SUBJECTS.has(pd.info.type) && pd.info.matieres.length ? " · " + pd.info.matieres.map(subjShort).join(" + ") : "")),
    counted.length ? h("div", { class: "cl-prog" }, h("div", { class: "track" }, h("i", { style: { width: Math.round((100 * done) / counted.length) + "%" } })), h("span", { class: "small" }, `${done}/${counted.length}`)) : null,
    late.length ? h("div", { class: "cl-group late" }, h("div", { class: "cl-gh" }, h("h4", null, "En retard"), h("span", { class: "badge late" }, String(late.length))), h("ul", { class: "cl" }, late.slice(0, 5).map((s) => clRow(s, today, { day: true })))) : null,
    pd.info.pre ? h("p", { class: "empty" }, `Avant le début du programme (${fmtDay(P.firstDay(), { short: true })}) : rien de prévu.`)
      : list.length ? h("ul", { class: "cl" }, list.map((s) => nw && s === nw.t ? nowRow(nw, pd, today, o.now) : clRow(s, today, { first: !nw && s === firstTodo && isToday }))) : h("p", { class: "empty" }, "Rien de prévu ce jour-là."),
    isToday && counted.length && done === counted.length ? h("p", { class: "cl-done" }, icon("check", 16), "Tout est coché pour aujourd'hui. Bravo. ", h("span", { class: "muted" }, nextUp(today))) : null,
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn sm ghost", on: { click: () => go("planning", { date: d, mode: "jour" }) } }, icon("pencil", 15), "Modifier ce jour"),
      d >= today ? h("button", { type: "button", class: "btn sm ghost", on: { click: () => imprevuSheet(d === today ? undefined : "date") } }, icon("bolt", 15), "Imprévu") : null),
    isToday || today < P.firstDay() ? onceRows(today) : null);
}
function dayBlock(today, now) {
  if (!V.__all) loadAll().then(() => { V.__all = 1; render(); });
  return dayChecklist(today, today, { now });
}
/** Retour après une pause : proposer de redémarrer simplement, sans culpabiliser. */
function repriseCard() {
  const r = V.reprise;
  if (!r) return null;
  return h("section", { class: "panel reprise" },
    h("h3", null, icon("sun", 18), "Content de te revoir"),
    h("p", null, `${r.gap} jours de pause${r.missed ? `, ${plural(r.missed, "séance importante", "séances importantes")} pas faites` : ""}. Le plus simple : repartir d'aujourd'hui, sans rien rattraper. Tes cartes dues t'attendent dans la pile.`),
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn primary", on: { click: () => { const prev = P.restartToday(); V.reprise = null; toast("C'est reparti : rien d'avant aujourd'hui n'est compté en retard.", { undo: () => S.setPref("reprise", prev) }); } } }, "Repartir d'aujourd'hui"),
      h("button", { type: "button", class: "btn", on: { click: () => { V.reprise = null; const n = P.adaptMissed(); toast(n ? `${plural(n, "séance replacée", "séances replacées")} : détail ci-dessous.` : "Aucune place libre : les séances restent en retard."); } } }, "Replacer les séances")));
}
export function forecastCard(today) {
  const f = P.forecast();
  const wMon = addDaysISO(mondayISO(today), 7), w = P.weekWarning(wMon);
  let line;
  if (f.done) line = "Tous les chapitres listés sont appris.";
  else if (f.wait) line = `Prévision disponible dans ${plural(f.wait, "jour")} : il faut une semaine de rythme.`;
  else if (!f.perWeek) line = `${plural(f.remaining, "chapitre vu", "chapitres vus")} en cours à travailler. Passe-les « Appris » dans Réviser au fil des séances pour obtenir une prévision.`;
  else line = `À ce rythme (${f.perWeek.toFixed(1).replace(".", ",")} chapitre par semaine), programme appris le ${fmtDay(f.finish, { weekday: false })} : ${f.margin >= 0 ? plural(f.margin, "jour") + " d'avance" : plural(-f.margin, "jour") + " de retard"} sur la première épreuve.`;
  const ctrls = P.upcomingControls(today).filter((c) => daysBetween(today, c.date) > P.prepOf(c).days).slice(0, 2);
  const cu = P.catchUp(today);
  const goal = !f.done && cu.remaining ? `Pour être à jour avant les épreuves blanches (${fmtDay(cu.target, { weekday: false })}) : ${String(Math.ceil(cu.perWeek * 10) / 10).replace(".", ",")} chapitre${cu.perWeek > 1 ? "s" : ""} par semaine, en commençant par ceux qui tombent le plus.` : null;
  return h("section", { class: "panel tile forecast" },
    h("h3", null, icon("target", 18), "Prévision"),
    h("p", null, line),
    goal ? h("p", { class: "muted small" }, goal) : null,
    w ? h("p", { class: "note-warm" }, `Semaine du ${fmtDay(wMon, { short: true, weekday: false })} : ${fmtDur(w.load)} prévues, au-dessus de ${w.rythme ? "ton rythme (" + fmtDur(w.avg) + " par semaine)" : "la semaine type"}. Allège-la avant qu'elle commence : Imprévu, période chargée ou congé.`) : null,
    ctrls.map((c) => h("button", { type: "button", class: "chip-btn", on: { click: () => controlSheet(c) } }, icon("flag", 14), `${P.ctrlName(c)} de ${subjShort(c.m).toLowerCase()} ${relDay(c.date)} (J-${daysBetween(today, c.date)})`)),
    h("button", { type: "button", class: "link-btn", on: { click: () => controlSheet(null) } }, "+ Ajouter un contrôle, un DST ou un examen blanc"),
    h("button", { type: "button", class: "link-btn", on: { click: () => courseSheet(SUBJECTS) } }, "Le prof a avancé"));
}

export default function home() {
  // Avant le départ, l'accueil fait comme si on était déjà au premier jour (lundi 7) : sa carte, sa semaine, sa checklist.
  const real = todayISO(), today = P.viewDay(), pre = real < today, now = pre ? 0 : nowMin(), day = P.planDay(today);
  return h("div", { class: "view home" },
    h("div", { class: "home-duo" }, hero(real), upcomingCard(today)),
    pre ? null : energyBanner(day, now),
    repriseCard(),
    pre ? null : recapCard(real, now),
    retardCard(real),
    gradeCards(today),
    // Le programme du jour, avec la ligne « maintenant » dépliée (ex-carte « Prochaine étape »).
    dayBlock(today, now),
    adjustCard());
}
