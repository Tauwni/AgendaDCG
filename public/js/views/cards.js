// Verdict · révision des cartes : une carte occupe tout l'écran, quatre boutons fixent la prochaine révision.
// La pile du jour mélange toutes les matières. Une carte « Raté » revient un peu plus loin dans la même séance.
import * as K from "../srs.js";
import * as S from "../state.js";
import { SUBJECTS, subjShort, subjName, chapterMeta } from "../content.js";
import { toast, openSheet } from "../ui.js";
import { h, icon, reducedMotion, plural, fill, todayISO } from "../util.js";
import { render, dot } from "./shared.js";
import { signalBtn } from "./signaler.js";

const days = (n) => (n === 1 ? "demain" : n + " j");

export function confetti() {
  if (reducedMotion()) return;
  const box = h("div", { class: "confetti", "aria-hidden": "true" });
  const colors = ["var(--jade)", "var(--mint)", "var(--fi)", "var(--fs)", "var(--so)", "var(--cp)"];
  for (let i = 0; i < 28; i++) box.append(h("i", { style: { left: Math.round(Math.random() * 100) + "%", background: colors[i % colors.length], animationDelay: Math.round(Math.random() * 180) + "ms", transform: `rotate(${Math.round(Math.random() * 360)}deg)` } }));
  document.body.append(box);
  setTimeout(() => box.remove(), 1400);
}

