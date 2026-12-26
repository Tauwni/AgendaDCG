// Verdict · boutons du planning : « Je ne peux pas aujourd'hui », « Ajouter un contrôle », « Le prof a avancé », « Congé »,
// semaine sans cours, séance en plus (semaine surchargée).
import * as P from "../plan.js";
import * as S from "../state.js";
import * as H from "../horaires.js";
import * as Cl from "../classe.js";
import { SUBJECTS, subjName, chaptersOf, themesOf } from "../content.js";
import { toast, openSheet, confirmBtn, seg } from "../ui.js";
import { h, icon, todayISO, addDaysISO, fmtDay, uid, mondayISO, isISO } from "../util.js";
import { render, dot } from "./shared.js";

export function cantToday() {
  P.cantToday();
  toast("Pas de séance aujourd'hui : les tâches restantes passent dans « À rattraper » et se replacent toutes seules.", { undo: () => { P.undoCantToday(); render(); } });
  render();
}
export function cantSlot(s) {
  P.cancelSlot(s.date, s.id, true);
  toast("Créneau annulé : ses tâches passent en retard et se replacent.", { undo: () => { P.cancelSlot(s.date, s.id, false); render(); } });
  render();
}

/** Enregistre pour la classe ; si ce n'est pas possible, garde le changement pour soi. */
async function share(type, id, data, fallback, okMsg) {
  const r = await Cl.put(type, id, data, (S.profile() || {}).prenom);
  if (r.ok) { if (okMsg) toast(okMsg); }
  else if (fallback) { fallback(); toast(`Pas partagé avec la classe (${r.msg}) : gardé seulement pour toi.`, { error: true }); }
  else toast(r.msg, { error: true });
  render();
  return r.ok;
}
const INFO = { absent: "Prof absent", annule: "Pas cours ce jour-là", info: "Info" };
export const infoLabel = (x) => (x.data.k === "info" ? x.data.txt : [INFO[x.data.k], x.data.m ? subjName(x.data.m) : null, x.data.txt].filter(Boolean).join(" · "));
/** Info pour toute la classe : prof absent, journée sans cours, ou texte libre. */
export function infoSheet(x = null) {
  openSheet(x ? "Modifier l'info" : "Prof absent ou info de classe", (close) => {
    const d0 = x ? x.data : {};
    const k = h("select", null, Object.entries(INFO).map(([v, l]) => h("option", { value: v }, l))); k.value = d0.k || "absent";
    const date = h("input", { type: "date", value: d0.date || todayISO() }), m = h("select", null, h("option", { value: "" }, "Toutes"), SUBJECTS.map((s) => h("option", { value: s }, subjName(s)))); m.value = d0.m || "";
    const txt = h("input", { type: "text", maxlength: "160", value: d0.txt || "", placeholder: "Ex. : cours remplacé par un TD" });
    const save = () => {
      if (!isISO(date.value)) { toast("Choisis la date."); return; }
      if (k.value === "info" && !txt.value.trim()) { toast("Écris l'info."); return; }
      close(); share("info", x ? x.id : "i" + uid(), { k: k.value, date: date.value, m: m.value || null, txt: txt.value.trim(), x: 0 }, null, "Info partagée avec la classe.");
    };
    return [h("div", { class: "grid2" }, field("Type", k), field("Jour", date)), field("Matière", m), field("Précision (facultatif)", txt),
      h("p", { class: "muted small" }, "« Pas cours ce jour-là » transforme la soirée de tout le monde en séance normale. « Prof absent » prévient seulement."),
      h("div", { class: "btns split" }, h("button", { type: "button", class: "btn primary", on: { click: save } }, "Partager avec la classe"),
        x && Cl.mine(x) ? confirmBtn("Supprimer", "Supprimer pour tous", () => { close(); share("info", x.id, { x: 1 }, null, "Info supprimée."); }) : null)];
  });
}
const field = (label, el) => h("label", { class: "field" }, h("span", null, label), el);
const subjSelect = (v) => { const e = h("select", null, SUBJECTS.map((m) => h("option", { value: m }, subjName(m)))); e.value = v || "so"; return e; };

