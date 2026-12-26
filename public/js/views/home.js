// Verdict · Aujourd'hui : la carte « Maintenant » (visible en premier sur téléphone), « Ma journée » à cocher,
// « À rattraper » et « Devoirs ».
import * as P from "../plan.js";
import * as S from "../state.js";
import * as H from "../horaires.js";
import { subjName, subjShort, themeMeta, chapterMeta, cal } from "../content.js";
import { toast } from "../ui.js";
import { h, icon, todayISO, nowMin, fmtDay, fmtDur, relDay, plural, cap, addDaysISO, mondayISO, daysBetween } from "../util.js";
import { render, go, dot } from "./shared.js";
import * as Ses from "./seance.js";
import { cantToday, cantSlot, addControlSheet, infoSheet, infoLabel } from "./actions.js";
import * as Cl from "../classe.js";

const undone = (s) => s.tasks.filter((t) => !S.isDone(t.key));
function ctxOf(t) {
  if (!t) return "";
  const ch = t.ch ? chapterMeta(t.ch) : null, th = t.theme ? themeMeta(t.theme) : ch ? themeMeta(ch.theme) : null;
  return [th ? th.nom : null, ch ? ch.titre : null].filter(Boolean).join(" · ");
}

function nowCard(day, sim) {
  const real = todayISO(), before = real < sim.prof.jour1, now = before ? -1 : nowMin();
  const live = day.slots.filter((s) => !s.cancelled && !s.past);
  let s = live.find((x) => x.start <= now && now < x.end && undone(x).length), label = "Maintenant";
  if (!s) { s = live.find((x) => x.start > now && undone(x).length); label = s ? (before ? cap(fmtDay(day.date)) + " · " + H.fmtH(s.start) : "Prochain créneau · " + H.fmtH(s.start)) : ""; }
  if (!s) {
    const tom = sim.days[addDaysISO(day.date, 1)], first = tom && tom.slots.find((x) => x.tasks.length);
    return h("section", { class: "panel now-card done" },
      h("p", { class: "now-lab" }, icon("check", 16), day.slots.length ? "Journée terminée" : day.type === "libre" ? day.note || "Jour libre" : "Rien de prévu aujourd'hui"),
      h("h2", { class: "now-t" }, day.slots.length ? "Bravo, c'est fait pour aujourd'hui." : "Profite de ta journée."),
      first ? h("p", { class: "muted" }, `Demain ${H.fmtH(first.start)} · ${H.KIND[first.kind]}${first.m && subjName(first.m) ? " · " + subjName(first.m) : ""}`) : null);
  }
  const t = undone(s)[0], m = s.m || (t && t.m);
  const tl = P.timeline(s).find((x) => x.t === t);
  return h("section", { class: "panel now-card m-" + (m || "mix") },
    h("p", { class: "now-lab" }, icon(label === "Maintenant" ? "timer" : "clock", 16), label, h("span", { class: "now-time" }, tl ? `${H.fmtH(tl.at)}-${H.fmtH(tl.end)}` : H.slotTime(s))),
    h("p", { class: "now-subj" }, dot(m || "mix"), subjName(m) || H.KIND[s.kind], h("span", { class: "badge soft" }, H.KIND[s.kind])),
    h("h2", { class: "now-t" }, t ? t.label : H.KIND[s.kind]),
    t && (ctxOf(t) || t.sub) ? h("p", { class: "muted" }, ctxOf(t) || t.sub) : null,
    h("p", { class: "now-meta" }, icon("clock", 14), fmtDur(t ? t.dur : s.dur), undone(s).length > 1 ? ` · puis ${plural(undone(s).length - 1, "autre étape", "autres étapes")} jusqu'à ${H.fmtH(s.end)}` : "", t && t.retard ? h("span", { class: "badge late" }, "En retard") : null),
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn primary", disabled: before, on: { click: () => Ses.launch(s.tasks, s.tasks.indexOf(t)) } }, icon("play", 18), "Lancer la séance"),
      before ? null : h("button", { type: "button", class: "btn ghost", on: { click: () => cantSlot(s) } }, "Je ne peux pas")),
    before ? h("p", { class: "muted small" }, `Le programme démarre le ${fmtDay(sim.prof.jour1)} (Jour 1). Voici ta première journée.`) : null);
}

