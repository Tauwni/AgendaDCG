// Verdict · choix du profil à la première ouverture (« Tony », « Ethan » ou « Créer mon profil »)
// et questionnaire qui construit l'emploi du temps (aussi pour changer d'horaires à partir d'une date).
import * as S from "../state.js";
import * as H from "../horaires.js";
import { toast, openSheet } from "../ui.js";
import { h, icon, todayISO, isISO, fmtDur, fmtDay, uid, JOURS_L, JOURS } from "../util.js";
import { render } from "./shared.js";

export function pickerView(onDone) {
  const base = S.baseProfiles(), created = S.createdProfiles();
  return h("div", { class: "picker" },
    h("div", { class: "picker-in" },
      h("span", { class: "logo big", "aria-hidden": "true" }, "V"),
      h("h1", { class: "picker-t" }, "Bienvenue dans Verdict"),
      h("p", { class: "muted" }, "Qui révise sur cet appareil ? L'appli s'en souviendra."),
      h("div", { class: "picker-list" },
        [...base, ...created].map((p) => h("button", { type: "button", class: "picker-btn", on: { click: () => { S.setProfile(p.id); onDone(); } } }, h("span", { class: "av" }, (p.prenom || "?")[0]), h("b", null, p.prenom))),
        h("button", { type: "button", class: "picker-btn new", on: { click: () => wizard({ mode: "create", onDone }) } }, h("span", { class: "av" }, icon("plus", 20)), h("b", null, "Créer mon profil"))),
      h("p", { class: "muted small" }, "Le contenu (fiches, feuilles de route, cartes, annales) est commun à la classe. Ta progression (cases cochées, planning, carnet d'erreurs, devoirs, séries) est à toi.")));
}

const field = (label, el, hint) => h("label", { class: "field" }, h("span", null, label), el, hint ? h("small", { class: "muted" }, hint) : null);
const time = (v) => h("input", { type: "time", value: v, step: "300" });

