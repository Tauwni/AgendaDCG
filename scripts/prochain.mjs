// État du contenu et prochains chapitres à faire, sans relire programme.json : node scripts/prochain.mjs [so|fs|fi|cp]
import { readFileSync } from "node:fs";
const p = JSON.parse(readFileSync("public/contenu/programme.json", "utf8")), only = process.argv[2];
for (const id of ["so", "cp", "fs", "fi"]) {
  if (only && only !== id) continue;
  const m = p.matieres.find((x) => x.id === id), l = m.themes.flatMap((t) => t.chapitres.map((c) => ({ ...c, t: t.nom })));
  const todo = l.filter((c) => c.vu && !c.contenu).sort((a, b) => (a.ordreCours ?? 999) - (b.ordreCours ?? 999));
  console.log(`${id} ${m.nom} : ${l.filter((c) => c.contenu).length}/${l.length} faits, ${todo.length} vus en cours à faire`);
  for (const c of todo.slice(0, 3)) console.log(`   ${c.id} · ${c.t} · ${c.titre}`);
}
