// Verdict · Plus : compte, synchronisation et sauvegarde, règles de départ, minuteur et cartes,
// semaine type, dates des épreuves.
import * as P from "../plan.js";
import * as S from "../state.js";
import * as Store from "../store.js";
import * as Timer from "../timer.js";
import { C, SUBJECTS, subjName } from "../content.js";
import { toast, confirmBtn, seg, saveFile, foldAttrs, jumpTo } from "../ui.js";
import { h, icon, todayISO, addDaysISO, mondayISO, hm, mm, uid, clone, isObj, fmtDay } from "../util.js";
import { V, render } from "./shared.js";
import { tagline } from "../phrases.js";
import * as K from "../srs.js";
import { examDates } from "./home.js";
import { dot } from "./parts.js";
import * as Rappels from "../rappels.js";

const MODELS = [["entreprise", "Entreprise"], ["cours", "Cours"], ["samedi", "Samedi"], ["dimanche", "Dimanche"], ["conge", "Congé et férié"], ["charge", "Période chargée"]];
const KINDS = ["flashcards", "calcul", "seance", "rattrapage", "devoirs", "exercices", "chrono", "autotest", "espacee", "ciblee", "annale", "chaud", "carnet", "postit"];
const SPECS = () => [["rot", "Rotation équilibrée"], ["chrono", "Rotation des chronos"], ["old", "Révision espacée"], ["cours", "Matières du jour"], ["dev", "Devoirs"], ["mix", "Toutes matières"], ...SUBJECTS.map((m) => [m, subjName(m)])];
const ed = { model: "entreprise", draft: null, from: "auj" };

// Chaque rubrique est un pli : la page Plus devient un menu court ; l'état ouvert ou fermé est gardé.
let HINTS = {};
const section = (id, title, ic, ...kids) => h("details", { class: "panel fold-panel", id: "s-" + id, ...foldAttrs("plus:" + id, false) },
  h("summary", null, icon(ic, 18), h("span", null, title), HINTS[id] ? h("span", { class: "fold-hint" }, HINTS[id]) : null), h("div", { class: "fold-body" }, kids));
const sel = (opts, value, on) => { const e = h("select", { on: { change: on } }, opts.map(([v, t]) => h("option", { value: v }, t))); e.value = value; return e; };
const toggle = (label, on, fn) => h("label", { class: "chk-row" }, h("input", { type: "checkbox", checked: on, on: { change: (e) => fn(e.target.checked) } }), h("span", null, label));