/** Questionnaire. opts.mode : "create" (nouveau profil) ou "change" (nouveaux horaires à partir d'une date). */
export function wizard(opts = {}) {
  const prof = opts.mode === "change" ? S.profile() : null, prev = (prof && prof.cfg.wizard) || {};
  openSheet(opts.mode === "change" ? "Changer mes horaires" : "Créer mon profil", (close) => {
    const prenom = h("input", { type: "text", maxlength: "30", placeholder: "Ton prénom", value: prev.prenom || "", autofocus: true });
    let situation = prev.situation || "entreprise";
    const sit = h("div", { class: "seg" });
    const drawSit = () => sit.replaceChildren(...[["entreprise", "En entreprise"], ["sans", "Sans entreprise"]].map(([k, l]) => h("button", { type: "button", "aria-pressed": String(situation === k), on: { click: () => { situation = k; drawSit(); work.hidden = k === "sans"; } } }, l)));
    drawSit();
    const tw1 = time((prev.travail || {}).debut || "09:00"), tw2 = time((prev.travail || {}).fin || "17:00");
    const work = h("div", { class: "grid2", hidden: situation === "sans" }, field("Début du travail", tw1), field("Fin du travail", tw2));
    const dj1 = time((prev.dejeuner || {}).debut || "12:30"), dj2 = time((prev.dejeuner || {}).fin || "13:30");
    const dn1 = time((prev.diner || {}).debut || "19:30"), dn2 = time((prev.diner || {}).fin || "20:30");
    const dw1 = time((prev.dejWE || {}).debut || "12:30"), dw2 = time((prev.dejWE || {}).fin || "13:30");
    const soir = time(prev.soir || "18:00"), libre = time(prev.libreSoir || "21:30"), we = time(prev.weMatin || "09:00");
    const maxH = h("input", { type: "number", min: "3", max: "60", step: "1", value: String(prev.maxH || 15) });
    const fixes = (prev.fixes || []).map((f) => ({ ...f }));
    const fixBox = h("div", { class: "fix-box" });
    const drawFix = () => fixBox.replaceChildren(...fixes.map((f, i) => h("div", { class: "fix-row" },
      h("input", { type: "text", value: f.titre || "", placeholder: "Sport, activité…", "aria-label": "Intitulé", on: { change: (e) => { f.titre = e.target.value; } } }),
      h("div", { class: "tpl-days" }, JOURS_L.map((l, wd) => h("button", { type: "button", class: "wd-btn", "aria-pressed": String((f.jours || []).includes(wd)), "aria-label": JOURS[wd], on: { click: () => { f.jours = (f.jours || []).includes(wd) ? f.jours.filter((x) => x !== wd) : [...(f.jours || []), wd]; drawFix(); } } }, l))),
      h("input", { type: "time", value: f.debut || "07:00", step: "300", "aria-label": "Début", on: { change: (e) => { f.debut = e.target.value; } } }),
      h("input", { type: "time", value: f.fin || "08:00", step: "300", "aria-label": "Fin", on: { change: (e) => { f.fin = e.target.value; } } }),
      h("button", { type: "button", class: "icon-btn sm", "aria-label": "Retirer", on: { click: () => { fixes.splice(i, 1); drawFix(); } } }, icon("trash", 16)))),
      h("button", { type: "button", class: "btn sm", on: { click: () => { fixes.push({ titre: "Sport", jours: [], debut: "07:00", fin: "08:00" }); drawFix(); } } }, icon("plus", 15), "Ajouter un créneau fixe"));
    drawFix();
    const from = h("input", { type: "date", value: todayISO(), min: todayISO() });
    const save = () => {
      const r = {
        prenom: prenom.value.trim(), situation, travail: { debut: tw1.value, fin: tw2.value }, dejeuner: { debut: dj1.value, fin: dj2.value },
        diner: { debut: dn1.value, fin: dn2.value }, dejWE: { debut: dw1.value, fin: dw2.value }, soir: soir.value, libreSoir: libre.value, weMatin: we.value,
        maxH: Number(maxH.value) || 15, fixes: fixes.filter((f) => (f.jours || []).length && f.debut && f.fin),
      };
      if (opts.mode !== "change" && !r.prenom) { toast("Écris ton prénom."); return; }
      const built = H.buildModel(r);
      if (opts.mode === "change") {
        if (!isISO(from.value)) { toast("Choisis la date d'effet."); return; }
        S.setCfg({ periodes: { ["w" + uid()]: { du: from.value, modele: built.model } }, fixes: Object.fromEntries(built.fixes.map((f, i) => ["f" + i, f])), wizard: r, dejWE: r.dejWE });
        close(); toast(`Nouveaux horaires à partir du ${fmtDay(from.value, { short: true })} : ${fmtDur(built.weekMin)} de séances par semaine. Le passé ne change pas.`); render();
        return;
      }
      const id = S.newProfileId();
      S.registerCreated(id, r.prenom);
      S.setProfile(id);
      S.setCfg({ prenom: r.prenom, jour1: todayISO(), couleur: "vert", periodes: { w0: { du: todayISO(), modele: built.model } }, fixes: Object.fromEntries(built.fixes.map((f, i) => ["f" + i, f])), wizard: r, dejWE: r.dejWE });
      close();
      toast(`Profil créé : ${fmtDur(built.weekMin)} de séances par semaine. Aujourd'hui, c'est ton Jour 1.`);
      if (opts.onDone) opts.onDone(); else render();
    };
    return [
      opts.mode === "change" ? field("À partir du", from, "Le planning se recalcule à partir de cette date, sans toucher au passé.") : field("Prénom", prenom),
      h("p", { class: "lab" }, "Ta situation"), sit,
      h("p", { class: "muted small" }, "Pour tout le monde : entreprise du lundi au mercredi, cours le jeudi et le vendredi."),
      work,
      h("div", { class: "grid2" }, field("Déjeuner (semaine)", h("div", { class: "grid2" }, dj1, dj2)), field("Dîner", h("div", { class: "grid2" }, dn1, dn2))),
      field("Déjeuner du week-end", h("div", { class: "grid2" }, dw1, dw2)),
      h("p", { class: "lab" }, "Sport ou autres créneaux fixes"), fixBox,
      h("p", { class: "lab" }, "Tes créneaux préférés pour réviser"),
      h("div", { class: "grid2" }, field("Le soir, à partir de", soir), field("Soirée libre dès", libre)),
      h("div", { class: "grid2" }, field("Le week-end, le matin dès", we), field("Heures max par semaine", maxH)),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: save } }, opts.mode === "change" ? "Enregistrer à partir de cette date" : "Créer mon profil")),
    ];
  }, { wide: true });
}