/** Ajouter (ou dater) un contrôle : date, matière, chapitres. 2 séances au style du prof la semaine d'avant ; 4 chapitres ou plus : contrôle cumulatif. */
export function addControlSheet(pre = {}) {
  openSheet(pre.id ? (pre.date ? "Modifier" : "Dater le contrôle") : "Ajouter un devoir ou un contrôle", (close) => {
    const date = h("input", { type: "date", value: pre.date || "", min: pre.date && pre.date < todayISO() ? pre.date : todayISO() });
    let scope = pre.perso ? "moi" : "classe";
    const scopeBox = h("div");
    const drawScope = () => scopeBox.replaceChildren(seg([["classe", "Toute la classe"], ["moi", "Juste moi"]], scope, (v) => { scope = v; drawScope(); }, "Pour qui"));
    drawScope();
    const m = subjSelect(pre.m);
    const type = h("select", null, Object.entries(P.CTRL_TYPES).map(([k, l]) => h("option", { value: k }, l))); type.value = pre.type || "controle";
    const titre = h("input", { type: "text", maxlength: "80", placeholder: "Ex. : DS thème 2", value: pre.titre || "" });
    const chBox = h("div", { class: "ch-pick" });
    let tout = !!pre.cumulatif, picked = new Set(pre.chapitres || []);
    const drawCh = () => {
      const list = chaptersOf(m.value);
      chBox.replaceChildren(
        h("label", { class: "chk-row" }, h("input", { type: "checkbox", checked: tout, on: { change: (e) => { tout = e.target.checked; drawCh(); } } }), h("span", null, "Tout ce qui a été vu depuis septembre (contrôle cumulatif)")),
        tout ? null : list.length ? h("div", { class: "checklist" }, list.map((c) => h("label", { class: "chk-row" }, h("input", { type: "checkbox", checked: picked.has(c.id), on: { change: (e) => { if (e.target.checked) picked.add(c.id); else picked.delete(c.id); } } }), h("span", null, `${c.themeNom} · ${c.titre}`))))
          : h("p", { class: "muted small" }, "Les chapitres de cette matière arrivent avec tes Projets : ils seront rattachés au contrôle à ce moment-là."));
    };
    m.addEventListener("change", () => { picked = new Set(); drawCh(); });
    drawCh();
    const save = () => {
      if (!isISO(date.value)) { toast("Choisis la date du contrôle."); return; }
      const id = pre.id || "u" + uid();
      const chs = [...picked];
      const data = { type: type.value, m: m.value, date: date.value, titre: titre.value.trim() || null, chapitres: chs, cumulatif: tout || chs.length >= 4, x: 0 };
      if (scope === "classe") { if (pre.perso) S.putControl(id, null); share("ctrl", id, data, () => S.putControl(id, { ...data, at: Date.now() })); }
      else S.putControl(id, { ...data, at: Date.now() });
      close();
      toast(tout || chs.length >= 4 ? "Contrôle cumulatif ajouté : les séances sont réorganisées jusqu'à sa date (70 % pour cette matière, DST blanc le week-end d'avant)." : type.value === "devoir" ? "Devoir ajouté." : "Contrôle ajouté : 2 séances au style du prof la semaine d'avant.");
      render();
    };
    return [
      pre.note ? h("p", { class: "muted small" }, pre.note) : null,
      h("div", { class: "grid2" }, field("Date", date), field("Matière", m)),
      h("div", { class: "grid2" }, field("Type", type), field("Intitulé (facultatif)", titre)),
      h("p", { class: "lab" }, "Pour qui"), scopeBox,
      h("p", { class: "lab" }, "Chapitres"), chBox,
      h("div", { class: "btns split" }, h("button", { type: "button", class: "btn primary", on: { click: save } }, "Enregistrer"),
        pre.id && pre.perso ? confirmBtn("Supprimer", "Confirmer", () => { S.putControl(pre.id, null); close(); render(); })
          : pre.id && pre.classe && !pre.commun && Cl.mine(pre) ? confirmBtn("Supprimer", "Supprimer pour tous", () => { close(); share("ctrl", pre.id, { x: 1 }, null, "Supprimé pour toute la classe."); }) : null),
    ];
  });
}

