// Verdict · sujets d'entraînement et mode examen : minuteur à la bonne durée, corrigé caché jusqu'à la fin,
// auto-évaluation question par question (réussie, partielle, ratée), note, historique et progrès dans le temps.
import * as K from "../srs.js";
import * as Timer from "../timer.js";
import { SUBJECTS, subjName, subjShort, loadSubject, phaseOf } from "../content.js";
import { toast, openSheet, confirmBtn, seg, saveFile, foldAttrs } from "../ui.js";
import { h, icon, todayISO, fmtDay, fmtDur, uid, plural, fill } from "../util.js";
import { V, render, go } from "./shared.js";
import { dot } from "./parts.js";
import { addErrorSheet } from "./carnet.js";

const LS = "verdict-examen-v1";
const COND = Object.fromEntries(K.COND);
const fmtPts = (p) => String(p).replace(".", ",") + (p > 1 ? " points" : " point");
export function examState() { try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) { return null; } }
function setExam(x) { try { if (x) localStorage.setItem(LS, JSON.stringify(x)); else localStorage.removeItem(LS); } catch (e) { /* stockage bloqué */ } }

function findSujet(m, sid) { return K.sujetsOf(m).find((s) => s.id === sid) || null; }
export function startExam(m, sid) {
  setExam({ m, sid, phase: "sujet", ev: {}, started: Date.now(), cond: "chrono" });
  go("reviser", { tab: "sujets", m });
}

/* ---------- Tableaux et sujet ---------- */
function table(t) {
  return h("div", { class: "annexe" }, t.titre ? h("p", { class: "annexe-t" }, t.titre) : null,
    h("div", { class: "tbl-wrap" }, h("table", { class: "tbl" },
      t.colonnes ? h("thead", null, h("tr", null, t.colonnes.map((c) => h("th", { scope: "col" }, c)))) : null,
      h("tbody", null, (t.lignes || []).map((l) => h("tr", null, l.map((c, i) => (i === 0 ? h("th", { scope: "row" }, c) : h("td", null, c)))))))),
    t.note ? h("p", { class: "annexe-n" }, t.note) : null);
}
function corrBlock(c) {
  if (!c) return h("p", { class: "muted" }, "Pas de corrigé pour cette question.");
  return h("div", { class: "corr" },
    (c.calculs || []).map(table),
    (c.texte || []).map((p) => h("p", null, p)),
    c.bareme ? h("p", { class: "corr-b" }, h("b", null, "Barème : "), c.bareme) : null);
}

