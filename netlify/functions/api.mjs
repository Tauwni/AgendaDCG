// Verdict · comptes (pseudo + mot de passe) et sauvegarde de la progression, dans Netlify Blobs.
import { getStore } from "@netlify/blobs";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const config = { path: "/api/*" };

const users = () => getStore({ name: "verdict-users", consistency: "strong" });
const data = () => getStore({ name: "verdict-data", consistency: "strong" });
const sigs = () => getStore({ name: "verdict-signalements", consistency: "strong" });
const classe = () => getStore({ name: "verdict-classe", consistency: "strong" });
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000, MAX_DOC = 900 * 1024;

let secretCache = null;
async function secret() {
  if (secretCache) return secretCache;
  const env = Netlify.env.get("VERDICT_SECRET");
  if (env) return (secretCache = env);
  const meta = getStore({ name: "verdict-meta", consistency: "strong" });
  let s = await meta.get("secret");
  if (!s) { s = randomBytes(32).toString("hex"); await meta.set("secret", s); }
  return (secretCache = s);
}
const eq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const hash = (pass, salt) => scryptSync(String(pass), salt, 32).toString("hex");
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const keyOf = (pseudo) => String(pseudo || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9_.-]/g, "");
// Administrateurs (suppression pour toute la classe, état des signalements) : VERDICT_ADMINS, sinon les pseudos de Tony.
const isAdmin = (id) => String(Netlify.env.get("VERDICT_ADMINS") || "tony,tauwni").split(",").map(keyOf).includes(id);
// Éléments de la classe : un blob par élément ; gardés en mémoire tant que leur version (etag) ne change pas.
const CL_TYPES = new Set(["ctrl", "vu", "semaine", "info"]), MAX_CL = 1500, clCache = new Map();
async function classeItems() {
  const { blobs } = await classe().list();
  const out = await Promise.all(blobs.map(async (b) => {
    const c = clCache.get(b.key);
    if (c && c.etag === b.etag) return c.v;
    const v = await classe().get(b.key, { type: "json" });
    clCache.set(b.key, { etag: b.etag, v });
    return v;
  }));
  return out.filter(Boolean).map(({ type, id, data, by, cre, at }) => ({ type, id, data, by, cre, at }));
}
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
function merge(t, p) {
  for (const k of Object.keys(p)) {
    const v = p[k];
    if (isObj(v)) { if (!isObj(t[k])) t[k] = {}; merge(t[k], v); }
    else if (v === null) delete t[k];
    else t[k] = v;
  }
  return t;
}
async function tokenFor(id) { return `${id}.${createHmac("sha256", await secret()).update("verdict:" + id).digest("hex")}`; }
async function who(req) {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const [id, sig] = t.split(".");
  if (!id || !sig) return null;
  const good = (await tokenFor(id)).split(".")[1];
  return eq(sig, good) ? id : null;
}

