// Vérifie le contenu de Verdict (v13, dossier public/contenu/) avant publication : node scripts/verifier.mjs (0 erreur = on peut pousser).
import { readFileSync, existsSync } from "node:fs";
const P = "public/", err = [], warn = [];
const load = (f) => { try { return JSON.parse(readFileSync(P + f, "utf8")); } catch (e) { err.push(`${f} : JSON invalide (${e.message})`); return null; } };
const pdf = (where, p) => { if (typeof p === "string" && p && !existsSync(P + p)) err.push(`${where} : PDF introuvable (${p})`); };
for (const f of ["calendrier", "profils", "programme-officiel"]) load(`contenu/${f}.json`);
const prog = load("contenu/programme.json");
const ids = new Set();
for (const m of (prog && prog.matieres) || []) {
  for (const t of m.themes || []) {
    if (ids.has(t.id)) err.push(`thème en double : ${t.id}`); ids.add(t.id);
    if (t.contenu) {
      const f = `contenu/${m.id}/${t.fichier || t.id + ".json"}`;
      if (!existsSync(P + f)) err.push(`${t.id} : « contenu: true » mais ${f} manque`);
      else { const d = load(f); if (d) { pdf(f, d.annales && d.annales.sujet); pdf(f, d.annales && d.annales.corrige); for (const x of [...((d.annales || {}).exercices || []), ...((d.eval || {}).exercices || []), ...((d.eval || {}).sujets || [])]) { pdf(f, x.pdf); pdf(f, x.corrige); } } }
    }
    for (const c of t.chapitres || []) {
      if (ids.has(c.id)) err.push(`chapitre en double : ${c.id}`); ids.add(c.id);
      if (!c.contenu) continue;
      const f = `contenu/${m.id}/${c.fichier || c.id + ".json"}`;
      if (!existsSync(P + f)) { err.push(`${c.id} : « contenu: true » mais ${f} manque`); continue; }
      const d = load(f); if (!d) continue;
      pdf(f, d.pdf && d.pdf.fiche);
      const cids = new Set();
      for (const k of d.cartes || []) { if (!k.id || !k.recto || !k.verso) err.push(`${f} : carte sans id/recto/verso`); if (cids.has(k.id)) err.push(`${f} : carte en double ${k.id}`); cids.add(k.id); if ((k.verso || "").length > 220) warn.push(`${f} : carte ${k.id} longue`); }
      for (const s of ((d.feuille_de_route || {}).seances || [])) for (const e of s.etapes || []) { pdf(f, e.pdf); pdf(f, e.corrige); }
    }
  }
}
for (const w of warn) console.log("⚠ " + w);
for (const e of err) console.log("✗ " + e);
console.log(err.length ? `${err.length} erreur(s) : ne pas pousser.` : `OK (${warn.length} avertissement(s)).`);
process.exit(err.length ? 1 : 0);