/* ---------- Semaine type ---------- */
const WD_SHORT = ["L", "M", "M", "J", "V", "S", "D"], WD_NAME = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MULTI_DAY = new Set(["entreprise", "cours", "conge", "charge"]);
function startTimes(draft) {
  const byId = {}, out = [];
  let prev = null;
  for (const s of draft) {
    const after = s.apres ? byId[s.apres] || (prev && !s.debut ? prev : null) : null;
    let start = after ? after.end + (Number(s.ecart) || 0) : hm(s.debut || "00:00");
    if (s.auPlusTot) start = Math.max(start, hm(s.auPlusTot));
    const dur = s.duree === "phase" ? 45 : Number(s.duree) || 0;
    const r = { start, end: s.fin ? Math.max(start, hm(s.fin)) : start + dur };
    byId[s.id] = r; out.push(r); prev = r;
  }
  return out;
}
const toAbsolute = (s, start) => { s.debut = mm(start); delete s.apres; delete s.ecart; delete s.ecartPhase3; delete s.auPlusTot; };
function templateEditor() {
  const today = todayISO(), nextMon = addDaysISO(mondayISO(today), 7);
  const from = ed.from === "lundi" ? nextMon : today;
  // Chaque modification est enregistrée tout de suite (plus de bouton « Enregistrer »), avec Annuler.
  const saveFrom = (slots, msg) => { const prev = clone(S.tplVersions()); P.saveTemplateFrom(ed.model, from, slots); toast(msg, { undo: () => { S.restoreTemplates(prev); ed.draft = null; render(); } }); };
  const commit = () => { saveFrom(ed.draft.map((s) => ({ ...s })), `Enregistré, ${ed.from === "lundi" ? "à partir de lundi prochain" : "dès aujourd'hui"}.`); render(); };
  // Modifiée ailleurs (depuis le planning, ou annulée) : le brouillon repart de la version enregistrée.
  const sig = JSON.stringify(S.tplVersions());
  if (ed.sig !== sig) { ed.sig = sig; ed.draft = null; }
  if (!ed.draft) ed.draft = clone(P.templateFor(ed.model, from)) || [];
  const times = startTimes(ed.draft), multi = MULTI_DAY.has(ed.model);
  const rows = ed.draft.map((s, i) => {
    const del = h("button", { type: "button", class: "icon-btn sm", "aria-label": "Retirer " + (s.titre || "ce créneau"), on: { click: () => {
      // Ceux qui démarraient « après » ce créneau gardent leur heure.
      const t = startTimes(ed.draft);
      ed.draft.forEach((x, j) => { if (x.apres === s.id) toAbsolute(x, t[j].start); });
      ed.draft.splice(i, 1); commit();
    } } }, icon("trash", 17));
    const time = h("input", { type: "time", value: mm(times[i].start), step: "300", "aria-label": "Heure de début", on: { change: (e) => { if (!e.target.value) return; toAbsolute(s, hm(e.target.value)); commit(); } } });
    const title = h("input", { type: "text", value: s.titre === "phase" ? "" : s.titre || "", placeholder: s.titre === "phase" ? "Selon la phase" : "Intitulé", maxlength: "60", "aria-label": "Intitulé", on: { change: (e) => { s.titre = e.target.value.trim() || (s.titre === "phase" ? "phase" : "Créneau"); commit(); } } });
    const days = multi ? h("div", { class: "tpl-days", role: "group", "aria-label": "Jours de la semaine" }, WD_SHORT.map((l, wd) => {
      const on = !s.jours || s.jours.includes(wd);
      return h("button", { type: "button", class: "wd-btn", "aria-pressed": String(on), "aria-label": WD_NAME[wd], title: WD_NAME[wd], on: { click: () => {
        const cur = s.jours ? s.jours.slice() : [0, 1, 2, 3, 4, 5, 6];
        const next = on ? cur.filter((x) => x !== wd) : [...cur, wd].sort();
        if (!next.length) { toast("Garde au moins un jour, ou retire le créneau."); return; }
        if (next.length === 7) delete s.jours; else s.jours = next;
        commit();
      } } }, l);
    })) : null;
    const own = s.parJour ? Object.keys(s.parJour).filter((k) => s.parJour[k] && Object.keys(s.parJour[k]).length) : [];
    const ownNote = own.length ? h("p", { class: "tpl-own muted small" }, `Réglé autrement le ${own.map((k) => WD_NAME[k]).join(", ")}${own.some((k) => s.parJour[k].x) ? " (retiré certains jours)" : ""}. `,
      h("button", { type: "button", class: "link-btn", on: { click: () => { delete s.parJour; commit(); } } }, "Aligner sur les autres jours")) : null;
    if (s.info) {
      const fin = h("input", { type: "time", value: s.fin ? mm(hm(s.fin)) : "", step: "300", "aria-label": "Heure de fin", on: { change: (e) => { if (e.target.value) { s.fin = e.target.value; delete s.duree; } else delete s.fin; commit(); } } });
      return h("div", { class: "tpl-item" }, h("div", { class: "tpl-row info" }, time, fin, title, del), days, ownNote);
    }
    const dur = s.duree === "phase" ? h("span", { class: "muted small" }, "selon la phase")
      : h("input", { type: "number", min: "5", max: "300", step: "5", value: String(s.duree || 25), "aria-label": "Durée en minutes", on: { change: (e) => { s.duree = Math.max(5, Math.min(300, Number(e.target.value) || 25)); commit(); } } });
    return h("div", { class: "tpl-item" }, h("div", { class: "tpl-row" }, time, dur,
      sel(KINDS.map((k) => [k, P.KIND_LABEL[k]]), s.type || "seance", (e) => { s.type = e.target.value; commit(); }),
      sel(SPECS(), s.matiere || "mix", (e) => { s.matiere = e.target.value; commit(); }),
      title,
      h("label", { class: "mini-chk", title: "Séance importante : comptée en retard et replacée si elle est manquée" }, h("input", { type: "checkbox", checked: !!s.noyau, on: { change: (e) => { s.noyau = e.target.checked; s.lourd = e.target.checked && !["flashcards", "calcul", "chaud", "postit"].includes(s.type); commit(); } } }), "importante"),
      del), days, ownNote);
  });
  return section("semaine", "Semaine type", "list",
    h("p", { class: "muted small" }, "Chaque modification est enregistrée tout de suite. Elle s'applique à partir de la date choisie en bas, jamais aux jours passés ni aux pointages déjà faits. Pour un seul jour, ou pour un seul jour de la semaine (tous les mardis…), modifie le créneau dans le planning."),
    h("div", { class: "chips" }, MODELS.map(([k, t]) => h("button", { type: "button", class: "chip" + (ed.model === k ? " on" : ""), "aria-pressed": String(ed.model === k), on: { click: () => { ed.model = k; ed.draft = null; render(); } } }, t))),
    h("div", { class: "tpl" }, rows.length ? rows : h("p", { class: "empty" }, "Aucun créneau : ces jours-là, rien n'est prévu.")),
    multi ? h("p", { class: "muted small" }, "Les lettres sous chaque créneau : les jours de la semaine où il a lieu.") : null,
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn sm", on: { click: () => { ed.draft.push({ id: "u" + uid(), type: "seance", debut: "19:00", duree: 25, matiere: "rot", titre: "Séance", noyau: true, lourd: true, min5: true, note: "Quelle sous-partie ?" }); commit(); } } }, icon("plus", 15), "Ajouter une séance"),
      h("button", { type: "button", class: "btn sm", on: { click: () => { ed.draft.push({ id: "u" + uid(), info: true, debut: "18:00", fin: "19:00", titre: "Activité" }); commit(); } } }, icon("plus", 15), "Ajouter un bloc fixe")),
    seg([["auj", "Dès aujourd'hui"], ["lundi", "À partir de lundi prochain"]], ed.from, (v) => { ed.from = v; ed.draft = null; render(); }, "Date d'effet"),
    h("div", { class: "btns" },
      confirmBtn("Revenir au modèle d'origine", "Confirmer", () => { saveFrom(null, "Modèle d'origine rétabli à partir du " + fmtDay(from, { short: true }) + "."); ed.draft = null; render(); }, "btn sm ghost")));
}

