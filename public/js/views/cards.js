// Verdict · révision des cartes : une carte prend tout l'écran, avec seulement les 4 boutons de réponse.
// Les cartes « À revoir » reviennent un peu plus loin dans la même séance. Confettis légers à la fin de la pile.
import * as K from "../srs.js";
import * as S from "../state.js";
import { subjShort, loadAll, SUBJECTS } from "../content.js";
import { toast, openSheet, confirmBtn } from "../ui.js";
import { h, icon, reducedMotion, plural, todayISO, fill } from "../util.js";
const S_today = () => todayISO();
import { render } from "./shared.js";
import * as P from "../plan.js";
import { dot } from "./parts.js";
import { addErrorSheet } from "./carnet.js";

const days = (n) => (n <= 0 ? "< 1 j" : n === 1 ? "1 j" : n < 31 ? n + " j" : Math.round(n / 30) + " mois");

export function confetti() {
  if (reducedMotion()) return;
  const box = h("div", { class: "confetti", "aria-hidden": "true" });
  const colors = ["var(--jade)", "var(--mint)", "var(--fi)", "var(--fs)", "var(--so)", "var(--cp)"];
  for (let i = 0; i < 28; i++) box.append(h("i", { style: { left: Math.round(Math.random() * 100) + "%", background: colors[i % colors.length], animationDelay: Math.round(Math.random() * 180) + "ms", transform: `rotate(${Math.round(Math.random() * 360)}deg)` } }));
  document.body.append(box);
  setTimeout(() => box.remove(), 1400);
}

