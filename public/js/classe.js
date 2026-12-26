// Verdict · ce qui appartient à la classe, partagé en direct entre tous les comptes :
//   ctrl    contrôles et devoirs            { type, m, date, titre, chapitres, cumulatif, x }
//   vu      chapitres vus en cours          { on }
//   semaine semaines sans cours (lundi)     { v: 1 | 0 | null }
//   info    prof absent, cours annulé, info { k: "absent" | "annule" | "info", date, m, txt, x }
// Le reste (cases cochées, cartes, carnet, devoirs barrés) est personnel : voir state.js.
// Site : le serveur (api.mjs) renvoie ces éléments avec les données du compte. Artefact Claude : collection « classe ».
import * as Store from "./store.js";
import { C } from "./content.js";
import { isObj } from "./util.js";

const LS = "verdict-classe-v1";
let items = {}, admin = false, db = null, writing = 0, lastWrite = 0, seen = "", meId = null;
const listeners = new Set();
export const onClasse = (fn) => listeners.add(fn);
try { const r = JSON.parse(localStorage.getItem(LS) || "null"); if (isObj(r)) items = r; } catch (e) { items = {}; }

function changed() {
  const s = JSON.stringify(items);
  if (s === seen) return;
  seen = s; C.rev++;
  try { localStorage.setItem(LS, s); } catch (e) { /* plein */ }
  listeners.forEach((f) => f());
}
const K = (type, id) => type + "~" + id;
const clean = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, "");

/** Tous les éléments d'un type : [{ id, data, by, cre, at }]. */
export const all = (type) => Object.entries(items).filter(([k]) => k.startsWith(type + "~")).map(([k, x]) => ({ id: k.slice(type.length + 1), ...x })).filter((x) => isObj(x.data));
export const get = (type, id) => { const x = items[K(type, id)]; return x && isObj(x.data) ? x : null; };
export const isAdmin = () => admin;
export const available = () => !!(Store.session() && !Store.hasClaude()) || !!db;
/** Seul l'auteur (ou l'administrateur) peut supprimer pour toute la classe. */
export const mine = (x) => admin || (!!Store.session() && x && x.cre === Store.session().pseudo) || (!!db && x && x.cre === "moi");

function receive(list, t0, isAdm) {
  if (typeof isAdm === "boolean" && isAdm !== admin) { admin = isAdm; seen = ""; }
  // Une réponse demandée avant notre dernière écriture est déjà périmée.
  if (writing || (t0 && t0 < lastWrite)) return;
  const next = {};
  for (const x of list || []) if (x && x.type && x.id) next[K(x.type, x.id)] = { data: x.data, by: x.by || "", cre: x.cre || "", at: x.at || 0 };
  items = next; changed();
}
export async function start() {
  Store.onClasseData(receive);
  if (!Store.hasClaude()) return;
  try {
    const d = await window.claude.use("db"), u = await window.claude.use("user");
    if (!d || !u) return;
    db = d;
    const me = await u.id(), cur = {};
    meId = me;
    d.collection("classe").onSnapshot((snap) => {
      for (const c of snap.docChanges()) { if (c.type === "removed") delete cur[c.doc.id]; else cur[c.doc.id] = c.doc.data(); }
      receive(Object.values(cur).map((x) => ({ ...x, cre: x.uid === me ? "moi" : "" })));
    }, () => { /* lecture refusée */ });
  } catch (e) { /* hors compte */ }
}
/** Enregistre pour toute la classe. Affiche tout de suite, revient en arrière si le serveur refuse. */
export async function put(type, rawId, data, by = "") {
  const id = clean(rawId), k = K(type, id), was = items[k];
  const ses = Store.session();
  items = { ...items, [k]: { data: { ...((was && was.data) || {}), ...data }, by: (ses && ses.pseudo) || by, cre: (was && was.cre) || (ses ? ses.pseudo : "moi"), at: Date.now() } };
  changed();
  writing++;
  try {
    if (Store.hasClaude()) {
      if (!db) throw new Error("Compte indisponible.");
      await db.collection("classe").doc(k).set({ type, id, data: items[k].data, by, uid: meId, at: Date.now() });
    } else await Store.api(`classe/${type}/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ data }) }, (ses || {}).token);
    return { ok: true };
  } catch (e) {
    const back = { ...items };
    if (was) back[k] = was; else delete back[k];
    items = back; changed();
    return { ok: false, msg: (e && e.message) || "Pas de réseau." };
  } finally { writing--; lastWrite = Date.now(); }
}

/* ---------- Lecture par sujet ---------- */
export const vu = (chId) => { const x = get("vu", chId); return x ? !!x.data.on : null; };
export const semaine = (monday) => { const x = get("semaine", monday); return x && (x.data.v === 0 || x.data.v === 1) ? x.data.v : null; };
export const infos = () => all("info").filter((x) => !x.data.x && x.data.date).sort((a, b) => (a.data.date < b.data.date ? -1 : 1));
export const infosOn = (d) => infos().filter((x) => x.data.date === d);
export const coursAnnules = (d) => infosOn(d).some((x) => x.data.k === "annule");
