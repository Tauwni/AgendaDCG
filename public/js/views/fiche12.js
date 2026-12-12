// Verdict v12 : la fiche parfaite (blocs « Le mot juste », « Interpréter », « À toi »…), le Dossier annales,
// le cas d'entrée, le Mode cours et le Lexique. Tout s'affiche à partir des données des chapitres (envoyées par les Projets) :
// un chapitre sans ces champs reste affiché comme avant.
import * as S from "../state.js";
import * as Store from "../store.js";
import { C, SUBJECTS, subjName, subjShort, contentOf, loadSubject } from "../content.js";
import { toast, openSheet } from "../ui.js";
import { h, icon, todayISO, addDaysISO, uid, fill, plural } from "../util.js";
import { addErrorSheet } from "./carnet.js";

/* ---------- Pastilles « Tombé », « Jamais tombé », « Nouveau 2027 », « Hors programme 2027 » ---------- */
/** « fi-2023-d1-q1-1 » → « Tombé 2023 · D1 Q1.1 ». */
export function refLabel(ref) {
  const m = /(\d{4})(?:-([a-z]+))?-d(\d+)-q([\d-]+)/i.exec(String(ref || ""));
  if (!m) return "Tombé · " + ref;
  return `Tombé ${m[1]}${m[2] ? " " + m[2].toUpperCase() : ""} · D${m[3]} Q${m[4].replace(/-/g, ".")}`;
}
export function badges(b, openTombe, m) {
  const out = [];
  const refs = Array.isArray(b.tombe) ? b.tombe : [];
  if (refs.length > 1) out.push(h("span", { class: "badge hot" }, "×" + refs.length));
  for (const r of refs) out.push(h("button", { type: "button", class: "badge hot btnlike", title: "Ouvrir la question", on: { click: () => openTombe([r], m) } }, icon("target", 12), refLabel(r)));
  if (!refs.length && b.jamais) out.push(h("span", { class: "badge soft" }, "Jamais tombé"));
  if (b.nouveau) out.push(h("span", { class: "badge new27" }, "Nouveau 2027"));
  if (b.adaptee) out.push(h("span", { class: "badge soft" }, "Adaptée 2027"));
  if (b.hors_programme) out.push(h("span", { class: "badge off27" }, "Hors programme 2027"));
  return out;
}

/* ---------- Corps des nouveaux blocs ---------- */
export const TYPE_LABEL_12 = { mot_juste: "Le mot juste", interpreter: "Interpréter", phrase: "En une phrase", pourquoi: "Pourquoi", a_toi: "À toi", comment: "Comment c'est demandé", copie: "Exemple rédigé comme une copie" };
export function extraBody(b, m, chId) {
  const out = [];
  if (Array.isArray(b.mots) && b.mots.length) out.push(h("div", { class: "tbl-wrap" }, h("table", { class: "mj" },
    h("thead", null, h("tr", null, h("th", null, "Le terme exact"), h("th", null, "En clair"), h("th", null, "Dans ma copie"))),
    h("tbody", null, b.mots.map((x) => h("tr", null, h("td", null, h("b", null, x.terme)), h("td", null, x.clair || ""), h("td", null, x.copie ? h("i", null, x.copie) : "")))))));
  if (b.type === "interpreter") {
    const row = (lab, v) => (v ? h("p", { class: "int-l" }, h("b", null, lab + " : "), v) : null);
    out.push(row("Si ça monte", b.hausse), row("Si ça baisse", b.baisse), row("Le repère", b.repere), row("La phrase type", b.phrase), b.piege ? h("p", { class: "int-l int-p" }, h("b", null, "Le piège : "), b.piege) : null);
  }
  if (b.type === "comment" && (b.verbe || b.forme)) out.push(h("p", null, b.verbe ? h("b", null, b.verbe) : null, b.forme ? " · " + b.forme : ""));
  if (b.type === "a_toi") out.push(aToi(b, m, chId));
  return out;
}

