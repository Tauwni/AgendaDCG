// Verdict · carnet d'erreurs : ajout en un clic (depuis une carte, un sujet ou à la main), étiquettes,
// erreur → carte en un clic, nouvelle tentative 3 jours après une erreur importante, et « Mes pièges ».
import * as K from "../srs.js";
import * as S from "../state.js";
import * as Timer from "../timer.js";
import { SUBJECTS, subjShort, subjName } from "../content.js";
import { toast, openSheet, confirmBtn } from "../ui.js";
import { h, icon, todayISO, relDay, plural, fill } from "../util.js";
import { V, render } from "./shared.js";
import { dot } from "./parts.js";

const TAG = Object.fromEntries(K.ERR_LABELS);
const f = { m: "all", show: "ouvertes" };

export function addErrorSheet(pre = {}) {
  openSheet("Noter une erreur", (close) => {
    let m = pre.m && SUBJECTS.includes(pre.m) ? pre.m : V.rev.m || "fi", tag = pre.tag || "regle", imp = !!pre.imp;
    const txt = h("textarea", { rows: "3", maxlength: "400", placeholder: "Ce que je me suis trompé (ou la question ratée)" }); txt.value = pre.txt || "";
    const bon = h("textarea", { rows: "3", maxlength: "400", placeholder: "La bonne réponse, la règle ou la méthode" }); bon.value = pre.bon || "";
    const chSel = h("select");
    const fillCh = (keep) => { fill(chSel, h("option", { value: "" }, "Sans chapitre"), ...K.unitsOf(m).map((u) => h("option", { value: u.id }, `Ch. ${u.num} · ${u.titre}`))); chSel.value = keep || ""; };
    fillCh(pre.ch);
    const mSel = h("select", { on: { change: (e) => { m = e.target.value; fillCh(""); } } }, SUBJECTS.map((x) => h("option", { value: x }, subjName(x)))); mSel.value = m;
    const tags = h("div", { class: "chips" });
    const drawTags = () => fill(tags, ...K.ERR_TAGS.map(([k, t]) => h("button", { type: "button", class: "chip" + (tag === k ? " on" : ""), "aria-pressed": String(tag === k), on: { click: () => { tag = k; drawTags(); } } }, t)));
    drawTags();
    const impBox = h("input", { type: "checkbox", checked: imp, on: { change: (e) => { imp = e.target.checked; } } });
    const field = (l, e) => h("label", { class: "field" }, h("span", null, l), e);
    return [
      h("div", { class: "grid2" }, field("Matière", mSel), field("Chapitre", chSel)),
      field("Mon erreur", txt), field("La bonne réponse", bon),
      h("p", { class: "lab" }, "Étiquette"), tags,
      h("label", { class: "chk-row" }, impBox, h("span", null, "Erreur importante : nouvelle tentative dans 3 jours")),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => {
        if (!txt.value.trim()) { toast("Décris l'erreur en une phrase."); return; }
        const id = K.addError({ m: mSel.value, ch: chSel.value, txt: txt.value.trim(), bon: bon.value.trim(), tag, imp, src: pre.src || "" });
        close(); toast(imp ? "Erreur notée : nouvelle tentative " + relDay(K.errors()[id] ? K.errors()[id].retry : todayISO()) + "." : "Erreur notée dans le carnet.", { undo: () => K.patchError(id, { x: 1 }) });
      } } }, "Enregistrer")),
    ];
  });
}

export function errorRow(e) {
  const ch = e.ch ? S.chapterById(e.ch) : null, today = todayISO();
  const due = !e.ok && e.retry && e.retry <= today;
  return h("li", { class: "err" + (e.ok ? " ok" : "") + (due ? " due" : "") },
    h("p", { class: "err-meta" }, dot(e.m), subjShort(e.m), ch ? ` · ch. ${ch.num}` : "", h("span", { class: "badge soft" }, TAG[e.tag] || "Erreur"), e.imp ? h("span", { class: "badge warn" }, "Importante") : null,
      e.ok ? h("span", { class: "badge okb" }, "Retravaillée") : e.retry ? h("span", { class: "badge" + (due ? " late" : "") }, due ? "À retenter" : "Retenter " + relDay(e.retry)) : null),
    h("p", { class: "err-t" }, e.txt),
    e.auto ? h("p", { class: "muted small" }, icon("sync", 13), " Ajoutée toute seule : ", (e.src || "").toLowerCase()) : null,
    e.bon ? h("p", { class: "err-b" }, h("b", null, "Bonne réponse : "), e.bon) : null,
    h("div", { class: "btns" },
      !e.ok && e.retry ? h("button", { type: "button", class: "btn sm", on: { click: () => { K.retryResult(e.id, true); toast("Bravo : erreur retravaillée.", { undo: () => K.patchError(e.id, { ok: 0, retry: e.retry, n: e.n || 0 }) }); } } }, icon("check", 15), "Réussie") : null,
      !e.ok && e.retry ? h("button", { type: "button", class: "btn sm ghost", on: { click: () => { K.retryResult(e.id, false); toast("Nouvelle tentative dans 3 jours."); } } }, "Encore ratée") : null,
      !e.ok && !e.retry ? h("button", { type: "button", class: "btn sm ghost", on: { click: () => K.patchError(e.id, { ok: 1, okDate: today }) } }, icon("check", 15), "Retravaillée") : null,
      e.auto && /^Carte/.test(e.src || "") ? null : e.card ? h("span", { class: "badge" }, icon("cards", 13), "Carte créée") : h("button", { type: "button", class: "btn sm", on: { click: () => { K.errorToCard(e.id); toast("Carte créée : elle entre dans ta pile."); } } }, icon("cards", 15), "En faire une carte"),
      confirmBtn("Supprimer", "Confirmer", () => { K.patchError(e.id, { x: 1 }); toast("Erreur supprimée.", { undo: () => K.patchError(e.id, { x: 0 }) }); }, "btn sm ghost")));
}