/** Le prof a avancé : cocher les chapitres vus en cours depuis la dernière fois. */
export function profSheet() {
  openSheet("Le prof a avancé", (close) => {
    const groups = SUBJECTS.map((m) => {
      const list = chaptersOf(m);
      return h("div", { class: "pa-g" }, h("p", { class: "lab" }, dot(m), subjName(m)),
        list.length ? h("div", { class: "checklist" }, list.map((c) => h("label", { class: "chk-row" },
          h("input", { type: "checkbox", checked: P.isVu(c), disabled: !!c.vu, on: { change: (e) => { const on = e.target.checked; share("vu", c.id, { on: on ? 1 : 0 }, () => S.setVu(c.id, on)); } } }),
          h("span", null, `${c.themeNom} · ${c.titre}`, (() => { const x = Cl.get("vu", c.id); return c.vu ? h("small", { class: "muted" }, " · déjà vu") : x && x.data.on ? h("small", { class: "muted" }, ` · coché par ${x.by || "la classe"}`) : null; })()))))
          : h("p", { class: "muted small" }, "Chapitres à venir (Projets)."));
    });
    return [h("p", { class: "muted small" }, "Coche les chapitres que le prof a vus en cours : ils entrent dans le planning de toute la classe (et en compta approfondie, la couverture suit le rythme du cours)."),
      ...groups, h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => { close(); toast("Planning mis à jour."); render(); } } }, "Fini"))];
  });
}

/** Congé : séances de 9h30 à 12h30 et de 14h30 à 16h, sur la période choisie (du lundi au vendredi). */
export function congeSheet() {
  const prof = S.profile();
  openSheet("Congé", (close) => {
    const du = h("input", { type: "date", value: todayISO() }), au = h("input", { type: "date", value: addDaysISO(todayISO(), 4) });
    const list = prof.conges;
    return [
      h("p", { class: "muted small" }, "Pendant un congé, les jours de semaine deviennent : séance de 9h30 à 12h30, puis de 14h30 à 16h. Le week-end ne change pas. Les 24 et 25 décembre et le 1er janvier restent libres."),
      list.length ? h("ul", { class: "plain-list" }, list.map((c) => h("li", null, `Du ${fmtDay(c.du, { short: true })} au ${fmtDay(c.au, { short: true })}`,
        h("button", { type: "button", class: "link-btn small", on: { click: () => { if (c.id.startsWith("b")) S.setCfg({ congesX: { [c.id]: 1 } }); else S.setCfg({ conges: { [c.id]: { x: 1 } } }); close(); toast("Congé retiré."); render(); } } }, "Retirer")))) : null,
      h("div", { class: "grid2" }, field("Du", du), field("Au", au)),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => {
        if (!isISO(du.value) || !isISO(au.value) || au.value < du.value) { toast("Vérifie les dates."); return; }
        S.setCfg({ conges: { ["c" + uid()]: { du: du.value, au: au.value } } }); close(); toast("Congé enregistré : le planning est recalculé."); render();
      } } }, icon("palm", 16), "Enregistrer le congé")),
    ];
  });
}

/** Semaine sans cours : jeudi et vendredi soir deviennent des séances comme du lundi au mercredi. */
export function toggleNoCourse(monday) {
  const prof = S.profile(), now = H.noCourse(prof, monday === mondayISO(monday) ? addDaysISO(monday, 3) : monday);
  share("semaine", monday, { v: now ? 0 : 1 }, () => S.setCfg({ sansCours: { [monday]: now ? 0 : 1 } }), now ? "Semaine avec cours, pour toute la classe." : "Semaine sans cours, pour toute la classe : jeudi et vendredi soir deviennent des séances.");
}

/** Ajouter une séance (choix proposé quand une date limite est menacée). */
export function extraSlotSheet(pre = {}) {
  openSheet("Ajouter une séance", (close) => {
    const d = h("input", { type: "date", value: pre.date || todayISO(), min: todayISO(), max: pre.max || "" });
    const deb = h("input", { type: "time", value: "10:00", step: "300" }), fin = h("input", { type: "time", value: "11:30", step: "300" });
    const m = subjSelect(pre.m);
    return [
      pre.why ? h("p", { class: "muted small" }, pre.why) : null,
      h("div", { class: "grid2" }, field("Jour", d), field("Matière", m)),
      h("div", { class: "grid2" }, field("Début", deb), field("Fin", fin)),
      h("p", { class: "muted small" }, "Évite les repas, le sport et la soirée libre : une séance qui les chevauche est raccourcie."),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => {
        if (!isISO(d.value) || !deb.value || !fin.value || fin.value <= deb.value) { toast("Vérifie le jour et les heures."); return; }
        P.addExtraSlot(d.value, deb.value, fin.value, m.value); close(); toast("Séance ajoutée."); render();
      } } }, "Ajouter")),
    ];
  });
}
