// Verdict · Réglages : profil (changer de profil), couleur, horaires (périodes datées), minuteur,
// compte (synchronisation, code de transfert), sauvegarde et restauration.
import * as S from "../state.js";
import * as H from "../horaires.js";
import * as P from "../plan.js";
import * as Store from "../store.js";
import { toast, confirmBtn, saveFile, foldAttrs, openSheet } from "../ui.js";
import { h, icon, todayISO, fmtDay, fmtDur, mondayISO, isISO, uid } from "../util.js";
import { V, render, go } from "./shared.js";
import { wizard, modeleSheet } from "./profil.js";
import { applyTheme, wheel, wheelBusy } from "../theme.js";
import { VERSION, DATE, NOTES } from "../version.js";
import { testSound } from "./seance.js";
import { congeSheet } from "./actions.js";

export function applyColor() { if (!wheelBusy()) { const p = S.profile(); applyTheme((p && p.couleur) || "vert"); } }

const section = (id, title, ic, ...kids) => h("details", { class: "panel fold-panel", id: "s-" + id, ...foldAttrs("regl:" + id, id === "profil") },
  h("summary", null, icon(ic, 18), h("span", null, title)), h("div", { class: "fold-body" }, kids));
const toggle = (label, on, fn) => h("label", { class: "chk-row" }, h("input", { type: "checkbox", checked: on, on: { change: (e) => fn(e.target.checked) } }), h("span", null, label));

function periodsList(prof) {
  const today = todayISO();
  const cur = H.periodAt(prof, today);
  return h("ul", { class: "per-list" }, prof.periodes.map((p) => {
    const m = typeof p.modele === "string" ? prof.modeles[p.modele] : p.modele;
    return h("li", { class: "per-row" + (p === cur ? " cur" : "") }, h("b", null, (m && m.nom) || "Horaires"), h("span", { class: "muted small" }, ` à partir du ${fmtDay(p.du, { short: true })}`), p === cur ? h("span", { class: "badge run" }, "en cours") : null);
  }));
}
function optionSheet(o) {
  openSheet(o.texte, (close) => {
    const d = h("input", { type: "date", value: todayISO(), min: todayISO() });
    return [h("label", { class: "field" }, h("span", null, "Date d'arrivée"), d),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => {
        if (!isISO(d.value)) { toast("Choisis la date."); return; }
        S.setCfg({ periodes: { ["o" + uid()]: { du: d.value, modele: o.modele } } }); close(); toast(`Horaires programmés à partir du ${fmtDay(d.value, { short: true })}.`); render();
      } } }, "Programmer"))];
  });
}
function backup() {
  const ta = h("textarea", { rows: "4", placeholder: "Pour restaurer : colle ici une sauvegarde (ou choisis le fichier), puis « Restaurer ».", "aria-label": "Sauvegarde" });
  const restore = () => {
    const r = S.restoreBackup(ta.value);
    toast(r.msg, r.ok ? {} : { error: true });
    if (r.ok) { ta.value = ""; render(); }
  };
  return h("div", { class: "backup" },
    h("p", { class: "lab" }, "Sauvegarde et restauration"),
    h("p", { class: "muted small" }, "Tout est déjà enregistré sur ton compte. Garde quand même une copie de temps en temps. Les sauvegardes des anciennes versions (avant la refonte) sont acceptées : elles sont remises dans ton compte, sans effacer la nouvelle progression."),
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn sm primary", on: { click: async () => {
        try { if (await saveFile(`Verdict sauvegarde ${todayISO()}.json`, S.backupText())) toast("Sauvegarde enregistrée."); } catch (e) { toast(e.message || "Enregistrement impossible : utilise « Copier ».", { error: true }); }
      } } }, icon("download", 15), "Télécharger la sauvegarde"),
      h("button", { type: "button", class: "btn sm", on: { click: () => { const t = S.backupText(); ta.value = t; try { navigator.clipboard.writeText(t).then(() => toast("Sauvegarde copiée."), () => { ta.select(); toast("Copie refusée : le texte est sélectionné."); }); } catch (e) { ta.select(); } } } }, "Copier en texte")),
    h("label", { class: "field" }, h("span", null, "Restaurer depuis un fichier"), h("input", { type: "file", accept: ".json,application/json", on: { change: async (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; ta.value = await f.text(); toast("Fichier lu : touche « Restaurer » pour confirmer."); } } })),
    ta,
    h("div", { class: "btns" }, confirmBtn("Restaurer", "Confirmer la restauration", restore, "btn sm warn")));
}
function transfer() {
  const st = (V.regl.tr = V.regl.tr || { busy: false, made: null, input: "" });
  const run = async (fn) => { if (st.busy) return; st.busy = true; render(); try { await fn(); } catch (e) { toast((e && e.message) || "Ça n'a pas marché.", { error: true }); } st.busy = false; render(); };
  const inp = h("input", { type: "text", placeholder: "K7QF-9M2X-T4AB", maxlength: "20", "aria-label": "Code de transfert", value: st.input, on: { input: (e) => { st.input = e.target.value; } } });
  return h("div", { class: "codebox" },
    h("p", { class: "lab" }, "Transférer avec un code"),
    h("p", { class: "muted small" }, "Pour passer ta progression sur un autre compte Claude. Le code donne accès à une copie pendant 7 jours : garde-le pour toi."),
    st.made ? h("p", null, h("output", { class: "sync-code" }, st.made.code)) : h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", disabled: st.busy, on: { click: () => run(async () => { st.made = await Store.createTransfer(); }) } }, icon("sync", 15), "Créer un code")),
    h("div", { class: "code-row" }, inp, confirmBtn("Récupérer", "Confirmer : tout remplacer", () => run(async () => { await Store.receiveTransfer(inp.value); toast("Progression récupérée."); }), "btn sm")));
}