/* ---------- Code de transfert (comme sur d'autres applis de révision) ---------- */
const sc = { input: "", busy: false, made: null, found: null };
function codeBox() {
  const run = async (fn) => {
    if (sc.busy) return;
    sc.busy = true; render();
    try { await fn(); } catch (e) { toast((e && e.message) || "Ça n'a pas marché : réessaie dans un instant.", { error: true }); }
    sc.busy = false; render();
  };
  const copy = (c) => {
    try { navigator.clipboard.writeText(c).then(() => toast("Code copié."), () => toast("Copie refusée : recopie le code à la main.")); }
    catch (e) { toast("Copie refusée : recopie le code à la main."); }
  };
  const inp = h("input", { type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "K7QF-9M2X-T4AB", maxlength: "20", "aria-label": "Code de transfert", value: sc.input,
    on: { input: (e) => { sc.input = e.target.value; sc.found = null; }, keydown: (e) => { if (e.key === "Enter") look(); } } });
  const look = () => run(async () => { sc.found = await Store.readTransfer(inp.value); });
  const f = sc.found, m = sc.made;
  return h("div", { class: "codebox" },
    h("p", { class: "lab" }, "Transférer avec un code"),
    h("p", { class: "muted small" }, "Pour passer une progression d'un appareil à un autre, même avec un autre compte Claude. Sur l'appareil qui a la progression : « Créer un code ». Sur l'autre : entre le code, puis « Récupérer »."),
    m ? h("div", { class: "code-made" },
      h("div", { class: "code-row" }, h("output", { class: "sync-code", "aria-label": "Code de transfert" }, m.code),
        h("button", { type: "button", class: "btn sm", on: { click: () => copy(m.code) } }, icon("copy", 15), "Copier")),
      h("p", { class: "muted small" }, `Copie de ta progression du ${fmtDay(todayISO(), { short: true })}, valable 7 jours. Entre ce code sur l'autre appareil : Plus › Compte › Transférer avec un code. Garde-le pour toi : il donne accès à cette copie.`))
      : h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm primary", disabled: sc.busy, on: { click: () => run(async () => { sc.made = await Store.createTransfer(); toast("Code créé : entre-le sur l'autre appareil."); }) } }, icon("sync", 15), sc.busy ? "Un instant…" : "Créer un code")),
    h("label", { class: "field" }, h("span", null, "J'ai un code"), h("div", { class: "code-row" }, inp,
      h("button", { type: "button", class: "btn sm", disabled: sc.busy, on: { click: look } }, "Vérifier"))),
    f ? h("div", { class: "code-found" },
      h("p", null, h("b", null, `Progression trouvée`), ` : copie du ${fmtDay(isoLocal(f.at), { short: true })} à ${new Date(f.at).toTimeString().slice(0, 5).replace(":", "h")}${f.summary ? " · " + f.summary : ""}.`),
      h("p", { class: "muted small" }, "Elle remplace toute la progression de cet appareil et de ce compte. Si tu as un doute, télécharge d'abord une sauvegarde juste en dessous."),
      h("div", { class: "btns" }, confirmBtn("Récupérer cette progression", "Confirmer : tout remplacer", () => run(async () => {
        await Store.receiveTransfer(f.code); sc.found = null; sc.input = ""; toast("Progression récupérée : tout est à jour sur cet appareil et sur ton compte.");
      }), "btn sm primary"))) : null);
}
const isoLocal = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/* ---------- Sauvegarde ---------- */
function backup() {
  const ta = h("textarea", { rows: "4", placeholder: "Pour restaurer : colle ici une sauvegarde, puis touche Restaurer.", "aria-label": "Sauvegarde" });
  const copy = () => {
    const txt = JSON.stringify({ app: "verdict", v: 1, le: new Date().toISOString(), docs: Store.exportAll() });
    ta.value = txt;
    try { navigator.clipboard.writeText(txt).then(() => toast("Sauvegarde copiée."), () => { ta.select(); toast("Copie automatique refusée : le texte est sélectionné, copie-le à la main."); }); }
    catch (e) { ta.select(); toast("Copie automatique refusée : copie le texte à la main."); }
  };
  const restore = () => {
    let r = null;
    try { r = JSON.parse(ta.value); } catch (e) { r = null; }
    if (!r || r.app !== "verdict" || !isObj(r.docs)) { toast("Ce texte n'est pas une sauvegarde de Verdict.", { error: true }); return; }
    for (const id of Store.ids()) if (!(id in r.docs)) Store.replace(id, {});
    for (const id in r.docs) if (isObj(r.docs[id])) Store.replace(id, r.docs[id]);
    toast("Sauvegarde restaurée.");
  };
  return h("div", { class: "backup" },
    h("p", { class: "lab" }, "Sauvegarde et restauration"),
    h("p", { class: "muted small" }, "Tout est déjà enregistré sur ton compte. Garde quand même une copie de temps en temps (un fichier sur ton ordinateur)."),
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn sm primary", on: { click: async () => {
        const txt = JSON.stringify({ app: "verdict", v: 1, le: new Date().toISOString(), docs: Store.exportAll() });
        try { if (await saveFile(`Verdict sauvegarde ${todayISO()}.json`, txt)) toast("Sauvegarde enregistrée."); } catch (e) { toast(e.message || "Enregistrement impossible : utilise « Copier ».", { error: true }); }
      } } }, icon("copy", 15), "Télécharger la sauvegarde"),
      h("button", { type: "button", class: "btn sm", on: { click: copy } }, "Copier en texte"),
      confirmBtn("Restaurer ce texte", "Confirmer : tout remplacer", restore)),
    h("label", { class: "field" }, h("span", null, "Restaurer depuis un fichier"), h("input", { type: "file", accept: ".json,application/json", on: { change: async (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; ta.value = await f.text(); toast("Fichier lu : touche « Restaurer ce texte » pour confirmer."); } } })),
    ta,
    h("div", { class: "btns" }, confirmBtn("Tout effacer", "Confirmer : tout effacer", () => { for (const id of Store.ids()) Store.replace(id, {}); toast("Tout est remis à zéro."); })));
}

