// Verdict · page d'impression : print.html?doc=fiche|tombe|sujet|corrige&ch=<id>[&s=<id du sujet>].
// Sert à produire les PDF du chapitre (déposés sur Teams) à partir du même contenu que l'appli.
import { h } from "./util.js";
import { cleanChapter } from "./content.js";
import * as J from "./jury.js";

const q = new URLSearchParams(location.search);
const LABEL = { definition: "Définition", formule: "Formule", exemple: "Exemple", retenir: "À retenir", piege: "Piège", regle: "Règle", etapes: "Schéma", conditions: "Conditions", liste: "À retenir", tableau: "Tableau" };
const NOMS = { so: "Droit des sociétés · UE2", fs: "Droit fiscal · UE4", fi: "Finance d'entreprise · UE6", cp: "Comptabilité approfondie · UE10" };
const pts = (p) => String(p).replace(".", ",") + (p > 1 ? " pts" : " pt");

function table(t) {
  return [t.titre ? h("p", null, h("b", null, t.titre)) : null,
    h("table", null, t.colonnes ? h("thead", null, h("tr", null, t.colonnes.map((c) => h("th", null, c)))) : null,
      h("tbody", null, (t.lignes || []).map((l) => h("tr", null, l.map((c, i) => (i === 0 ? h("th", null, c) : h("td", null, c))))))),
    t.note ? h("p", { class: "src" }, t.note) : null];
}
function bloc(b) {
  return h("div", { class: "bloc t-" + (b.type || "note") },
    h("div", { class: "bl-head" }, h("span", { class: "bl-type" }, LABEL[b.type] || "Note"), b.titre ? h("span", { class: "bl-t" }, b.titre) : null, Array.isArray(b.tombe) && b.tombe.length ? h("span", { class: "d-tag warn" }, "Tombé à l'examen") : null),
    b.texte ? h("p", null, b.texte) : null,
    b.formule ? h("div", { class: "formula" }, b.formule) : null,
    b.termes ? h("p", null, b.termes) : null,
    b.exemple ? h("p", null, h("b", null, "Exemple du cours : "), b.exemple) : null,
    b.interpretation ? h("p", { class: "bl-int" }, h("b", null, "Interprétation : "), b.interpretation) : null,
    b.article ? h("p", null, h("b", null, b.article)) : null,
    Array.isArray(b.etapes) ? h("ol", { class: "flow" }, b.etapes.map((e) => h("li", null, e))) : null,
    Array.isArray(b.items) ? h("ul", null, b.items.map((e) => h("li", null, e))) : null,
    b.colonnes || b.lignes ? table({ colonnes: b.colonnes, lignes: b.lignes }) : null,
    b.source ? h("p", { class: "src" }, "Cours, " + b.source) : null);
}
const head = (title, sub, tag, warn) => h("header", { class: "d-head" }, h("div", null, h("h1", null, title), h("p", null, sub)), tag ? h("span", { class: "d-tag" + (warn ? " warn" : "") }, tag) : null);