function examView(x) {
  const sj = findSujet(x.m, x.sid);
  if (!sj) {
    loadSubject(x.m).then(() => { if (!findSujet(x.m, x.sid)) { setExam(null); render(); } else render(); });
    return [h("p", { class: "empty" }, "Chargement du sujet…")];
  }
  const corr = x.phase === "corr", today = todayISO();
  const slot = { date: today, id: "exam-" + x.sid + "-" + x.started, subject: x.m, dur: sj.duree || 180, kind: "chrono", label: (sj.invente ? "Sujet inventé · " : "Sujet · ") + subjShort(x.m) };
  const running = Timer.isRunning(today + "|" + slot.id);
  const note = K.noteFromEval(sj, x.ev);
  const answered = sj.dossiers.reduce((n, d) => n + d.questions.filter((q) => x.ev[q.num]).length, 0), nq = sj.dossiers.reduce((n, d) => n + d.questions.length, 0);
  const finish = () => {
    if (Timer.isRunning(today + "|" + slot.id)) Timer.done();
    setExam({ ...x, phase: "corr", ended: Date.now() }); render(); window.scrollTo({ top: 0 });
  };
  const save = () => {
    const minutes = Math.max(1, Math.round(((x.ended || Date.now()) - x.started) / 60000));
    K.saveAttempt({ sid: sj.id, m: x.m, ch: sj.chapitres || [sj.chapitre], titre: sj.titre, invente: !!sj.invente, date: todayISO(), duree: Math.min(minutes, 600), note, sur: 20, cond: x.cond || "chrono", ev: x.ev });
    setExam(null); render(); window.scrollTo({ top: 0 });
    toast(`Résultat enregistré : ${K.fmtNote(note)}/20.`);
  };
  return [
    h("button", { type: "button", class: "link-btn back", on: { click: () => { setExam(null); render(); } } }, icon("left", 16), "Quitter le sujet"),
    h("section", { class: "panel exam-head m-" + x.m },
      h("p", { class: "muted" }, dot(x.m), subjName(x.m), sj.invente ? h("span", { class: "badge warn" }, "Sujet inventé") : h("span", { class: "badge" }, "Sujet officiel")),
      h("h2", null, sj.titre),
      h("p", null, h("b", null, "Durée : "), fmtDur(sj.duree || 180), " · ", h("b", null, "Documents : "), sj.documents || "selon l'épreuve"),
      sj.consignes ? h("p", { class: "muted small" }, sj.consignes) : null,
      corr ? h("div", { class: "exam-note" }, h("b", null, K.fmtNote(note)), h("span", null, `/20 · ${answered} question${answered > 1 ? "s" : ""} évaluée${answered > 1 ? "s" : ""} sur ${nq}`))
        : h("div", { class: "btns" },
          running ? h("span", { class: "badge run" }, icon("timer", 14), "Chrono en cours") : h("button", { type: "button", class: "btn primary", on: { click: () => Timer.checklistThen(slot, slot.dur, () => Timer.start(slot, slot.dur, { label: slot.label })) } }, icon("play", 16), "Lancer le chrono · " + fmtDur(slot.dur)),
          confirmBtn("Terminer : voir le corrigé", "Confirmer : afficher le corrigé", finish, "btn"))),
    corr ? h("section", { class: "panel" },
      h("p", { class: "lab" }, "Conditions"),
      seg(K.COND, x.cond || "chrono", (v) => { setExam({ ...x, cond: v }); render(); }, "Conditions"),
      h("p", { class: "muted small" }, "Évalue chaque question avec le corrigé : réussie (tous les points), partielle (la moitié), ratée (aucun). La note se calcule sur 20 ; une question ratée s'ajoute au carnet en un clic.")) : null,
    sj.dossiers.map((d) => h("section", { class: "panel dossier" },
      h("h3", null, `Dossier ${d.num} · ${d.titre}`, h("span", { class: "pts" }, fmtPts(d.points))),
      d.contexte ? h("p", null, d.contexte) : null,
      (d.annexes || []).map(table),
      h("ol", { class: "questions" }, d.questions.map((q) => h("li", { class: "q" + (x.ev[q.num] ? " r-" + x.ev[q.num] : "") },
        h("p", { class: "q-t" }, h("b", null, q.num + " "), q.texte, h("span", { class: "pts" }, fmtPts(q.points))),
        corr ? [
          h("details", { class: "corr-fold", ...foldAttrs("corr:" + x.sid + ":" + x.started + ":" + q.num, true) }, h("summary", null, "Corrigé"), corrBlock((sj.corrige || {})[q.num])),
          seg([["ok", "Réussie"], ["part", "Partielle"], ["ko", "Ratée"]], x.ev[q.num] || null, (v) => {
            setExam({ ...x, ev: { ...x.ev, [q.num]: v } });
            // Une question ratée entre toute seule dans le carnet d'erreurs.
            if (v === "ko") K.autoError("s-" + sj.id + "-" + q.num, { m: x.m, ch: (sj.chapitres || [])[0], txt: `${sj.titre}, question ${q.num} : ${q.texte}`, bon: ((sj.corrige || {})[q.num] || {}).texte ? sj.corrige[q.num].texte[0] : "", tag: "methode", imp: 1, src: "Sujet " + sj.id });
            render();
          }, "Auto-évaluation " + q.num),
          x.ev[q.num] === "ko" ? h("p", { class: "muted small" }, icon("note", 14), " Ajoutée au carnet d'erreurs.") : x.ev[q.num] === "part" ? h("button", { type: "button", class: "link-btn", on: { click: () => addErrorSheet({ m: x.m, ch: (sj.chapitres || [])[0], txt: `${sj.titre}, question ${q.num} : ${q.texte}`, bon: ((sj.corrige || {})[q.num] || {}).texte ? sj.corrige[q.num].texte[0] : "", tag: "methode", imp: x.ev[q.num] === "ko", src: "Sujet " + sj.id }) } }, icon("note", 15), "Ajouter au carnet d'erreurs") : null,
        ] : null))))),
    // En bas du sujet aussi : pas besoin de remonter tout en haut pour terminer.
    !corr ? h("section", { class: "panel exam-end" }, h("p", null, h("b", null, "Fini ?"), " Pose le stylo, puis affiche le corrigé pour t'évaluer question par question."),
      h("div", { class: "btns" }, confirmBtn("Terminer : voir le corrigé", "Confirmer : afficher le corrigé", finish, "btn primary"))) : null,
    corr ? h("p", { class: "muted small" }, `${answered} question${answered > 1 ? "s" : ""} évaluée${answered > 1 ? "s" : ""} sur ${nq}${answered < nq ? " : les questions non évaluées comptent zéro." : "."}`) : null,
    corr ? h("div", { class: "btns" },
      h("button", { type: "button", class: "btn primary big", on: { click: save } }, `Enregistrer ${K.fmtNote(note)}/20`),
      confirmBtn("Abandonner sans enregistrer", "Confirmer", () => { setExam(null); render(); }, "btn ghost")) : null,
  ];
}

