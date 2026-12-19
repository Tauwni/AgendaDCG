// Verdict · bouton « Signaler une erreur » (fiches, corrigés, cartes) et écran « Signalements » (réservé à Tony).
import * as G from "../signal.js";
import * as S from "../state.js";
import { toast, openSheet, seg } from "../ui.js";
import { h, icon, fmtDay, iso, plural } from "../util.js";
import { render } from "./shared.js";

export function signalBtn(cible, libelle, opts = {}) {
  const n = G.openFor(cible).length;
  const open = () => openSheet("Signaler une erreur", (close) => {
    const inp = h("input", { type: "text", maxlength: "200", autofocus: true, placeholder: "Décris l'erreur en une ligne", "aria-label": "L'erreur, en une ligne" });
    const send = async () => {
      const t = inp.value.trim();
      if (!t) { toast("Décris l'erreur en une ligne."); return; }
      close();
      const shared = await G.add(cible, libelle, t, (S.profile() || {}).prenom);
      toast(shared ? "Merci : signalement envoyé, visible de toute la classe." : "Signalement gardé sur cet appareil (compte indisponible).");
      render();
    };
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
    return [h("p", { class: "muted small" }, libelle), inp,
      n ? h("p", { class: "muted small" }, plural(n, "signalement en cours", "signalements en cours") + " sur cet élément.") : null,
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: send } }, icon("report", 16), "Envoyer"))];
  });
  if (opts.icon) return h("button", { type: "button", class: "icon-btn" + (n ? " has-sig" : ""), "aria-label": "Signaler une erreur" + (n ? ` (${n} en cours)` : ""), title: n ? plural(n, "signalement en cours", "signalements en cours") : "Signaler une erreur", on: { click: open } }, icon("report"), n ? h("span", { class: "sig-n" }, String(n)) : null);
  return h("span", { class: "sig" },
    h("button", { type: "button", class: "btn sm ghost", on: { click: open } }, icon("report", 15), "Signaler une erreur"),
    n ? h("span", { class: "badge warn" }, plural(n, "signalement en cours", "signalements en cours")) : null);
}

const st = { f: "a_corriger" };
export function signalementsPanel() {
  const list = G.all().filter((r) => st.f === "all" || (st.f === "corrige" ? r.etat === "corrige" : r.etat !== "corrige"));
  return h("section", { class: "panel" },
    h("div", { class: "panel-head" }, h("h3", null, icon("report", 18), "Signalements"), h("span", { class: "badge" }, plural(G.pending().length, "à corriger", "à corriger"))),
    h("p", { class: "muted small" }, "Les erreurs signalées par la classe sur les fiches, corrigés et cartes. Quand c'est corrigé dans le contenu (via tes Projets), passe-les à « corrigé »."),
    seg([["a_corriger", "À corriger"], ["corrige", "Corrigés"], ["all", "Tous"]], st.f, (v) => { st.f = v; render(); }, "Filtre"),
    list.length ? h("ul", { class: "sig-list" }, list.map((r) => h("li", { class: "sig-row" + (r.etat === "corrige" ? " ok" : "") },
      h("div", null, h("b", null, r.libelle || r.cible), h("p", null, r.texte),
        h("p", { class: "muted small" }, `${r.prenom ? r.prenom + " · " : ""}${r.at ? fmtDay(iso(new Date(r.at)), { short: true }) : ""} · ${r.cible}`)),
      h("button", { type: "button", class: "btn sm" + (r.etat === "corrige" ? "" : " primary"), on: { click: async () => { const ok = await G.setEtat(r, r.etat === "corrige" ? "a_corriger" : "corrige"); if (!ok) toast("Changement refusé : réessaie depuis le compte de Tony.", { error: true }); render(); } } },
        icon("check", 15), r.etat === "corrige" ? "Corrigé" : "Marquer corrigé")))) : h("p", { class: "empty" }, "Aucun signalement ici."));
}