/* ---------- « À toi » : l'exercice imposé de l'étape ---------- */
const atoiKey = (chId, b) => `${chId}:${b.id || b.titre || ""}`;
export const atoiState = (chId, b) => ((S.pref("atoi", null) || {})[atoiKey(chId, b)] || {}).r || null;
function setAtoi(chId, b, r) { S.setPref("atoi", { [atoiKey(chId, b)]: { r, d: todayISO() } }); }
/** Replanifie l'exercice : une ligne ajoutée au jour choisi (à 19h30, 15 à 45 min). */
function replan(chId, b, m, days, why) {
  const d = addDaysISO(todayISO(), days), id = "atoi-" + uid();
  const dur = Math.min(60, Math.max(15, Number(b.temps) || 30));
  S.patchDay(d, { a: { [id]: { debut: "20:45", duree: dur, type: "exercices", matiere: m, titre: "À toi · " + (b.titre || "exercice"), desc: `${why} ${b.source || ""}`.trim(), noyau: 1 } } });
  return d;
}
export function aToi(b, m, chId) {
  const st = atoiState(chId, b);
  const cor = h("div", { class: "atoi-cor", hidden: true },
    b.corrige ? h("div", { class: "atoi-txt" }, String(b.corrige).split(/\n+/).map((p) => h("p", null, p))) : h("p", { class: "muted" }, "Le corrigé est dans le document de corrigés" + (b.etape ? `, étape ${b.etape}` : "") + "."),
    b.points ? h("p", { class: "int-l" }, h("b", null, "Où partent les points : "), b.points) : null,
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn sm primary", on: { click: () => { setAtoi(chId, b, "ok"); toast("Étape validée."); } } }, icon("check", 14), "Réussi"),
      h("button", { type: "button", class: "btn sm", on: { click: () => { setAtoi(chId, b, "ko"); const d = replan(chId, b, m, 3, "À refaire (raté)."); addErrorSheet({ m, ch: chId, txt: b.titre || "Exercice « À toi »", src: "À toi" }); toast("Exercice replanifié le " + d.split("-").reverse().slice(0, 2).join("/") + "."); } } }, "Raté"),
      h("button", { type: "button", class: "btn sm ghost", on: { click: () => { setAtoi(chId, b, "later"); replan(chId, b, m, 1, "Reporté (« Plus tard »)."); toast("Exercice ajouté aux rattrapages de demain."); } } }, "Plus tard")));
  return h("div", { class: "atoi" + (st ? " st-" + st : "") },
    h("p", { class: "atoi-src" }, h("span", { class: "badge soft" }, b.source || "Exercice"), b.temps ? ` · ${b.temps} min` : "", b.pts ? ` · ${b.pts} points` : "", st === "ok" ? h("span", { class: "badge ok" }, "Réussi") : st === "ko" ? h("span", { class: "badge hot" }, "À refaire") : st === "later" ? h("span", { class: "badge soft" }, "Plus tard") : null),
    b.enonce ? h("div", { class: "atoi-txt" }, String(b.enonce).split(/\n+/).map((p) => h("p", null, p))) : null,
    b.donnees ? h("div", { class: "atoi-data" }, String(b.donnees).split(/\n+/).map((p) => h("p", null, p))) : null,
    h("div", { class: "btns" },
      h("button", { type: "button", class: "btn sm", on: { click: () => printHtml(b.titre || "À toi", `<p><i>${esc(b.source || "")}${b.temps ? " · " + b.temps + " min" : ""}</i></p>${paras(b.enonce)}${paras(b.donnees)}`) } }, icon("download", 14), "Imprimer l'énoncé"),
      h("button", { type: "button", class: "btn sm", on: { click: (e) => { cor.hidden = !cor.hidden; e.currentTarget.textContent = cor.hidden ? "Voir le corrigé" : "Masquer le corrigé"; } } }, "Voir le corrigé")),
    cor);
}

/* ---------- Fiche-parcours : étapes et progression ---------- */
export const isEtape = (s) => !!(s && (s.etape || (s.blocs || []).some((b) => b.type === "a_toi")));
export function parcours(sections, chId) {
  const steps = sections.filter((s) => isEtape(s) && (s.blocs || []).some((b) => b.type === "a_toi"));
  const ok = steps.filter((s) => (s.blocs || []).filter((b) => b.type === "a_toi").every((b) => atoiState(chId, b) === "ok")).length;
  return { total: steps.length, ok };
}
export const stepDone = (s, chId) => (s.blocs || []).filter((b) => b.type === "a_toi").every((b) => atoiState(chId, b) === "ok");