/* ---------- Ajouter un sujet fait sur papier ---------- */
export function resultSheet(m0) {
  openSheet("Ajouter un résultat", (close) => {
    let m = m0 || "fi";
    const field = (l, e) => h("label", { class: "field" }, h("span", null, l), e);
    const ti = h("input", { type: "text", maxlength: "90", placeholder: "Ex. : DCG 2024 dossier 2, devoir de l'UFA…" });
    const d = h("input", { type: "date", value: todayISO() });
    const dur = h("input", { type: "number", min: "5", max: "300", step: "5", value: String(phaseOf(todayISO()).chronoMin), inputmode: "numeric" });
    const note = h("input", { type: "number", min: "0", max: "20", step: "0.5", inputmode: "decimal", placeholder: "Sur 20" });
    const cond = h("select", null, K.COND.map(([k, t]) => h("option", { value: k }, t)));
    const full = h("input", { type: "checkbox" });
    const lost = Object.fromEntries(K.ERR_TAGS.map(([k]) => [k, h("input", { type: "number", min: "0", max: "20", step: "0.5", inputmode: "decimal", placeholder: "0" })]));
    const chBox = h("div", { class: "checklist" });
    let chosen = new Set();
    const drawCh = () => fill(chBox, ...(K.unitsOf(m).length ? K.unitsOf(m).map((u) => h("label", { class: "chk-row" }, h("input", { type: "checkbox", checked: chosen.has(u.id), on: { change: (e) => { if (e.target.checked) chosen.add(u.id); else chosen.delete(u.id); } } }), h("span", null, `Ch. ${u.num} · ${u.titre}`))) : [h("p", { class: "muted small" }, "Aucun chapitre dans cette matière.")]));
    const ms = h("select", { on: { change: (e) => { m = e.target.value; chosen = new Set(); drawCh(); } } }, SUBJECTS.map((x) => h("option", { value: x }, subjName(x)))); ms.value = m;
    drawCh();
    return [
      h("p", { class: "muted small" }, "Pour un sujet fait sur papier (annale, devoir, examen blanc) : la note compte dans la maîtrise des chapitres et dans tes progrès."),
      field("Sujet", ti), h("div", { class: "grid2" }, field("Matière", ms), field("Date", d)),
      h("div", { class: "grid2" }, field("Durée (min)", dur), field("Note sur 20", note)), field("Conditions", cond),
      h("label", { class: "chk-row" }, full, h("span", null, "Sujet complet (il compte dans la courbe des notes)")),
      h("details", { class: "how" }, h("summary", null, "Points perdus par type d'erreur (facultatif)"),
        h("div", { class: "grid2" }, K.ERR_TAGS.map(([k, t]) => field(t, lost[k])))),
      h("p", { class: "lab" }, "Chapitres concernés"), chBox,
      h("div", { class: "btns" }, h("button", { type: "button", class: "btn primary", on: { click: () => {
        const n = Number(String(note.value).replace(",", "."));
        if (!ti.value.trim() || !(n >= 0 && n <= 20) || note.value === "") { toast("Indique le sujet et une note entre 0 et 20."); return; }
        K.saveAttempt({ sid: "papier-" + uid(), m, ch: [...chosen], titre: ti.value.trim(), invente: false, papier: true, date: d.value || todayISO(), duree: Number(dur.value) || 0, note: n, sur: 20, cond: cond.value, complet: full.checked || Number(dur.value) >= 180,
          perdus: Object.fromEntries(Object.entries(lost).map(([k, e]) => [k, Number(String(e.value).replace(",", "."))]).filter(([, v]) => v > 0)) });
        close(); toast("Résultat enregistré.");
      } } }, "Enregistrer")),
    ];
  });
}