/** Fiche méthode d'une matière, d'après le rapport du jury. */
function jury(m) {
  const u = J.UE[m];
  return [head("Méthode du jury · " + NOMS[m].split(" · ")[0], `${NOMS[m]} · ${J.SOURCE}`, "Jury"),
    h("h2", null, "Ce que le jury attend"), h("ul", { class: "jl" }, u.attentes.map((t) => h("li", null, t))),
    h("h2", null, "Pour un sujet de la matière"), h("ul", { class: "jl" }, J.sujetConsignes(m).map((t) => h("li", null, t))),
    h("h2", null, "Dans toutes les épreuves"), h("ul", { class: "jl" }, J.COMMUN.map((t) => h("li", null, t))),
    h("h2", null, "Le jour de l'épreuve"), h("p", null, J.METHODE_EPREUVE.replace(/^Méthode du jury : /, "").replace(/^./, (x) => x.toUpperCase())),
    h("h2", null, "Ce qui est tombé en 2026"), h("p", null, u.tombe2026),
    h("p", { class: "foot" }, `Verdict · d'après le ${J.SOURCE.charAt(0).toLowerCase() + J.SOURCE.slice(1)} (programmes en vigueur pour la session 2027).`)];
}
function fiche(d) {
  const f = d.fiche || {};
  return [head(`Ch. ${d.num} · ${d.titre}`, NOMS[d.matiere] + " · fiche complète", "Fiche"),
    (f.sections || [{ titre: "", blocs: f.blocs || [] }]).map((s) => [s.titre ? h("h2", null, s.titre) : null, (s.blocs || []).map(bloc)]),
    Array.isArray(f.chiffres) && f.chiffres.length ? [h("h2", null, "Les chiffres du chapitre"), table({ colonnes: ["", "Valeur", "Source"], lignes: f.chiffres.map((c) => [c.libelle, c.valeur, c.source || ""]) })] : null,
    Array.isArray(d.formules) && d.formules.length ? [h("h2", null, "Mémo formules"), table({ colonnes: ["Notion", "Formule", "Précision"], lignes: d.formules.map((x) => [x.nom, x.formule, [x.termes, x.interpretation].filter(Boolean).join(" ")]) })] : null,
    h("p", { class: "foot" }, `Verdict · source : ${d.source && d.source.document ? d.source.document : "cours"} · ${d.maj || ""}`)];
}
function tombe(d) {
  const list = (d.deja_tombe || []).slice().sort((a, b) => (b.fois || 1) - (a.fois || 1));
  return [head(`Ch. ${d.num} · ${d.titre}`, NOMS[d.matiere] + " · déjà tombé à l'examen (sujets officiels depuis 2020)", "Déjà tombé"),
    list.length ? list.map((t) => h("div", { class: "tombe" }, h("p", null, h("b", null, t.regle), t.fois > 1 ? ` · tombé ${t.fois} fois` : ""), h("p", null, `${t.question} (DCG ${t.annee}, dossier ${t.dossier}, question ${t.numero})`)))
      : h("p", { class: "empty" }, d.deja_tombe_statut || "Rien n'est jamais tombé sur ce chapitre.")];
}
function sujet(d, s) {
  return [head(s.titre, `${NOMS[d.matiere]} · durée ${Math.floor(s.duree / 60)} h${s.duree % 60 ? " " + (s.duree % 60) : ""} · sur 20 points`, s.invente ? "Sujet inventé" : "Sujet", !!s.invente),
    h("div", { class: "consignes" }, h("p", null, h("b", null, "Documents autorisés : "), s.documents || ""), s.consignes ? h("p", null, s.consignes) : null,
      h("p", null, h("b", null, "Barème : "), s.dossiers.map((x) => `dossier ${x.num} : ${pts(x.points)}`).join(" · "))),
    s.dossiers.map((x) => h("section", { class: "dossier" }, h("h2", null, `Dossier ${x.num} · ${x.titre} (${pts(x.points)})`), x.contexte ? h("p", null, x.contexte) : null,
      x.questions.map((qq) => h("p", { class: "q" }, h("b", { class: "num" }, qq.num), qq.texte, " ", h("span", { class: "pts" }, `(${pts(qq.points)})`))),
      (x.annexes || []).length ? [h("h3", null, "Annexes"), x.annexes.map(table)] : null))];
}
function corrige(d, s) {
  const c = s.corrige || {};
  return [head("Corrigé · " + s.titre, `${NOMS[d.matiere]} · numéroté comme le sujet, avec les points`, s.invente ? "Sujet inventé" : "Corrigé", !!s.invente),
    s.dossiers.map((x) => h("section", { class: "dossier" }, h("h2", null, `Dossier ${x.num} · ${x.titre} (${pts(x.points)})`),
      x.questions.map((qq) => { const r = c[qq.num] || {}; return h("div", { class: "q corr" }, h("p", null, h("b", { class: "num" }, qq.num), h("b", null, qq.texte), " ", h("span", { class: "pts" }, `(${pts(qq.points)})`)), (r.calculs || []).map(table), (r.texte || []).map((p) => h("p", null, p)), r.bareme ? h("p", { class: "bareme" }, "Barème : " + r.bareme) : null); })))];
}

async function main() {
  const doc = document.getElementById("doc");
  const id = q.get("ch") || "", m = id.split("-")[0];
  if (q.get("doc") === "jury") {
    const jm = q.get("m") || m;
    document.title = "Verdict · méthode du jury";
    doc.replaceChildren(...(J.UE[jm] ? jury(jm) : [h("p", null, "Document introuvable.")]).flat(Infinity).filter(Boolean));
    document.body.dataset.ready = "1";
    return;
  }
  try {
    const r = await fetch(`data/${m}/${id}.json`, { cache: "no-cache" });
    if (!r.ok) throw new Error("introuvable");
    const d = cleanChapter(await r.json());
    const s = (d.sujets || []).find((x) => x.id === q.get("s")) || (d.sujets || [])[0];
    const kind = q.get("doc") || "fiche";
    document.title = `Verdict · ${kind} · ch. ${d.num}`;
    doc.replaceChildren(...[kind === "tombe" ? tombe(d) : kind === "sujet" ? sujet(d, s) : kind === "corrige" ? corrige(d, s) : fiche(d)].flat(Infinity).filter(Boolean));
  } catch (e) { doc.replaceChildren(h("p", null, "Document introuvable.")); }
  document.body.dataset.ready = "1";
}
main();