const hasEveningCards = (prof) => Object.values(prof.modeles).some((m) => m && m.jours && Object.values(m.jours).some((j) => (j || []).some((x) => x.t === "cartes")));
export default function reglages() {
  const prof = S.profile();
  if (!prof) return h("div", { class: "view" });
  const sync = Store.Sync;
  const syncTxt = { local: "Sur cet appareil", loading: "Synchronisation…", ok: "Synchronisé avec ton compte", saving: "Enregistrement…", offline: "Hors ligne", error: "Enregistrement impossible" }[sync.status] || sync.status;
  const focus = V.regl.section;
  if (focus) { V.regl.section = null; setTimeout(() => { const el = document.getElementById("s-" + focus); if (el) { el.open = true; el.scrollIntoView({ block: "start" }); } }, 30); }
  const dej = prof.cfg.dejWE || {}, ses = !Store.hasClaude() ? Store.session() : null, others = S.otherSpaces();
  return h("div", { class: "view reglages" },
    section("profil", ses ? `Mon compte · ${ses.pseudo}` : "Mon compte", "user",
      h("p", null, h("span", { class: "sync-dot s-" + sync.status }), " ", ses ? ["Connecté en tant que ", h("b", null, ses.pseudo), ". Tout ce que tu fais est enregistré sur ce compte."] : Store.hasClaude() ? "Dans l'artefact, ton compte est ton compte Claude. La connexion par pseudo et mot de passe est sur le site verdictdcg.netlify.app." : syncTxt),
      ses ? h("div", { class: "btns" }, confirmBtn("Se déconnecter", "Confirmer la déconnexion", () => {
        if (Store.hasPending()) { Store.retry(); toast("Tes derniers changements ne sont pas encore envoyés : réessaie dans quelques secondes, avec du réseau.", { error: true }); return; }
        Store.logout();
      }, "btn sm warn")) : null,
      h("p", { class: "lab" }, "Modèle d'horaires"),
      h("p", null, h("b", null, prof.base ? "Modèle " + prof.base.prenom : "Mes propres horaires"), h("span", { class: "muted" }, ` · Jour 1 : ${fmtDay(prof.jour1)}`)),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: modeleSheet } }, icon("clock", 15), "Changer de modèle")),
      others.length ? [h("p", { class: "lab" }, "Autres progressions sur ce compte"), h("p", { class: "muted small" }, "Avant la 13.2, chaque profil avait la sienne. Rien n'est effacé en passant de l'une à l'autre."),
        h("div", { class: "btns" }, others.map((o) => confirmBtn(`${o.nom} · ${o.n} étape${o.n > 1 ? "s" : ""}`, "Confirmer : reprendre celle-ci", () => { S.useSpace(o.id); toast("Progression reprise."); render(); }, "btn sm")))] : null),
    section("couleur", "Couleur", "sun",
      wheel(prof.couleur, (hex) => { S.setCfg({ couleur: hex }); render(); }),
      h("p", { class: "muted small" }, "Tourne autour de la roue pour la teinte, rapproche-toi du centre pour l'adoucir. Les dégradés, le mode clair et le mode sombre suivent tout seuls."),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm ghost", on: { click: () => { const was = prof.couleur; S.setCfg({ couleur: "vert" }); render(); toast("Vert d'origine.", { undo: () => { S.setCfg({ couleur: was }); render(); } }); } } }, "Remettre le vert d'origine"))),
    section("horaires", "Horaires", "clock",
      h("p", { class: "muted small" }, prof.note || "Tes horaires de travail, de repas et de sport : les séances ne tombent jamais dessus."),
      periodsList(prof),
      h("div", { class: "btns" },
        h("button", { type: "button", class: "btn sm primary", on: { click: () => wizard({ mode: "change" }) } }, "Changer mes horaires à partir du…"),
        prof.options.map((o) => h("button", { type: "button", class: "btn sm", on: { click: () => optionSheet(o) } }, icon("briefcase", 15), o.texte)),
        h("button", { type: "button", class: "btn sm", on: { click: congeSheet } }, icon("palm", 15), "Congés")),
      h("p", { class: "lab" }, "Déjeuner du week-end"),
      h("div", { class: "grid2" },
        h("input", { type: "time", step: "300", value: dej.debut || "", "aria-label": "Début du déjeuner du week-end", on: { change: (e) => { if (e.target.value) S.setCfg({ dejWE: { debut: e.target.value, fin: dej.fin || "13:30" } }); render(); } } }),
        h("input", { type: "time", step: "300", value: dej.fin || "", "aria-label": "Fin du déjeuner du week-end", on: { change: (e) => { if (e.target.value) S.setCfg({ dejWE: { debut: dej.debut || "12:30", fin: e.target.value } }); render(); } } })),
      h("p", { class: "muted small" }, `Cette semaine : ${fmtDur(H.weekMinutes(prof, mondayISO(todayISO() < prof.jour1 ? prof.jour1 : todayISO())))} de séances.`)),
    section("cartes", "Cartes du jour et calcul fiscal", "cards",
      h("p", { class: "muted small" }, "Où placer les cartes du jour (15 min) et le calcul fiscal (10 min) dans ta journée."),
      h("div", { class: "chips" }, P.CARD_PLACES.filter(([k]) => k !== "soir" || hasEveningCards(prof)).map(([k, l]) => h("button", { type: "button", class: "chip" + (S.pref("cartes", "debut") === k ? " on" : ""), "aria-pressed": String(S.pref("cartes", "debut") === k), on: { click: () => { S.setPref("cartes", k); toast("Planning recalculé."); render(); } } }, l))),
      h("p", { class: "muted small" }, "Conseillé : au début de la séance, quand tu es encore frais. 15 minutes de cartes lancent la séance et ne sautent pas les soirs de fatigue.")),
    section("minuteur", "Mode séance", "timer",
      toggle("Son et vibration à la fin du minuteur", !!S.pref("son", 1), (v) => S.setPref("son", v ? 1 : 0)),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: testSound } }, "Tester le son")),
      h("p", { class: "muted small" }, "L'écran reste allumé pendant la séance (si l'appareil le permet).")),
    section("compte", "Compte, synchronisation et sauvegarde", "sync",
      h("p", null, h("span", { class: "sync-dot s-" + sync.status }), " ", syncTxt),
      sync.message ? h("p", { class: "muted small" }, sync.message) : null,
      sync.status === "error" || sync.status === "offline" ? h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: Store.retry } }, icon("sync", 15), "Réessayer")) : null,
      h("p", { class: "muted small" }, Store.session && Store.session() ? "Connecte-toi avec le même pseudo sur tous tes appareils : ta progression suit." : "Ouvre le même lien Verdict, connecté au même compte Claude, sur tous tes appareils : ta progression suit. Chaque compte a sa propre progression."),
      backup(), Store.hasClaude() ? transfer() : null),
    section("zero", "Repartir de zéro", "undo",
      h("p", { class: "muted small" }, `Efface la progression de ton compte (cases cochées, cartes, carnet, devoirs, trophées). Les réglages et horaires restent.`),
      confirmBtn("Effacer ma progression", "Confirmer : tout effacer", () => { S.resetProfile(); toast("Progression remise à zéro."); render(); })),
    section("version", `Version ${VERSION}`, "note",
      h("p", null, h("span", { class: "ver-n" }, "Verdict " + VERSION), h("span", { class: "muted" }, ` · ${fmtDay(DATE, { weekday: false, year: true })}`)),
      h("div", { class: "ver-list" }, NOTES.map(([v, d, list]) => h("div", null, h("b", null, `${v} · ${d}`), h("ul", { class: "tips" }, list.map((x) => h("li", null, x)))))),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => location.reload() } }, icon("sync", 15), "Recharger la dernière version"))));
}