function reminders() {
  const d = todayISO(), seen = S.get("cfg").rappelsVus || {};
  const list = (cal().rappels || []).filter((r) => d >= r.du && d <= (r.au || r.du) && !seen[r.id]);
  if (!list.length) return null;
  return h("div", { class: "reminders" }, list.map((r) => h("p", { class: "note-warm rem" }, icon("flag", 16), h("span", null, r.texte),
    h("button", { type: "button", class: "link-btn small", on: { click: () => { S.setCfg({ rappelsVus: { [r.id]: todayISO() } }); render(); } } }, "C'est fait"))));
}

/** Ma journée : le programme heure par heure, créneau par créneau (sans les repas). */
function myDay(day) {
  const groups = [];
  let tot = 0, done = 0;
  for (const s of day.slots) {
    if (!s.tasks.length) continue;
    const rows = P.timeline(s).map(({ t, at, end }) => {
      const ok = S.isDone(t.key), st = S.statusOf(t.key);
      tot += t.dur; if (ok) done += t.dur;
      return h("li", { class: "md-row" + (ok ? " done" : "") + (s.cancelled ? " off" : "") },
        h("input", { type: "checkbox", checked: ok, "aria-label": "Cocher : " + t.label, on: { change: () => Ses.toggleDone(t) } }),
        h("button", { type: "button", class: "md-main", on: { click: () => Ses.launch(s.tasks, s.tasks.indexOf(t)) } },
          h("span", { class: "md-time" }, H.fmtH(at), h("small", null, H.fmtH(end))),
          h("span", { class: "md-t" }, h("span", { class: "md-l" }, dot(t.m || s.m || "mix"), t.label), h("small", { class: "muted" }, [subjShort(t.m), ctxOf(t) || t.sub].filter(Boolean).join(" · "))),
          h("span", { class: "md-r" }, t.retard ? h("span", { class: "badge late" }, "En retard") : null, st && st.e === "rate" ? h("span", { class: "badge warn" }, "Raté") : null, st && st.e === "later" ? h("span", { class: "badge warn" }, "Plus tard") : null,
            h("span", { class: "md-dur" }, fmtDur(t.dur)))));
    });
    groups.push(h("li", { class: "md-slot" + (s.cancelled ? " off" : "") },
      h("p", { class: "md-sh" }, h("b", null, H.slotTime(s)), " · ", H.KIND[s.kind], s.m && subjName(s.m) ? [" · ", dot(s.m), subjName(s.m)] : null, s.cancelled ? h("span", { class: "badge soft" }, "annulé") : null),
      h("ul", { class: "md-list" }, rows)));
  }
  const pct = tot ? done / tot : 0;
  return h("section", { class: "panel myday" },
    h("div", { class: "panel-head" }, h("h3", null, icon("list", 18), "Ma journée"),
      day.date === todayISO() && day.slots.some((s) => !s.cancelled && !s.past && s.end > nowMin()) ? h("button", { type: "button", class: "btn sm ghost", on: { click: cantToday } }, "Je ne peux pas aujourd'hui") : null),
    groups.length ? [h("div", { class: "md-prog" }, h("div", { class: "track" }, h("i", { style: { width: Math.round(pct * 100) + "%" } })), h("span", null, `${fmtDur(done)} / ${fmtDur(tot)}`)), h("ul", { class: "md-slots" }, groups)]
      : h("p", { class: "empty" }, day.type === "libre" ? (day.note || "Jour libre") + " : rien à faire." : "Rien de prévu."));
}

function catchUpPanel() {
  const list = P.catchUp();
  if (!list.length) return null;
  return h("section", { class: "panel" },
    h("div", { class: "panel-head" }, h("h3", null, icon("undo", 18), "À rattraper"), h("span", { class: "badge late" }, String(list.length))),
    h("ul", { class: "cu-list" }, list.slice(0, 12).map((x) => h("li", { class: "cu-row" },
      dot(x.task.m || "mix"),
      h("div", { class: "cu-t" }, h("b", null, x.task.label),
        h("small", { class: "muted" }, `${x.later ? "Mis de côté" : x.missed ? "Créneau manqué" : "Pas fait"} ${relDay(x.d)}${x.s != null ? " · " + H.fmtH(x.s) : ""}${x.rep > 1 ? ` · reporté ${x.rep} fois` : ""}${x.next ? ` · replacé ${relDay(x.next)}` : ""}`)),
      h("button", { type: "button", class: "btn sm", on: { click: () => Ses.launch(x.task) } }, icon("play", 14), "Lancer")))),
    list.length > 12 ? h("p", { class: "muted small" }, `Et ${list.length - 12} autres.`) : null);
}

