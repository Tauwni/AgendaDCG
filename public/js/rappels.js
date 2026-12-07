// Verdict · rappels : un message 5 minutes avant chaque séance quand l'appli est ouverte (notification si autorisée),
// et un fichier d'agenda (.ics) avec une alerte 10 minutes avant chaque séance du soir, pour le téléphone.
import * as P from "./plan.js";
import * as S from "./state.js";
import { toast, saveFile } from "./ui.js";
import { todayISO, nowMin, addDaysISO, fh } from "./util.js";

const shown = new Set();
export const notifOk = () => typeof Notification !== "undefined" && Notification.permission === "granted";
export async function askNotif() {
  try { if (typeof Notification !== "undefined" && Notification.permission === "default") await Notification.requestPermission(); } catch (e) { /* refusé ou indisponible ici */ }
  return notifOk();
}
/** Appelé chaque minute : la séance qui commence dans 0 à 5 minutes, une seule fois. */
export function tick(open) {
  if (!S.pref("rappel", 1)) return;
  const d = todayISO(), now = nowMin();
  for (const s of P.planDay(d).slots) {
    if (!P.isCounted(s) || s.v || s.kind === "flashcards" || s.kind === "calcul") continue;
    const k = s.key + "@" + s.start, dt = s.start - now;
    if (dt < 0 || dt > 5 || shown.has(k)) continue;
    shown.add(k);
    const msg = `${dt ? `Dans ${dt} min` : "C'est l'heure"} : ${s.label} (${fh(s.start)}).`;
    toast(msg, open ? { action: { label: "Y aller", fn: open } } : {});
    if (notifOk() && document.visibilityState !== "visible") { try { new Notification("Verdict", { body: msg, tag: k }); } catch (e) { /* sans effet */ } }
  }
}
const pad = (n) => String(n).padStart(2, "0");
const icsTime = (d, min) => d.replace(/-/g, "") + "T" + pad(Math.floor(min / 60)) + pad(min % 60) + "00";
const esc = (t) => String(t || "").replace(/\\/g, "\\\\").replace(/[;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
/** Les séances du soir des 4 prochaines semaines, avec une alerte 10 minutes avant. */
export function icsText(days = 28) {
  const from = P.viewDay(), stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Verdict//Seances//FR", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Verdict · séances"];
  let n = 0;
  for (let i = 0; i < days; i++) {
    const d = addDaysISO(from, i);
    for (const s of P.planDay(d).slots) {
      if (!P.isCounted(s) || s.start < P.EVENING || s.opt || s.kind === "flashcards" || s.kind === "calcul") continue;
      n++;
      out.push("BEGIN:VEVENT", "UID:" + s.key.replace(/[^\w-]/g, "-") + "@verdict", "DTSTAMP:" + stamp,
        "DTSTART:" + icsTime(d, s.start), "DTEND:" + icsTime(d, s.end), "SUMMARY:" + esc("Verdict · " + s.label), "DESCRIPTION:" + esc(s.desc || ""),
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(s.label), "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT");
    }
  }
  out.push("END:VCALENDAR");
  return { text: out.join("\r\n") + "\r\n", n };
}
export async function exportIcs() {
  const { text, n } = icsText();
  if (!n) { toast("Aucune séance du soir à exporter."); return; }
  const ok = await saveFile("Verdict - seances du soir.ics", new Blob([text], { type: "text/calendar" }));
  if (ok !== false) toast(`${n} séances exportées. Ouvre le fichier : ton agenda les ajoute avec une alerte 10 min avant.`);
}