/* ---------- Liste, historique, progrès ---------- */
function historyList(m) {
  const list = K.history().filter((x) => x.m === m).sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
  if (!list.length) return h("p", { class: "empty" }, "Aucun sujet fait pour l'instant dans cette matière.");
  const asc = list.slice().reverse().slice(-12);
  return [
    h("div", { class: "spark", role: "img", "aria-label": "Tes dernières notes : " + asc.map((x) => K.fmtNote(x.note)).join(", ") },
      asc.map((x) => h("div", { class: "sp-col" + (x.note >= 10 ? " ok" : "") }, h("i", { style: { height: Math.max(4, Math.round((x.note / 20) * 100)) + "%" } }), h("span", null, K.fmtNote(x.note))))),
    h("ul", { class: "hist-list" }, list.map((x) => h("li", null,
      h("div", null, h("b", null, x.titre), h("p", { class: "muted small" }, `${fmtDay(x.date, { short: true })} · ${fmtDur(x.duree || 0)} · ${COND[x.cond] || "—"}${x.invente ? " · sujet inventé" : ""}`)),
      h("span", { class: "hist-n" + (x.note >= 10 ? " ok" : "") }, K.fmtNote(x.note), h("small", null, "/20")),
      confirmBtn("Retirer", "Confirmer", () => { K.removeAttempt(x.id); toast("Résultat retiré."); }, "btn sm ghost")))),
  ];
}
async function pdfOut(path, name) {
  try { if (await saveFile(name, path)) toast("PDF enregistré."); }
  catch (e) { toast(e && e.message ? e.message : "Téléchargement impossible.", { error: true }); }
}

export function sujetsTab(freeChrono, subjPicker) {
  const x = examState();
  if (x && x.sid) return examView(x);
  const m = V.rev.m || "fi";
  loadSubject(m).then((ok) => { if (ok && !V.__suj) { V.__suj = 1; render(); } });
  const sujets = K.sujetsOf(m);
  const tries = K.history();
  return [
    subjPicker(m, (v) => { V.rev.m = v; V.__suj = 0; render(); }),
    h("section", { class: "panel" },
      h("div", { class: "panel-head" }, h("h3", null, icon("target", 18), "Sujets d'entraînement"), h("button", { type: "button", class: "btn sm", on: { click: () => resultSheet(m) } }, icon("plus", 15), "Ajouter un résultat")),
      sujets.length ? h("ul", { class: "suj-list" }, sujets.map((s) => {
        const mine = tries.filter((t) => t.sid === s.id).sort((a, b) => b.at - a.at);
        const nq = s.dossiers.reduce((n, d) => n + d.questions.length, 0);
        return h("li", { class: "suj" },
          h("div", null,
            h("p", { class: "suj-meta" }, s.invente ? h("span", { class: "badge warn" }, "Sujet inventé") : h("span", { class: "badge" }, "Sujet officiel"), `Ch. ${s.chNum} · ${fmtDur(s.duree || 180)} · ${plural(s.dossiers.length, "dossier")} · ${nq} questions`),
            h("b", null, s.titre),
            mine.length ? h("p", { class: "muted small" }, `Fait ${mine.length} fois · dernière note ${K.fmtNote(mine[0].note)}/20`) : null),
          h("div", { class: "btns" },
            h("button", { type: "button", class: "btn primary", on: { click: () => startExam(m, s.id) } }, icon("play", 16), "Mode examen"),
            s.pdf && s.pdf.sujet ? h("button", { type: "button", class: "btn", on: { click: () => pdfOut(s.pdf.sujet, `Verdict - ${subjShort(m)} ch ${s.chNum} - sujet.pdf`) } }, icon("book", 16), "Sujet en PDF") : null,
            s.pdf && s.pdf.corrige ? h("button", { type: "button", class: "btn", on: { click: () => pdfOut(s.pdf.corrige, `Verdict - ${subjShort(m)} ch ${s.chNum} - corrige.pdf`) } }, icon("book", 16), "Corrigé en PDF") : null));
      })) : h("p", { class: "empty" }, `Pas encore de sujet d'entraînement en ${subjName(m).toLowerCase()}. Chaque chapitre ajouté avec « Ajoute ça à Verdict » apporte un sujet inventé et son corrigé.`),
      h("p", { class: "muted small" }, "Mode examen : le minuteur à la durée du sujet, le corrigé caché jusqu'à la fin, puis l'auto-évaluation question par question et la note.")),
    freeChrono(),
    h("section", { class: "panel" }, h("h3", null, icon("chart", 18), "Historique et progrès · " + subjShort(m)), historyList(m)),
  ];
}
