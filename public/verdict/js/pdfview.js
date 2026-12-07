// Verdict · aperçu d'un PDF dans la page (pdf.js, chargé seulement à la première ouverture).
// Les pages sont dessinées quand elles arrivent à l'écran ; zoom − / + ; téléchargement à part.
import { h, icon } from "./util.js";
import { toast, saveFile } from "./ui.js";

let libP = null;
function lib() {
  if (!libP) libP = import("./vendor/pdf.min.mjs").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
    return m;
  });
  return libP;
}
const docs = new Map();
function load(path) {
  if (!docs.has(path)) docs.set(path, lib().then((m) => m.getDocument({ url: path, isEvalSupported: false }).promise).catch((e) => { docs.delete(path); throw e; }));
  return docs.get(path);
}
const ZOOMS = [1, 1.35, 1.75, 2.25];

const kept = new Map();
/** Le même aperçu d'un rendu à l'autre : les pages déjà dessinées restent (6 aperçus gardés au plus). */
export function pdfPreview(path, filename) {
  if (kept.has(path)) { const el = kept.get(path); kept.delete(path); kept.set(path, el); return el; }
  const el = makePreview(path, filename);
  kept.set(path, el);
  if (kept.size > 6) kept.delete(kept.keys().next().value);
  return el;
}
function makePreview(path, filename) {
  let zi = 0, pdf = null, io = null;
  const pages = h("div", { class: "pdfv-pages" });
  const status = h("p", { class: "muted small pdfv-st" }, "Chargement de l'aperçu…");
  const zoomTxt = h("span", { class: "pdfv-z", "aria-live": "polite" }, "100 %");
  const zoom = (d) => { const n = Math.max(0, Math.min(ZOOMS.length - 1, zi + d)); if (n === zi) return; zi = n; zoomTxt.textContent = Math.round(ZOOMS[zi] * 100) + " %"; draw(); };
  const bar = h("div", { class: "pdfv-bar" },
    h("button", { type: "button", class: "icon-btn sm", "aria-label": "Dézoomer", on: { click: () => zoom(-1) } }, icon("minus", 18)), zoomTxt,
    h("button", { type: "button", class: "icon-btn sm", "aria-label": "Zoomer", on: { click: () => zoom(1) } }, icon("plus", 18)),
    h("span", { class: "pdfv-sp" }),
    h("button", { type: "button", class: "btn sm", on: { click: async () => { try { if (await saveFile(filename || path.split("/").pop(), path)) toast("PDF enregistré."); } catch (e) { toast(e && e.message ? e.message : "Téléchargement impossible.", { error: true }); } } } }, icon("download", 16), "Télécharger"));
  const root = h("div", { class: "pdfv" }, bar, status, pages);

  async function paint(cv) {
    if (!pdf || cv.dataset.done === String(zi)) return;
    cv.dataset.done = String(zi);
    const page = await pdf.getPage(Number(cv.dataset.p));
    const w = (cv.dataset.w ? Number(cv.dataset.w) : Math.max(280, pages.clientWidth || 600)) * ZOOMS[zi];
    const base = page.getViewport({ scale: 1 }), scale = w / base.width, ratio = Math.min(2, window.devicePixelRatio || 1);
    const vp = page.getViewport({ scale: scale * ratio });
    cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    cv.style.width = Math.floor(vp.width / ratio) + "px"; cv.style.height = Math.floor(vp.height / ratio) + "px";
    await page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
  }
  let tries = 0;
  function draw() {
    if (!pdf) return;
    // Pas encore dans la page (rendu en cours) : on attend d'avoir sa vraie largeur.
    if (!pages.isConnected || !pages.clientWidth) { if (tries++ < 120) requestAnimationFrame(draw); return; }
    tries = 0;
    if (io) io.disconnect();
    const fit = Math.max(240, pages.clientWidth), w = fit * ZOOMS[zi];
    pages.classList.toggle("zoomed", zi > 0);
    const list = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const cv = h("canvas", { class: "pdfv-pg", "data-p": String(i), role: "img", "aria-label": `Page ${i} sur ${pdf.numPages}` });
      cv.dataset.w = String(fit);
      cv.style.width = Math.floor(w) + "px"; cv.style.height = Math.floor(w * 1.414) + "px";
      list.push(cv);
    }
    pages.replaceChildren(...list);
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) paint(e.target).catch(() => {}); }), { rootMargin: "600px 0px" });
      list.forEach((cv) => io.observe(cv));
    } else list.forEach((cv) => paint(cv).catch(() => {}));
  }
  load(path).then((d) => {
    pdf = d;
    status.textContent = d.numPages > 1 ? `${d.numPages} pages` : "1 page";
    requestAnimationFrame(draw);
  }).catch(() => {
    status.textContent = "Aperçu indisponible ici : télécharge le PDF pour le lire.";
  });
  return root;
}