function rules() {
  const mine = S.pref("regles", {}) || {}, today = todayISO(), cur = S.ruleCtx(P.dayInfo(today).type);
  return section("regle", "Mes règles de départ", "bolt",
    h("p", { class: "muted small" }, "Une phrase « quand… je… » par moment de la semaine. Celle du jour s'affiche sous la prochaine étape, sur l'accueil."),
    S.RULE_CTX.map(([k, label]) => {
      const ta = h("textarea", { rows: "3", maxlength: "240", "aria-label": "Règle : " + label, "data-fk": "rule-" + k, on: { change: (e) => S.setPref("regles", { [k]: e.target.value.trim() || null }) } });
      ta.value = S.ruleFor(k === "ecole" ? "cours" : k === "weekend" ? "samedi" : k === "conge" ? "conge" : "entreprise");
      return h("label", { class: "field rule" + (k === cur ? " cur" : "") }, h("span", null, label, k === cur ? h("small", { class: "badge soft" }, "aujourd'hui") : null), ta);
    }),
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm ghost", on: { click: () => { const prev = { ...mine }; S.setPref("regles", Object.fromEntries(S.RULE_CTX.map((x) => [x[0], null]))); S.setPref("declencheur", null); toast("Règles d'origine remises.", { undo: () => S.setPref("regles", prev) }); } } }, "Revenir aux règles proposées")));
}

/** Inventaire de départ (H1) : 4 cases par chapitre ; le retard restant en découle (accueil, tampons). */
function inventory() {
  const inv = S.pref("inventaire", null) || {};
  const done = Object.keys(inv).length > 0;
  const mins = P.retardMinutes(), tot = Object.values(mins).reduce((a, b) => a + b, 0);
  return section("inventaire", "Inventaire de départ et reprise", "check",
    h("p", { class: "muted small" }, "Une fois, 15 à 20 minutes : pour chaque chapitre, coche ce que tu ne veux pas refaire. Tout le reste (vu en cours, mais fiche, applications ou annales à reprendre) forme la reprise du programme : 45 min par fiche-parcours, 1 h 15 par application ou dossier d'annale. Elle se place dans les créneaux « Reprise », finance d'abord, puis fiscal, sociétés et compta approfondie. Ce n'est pas un retard : c'est ton plan pour tout revoir."),
    done ? h("p", null, h("b", null, "Reprise restante : "), tot ? Object.entries(mins).map(([m, v]) => `${subjName(m)} ${fmtH(v)}`).join(" · ") : "terminée. Bravo.") : null,
    ["fi", "fs", "so", "cp"].map((m) => {
      const box = (ch, k, lab) => h("input", { type: "checkbox", "aria-label": lab + " : " + ch.titre, checked: !!((inv[ch.id] || {})[k]), on: { change: (e) => S.setPref("inventaire", { [ch.id]: { [k]: e.target.checked ? 1 : 0 } }) } });
      const row = (ch) => h("tr", null, h("td", null, `${ch.num ? ch.num + " · " : ""}${ch.titre}`), P.INV_KEYS.map(([k, lab]) => h("td", null, box(ch, k, lab))));
      const head = h("thead", null, h("tr", null, h("th", null, "Chapitre"), P.INV_KEYS.map(([, lab]) => h("th", null, lab))));
      return h("details", { class: "inv-m" }, h("summary", null, dot(m), subjName(m)), h("table", { class: "inv" }, head, h("tbody", null, S.allChapters(m).map(row))));
    }));
}
const fmtH = (min) => (min >= 60 ? Math.floor(min / 60) + " h" + (min % 60 ? " " + String(min % 60).padStart(2, "0") : "") : min + " min");

export default function plus() {
  const sync = Store.Sync;
  const syncTxt = { local: "Sur cet appareil", loading: "Synchronisation…", ok: sync.kind === "pseudo" ? "Synchronisé avec ton compte" : "Synchronisé avec ton compte Claude", saving: "Enregistrement…", offline: "Hors ligne", error: "Enregistrement impossible" }[sync.status] || sync.status;
  const ex = examDates();
  const nDates = ex.filter((e) => e.date && !e.provisoire).length;
  const pace = Number(S.pref("nouvelles", 0));
  HINTS = { compte: { local: "Sur l'appareil", loading: "…", ok: "Synchronisé", saving: "Enregistrement…", offline: "Hors ligne", error: "Erreur" }[sync.status] || "", epreuves: `${nDates}/${ex.length}`, minuteur: (pace >= 10 && pace <= 15 ? pace : "auto") + " cartes" };
  const sections = {
    compte: section("compte", "Compte, synchronisation et sauvegarde", "sync",
      h("p", null, h("span", { class: "sync-dot s-" + sync.status }), syncTxt),
      sync.message ? h("p", { class: "muted small" }, sync.message) : null,
      Store.session() ? h("div", { class: "btns" }, h("span", { class: "badge soft" }, "Connecté : " + Store.session().pseudo), confirmBtn("Se déconnecter", "Confirmer la déconnexion", () => Store.logout(), "btn sm ghost")) : null,
      sync.status === "error" || sync.status === "offline" ? h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: Store.retry } }, icon("sync", 15), "Réessayer")) : null,
      h("ul", { class: "tips" },
        h("li", null, h("b", null, "Sur tous tes appareils. "), "Ouvre Verdict et connecte-toi avec le même pseudo et le même mot de passe, sur ton téléphone comme sur ton ordinateur. Tes coches, ta pile et tes notes suivent. Pour changer d'appareil sans compte : « Copier en texte » puis « Restaurer ce texte », juste en dessous."),
        h("li", null, h("b", null, "Chacun sa progression. "), "Si tu partages le lien, chaque personne qui l'ouvre avec son propre compte Claude a ses propres données : vos coches, cartes et notes ne se mélangent pas."),
        h("li", null, h("b", null, "Hors réseau. "), "Les changements attendent sur l'appareil et partent dès que la connexion revient.")),

      backup()),
    regle: rules(),
    minuteur: section("minuteur", "Minuteur et cartes", "timer",
      toggle("Son et vibration à la fin", !!S.pref("son", 1), (v) => S.setPref("son", v ? 1 : 0)),
      toggle("Garder l'écran allumé pendant le minuteur", !!S.pref("ecran", 1), (v) => S.setPref("ecran", v ? 1 : 0)),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: Timer.testSound } }, "Tester le son")),
      h("p", { class: "lab" }, "Nouvelles cartes par jour"),
      seg([[0, "Auto"], [10, "10"], [12, "12"], [15, "15"]], pace >= 10 && pace <= 15 ? pace : 0, (v) => S.setPref("nouvelles", v || null), "Nouvelles cartes par jour"),
      h("p", { class: "muted small" }, `Auto : 12 par jour, 15 quand un contrôle approche, 10 un soir K.O. Aujourd'hui : ${K.newPerDay()}. Les cartes à revoir s'ajoutent toujours ; les flashcards ne sont jamais reportées.`)),
    rappels: section("rappels", "Rappels des séances", "timer",
      toggle("Me prévenir 5 min avant chaque séance (appli ouverte)", !!S.pref("rappel", 1), async (v) => { S.setPref("rappel", v ? 1 : 0); if (v && !(await Rappels.askNotif())) toast("Rappel dans l'appli activé. Les notifications système ne sont pas disponibles ici : utilise aussi l'agenda ci-dessous."); }),
      h("p", { class: "muted small" }, "Pour être prévenu même appli fermée (sur ton téléphone) : ajoute tes séances du soir à ton agenda, avec une alerte 10 minutes avant. À refaire quand le planning change beaucoup."),
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => Rappels.exportIcs().catch((e) => toast(e.message || "Export impossible.")) } }, icon("calendar", 16), "Ajouter à mon agenda (4 semaines)"))),
    semaine: templateEditor(),
    inventaire: inventory(),
    epreuves: section("epreuves", "Dates officielles des épreuves", "flag",
      h("p", { class: "muted small" }, "Session 2027 : UE 10 le lundi 24 mai, UE 2 le mardi 25 mai, UE 6 le vendredi 28 mai, UE 4 le mardi 1er juin, de 9h30 à 12h30. Inscriptions du 18 janvier au 22 février 2027 à 12h. Un compte à rebours par épreuve apparaît sur l'accueil."),
      ex.map((e) => h("div", { class: "ex-row" }, h("span", { class: "lab" }, dot(e.m), subjName(e.m)),
        h("input", { type: "date", value: e.date || "", "aria-label": "Date de l'épreuve de " + subjName(e.m), on: { change: (ev) => S.setPref("epreuves", { [e.m]: { date: ev.target.value || null, duree: e.duree } }) } })))),
  };
  const order = ["inventaire", "compte", "regle", "rappels", "minuteur", "semaine", "epreuves"];
  const focus = V.plus.section === "sauvegarde" ? "compte" : V.plus.section && sections[V.plus.section] ? V.plus.section : null;
  if (focus) { V.plus.section = null; setTimeout(() => jumpTo(document.getElementById("s-" + focus)), 30); }
  return h("div", { class: "view plus" },
    order.map((k) => sections[k]),
    h("p", { class: "muted small center tagline" }, tagline(todayISO())));
}