/* ---------- Cas d'entrée (A4) ---------- */
export function casEntree(data) {
  const c = data && data.cas_entree;
  if (!c) return null;
  const hint = h("p", { class: "int-l", hidden: true }, h("b", null, "Indice : "), c.indice || "");
  const cor = h("div", { class: "atoi-txt", hidden: true }, String(c.corrige || "").split(/\n+/).map((p) => h("p", null, p)));
  let step = 0;
  const oops = h("button", { type: "button", class: "btn sm", hidden: true, on: { click: () => addErrorSheet({ m: data.matiere || String(data.id || "").split("-")[0], ch: data.id, txt: "Cas d'entrée : " + String(c.enonce || "").slice(0, 120), bon: String(c.corrige || "").slice(0, 300), src: "Cas d'entrée" }) } }, "Je me suis trompé");
  return h("section", { class: "panel cas" },
    h("h3", null, icon("flag", 16), "Cas d'entrée", h("span", { class: "muted small" }, ` · ${c.temps || 15} min, sur papier, avant de lire le cours`)),
    c.source ? h("p", { class: "atoi-src" }, h("span", { class: "badge soft" }, c.source)) : null,
    h("div", { class: "atoi-txt" }, String(c.enonce || "").split(/\n+/).map((p) => h("p", null, p))),
    hint, cor,
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm primary", on: { click: (e) => { step++; if (step === 1 && c.indice) { hint.hidden = false; e.currentTarget.textContent = "Voir le corrigé"; } else { hint.hidden = !c.indice; cor.hidden = false; e.currentTarget.hidden = true; oops.hidden = false; } } } }, "J'ai essayé"), oops));
}

/* ---------- Mode cours (A5) : questions de lecture, rappel à vide, feuille imprimable ---------- */
export function modeCours(data, ch) {
  const L = data && data.lecture;
  if (!L || !(L.questions || []).length) return h("p", { class: "empty" }, "Les questions de lecture arrivent avec le chapitre (8 à 12 questions qui suivent le cours, puis 5 questions de rappel à vide).");
  const rappel = L.rappel || [];
  return h("div", { class: "mode-cours" },
    h("p", { class: "muted small" }, "Pendant le cours : réponds à chaque question en lisant. À la fin, le rappel à vide, cours fermé. Le papier suffit : rien n'est obligatoire dans l'appli."),
    h("ol", { class: "lq" }, L.questions.map((q) => h("li", null, typeof q === "string" ? q : q.q, q && q.r ? h("details", null, h("summary", null, "Réponse"), h("p", null, q.r)) : null))),
    rappel.length ? [h("h4", null, "Rappel à vide"), h("ol", { class: "lq" }, rappel.map((q) => h("li", null, typeof q === "string" ? q : q.q, q && q.r ? h("details", null, h("summary", null, "Révéler"), h("p", null, q.r)) : null)))] : null,
    h("div", { class: "btns" }, h("button", { type: "button", class: "btn sm", on: { click: () => printHtml(`Feuille de cours · ${ch.titre}`,
      `<ol>${L.questions.map((q) => `<li>${esc(typeof q === "string" ? q : q.q)}<div class="line"></div><div class="line"></div></li>`).join("")}</ol>` + (rappel.length ? `<h2>Rappel à vide</h2><ol>${rappel.map((q) => `<li>${esc(typeof q === "string" ? q : q.q)}<div class="line"></div></li>`).join("")}</ol>` : "")) } }, icon("download", 14), "Imprimer la feuille de cours")));
}

/* ---------- Dossier annales (A3) ---------- */
export function dossierAnnales(data, m, chId) {
  const list = (data && data.dossier_annales) || [];
  if (!list.length) return h("p", { class: "empty" }, "Le Dossier annales arrive avec le chapitre : chaque question officielle, son contexte, ses données, puis le corrigé masqué.");
  const st = S.pref("dossier", null) || {};
  const byNotion = {};
  for (const q of list) (byNotion[q.notion || "Autres questions"] = byNotion[q.notion || "Autres questions"] || []).push(q);
  return h("div", { class: "dossier" }, Object.entries(byNotion).map(([notion, qs]) => h("section", { class: "fiche-sec" }, h("h4", null, notion),
    qs.sort((a, b) => (a.annee || 0) - (b.annee || 0)).map((q) => {
      const key = q.ref || `${chId}:${q.annee}:${q.dossier}:${q.question}`, cur = st[key] || "afaire";
      const cor = h("div", { class: "atoi-cor", hidden: true },
        h("div", { class: "atoi-txt" }, String(q.corrige || "").split(/\n+/).map((p) => h("p", null, p))),
        q.points_cles ? h("p", { class: "int-l" }, h("b", null, "Ce qui rapportait les points : "), q.points_cles) : null,
        q.piege ? h("p", { class: "int-l int-p" }, h("b", null, "Le piège : "), q.piege) : null);
      const head = `Annale ${q.annee} · Dossier ${q.dossier} · Question ${q.question}${q.pts ? " · " + q.pts + " points" : ""}`;
      return h("div", { class: "bloc t-a_toi" + (q.hors_programme ? " off27" : ""), id: "dq-" + String(key).replace(/[^\w-]/g, "_") },
        h("div", { class: "bl-head" }, h("span", { class: "badge soft" }, "Annale officielle"), h("b", { class: "bl-t" }, head), q.hors_programme ? h("span", { class: "badge off27" }, "Hors programme 2027") : null, q.adaptee ? h("span", { class: "badge soft" }, "Adaptée 2027") : null),
        q.contexte ? h("p", { class: "muted" }, q.contexte) : null,
        h("div", { class: "atoi-txt" }, String(q.enonce || "").split(/\n+/).map((p) => h("p", null, p))),
        q.donnees ? h("div", { class: "atoi-data" }, String(q.donnees).split(/\n+/).map((p) => h("p", null, p))) : null,
        h("div", { class: "btns" },
          h("div", { class: "chips" }, [["afaire", "À faire"], ["fait", "Fait"], ["refaire", "À refaire"]].map(([k, t]) => h("button", { type: "button", class: "chip" + (cur === k ? " on" : ""), "aria-pressed": String(cur === k), on: { click: () => S.setPref("dossier", { [key]: k }) } }, t))),
          h("button", { type: "button", class: "btn sm", on: { click: () => printHtml(head, `${q.contexte ? `<p><i>${esc(q.contexte)}</i></p>` : ""}${paras(q.enonce)}${paras(q.donnees)}`) } }, icon("download", 14), "Imprimer"),
          h("button", { type: "button", class: "btn sm", on: { click: (e) => { cor.hidden = !cor.hidden; e.currentTarget.textContent = cor.hidden ? "Voir le corrigé" : "Masquer le corrigé"; } } }, "Voir le corrigé"),
          h("button", { type: "button", class: "btn sm ghost", on: { click: () => { S.setPref("dossier", { [key]: "refaire" }); addErrorSheet({ m, ch: chId, txt: head, src: "Dossier annales" }); } } }, "Je me suis trompé")),
        cor);
    }))));
}

/* ---------- Lexique (I7) : tous les blocs « Le mot juste » d'une matière ---------- */
export function lexique(m) {
  const out = [], seen = new Set();
  for (const ch of S.allChapters(m)) {
    const data = contentOf(ch.id);
    if (!data || !data.fiche) continue;
    const secs = Array.isArray(data.fiche.sections) ? data.fiche.sections : [{ blocs: data.fiche.blocs || [] }];
    for (const s of secs) for (const b of s.blocs || []) for (const x of b.mots || []) {
      const k = (x.terme || "").toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k); out.push({ ...x, m, ch: b.sous || ch.id, chTitre: ch.titre, chNum: ch.num });
    }
  }
  return out.sort((a, b) => a.terme.localeCompare(b.terme, "fr"));
}
const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export function openLexique(m0) {
  let m = SUBJECTS.includes(m0) ? m0 : "fi";
  Promise.all(SUBJECTS.map(loadSubject)).catch(() => null);
  openSheet("Lexique", () => {
    const q = h("input", { type: "search", placeholder: "Un mot : révocation, FRNG, réintégration…", "aria-label": "Chercher un terme" });
    const res = h("div", { class: "lex-res" });
    const tabs = h("div", { class: "chips" });
    const draw = () => {
      fill(tabs, ...SUBJECTS.map((x) => h("button", { type: "button", class: "chip m-" + x + (x === m ? " on" : ""), on: { click: () => { m = x; draw(); } } }, subjShort(x))));
      const all = lexique(m), f = norm(q.value);
      const list = f ? all.filter((x) => norm(x.terme + " " + x.clair).includes(f)) : all;
      fill(res, list.length ? h("ul", { class: "lex" }, list.map((x) => h("li", null,
        h("p", null, h("b", null, x.terme), " · ", x.clair || ""),
        x.copie ? h("p", { class: "muted" }, h("i", null, x.copie)) : null,
        h("p", { class: "muted small" }, `Ch. ${x.chNum || ""} · ${x.chTitre || ""} `, h("button", { type: "button", class: "link-btn", on: { click: () => {
          const id = "lx" + uid();
          Store.patch("cartes", { p: { [id]: { m: x.m, ch: x.ch, recto: x.terme, verso: `${x.clair || ""}${x.copie ? " — " + x.copie : ""}`.slice(0, 220), source: "Lexique", at: Date.now() } } });
          toast("Carte créée.", { undo: () => Store.patch("cartes", { p: { [id]: { x: 1 } } }) });
        } } }, "→ en faire une carte"))))) : h("p", { class: "empty" }, all.length ? "Aucun terme ne correspond." : "Le lexique se remplit tout seul avec les blocs « Le mot juste » des fiches de " + subjName(m).toLowerCase() + "."));
    };
    q.addEventListener("input", draw);
    draw();
    return [tabs, q, res];
  });
}