/** Ouvre une séance de cartes. opts : { m: [matières], ch, all: true (toutes les cartes, pas seulement dues), title, onEnd(done) }. */
export function openStudy(opts = {}) {
  let queue;
  if (opts.all) queue = K.allCards().filter((c) => (!opts.m || opts.m.includes(c.m)) && (!opts.ch || c.ch === opts.ch));
  else { const p = K.pile(opts); queue = [...p.due, ...p.fresh]; }
  if (opts.limit) queue = queue.slice(0, opts.limit);
  if (!queue.length) {
    toast(opts.ch ? "Pas encore de cartes pour ce chapitre." : "Aucune carte à réviser aujourd'hui : elles arrivent avec les chapitres.");
    if (opts.onEnd) opts.onEnd(true);
    return;
  }
  const total = queue.length, res = { ok: 0, again: 0 }, again = new Set();
  let i = 0, flipped = false, last = null, closed = false;
  const root = h("div", { class: "study", role: "dialog", "aria-modal": "true", "aria-label": opts.title || "Cartes" });
  const prevFocus = document.activeElement;
  document.body.append(root);
  document.body.classList.add("no-scroll");
  const close = (finished) => {
    if (closed) return; closed = true; root.remove(); document.body.classList.remove("no-scroll"); document.removeEventListener("keydown", onKey);
    // La pile du jour terminée coche la ligne « Cartes du jour ».
    if (finished && !opts.m && !opts.ch && !opts.all) { const k = `fx:${todayISO()}:cartes`; if (!S.isDone(k)) S.setStatus(k, "ok", { m: "mix", dur: 15, ty: "cartes" }); }
    if (opts.onEnd) opts.onEnd(!!finished); render();
    try { prevFocus && prevFocus.focus({ preventScroll: true }); } catch (e) { /* sans effet */ }
  };
  const onKey = (e) => {
    if (e.key === "Escape") return close(false);
    if (i >= queue.length) return;
    if (!flipped && (e.key === " " || e.key === "Enter")) { e.preventDefault(); flip(); }
    else if (flipped && ["1", "2", "3", "4"].includes(e.key)) answer(Number(e.key) - 1);
  };
  document.addEventListener("keydown", onKey);
  const flip = () => { flipped = true; draw(); };
  function answer(g) {
    const c = queue[i];
    const before = K.grade(c, g);
    last = { c, before, i, g };
    if (g === 0) { res.again++; again.add(c.id); queue.splice(Math.min(queue.length, i + 4), 0, c); }
    else if (!again.has(c.id)) res.ok++;
    i++; flipped = false; draw();
  }
  function undo() {
    if (!last) return;
    K.ungrade(last.c, last.before);
    if (last.g === 0) { const k = queue.indexOf(last.c, last.i + 1); if (k > -1) queue.splice(k, 1); res.again--; }
    else if (!again.has(last.c.id)) res.ok--;
    i = last.i; flipped = true; last = null; draw();
  }
  function head() {
    const c = queue[i];
    return h("div", { class: "study-top" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Fermer", on: { click: () => close(false) } }, icon("x")),
      h("div", { class: "study-prog" }, h("span", null, `${Math.min(i + 1, queue.length)} / ${queue.length}`), h("div", { class: "track" }, h("i", { style: { width: Math.round((100 * i) / queue.length) + "%" } }))),
      last ? h("button", { type: "button", class: "icon-btn", "aria-label": "Annuler la dernière réponse", title: "Annuler la dernière réponse", on: { click: undo } }, icon("undo")) : h("span", { class: "icon-ph" }),
      c ? signalBtn("carte:" + c.id, `Carte · ${c.recto}`, { icon: true }) : null);
  }
  function draw() {
    if (closed) return;
    if (i >= queue.length) {
      confetti();
      fill(root, head(), h("div", { class: "study-end" },
        h("div", { class: "end-ic" }, icon("check", 40)),
        h("h2", null, opts.title ? opts.title + " : terminé" : "Pile terminée"),
        h("p", null, `${plural(total, "carte")} · ${res.ok} du premier coup${res.again ? ` · ${res.again} ratée${res.again > 1 ? "s" : ""} puis revue${res.again > 1 ? "s" : ""}` : ""}.`),
        h("div", { class: "btns center" }, h("button", { type: "button", class: "btn primary big", on: { click: () => close(true) } }, "Terminer"))));
      return;
    }
    const c = queue[i], st = K.cardState(c.id), ch = c.ch ? chapterMeta(c.ch) : null;
    const face = h("div", { class: "fc" + (flipped ? " flipped" : ""), role: flipped ? null : "button", tabindex: flipped ? null : "0", "aria-label": flipped ? null : "Retourner la carte", on: { click: () => { if (!flipped) flip(); } } },
      h("div", { class: "fc-in" },
        h("div", { class: "fc-side front" },
          h("p", { class: "fc-meta" }, dot(c.m), subjShort(c.m), ch ? ` · ${ch.titre}` : "", !st ? h("span", { class: "badge soft" }, "Nouvelle") : null,
            c.tombe && c.tombe.length ? h("span", { class: "badge hot" }, "Tombé à l'examen") : null),
          h("p", { class: "fc-q" }, c.recto),
          h("p", { class: "fc-hint" }, "Touche la carte pour voir la réponse")),
        h("div", { class: "fc-side back", "aria-live": "polite" },
          h("p", { class: "fc-meta" }, c.recto),
          h("p", { class: "fc-a" }, flipped ? c.verso : ""),
          h("p", { class: "fc-src" }, c.perso ? "Ma carte" : "Source : " + (c.source || "cours")))));
    const btns = flipped ? h("div", { class: "grades" }, K.GRADES.map(([g, label, n]) => h("button", { type: "button", class: "grade g" + g, on: { click: () => answer(g) } }, h("b", null, label), h("span", null, days(n)))))
      : h("div", { class: "grades wait" }, h("button", { type: "button", class: "btn primary big wide", on: { click: flip } }, "Voir la réponse"));
    fill(root, head(), h("div", { class: "study-card" }, face), btns);
    const f = root.querySelector(flipped ? ".grade.g2" : ".fc");
    if (f) f.focus({ preventScroll: true });
  }
  draw();
}

/** Créer une carte (depuis un chapitre, une notion en gras de la fiche ou une erreur). */
export function openCardEditor(pre = {}) {
  openSheet("Créer une carte", (close) => {
    const recto = h("textarea", { rows: "3", maxlength: "300", placeholder: "Question (une seule information)" }); recto.value = pre.recto || "";
    const verso = h("textarea", { rows: "3", maxlength: "300", placeholder: "Réponse en une ou deux lignes" }); verso.value = pre.verso || "";
    const mSel = h("select", null, SUBJECTS.map((x) => h("option", { value: x }, subjName(x)))); mSel.value = pre.m || "so";
    const save = () => {
      const r = recto.value.trim(), v = verso.value.trim();
      if (!r || !v) { toast("Écris la question et la réponse."); return; }
      K.createCard({ m: mSel.value, ch: pre.ch || null, recto: r, verso: v, source: pre.source || "Ma carte" });
      close(); toast("Carte créée : elle entre dans ta pile."); render();
    };
    return [
      pre.ch ? null : h("label", { class: "field" }, h("span", null, "Matière"), mSel),
      h("label", { class: "field" }, h("span", null, "Question"), recto),
      h("label", { class: "field" }, h("span", null, "Réponse"), verso),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: save } }, "Enregistrer")),
    ];
  });
}