/** Ouvre une séance de cartes : la pile du jour (toutes matières) ou un chapitre. */
export async function openStudy(opts = {}) {
  await loadAll();
  const p = K.pile(opts);
  const queue = [...p.due, ...p.fresh, ...(p.rest || [])];
  if (!queue.length) {
    toast(opts.express ? "Rien à revoir en express : tes cartes de ces chapitres sont bien sues. Relis juste « Mes pièges »." : opts.chapters ? "Aucune carte à revoir pour ces chapitres aujourd'hui." : opts.chapter ? "Aucune carte à revoir pour ce chapitre aujourd'hui." : p.waiting ? "Pile du jour terminée. Les nouvelles cartes suivantes arrivent demain." : "Aucune carte à revoir aujourd'hui.");
    return;
  }
  const total = queue.length, res = { ok: 0, again: 0, n: 0 }, again = new Set();
  let i = 0, flipped = false, last = null, closed = false;
  const root = h("div", { class: "study", role: "dialog", "aria-modal": "true", "aria-label": "Révision des cartes" });
  const prevFocus = document.activeElement;
  document.body.append(root);
  document.body.classList.add("no-scroll");
  const close = () => { if (closed) return; closed = true; root.remove(); document.body.classList.remove("no-scroll"); document.removeEventListener("keydown", onKey); render(); try { prevFocus && prevFocus.focus({ preventScroll: true }); } catch (e) { /* sans effet */ } };
  const onKey = (e) => {
    if (e.key === "Escape") return close();
    if (i >= queue.length) return;
    if (!flipped && (e.key === " " || e.key === "Enter")) { e.preventDefault(); flip(); }
    else if (flipped && ["1", "2", "3", "4"].includes(e.key)) answer(Number(e.key) - 1);
  };
  document.addEventListener("keydown", onKey);
  function flip() { flipped = true; draw(); }
  function answer(g) {
    const c = queue[i];
    const r = K.grade(c, g);
    last = { c, before: r.before, i, g, auto: r.auto };
    res.n++;
    if (g === 0) { res.again++; again.add(c.id); queue.splice(Math.min(queue.length, i + 4), 0, c); }
    else if (!again.has(c.id)) res.ok++;
    i++; flipped = false; draw();
  }
  function undo() {
    if (!last) return;
    K.ungrade(last.c, last.before, last.auto);
    if (last.g === 0) { const k = queue.indexOf(last.c, last.i + 1); if (k > -1) queue.splice(k, 1); res.again--; }
    else if (!again.has(last.c.id)) res.ok--;
    res.n--; i = last.i; flipped = true; last = null; draw();
  }
  function head() {
    const c = queue[i];
    return h("div", { class: "study-top" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Fermer la révision", on: { click: close } }, icon("x")),
      h("div", { class: "study-prog" }, h("span", null, `${Math.min(i + 1, queue.length)} / ${queue.length}`), h("div", { class: "track" }, h("i", { style: { width: Math.round((100 * i) / queue.length) + "%" } }))),
      last ? h("button", { type: "button", class: "icon-btn", "aria-label": "Annuler la dernière réponse", title: "Annuler la dernière réponse", on: { click: undo } }, icon("undo")) : h("span", { class: "icon-ph" }),
      c ? h("button", { type: "button", class: "icon-btn", "aria-label": "Modifier cette carte", title: "Modifier cette carte", on: { click: () => openCardEditor(c, null, () => { const n = K.cardsOf(c.m).find((x) => x.id === c.id); if (n) queue[i] = n; draw(); }) } }, icon("pencil")) : null,
      c ? h("button", { type: "button", class: "icon-btn", "aria-label": "Ajouter au carnet d'erreurs", title: "Ajouter au carnet d'erreurs", on: { click: () => addErrorSheet({ m: c.m, ch: c.ch, txt: c.recto, bon: c.verso, src: "Carte" }) } }, icon("note")) : null);
  }
  function draw() {
    if (closed) return;
    if (i >= queue.length) {
      confetti();
      const rest = opts.express ? { due: [], fresh: [], waiting: 0 } : K.pile(opts);
      // Express de la veille : la ligne « Veille du contrôle » se coche toute seule.
      if (opts.express && opts.slot && !opts.slot.v) { S.setCheck(opts.slot.date, opts.slot, 1); toast("Ligne « Veille » cochée.", { undo: () => S.setCheck(opts.slot.date, opts.slot, 0) }); }
      const slot = !opts.express && !opts.chapter && !opts.chapters && !rest.due.length && !rest.fresh.length ? P.checkKindToday("flashcards") : null;
      if (slot) toast("Ligne « Flashcards » du jour cochée.", { undo: () => S.setCheck(slot.date || S_today(), slot, 0) });
      fill(root, head(), h("div", { class: "study-end" },
        h("div", { class: "end-ic" }, icon("check", 40)),
        h("h2", null, opts.express ? "Express terminé" : "Pile terminée"),
        opts.express ? h("p", { class: "muted" }, "Relis maintenant « Mes pièges » et la fiche des chapitres ratés, puis dors : c'est ce qui fixe le mieux.") : null,
        h("p", null, `${plural(total, "carte")} · ${res.ok} du premier coup${res.again ? ` · ${res.again} revue${res.again > 1 ? "s" : ""} après « À revoir »` : ""}.`),
        rest.waiting && !opts.chapter ? h("p", { class: "muted" }, `${plural(rest.waiting, "nouvelle carte", "nouvelles cartes")} en attente : elles arriveront les jours suivants (${K.newPerDay()} par jour au maximum).`) : null,
        h("div", { class: "btns center" }, h("button", { type: "button", class: "btn primary big", on: { click: close } }, "Terminer"))));
      return;
    }
    const c = queue[i], st = K.cardState(c.m, c.id), pv = K.previewDays(st);
    const isNew = !(st && st.s);
    const face = h("div", { class: "fc" + (flipped ? " flipped" : ""), role: "button", tabindex: "0", "aria-label": flipped ? "Revoir la question" : "Retourner la carte", on: { click: () => { if (!flipped) flip(); else { flipped = false; draw(); } } } },
      h("div", { class: "fc-in" },
        h("div", { class: "fc-side front" },
          h("p", { class: "fc-meta" }, dot(c.m), subjShort(c.m), c.chapter ? (() => { const u = S.chapterById(c.ch || c.chapter) || {}; return ` · ch. ${u.num || ""}${u.titre ? " · " + u.titre : ""}`; })() : "", isNew ? h("span", { class: "badge soft" }, "Nouvelle") : null, c.niveau === "bonus" ? h("span", { class: "badge soft" }, "Bonus") : null, c.tombe ? h("span", { class: "badge hot" }, "Tombé à l'examen") : null),
          h("p", { class: "fc-q" }, c.recto),
          h("p", { class: "fc-hint" }, "Touche la carte pour voir la réponse")),
        h("div", { class: "fc-side back", "aria-live": "polite" },
          h("p", { class: "fc-meta" }, c.recto),
          h("p", { class: "fc-a" }, flipped ? c.verso : ""),
          h("p", { class: "fc-src" }, c.perso ? "Ma carte" : "Source : " + (c.source || "cours")),
          h("p", { class: "fc-hint" }, "Touche la carte pour revoir la question"))));
    const btns = flipped ? h("div", { class: "grades" }, K.GRADES.map(([g, label]) => h("button", { type: "button", class: "grade g" + g, on: { click: () => answer(Number(g)) } }, h("b", null, label), h("span", null, days(pv[Number(g)]))))) : h("div", { class: "grades wait" }, h("button", { type: "button", class: "btn primary big wide", on: { click: flip } }, "Voir la réponse"));
    fill(root, head(), h("div", { class: "study-card" }, face), btns);
    const f = root.querySelector(flipped ? ".grade.g2" : ".fc");
    if (f) f.focus({ preventScroll: true });
  }
  draw();
}

/** Créer ou modifier une carte (une carte du cours modifiée garde sa source). */
export function openCardEditor(card, where, after) {
  const isNew = !card;
  openSheet(isNew ? "Créer une carte" : "Modifier la carte", (close) => {
    let m = card ? card.m : (where && where.m) || "fi", ch = card ? card.ch : (where && where.ch) || "";
    const recto = h("textarea", { rows: "3", maxlength: "300", placeholder: "Question (une seule information)" }); recto.value = card ? card.recto : "";
    const verso = h("textarea", { rows: "3", maxlength: "300", placeholder: "Réponse en une ou deux lignes" }); verso.value = card ? card.verso : "";
    const niv = h("select", null, h("option", { value: "noyau" }, "Noyau : à savoir absolument"), h("option", { value: "bonus" }, "Bonus"));
    niv.value = card ? card.niveau : "noyau";
    const chSel = h("select");
    const fillCh = () => { fill(chSel, h("option", { value: "" }, "Sans chapitre"), ...K.unitsOf(m).map((u) => h("option", { value: u.id }, `Ch. ${u.num} · ${u.titre}`))); chSel.value = ch; };
    const mSel = h("select", { on: { change: (e) => { m = e.target.value; ch = ""; fillCh(); } } }, SUBJECTS.map((x) => h("option", { value: x }, subjShort(x))));
    mSel.value = m; fillCh();
    const field = (l, e) => h("label", { class: "field" }, h("span", null, l), e);
    const save = () => {
      const r = recto.value.trim(), v = verso.value.trim();
      if (!r || !v) { toast("Écris la question et la réponse."); return; }
      if (isNew) { K.createCard(mSel.value, chSel.value, { recto: r, verso: v, niveau: niv.value }); toast("Carte créée : elle entre dans ta pile."); }
      else if (card.perso) K.saveCardEdit(card, { m: mSel.value, ch: chSel.value, recto: r, verso: v, niveau: niv.value });
      else K.saveCardEdit(card, { recto: r, verso: v, niveau: niv.value });
      close(); if (!isNew) toast("Carte modifiée."); if (after) after();
    };
    return [
      isNew || card.perso ? h("div", { class: "grid2" }, field("Matière", mSel), field("Chapitre", chSel)) : h("p", { class: "muted small" }, "Carte du cours · source : " + (card.source || "cours") + ". Ta version remplace celle du cours, sur tous tes appareils."),
      field("Question", recto), field("Réponse", verso), field("Niveau", niv),
      h("div", { class: "btns split" },
        h("button", { type: "button", class: "btn primary", on: { click: save } }, "Enregistrer"),
        !isNew ? confirmBtn(card.perso ? "Supprimer la carte" : "Retirer de mes cartes", "Confirmer", () => { K.deleteCard(card); close(); toast("Carte retirée.", { undo: () => K.restoreCard(card) }); if (after) after(); }) : null),
    ];
  });
}