export default async (req) => {
  const url = new URL(req.url), parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean), m = req.method;
  try {
    if ((parts[0] === "signup" || parts[0] === "login") && m === "POST") {
      const b = await req.json().catch(() => ({}));
      const pseudo = String(b.pseudo || "").trim().slice(0, 30), id = keyOf(pseudo), pass = String(b.password || "");
      if (id.length < 2) return json({ error: "Pseudo trop court (2 caractères minimum, lettres et chiffres)." }, 400);
      if (pass.length < 4) return json({ error: "Mot de passe trop court (4 caractères minimum)." }, 400);
      let u = await users().get(id, { type: "json" });
      if (parts[0] === "signup") {
        if (u) return json({ error: "Ce pseudo est déjà pris : choisis-en un autre, ou connecte-toi." }, 409);
        const salt = randomBytes(16).toString("hex");
        u = { id, pseudo, salt, hash: hash(pass, salt), created: new Date().toISOString(), fails: 0, lock: 0 };
        await users().setJSON(id, u);
      } else {
        if (!u) return json({ error: "Aucun compte avec ce pseudo. Crée-le dans « Créer un compte »." }, 404);
        if (u.lock > Date.now()) return json({ error: `Trop d'essais : réessaie dans ${Math.ceil((u.lock - Date.now()) / 60000)} min.` }, 429);
        if (!eq(hash(pass, u.salt), u.hash)) {
          u.fails = (u.fails || 0) + 1;
          if (u.fails >= MAX_FAILS) { u.fails = 0; u.lock = Date.now() + LOCK_MS; }
          await users().setJSON(id, u);
          return json({ error: u.lock > Date.now() ? "Trop d'essais : compte bloqué 15 min." : "Mot de passe incorrect." }, 401);
        }
        if (u.fails) { u.fails = 0; await users().setJSON(id, u); }
      }
      return json({ token: await tokenFor(id), pseudo: u.pseudo });
    }
    const id = await who(req);
    if (!id) return json({ error: "Session expirée : reconnecte-toi." }, 401);
    if (parts[0] === "data" && m === "GET" && !parts[1]) {
      const { blobs } = await data().list({ prefix: id + "/" });
      const out = {};
      await Promise.all(blobs.map(async (x) => { out[x.key.slice(id.length + 1)] = await data().get(x.key, { type: "json" }); }));
      // Une panne du côté classe ne doit jamais empêcher de lire sa progression.
      const cl = await classeItems().catch(() => null);
      return json({ docs: out, ...(cl ? { classe: cl } : {}), admin: isAdmin(id) });
    }
    if (parts[0] === "data" && parts[1] && m === "PUT") {
      const doc = parts[1].replace(/[^a-zA-Z0-9_.-]/g, "");
      const b = await req.json().catch(() => null);
      if (!b || !isObj(b.data)) return json({ error: "Données invalides." }, 400);
      const key = id + "/" + doc;
      const cur = b.whole ? {} : (await data().get(key, { type: "json" })) || {};
      const next = merge(cur, b.data);
      const s = JSON.stringify(next);
      if (s.length > MAX_DOC) return json({ error: "Document trop gros." }, 413);
      await data().set(key, s);
      return json({ ok: true });
    }
    // Partagé avec toute la classe : contrôles et devoirs, chapitres vus, semaines sans cours, infos (prof absent…).
    // Tout compte peut ajouter ou corriger ; supprimer est réservé à l'auteur et aux administrateurs. Les 5 dernières versions sont gardées.
    if (parts[0] === "classe" && parts[1] && parts[2] && m === "PUT") {
      const type = parts[1], cid = String(parts[2]).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60);
      const b = await req.json().catch(() => null);
      if (!CL_TYPES.has(type) || !cid || !b || !isObj(b.data) || JSON.stringify(b.data).length > 6000) return json({ error: "Élément invalide." }, 400);
      const key = type + "/" + cid, cur = await classe().get(key, { type: "json" });
      if (!cur && (await classe().list()).blobs.length >= MAX_CL) return json({ error: "Trop d'éléments partagés." }, 413);
      const u = await users().get(id, { type: "json" });
      if (!u) return json({ error: "Session expirée : reconnecte-toi." }, 401);
      if (b.data.x && cur && cur.creId !== id && !isAdmin(id)) return json({ error: `Seul ${cur.cre || "l'auteur"} peut le supprimer pour toute la classe.` }, 403);
      const next = { type, id: cid, data: { ...((cur && cur.data) || {}), ...b.data }, by: u.pseudo, cre: cur ? cur.cre : u.pseudo, creId: cur ? cur.creId : id, at: Date.now(),
        hist: [...((cur && cur.hist) || []), ...(cur ? [{ data: cur.data, by: cur.by, at: cur.at }] : [])].slice(-5) };
      await classe().setJSON(key, next);
      return json({ ok: true });
    }
    // Signalements d'erreurs : visibles de toute la classe ; chacun ajoute les siens ; l'état (à corriger, corrigé) se change
    // depuis l'écran « Signalements » (réservé à Tony dans l'appli ; VERDICT_ADMINS = pseudos autorisés, séparés par des virgules).
    if (parts[0] === "signalements" && m === "GET") {
      const { blobs } = await sigs().list();
      const items = (await Promise.all(blobs.slice(-500).map(async (x) => ({ key: x.key, ...((await sigs().get(x.key, { type: "json" })) || {}) })))).filter((x) => x.cible);
      return json({ items });
    }
    if (parts[0] === "signalements" && m === "POST") {
      const b = await req.json().catch(() => ({}));
      const str = (v, n) => String(v || "").slice(0, n);
      if (!b.cible || !b.texte) return json({ error: "Signalement incomplet." }, 400);
      const rid = "s" + randomBytes(6).toString("hex");
      await sigs().setJSON(id + "/" + rid, { cible: str(b.cible, 200), libelle: str(b.libelle, 300), texte: str(b.texte, 300), prenom: str(b.prenom, 30), at: Date.now(), etat: "a_corriger", owner: id, rid });
      return json({ ok: true, rid });
    }
    if (parts[0] === "signalements" && parts[1] && parts[2] && m === "PUT") {
      if (!isAdmin(id)) return json({ error: "Réservé à Tony." }, 403);
      const key = keyOf(parts[1]) + "/" + String(parts[2]).replace(/[^a-z0-9]/gi, "");
      const cur = await sigs().get(key, { type: "json" });
      if (!cur) return json({ error: "Introuvable." }, 404);
      const b = await req.json().catch(() => ({}));
      cur.etat = b.etat === "corrige" ? "corrige" : "a_corriger";
      await sigs().setJSON(key, cur);
      return json({ ok: true });
    }
    if (parts[0] === "me" && m === "GET") { const u = await users().get(id, { type: "json" }); return json({ pseudo: u ? u.pseudo : id }); }
    return json({ error: "Introuvable." }, 404);
  } catch (e) {
    return json({ error: "Serveur indisponible, réessaie." }, 500);
  }
};