function devoirsPanel() {
  const today = todayISO();
  const list = P.controls().filter((c) => !c.date || c.date >= addDaysISO(today, -7));
  return h("section", { class: "panel" },
    h("div", { class: "panel-head" }, h("h3", null, icon("paper", 18), "Devoirs"),
      h("button", { type: "button", class: "btn sm", on: { click: () => addControlSheet({}) } }, icon("plus", 15), "Ajouter")),
    h("p", { class: "muted small" }, "Partagés avec la classe. Barrer un devoir ne vaut que pour toi."),
    list.length ? h("ul", { class: "dv-list" }, list.map((c) => {
      const b = S.isBarre(c.id);
      return h("li", { class: "dv-row" + (b ? " barre" : "") },
        h("button", { type: "button", class: "dv-main", "aria-pressed": String(b), title: b ? "Remettre" : "Barrer", on: { click: () => { if (!c.date) return addControlSheet({ ...c }); S.setBarre(c.id, !b); render(); } } },
          h("span", { class: "up-d" }, c.date ? [h("b", null, String(Number(c.date.slice(8)))), h("small", null, fmtDay(c.date, { short: true, weekday: false }).split(" ")[1])] : h("small", null, "date ?")),
          h("span", { class: "dv-t" }, h("span", { class: "dv-l" }, dot(c.m), P.ctrlLabel(c)),
            h("small", { class: "muted" }, c.date ? `${cap(relDay(c.date))}${c.cumulatif ? " · cumulatif" : ""}${c.perso ? " · juste moi" : c.auteur ? " · par " + c.auteur : ""}${c.note ? " · " + c.note : ""}` : c.note || "Date à saisir"))),
        !c.date ? h("button", { type: "button", class: "btn sm primary", on: { click: () => addControlSheet({ ...c }) } }, "Saisir la date") : h("button", { type: "button", class: "icon-btn sm", "aria-label": "Modifier " + P.ctrlLabel(c), on: { click: () => addControlSheet({ ...c }) } }, icon("pencil", 16)));
    })) : h("p", { class: "empty" }, "Aucun devoir."));
}

function classePanel() {
  const t = todayISO(), list = Cl.infos().filter((x) => x.data.date >= t).slice(0, 8);
  return h("section", { class: "panel" },
    h("div", { class: "panel-head" }, h("h3", null, icon("flag", 18), "Infos de la classe"), h("button", { type: "button", class: "btn sm", on: { click: () => infoSheet() } }, icon("plus", 15), "Prof absent, info")),
    list.length ? h("ul", { class: "plain-list" }, list.map((x) => h("li", { class: "info-row" }, h("div", null, h("b", null, infoLabel(x)), h("small", { class: "muted" }, `${cap(relDay(x.data.date))}${x.by ? " · par " + x.by : ""}`)),
      h("button", { type: "button", class: "icon-btn sm", "aria-label": "Modifier", on: { click: () => infoSheet(x) } }, icon("pencil", 16))))) : h("p", { class: "muted small" }, "Rien à signaler."));
}

function overloadNote() {
  const sim = P.simulate(), mon = mondayISO(sim.today), ov = P.overload(mon);
  if (!ov || (!ov.spill.length && !ov.threats.length)) return null;
  return h("button", { type: "button", class: "note-warm ov-link", on: { click: () => go("planning", { date: sim.today }) } }, icon("alert", 16),
    ov.threats.length ? `Une date limite est menacée : il manque ${fmtDur(ov.threats[0].min)}. Choisis une solution dans Planning.` : `Semaine surchargée : ${plural(ov.spill.length, "tâche part", "tâches partent")} la semaine prochaine. Voir le planning.`);
}

export default function home() {
  const sim = P.simulate();
  if (!sim) return h("div", { class: "view" });
  const day = sim.days[sim.today];
  return h("div", { class: "view home" },
    nowCard(day, sim),
    reminders(),
    overloadNote(),
    h("div", { class: "home-duo" }, myDay(day), h("div", { class: "home-side" }, catchUpPanel(), devoirsPanel(), classePanel())));
}
