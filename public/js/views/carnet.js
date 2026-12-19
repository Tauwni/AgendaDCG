// Verdict · carnet d'erreurs : le type d'erreur et une ligne libre. Les erreurs reviennent dans le Mix suivant.
import * as K from "../srs.js";
import * as S from "../state.js";
import { SUBJECTS, subjName, subjShort, chapterMeta } from "../content.js";
import { toast, openSheet, seg } from "../ui.js";
import { h, icon, fmtDay } from "../util.js";
import { render, dot } from "./shared.js";

/** Ouvre le formulaire « Raté » : type d'erreur + une ligne. pre = { m, ch, key, label }. */
export function addErrorSheet(pre = {}, after) {
  let type = "regle", card = false;
  openSheet("Carnet d'erreurs", (close) => {
    const txt = h("input", { type: "text", maxlength: "200", placeholder: "En une ligne : ce que j'ai raté et ce qu'il fallait faire", autofocus: true, "aria-label": "Ce que j'ai raté" });
    const mSel = h("select", { "aria-label": "Matière" }, SUBJECTS.map((m) => h("option", { value: m }, subjName(m))));
    mSel.value = pre.m && SUBJECTS.includes(pre.m) ? pre.m : "so";
    const types = h("div", { class: "chips" });
    const drawTypes = () => types.replaceChildren(...K.ERR_TYPES.map(([k, l]) => h("button", { type: "button", class: "chip" + (type === k ? " on" : ""), "aria-pressed": String(type === k), on: { click: () => { type = k; drawTypes(); } } }, l)));
    drawTypes();
    const save = () => {
      const t = txt.value.trim();
      const id = K.addError({ m: mSel.value, ch: pre.ch || null, key: pre.key || null, type, txt: t, label: pre.label || "" });
      if (card) K.createCard({ m: mSel.value, ch: pre.ch || null, recto: pre.label ? `${pre.label} : piège ?` : t || "Mon erreur", verso: t || K.errTypeLabel(type), source: "Carnet d'erreurs" });
      close();
      toast(card ? "Noté au carnet, et ajouté à tes cartes." : "Noté au carnet : ça revient dans le prochain Mix.", { undo: () => K.patchError(id, { x: 1 }) });
      if (after) after(id);
      render();
    };
    return [
      pre.label ? h("p", { class: "muted" }, pre.label) : null,
      !pre.m ? h("label", { class: "field" }, h("span", null, "Matière"), mSel) : null,
      h("p", { class: "lab" }, "Type d'erreur"), types,
      h("label", { class: "field" }, h("span", null, "Une ligne"), txt),
      h("label", { class: "chk-row" }, h("input", { type: "checkbox", on: { change: (e) => { card = e.target.checked; } } }), h("span", null, "En faire aussi une carte")),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: save } }, "Enregistrer"), h("button", { type: "button", class: "btn ghost", on: { click: () => { close(); if (after) after(null); } } }, "Passer")),
    ];
  });
}

export function errorRow(e, opts = {}) {
  const ch = e.ch ? chapterMeta(e.ch) : null;
  return h("li", { class: "err-row" + (e.ok ? " ok" : "") },
    h("div", { class: "err-b" },
      h("p", { class: "err-h" }, dot(e.m || "mix"), h("b", null, K.errTypeLabel(e.type)), h("span", { class: "muted small" }, `${subjShort(e.m) || ""}${ch ? " · " + ch.titre : ""} · ${fmtDay(e.d, { short: true })}`)),
      e.label ? h("p", { class: "muted small" }, e.label) : null,
      e.txt ? h("p", null, e.txt) : null),
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn sm" + (e.ok ? "" : " primary"), "aria-pressed": String(!!e.ok), on: { click: () => { K.patchError(e.id, { ok: e.ok ? 0 : 1 }); render(); } } }, icon("check", 15), e.ok ? "Revue" : "Revue ?"),
      opts.noCard ? null : h("button", { type: "button", class: "btn sm ghost", title: "En faire une carte", on: { click: () => { K.createCard({ m: e.m, ch: e.ch, recto: e.label ? `${e.label} : le piège ?` : e.txt, verso: e.txt || K.errTypeLabel(e.type), source: "Carnet d'erreurs" }); toast("Carte créée : elle entre dans ta pile."); } } }, icon("cards", 15), "En carte"),
      h("button", { type: "button", class: "icon-btn sm", "aria-label": "Supprimer", on: { click: () => { K.patchError(e.id, { x: 1 }); toast("Erreur retirée.", { undo: () => K.patchError(e.id, { x: 0 }) }); render(); } } }, icon("trash", 16))));
}

const st = { m: "all", show: "open" };
export function carnetPanel() {
  const list = K.errors().filter((e) => (st.m === "all" || e.m === st.m) && (st.show === "all" || !e.ok));
  return h("section", { class: "panel" },
    h("div", { class: "panel-head" }, h("h3", null, icon("note", 18), "Carnet d'erreurs"),
      h("button", { type: "button", class: "btn sm", on: { click: () => addErrorSheet({}) } }, icon("plus", 15), "Ajouter")),
    h("p", { class: "muted small" }, "Chaque erreur revient dans le Mix suivant de sa matière, jusqu'à ce que tu la marques « Revue »."),
    h("div", { class: "btns" }, seg([["all", "Toutes"], ...SUBJECTS.map((m) => [m, subjShort(m)])], st.m, (v) => { st.m = v; render(); }, "Matière"),
      seg([["open", "À revoir"], ["all", "Tout"]], st.show, (v) => { st.show = v; render(); }, "Filtre")),
    list.length ? h("ul", { class: "err-list" }, list.map((e) => errorRow(e))) : h("p", { class: "empty" }, "Rien à revoir ici."));
}