/** « Mes pièges » : 10 minutes pour relire ses erreurs, les plus importantes et les plus anciennes d'abord. */
export function piegesSession(m) {
  const list = Object.entries(K.errors()).map(([id, e]) => ({ id, ...e })).filter((e) => e && !e.x && (!m || m === "all" || e.m === m))
    .sort((a, b) => (b.imp || 0) - (a.imp || 0) || (a.ok || 0) - (b.ok || 0) || (a.date || "").localeCompare(b.date || ""));
  if (!list.length) { toast("Ton carnet est vide : note tes erreurs depuis une carte ou un sujet."); return; }
  const today = todayISO();
  Timer.start({ date: today, id: "pieges-" + today, subject: m && m !== "all" ? m : "mix", dur: 10, kind: "carnet", label: "Mes pièges" }, 10, { label: "Mes pièges · 10 min" });
  let i = 0, shown = false;
  openSheet("Mes pièges", (close) => {
    const box = h("div", { class: "pieges" });
    const draw = () => {
      const e = list[i % list.length];
      const ch = e.ch ? S.chapterById(e.ch) : null;
      fill(box, 
        h("p", { class: "muted small" }, `${(i % list.length) + 1} / ${list.length} · ${subjShort(e.m)}${ch ? " · ch. " + ch.num : ""} · ${TAG[e.tag] || ""}`),
        h("div", { class: "piege-card" + (shown ? " shown" : "") }, h("p", { class: "fc-q" }, e.txt), shown ? h("p", { class: "fc-a" }, e.bon || "Pas de correction notée : complète-la dans le carnet.") : null),
        h("div", { class: "btns" },
          !shown ? h("button", { type: "button", class: "btn primary", on: { click: () => { shown = true; draw(); } } }, "Voir la bonne réponse")
            : h("button", { type: "button", class: "btn primary", on: { click: () => { shown = false; i++; draw(); } } }, "Suivant", icon("right", 16)),
          h("button", { type: "button", class: "btn ghost", on: { click: close } }, "Terminer")));
    };
    draw();
    return box;
  });
}

export function errorsTab() {
  const all = Object.entries(K.errors()).map(([id, e]) => ({ id, ...e })).filter((e) => e && !e.x);
  const due = K.retryDue();
  const list = all.filter((e) => (f.m === "all" || e.m === f.m) && (f.show === "toutes" || (f.show === "ouvertes" ? !e.ok : e.retry && !e.ok && e.retry <= todayISO())))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
  const counts = {};
  for (const e of all) if (!e.ok) counts[e.tag] = (counts[e.tag] || 0) + 1;
  return [
    h("section", { class: "panel" },
      h("div", { class: "panel-head" }, h("h3", null, icon("note", 18), "Carnet d'erreurs"), h("button", { type: "button", class: "btn sm primary", on: { click: () => addErrorSheet({}) } }, icon("plus", 15), "Noter une erreur")),
      h("p", { class: "muted small" }, `${plural(all.filter((e) => !e.ok).length, "erreur à retravailler", "erreurs à retravailler")}${due.length ? ` · ${due.length} à retenter aujourd'hui` : ""}. ` + K.ERR_LABELS.filter(([k]) => counts[k]).map(([k, t]) => `${t} : ${counts[k]}`).join(" · ")),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn", on: { click: () => piegesSession(f.m) } }, icon("timer", 16), "Mes pièges · 10 min")),
      h("div", { class: "chips" }, [["all", "Toutes"], ...SUBJECTS.map((x) => [x, subjShort(x)])].map(([k, t]) => h("button", { type: "button", class: "chip" + (f.m === k ? " on" : ""), "aria-pressed": String(f.m === k), on: { click: () => { f.m = k; render(); } } }, k !== "all" ? dot(k) : null, t))),
      h("div", { class: "chips" }, [["ouvertes", "À retravailler"], ["retenter", "À retenter"], ["toutes", "Tout l'historique"]].map(([k, t]) => h("button", { type: "button", class: "chip" + (f.show === k ? " on" : ""), "aria-pressed": String(f.show === k), on: { click: () => { f.show = k; render(); } } }, t))),
      list.length ? h("ul", { class: "err-list" }, list.map(errorRow)) : h("p", { class: "empty" }, all.length ? "Rien dans ce filtre." : "Le carnet se remplit tout seul : une carte ratée deux fois, un calcul du jour faux, une question de sujet ratée. Tu peux aussi noter une erreur à la main. Chaque erreur revient 2 à 3 jours plus tard pour être retentée.")),
  ];
}