/* ---------- Impression : une page A4 sans le corrigé ---------- */
const esc = (t) => String(t || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const paras = (t) => (t ? String(t).split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join("") : "");
export function printHtml(title, body) {
  const w = window.open("", "_blank");
  if (!w) { toast("Autorise les fenêtres pour imprimer."); return; }
  w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font:12pt/1.5 Georgia,serif;margin:18mm;color:#111} h1{font-size:15pt;margin:0 0 10px} h2{font-size:13pt;margin-top:18px}
    li{margin:0 0 10px} .line{border-bottom:1px solid #999;height:22px} @page{size:A4;margin:14mm}</style></head>
    <body><h1>${esc(title)}</h1>${body}<script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}

/* ---------- Grille d'analyse financière (partie C) : une page de référence, ouverte depuis la Finance ---------- */
let grilleData = null;
export async function openGrille() {
  if (!grilleData) {
    try { grilleData = await (await fetch("data/grille.json", { cache: "no-cache" })).json(); }
    catch { toast("Grille indisponible hors connexion pour l'instant."); return; }
  }
  const g = grilleData;
  const copy = (t) => { try { navigator.clipboard.writeText(t); toast("Phrase copiée."); } catch { /* sans presse-papiers */ } };
  const sec = (s, i) => h("details", { class: "grille-sec", open: i === 0 ? "" : null },
    h("summary", null, s.titre),
    (s.texte || []).map((t) => h("p", null, t)),
    s.colonnes ? h("div", { class: "tbl-wrap" }, h("table", { class: "tbl grille" },
      h("thead", null, h("tr", null, s.colonnes.map((c) => h("th", { scope: "col" }, c)))),
      h("tbody", null, (s.lignes || []).map((l) => h("tr", null, l.map((c, j) => (j === 0 ? h("th", { scope: "row" }, c) : h("td", { class: j === l.length - 1 && /pi[eè]ge/i.test(s.colonnes[j] || "") ? "int-p" : null }, c)))))))) : null,
    s.liste ? h(s.ordonnee ? "ol" : "ul", { class: "grille-list" }, s.liste.map((t) => h("li", null, t,
      /^Banque/.test(s.titre) ? h("button", { type: "button", class: "link-btn", "aria-label": "Copier la phrase", on: { click: () => copy(t.replace(/^Conclusion : /, "")) } }, icon("copy", 13)) : null))) : null);
  openSheet(g.titre, () => h("div", { class: "grille-page" },
    g.intro ? h("p", { class: "muted small" }, g.intro) : null,
    (g.sections || []).map(sec)), { wide: true });
}
