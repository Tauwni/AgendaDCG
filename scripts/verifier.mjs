// Vérifie le contenu de Verdict avant publication : node scripts/verifier.mjs (0 erreur = on peut pousser).
import { readFileSync, existsSync, readdirSync } from "node:fs";
const P = "public/", err = [], warn = [];
const load = (f) => { try { return JSON.parse(readFileSync(P + f, "utf8")); } catch (e) { err.push(`${f} : JSON invalide (${e.message})`); return null; } };
const idx = load("data/index.json");
const annales = {};
for (const m of ["so", "fs", "fi", "cp"]) { const a = existsSync(P + `data/annales/${m}.json`) ? load(`data/annales/${m}.json`) : null; annales[m] = new Set(((a && a.questions) || []).map((q) => q.id)); }
for (const mat of (idx && idx.matieres) || []) {
  const files = existsSync(P + "data/" + mat.id) ? readdirSync(P + "data/" + mat.id) : [];
  for (const ch of mat.chapitres || []) {
    const f = `data/${mat.id}/${ch.id}.json`;
    if (!ch.contenu) continue;
    if (!files.includes(ch.id + ".json")) { err.push(`${ch.id} : « contenu: true » dans index.json mais ${f} manque`); continue; }
    const d = load(f); if (!d) continue;
    if (d.id !== ch.id) err.push(`${f} : id « ${d.id} » ≠ « ${ch.id} »`);
    const ids = new Set();
    for (const c of d.cartes || []) {
      if (!c.id || !c.recto || !c.verso) err.push(`${f} : carte sans id/recto/verso (${c.id || "?"})`);
      if (ids.has(c.id)) err.push(`${f} : carte en double ${c.id}`); ids.add(c.id);
      if ((c.verso || "").length > 220) warn.push(`${f} : carte ${c.id} trop longue (${c.verso.length} car.) : une flashcard = une réponse courte`);
    }
    const blocs = ((d.fiche && (d.fiche.sections || [{ blocs: d.fiche.blocs }])) || []).flatMap((s) => s.blocs || []);
    for (const b of [...blocs, ...(d.cartes || [])]) for (const r of b.tombe || []) if (!annales[mat.id].has(r)) warn.push(`${f} : référence d'annale inconnue ${r}`);
    for (const [k, p] of Object.entries(d.pdf || {})) if (typeof p === "string" && !existsSync(P + p)) err.push(`${f} : PDF ${k} introuvable (${p})`);
    for (const sj of d.sujets || []) for (const p of Object.values(typeof sj.pdf === "string" ? { x: sj.pdf } : sj.pdf || {})) if (typeof p === "string" && !existsSync(P + p)) err.push(`${f} : PDF du sujet ${sj.id} introuvable (${p})`);
    for (const s of d.sous_chapitres || []) if (!s.id || !s.id.startsWith(ch.id)) err.push(`${f} : sous-chapitre mal nommé ${s.id}`);
  }
}
for (const w of warn) console.log("⚠ " + w);
for (const e of err) console.log("✗ " + e);
console.log(err.length ? `${err.length} erreur(s) : ne pas pousser.` : `OK (${warn.length} avertissement(s)).`);
process.exit(err.length ? 1 : 0);
