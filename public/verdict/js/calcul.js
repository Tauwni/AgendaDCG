// Verdict · calcul du jour (droit fiscal, UE4, sans calculatrice).
// Des modèles de calcul, avec des chiffres tirés au hasard : jamais deux fois le même énoncé.
// Un modèle n'est proposé que si un chapitre de droit fiscal présent dans l'appli le déclare (champ « calculs »
// du chapitre dans data/index.json ou dans son fichier). Les modèles les plus souvent tombés aux annales
// (champ « calculs » des questions de data/annales/fs.json) reviennent le plus souvent.
// Données du compte : document « calc » = { d: { "AAAA-MM-JJ" | "AAAA-MM-JJ#n": essai }, lv: { modèle: { l, ok } } }.
import * as Store from "./store.js";
import { C, contentOf } from "./content.js";
import { todayISO, addDaysISO } from "./util.js";
import * as K from "./srs.js";

/* ---------- Hasard reproductible ---------- */
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return {
    next,
    int: (a0, b0, step = 1) => { const n = Math.floor((b0 - a0) / step); return a0 + step * Math.floor(next() * (n + 1)); },
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  };
}

/* ---------- Mise en forme ---------- */
const NF = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
export const num = (n) => NF.format(Math.round(n * 100) / 100).replace(/ /g, " ");
export const eur = (n) => num(n) + " €";
const pc = (x) => num(x * 100) + " %";
const co = (x) => num(x);
const r2 = (x) => Math.round(x * 100) / 100;
/** Lit une saisie libre : « 12 345,50 », « -1 200 € », « 1.5 ». */
export function parseNum(s) {
  const t = String(s || "").replace(/[\s  €]/g, "").replace(/−/g, "-").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/* ---------- Paramètres fiscaux (énoncés et corrections) ---------- */
// Barème de l'impôt sur le revenu 2026 (revenus 2025, loi de finances pour 2026). À aligner sur le cours de Tony.
export const IR_BAREME = { titre: "Barème 2026 (revenus 2025)", tranches: [[11600, 0], [29579, 0.11], [84577, 0.3], [181917, 0.41], [Infinity, 0.45]] };
function irParPart(q) {
  let lo = 0, t = 0;
  const det = [];
  for (const [hi, rate] of IR_BAREME.tranches) {
    if (q > lo && rate) { const base = Math.min(q, hi) - lo; t += base * rate; det.push([lo, Math.min(q, hi), rate, base * rate]); }
    if (q <= hi) break;
    lo = hi;
  }
  return { t, det };
}
const VP = { co2Bas: [100, 110, 115, 120, 130], co2Haut: [190, 205, 220, 235], plafondMoyen: 18300, plafondHaut: 9900 };

/* ---------- Les modèles ---------- */
// gen(R, niveau) rend { enonce: [], annexes: [{ titre, colonnes, lignes }], question, answer, tol, signe,
//   regle: [], calcul: [[libellé, calcul, résultat]], conclusion, astuce }.
const op = (label, v) => [label, eur(v)];
export const MODELES = [
  {
    key: "tva-liquidation", titre: "TVA : liquidation du mois", theme: "TVA", chap: "la TVA",
    gen(R, l) {
      const V = R.int(30000, 95000, 50), A = R.int(Math.round(V * 0.35 / 50) * 50, Math.round(V * 0.6 / 50) * 50, 50), F = R.int(2000, 9000, 50);
      const W = l >= 2 ? R.int(4000, 18000, 10) : 0, I = l >= 2 ? R.int(3000, 15000, 50) : 0, Cr = l >= 2 ? R.int(500, 4000) : 0;
      const VPx = l >= 3 ? R.int(18000, 32000, 50) : 0, Eh = l >= 3 ? R.int(800, 3500) : 0, E = Eh * 6, NE = l >= 3 ? R.int(2000, 9000, 50) : 0;
      const lignes = [op("Ventes de matériel d'éclairage (TVA 20 %)", V)];
      if (W) lignes.push(op("Travaux de rénovation de l'éclairage dans des logements de plus de 2 ans (TVA 10 %)", W));
      if (E) { lignes.push(op("Encaissements reçus sur des prestations d'installation, montant TTC (TVA 20 %)", E)); lignes.push(op("Prestations d'installation facturées ce mois, pas encore encaissées", NE)); }
      lignes.push(op("Achats de marchandises (TVA 20 %)", A), op("Frais généraux : services payés ce mois (TVA 20 %)", F));
      if (I) lignes.push(op("Achat d'un ordinateur et d'un logiciel, immobilisations (TVA 20 %)", I));
      if (VPx) lignes.push(op("Achat d'une voiture de tourisme pour le gérant (TVA 20 %)", VPx));
      if (Cr) lignes.push(op("Crédit de TVA du mois précédent (à reporter)", Cr));
      const col = r2(V * 0.2), colW = r2(W * 0.1), colE = r2(E / 6), ded = r2((A + F) * 0.2), dedI = r2(I * 0.2);
      const net = r2(col + colW + colE - ded - dedI - Cr);
      const calcul = [["TVA collectée sur les ventes", `${eur(V)} × 20 %`, eur(col)]];
      if (W) calcul.push(["TVA collectée sur les travaux", `${eur(W)} × 10 %`, eur(colW)]);
      if (E) calcul.push(["TVA collectée sur les encaissements", `${eur(E)} ÷ 6`, eur(colE)], ["Prestations non encaissées", "pas encore exigibles", "0 €"]);
      calcul.push(["TVA déductible sur achats et frais", `(${eur(A)} + ${eur(F)}) × 20 %`, eur(ded)]);
      if (I) calcul.push(["TVA déductible sur immobilisations", `${eur(I)} × 20 %`, eur(dedI)]);
      if (VPx) calcul.push(["TVA sur la voiture de tourisme", "exclue du droit à déduction", "0 €"]);
      if (Cr) calcul.push(["Crédit du mois précédent", "imputé", "− " + eur(Cr)]);
      calcul.push([net >= 0 ? "TVA nette à payer" : "Crédit de TVA à reporter", "collectée − déductible" + (Cr ? " − crédit antérieur" : ""), eur(Math.abs(net))]);
      return {
        enonce: ["La SARL Lumen, soumise au régime réel normal, vend et installe du matériel d'éclairage. Elle n'a pas opté pour le paiement de la TVA d'après les débits. Opérations du mois de mars (montants hors taxe, sauf mention contraire) :"],
        annexes: [{ titre: "Opérations de mars", colonnes: ["Opération", "Montant"], lignes }],
        question: "Calculez la TVA nette à payer au titre de mars. S'il s'agit d'un crédit de TVA, saisis un montant négatif.",
        answer: net, tol: 1, signe: true,
        regle: [
          "TVA collectée : base hors taxe × taux. Livraisons de biens : TVA exigible à la livraison.",
          W ? "Travaux d'amélioration dans des logements achevés depuis plus de 2 ans : taux intermédiaire de 10 %." : null,
          E ? "Prestations de services : TVA exigible à l'encaissement, sauf option pour les débits. Dans un TTC à 20 %, la TVA vaut TTC × 20/120, soit TTC ÷ 6." : null,
          "TVA déductible : TVA des biens et services acquis pour les besoins d'opérations taxées, déductible dès qu'elle est exigible chez le fournisseur (à la livraison pour un bien, au paiement pour un service)." ,
          I ? "La TVA sur les immobilisations se déduit comme celle des achats courants, en une seule fois." : null,
          VPx ? "Voiture de tourisme : TVA exclue du droit à déduction (coefficient d'admission nul)." : null,
          Cr ? "Un crédit de TVA antérieur s'impute sur la TVA due du mois." : null,
        ].filter(Boolean),
        calcul,
        conclusion: net >= 0 ? `La SARL Lumen doit verser ${eur(net)} de TVA au titre de mars.` : `La SARL Lumen dispose d'un crédit de TVA de ${eur(-net)}, reportable sur les mois suivants (ou remboursable sous conditions).`,
        astuce: `× 20 % : divise par 10, puis double (${num(V)} → ${num(V / 10)} → ${num(V / 5)}). Tu peux aussi soustraire les bases à 20 % avant de multiplier : (${num(V)} − ${num(A)} − ${num(F)}) × 20 %.${E ? " TVA d'un TTC à 20 % : TTC ÷ 6." : ""}`,
      };
    },
  },
  {
    key: "tva-exigibilite", titre: "TVA : exigibilité et TTC", theme: "TVA", chap: "la TVA",
    gen(R, l) {
      const h1 = R.int(1500, 9000), E1 = h1 * 6, NF = R.int(4000, 20000, 50);
      const L = l >= 2 ? R.int(3000, 25000, 5) : 0;
      const h2 = l >= 3 ? R.int(600, 4000) : 0, E2 = h2 * 11;
      const lignes = [op("Travaux dans des locaux professionnels : encaissements reçus ce mois, TTC (TVA 20 %)", E1), op("Travaux facturés ce mois, pas encore encaissés (HT)", NF)];
      if (L) lignes.push(op("Ventes de matériaux sans pose, livrés ce mois, payables le mois prochain (HT, TVA 20 %)", L));
      if (E2) lignes.push(op("Travaux dans des logements de plus de 2 ans : encaissements reçus, TTC (TVA 10 %)", E2));
      const t1 = h1, tL = r2(L * 0.2), t2 = h2, tot = r2(t1 + tL + t2);
      const calcul = [["Travaux encaissés à 20 %", `${eur(E1)} ÷ 6`, eur(t1)], ["Travaux facturés non encaissés", "TVA pas encore exigible", "0 €"]];
      if (L) calcul.push(["Matériaux livrés", `${eur(L)} × 20 %`, eur(tL)]);
      if (E2) calcul.push(["Travaux encaissés à 10 %", `${eur(E2)} ÷ 11`, eur(t2)]);
      calcul.push(["TVA collectée exigible", "total", eur(tot)]);
      return {
        enonce: ["L'entreprise Sorel Rénovation réalise des travaux immobiliers et vend quelques matériaux. Elle n'a pas opté pour le paiement de la TVA d'après les débits. Opérations du mois d'avril :"],
        annexes: [{ titre: "Opérations d'avril", colonnes: ["Opération", "Montant"], lignes }],
        question: "Calculez la TVA collectée exigible au titre d'avril.",
        answer: tot, tol: 1,
        regle: [
          "Les travaux immobiliers sont des prestations de services : la TVA est exigible à l'encaissement du prix (sauf option pour les débits).",
          L ? "Livraisons de biens : la TVA est exigible à la livraison, même si le client paie plus tard." : null,
          "La TVA comprise dans un prix TTC vaut TTC × taux ÷ (1 + taux) : TTC ÷ 6 à 20 %" + (E2 ? ", TTC ÷ 11 à 10 %." : "."),
          E2 ? "Travaux d'amélioration dans des logements achevés depuis plus de 2 ans : taux de 10 %." : null,
        ].filter(Boolean),
        calcul,
        conclusion: `TVA collectée exigible en avril : ${eur(tot)}. Les travaux facturés mais non encaissés seront taxés le mois de leur encaissement.`,
        astuce: `20/120 = 1/6 et 10/110 = 1/11 : divise le TTC par 6 ou par 11 au lieu de passer par le HT (${num(E1)} ÷ 6 = ${num(t1)}).`,
      };
    },
  },
  {
    key: "tva-coef", titre: "TVA : coefficient de déduction", theme: "TVA", chap: "la TVA",
    gen(R, l) {
      const t = R.pick([0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85]), T = R.int(400000, 1200000, 20000), Tx = r2(T * t), Ex = r2(T - Tx);
      const P = R.int(6000, 40000, 50), a = l >= 2 ? R.pick([0.4, 0.6, 0.8]) : 1;
      const Vt = l >= 3 ? R.int(20000, 34000, 50) : 0, G = l >= 3 ? R.int(1200, 4000, 50) : 0;
      const tvaP = r2(P * 0.2), coefP = r2(a * t), dP = r2(tvaP * coefP), tvaG = r2(G * 0.2), coefG = r2(0.8 * t), dG = r2(tvaG * coefG);
      const lignes = [op("Chiffre d'affaires des formations taxables", Tx), op("Chiffre d'affaires des formations exonérées (formation professionnelle continue)", Ex), op("Achat de matériel vidéo, immobilisation (HT, TVA 20 %)", P)];
      if (Vt) lignes.push(op("Achat d'une voiture de tourisme (HT, TVA 20 %)", Vt), op("Carburant de cette voiture pour l'année (HT, TVA 20 %)", G));
      const enonce = ["La SA Médicis est un organisme de formation : une partie de ses formations est taxable, l'autre est exonérée de TVA."];
      if (a < 1) enonce.push(`Le matériel vidéo sert à ${pc(a)} pour les formations (activité dans le champ de la TVA) et à ${pc(1 - a)} pour une activité bénévole hors du champ de la TVA.`);
      else enonce.push("Le matériel vidéo sert à toutes les formations, taxables et exonérées.");
      if (Vt) enonce.push("La voiture et son carburant servent aux formations (taxables et exonérées).");
      const total = r2(dP + dG);
      const calcul = [["Coefficient de taxation", `${eur(Tx)} ÷ (${eur(Tx)} + ${eur(Ex)})`, co(t)]];
      if (a < 1) calcul.push(["Coefficient d'assujettissement du matériel", "part dans le champ de la TVA", co(a)]);
      calcul.push(["Coefficient de déduction du matériel", `${co(a)} × ${co(t)} × 1`, co(coefP)], ["TVA déductible sur le matériel", `${eur(P)} × 20 % × ${co(coefP)}`, eur(dP)]);
      if (Vt) calcul.push(["TVA sur la voiture de tourisme", "coefficient d'admission 0", "0 €"], ["TVA déductible sur le carburant", `${eur(G)} × 20 % × 0,8 × ${co(t)}`, eur(dG)]);
      if (Vt) calcul.push(["TVA déductible totale", "somme", eur(total)]);
      return {
        enonce,
        annexes: [{ titre: "Données de l'année", colonnes: ["", "Montant"], lignes }],
        question: Vt ? "Calculez la TVA déductible totale sur ces trois acquisitions." : "Calculez la TVA déductible sur le matériel vidéo.",
        answer: total, tol: 1,
        regle: [
          "Coefficient de déduction = coefficient d'assujettissement × coefficient de taxation × coefficient d'admission (CGI, ann. II, art. 206).",
          "Coefficient de taxation = chiffre d'affaires ouvrant droit à déduction ÷ chiffre d'affaires total (opérations taxables et exonérées).",
          a < 1 ? "Coefficient d'assujettissement = part d'utilisation du bien pour des opérations dans le champ de la TVA." : null,
          Vt ? "Coefficient d'admission : 0 pour une voiture de tourisme ; 0,8 pour le gazole ou l'essence d'une voiture de tourisme." : null,
        ].filter(Boolean),
        calcul,
        conclusion: Vt ? `La SA Médicis peut déduire ${eur(total)} de TVA : rien sur la voiture, ${eur(dP)} sur le matériel et ${eur(dG)} sur le carburant.` : `La SA Médicis peut déduire ${eur(dP)} de TVA sur le matériel vidéo (coefficient de déduction ${co(coefP)}).`,
        astuce: `Calcule d'abord la TVA (${eur(P)} × 20 % = ${eur(tvaP)}), puis applique le coefficient : × ${co(coefP)} revient à prendre ${num(coefP * 100)} % (${num(tvaP)} ÷ 100 × ${num(coefP * 100)}).`,
      };
    },
  },
  {
    key: "rf-passage", titre: "Résultat fiscal : du comptable au fiscal", theme: "Résultat fiscal", chap: "la détermination du résultat fiscal",
    gen(R, l) {
      const RC = R.int(60000, 240000), M = R.int(300, 2500), IS = R.int(8000, 40000);
      const T = l >= 2 ? R.int(600, 2400) : 0, CT = l >= 2 ? R.int(26000, 48000, 100) : 0, haut = l >= 2 && R.next() < 0.5;
      const co2 = haut ? R.pick(VP.co2Haut) : R.pick(VP.co2Bas), plaf = haut ? VP.plafondHaut : VP.plafondMoyen;
      const exc = CT ? r2((CT - plaf) * 0.2) : 0, D = l >= 3 ? R.int(10000, 60000, 20) : 0, Q = r2(D * 0.05);
      const RF = r2(RC + M + IS + T + exc - D + Q);
      const lignes = [op("Résultat comptable de l'exercice (bénéfice)", RC), op("Amendes et pénalités comptabilisées en charges", M), op("Impôt sur les sociétés comptabilisé en charges", IS)];
      if (T) lignes.push(op("Taxes annuelles sur les véhicules de tourisme comptabilisées", T), [`Voiture de tourisme acquise le 1er janvier pour ${eur(CT)} TTC, ${co2} g de CO2/km, amortie en linéaire sur 5 ans`, "amortissement : " + eur(CT * 0.2)]);
      if (D) lignes.push(op("Dividendes reçus d'une filiale détenue à 30 % depuis 6 ans (régime mère-fille)", D));
      const calcul = [["Résultat comptable", "", eur(RC)], ["Réintégration : amendes et pénalités", "non déductibles", "+ " + eur(M)], ["Réintégration : IS comptabilisé", "non déductible", "+ " + eur(IS)]];
      if (T) calcul.push(["Réintégration : taxes annuelles sur véhicules de tourisme", "non déductibles", "+ " + eur(T)], ["Réintégration : amortissement excédentaire", `(${eur(CT)} − ${eur(plaf)}) × 20 %`, "+ " + eur(exc)]);
      if (D) calcul.push(["Déduction : dividendes mère-fille", "exonérés", "− " + eur(D)], ["Réintégration : quote-part de frais et charges", `${eur(D)} × 5 %`, "+ " + eur(Q)]);
      calcul.push(["Résultat fiscal", "", eur(RF)]);
      return {
        enonce: ["La SAS Kervan, soumise à l'impôt sur les sociétés, clôture son exercice le 31 décembre. Informations sur l'exercice :"],
        annexes: [{ titre: "Données de l'exercice", colonnes: ["Élément", "Montant"], lignes }],
        question: "Déterminez le résultat fiscal de l'exercice.",
        answer: RF, tol: 1,
        regle: [
          "Résultat fiscal = résultat comptable + réintégrations (charges non déductibles) − déductions (produits non imposables).",
          "Les amendes et pénalités, et l'IS lui-même, ne sont pas déductibles (CGI, art. 39-2 et 213).",
          T ? "Les taxes annuelles sur les véhicules de tourisme ne sont pas déductibles." : null,
          T ? `L'amortissement d'une voiture de tourisme n'est déductible que sur une base plafonnée selon ses émissions de CO2 : ${eur(plaf)} pour cette voiture (${co2} g/km). Repères : ${eur(VP.plafondMoyen)} pour une voiture moyennement émettrice, ${eur(VP.plafondHaut)} pour une voiture très émettrice (seuils exacts à vérifier dans ton cours). L'excédent est réintégré.` : null,
          D ? "Régime mère-fille (participation d'au moins 5 % détenue 2 ans) : les dividendes sont déduits, puis une quote-part de frais et charges de 5 % est réintégrée." : null,
        ].filter(Boolean),
        calcul,
        conclusion: `Le résultat fiscal de la SAS Kervan s'élève à ${eur(RF)}.`,
        astuce: `Additionne d'abord toutes les réintégrations, puis retire les déductions : moins de lignes, moins d'erreurs.${D ? ` Régime mère-fille : l'effet net est une déduction de 95 % du dividende (${eur(D)} × 95 % = ${eur(D * 0.95)}).` : ""}`,
      };
    },
  },
  {
    key: "is-calcul", titre: "Impôt sur les sociétés", theme: "IS", chap: "l'impôt sur les sociétés",
    gen(R, l) {
      const B = R.int(52000, 260000, 4), pme = l < 3;
      const IS = pme ? r2(42500 * 0.15 + (B - 42500) * 0.25) : r2(B * 0.25);
      const ac = l === 2 ? R.int(Math.round(IS * 0.6), Math.round(IS * 1.15)) : 0;
      const ans = l === 2 ? r2(IS - ac) : l === 3 ? r2(IS / 4) : IS;
      const lignes = [op("Résultat fiscal (bénéfice) de l'exercice", B), ["Chiffre d'affaires hors taxe", "3 850 000 €"], ["Capital", pme ? "entièrement libéré, détenu à 100 % par trois associés personnes physiques" : "entièrement libéré, détenu à 60 % par un groupe coté"]];
      if (ac) lignes.push(op("Acomptes d'IS versés pendant l'exercice", ac));
      const calcul = pme ? [["IS au taux réduit", "42 500 € × 15 %", eur(6375)], ["IS au taux normal", `(${eur(B)} − 42 500 €) × 25 %`, eur(r2((B - 42500) * 0.25))], ["IS de l'exercice", "total", eur(IS)]]
        : [["Taux réduit", "conditions non remplies", "—"], ["IS de l'exercice", `${eur(B)} × 25 %`, eur(IS)]];
      if (ac) calcul.push(["Acomptes versés", "", "− " + eur(ac)], [ans >= 0 ? "Solde à payer" : "Excédent à restituer", "IS − acomptes", eur(Math.abs(ans))]);
      if (l === 3) calcul.push(["Chaque acompte de l'exercice suivant", `${eur(IS)} ÷ 4`, eur(ans)]);
      return {
        enonce: ["La SA Ternes clôture son exercice le 31 décembre. Informations :"],
        annexes: [{ titre: "Données de l'exercice", colonnes: ["Élément", "Montant"], lignes }],
        question: l === 1 ? "Calculez l'impôt sur les sociétés de l'exercice." : l === 2 ? "Calculez le solde d'IS à payer (montant négatif s'il s'agit d'un excédent à restituer)." : "Calculez l'IS de l'exercice, puis le montant de chacun des quatre acomptes de l'exercice suivant. Saisis le montant d'un acompte.",
        answer: ans, tol: 1, signe: l === 2,
        regle: [
          "Taux normal de l'IS : 25 % (CGI, art. 219).",
          "Taux réduit de 15 % sur les 42 500 premiers euros de bénéfice pour les PME : chiffre d'affaires HT inférieur à 10 M€, capital entièrement libéré et détenu à 75 % au moins par des personnes physiques (ou par des sociétés qui remplissent elles-mêmes ces conditions).",
          l >= 2 ? "L'IS est payé par quatre acomptes (15 mars, 15 juin, 15 septembre, 15 décembre pour un exercice civil) ; le solde est réglé au plus tard le 15 mai de l'année suivante." : null,
          l === 3 ? "Chaque acompte est égal au quart de l'IS calculé sur le résultat du dernier exercice clos." : null,
        ].filter(Boolean),
        calcul,
        conclusion: l === 1 ? `IS de l'exercice : ${eur(IS)}.` : l === 2 ? (ans >= 0 ? `Solde d'IS à verser au plus tard le 15 mai : ${eur(ans)}.` : `Les acomptes dépassent l'IS : excédent de ${eur(-ans)} restitué à la société.`) : `La société ne remplit pas la condition de détention à 75 % par des personnes physiques : tout le bénéfice est taxé à 25 %, soit ${eur(IS)}. Chaque acompte de l'exercice suivant : ${eur(ans)}.`,
        astuce: "Retiens 42 500 × 15 % = 6 375 €. × 25 % = ÷ 4 : divise par 2, puis encore par 2.",
      };
    },
  },
  {
    key: "ir-bareme", titre: "Impôt sur le revenu : quotient familial et barème", theme: "IR", chap: "l'impôt sur le revenu",
    gen(R, l) {
      const parts = l === 1 ? 1 : 2;
      const Rn = l === 1 ? R.int(34000, 72000) : l === 2 ? R.int(76000, 150000, 2) : R.int(190000, 330000, 2);
      const q = Rn / parts, { t, det } = irParPart(q), imp = Math.round(t * parts);
      const calcul = [["Quotient familial", `${eur(Rn)} ÷ ${parts}`, eur(q)]];
      for (const [lo, hi, rate, v] of det) calcul.push([`Tranche à ${pc(rate)}`, `(${num(hi)} − ${num(lo)}) × ${pc(rate)}`, eur(v)]);
      calcul.push(["Impôt pour une part", "somme des tranches", eur(t)]);
      if (parts > 1) calcul.push(["Impôt du foyer", `${eur(t)} × ${parts}`, eur(t * parts)]);
      calcul.push(["Impôt arrondi à l'euro", "", eur(imp)]);
      const [lastRate] = det.length ? [det[det.length - 1][2]] : [0];
      const K = r2(q * lastRate - t);
      return {
        enonce: [l === 1 ? `Mme Arnaud est célibataire, sans enfant à charge. Son revenu net imposable de l'année s'élève à ${eur(Rn)}.` : `M. et Mme Valette sont mariés, sans enfant à charge. Le revenu net imposable du foyer s'élève à ${eur(Rn)}.`, "Aucune décote ni réduction d'impôt ne s'applique."],
        annexes: [{ titre: IR_BAREME.titre + " · par part", colonnes: ["Fraction du revenu imposable (une part)", "Taux"], lignes: IR_BAREME.tranches.map(([hi, r], i) => [i === 0 ? `jusqu'à ${num(hi)} €` : hi === Infinity ? `au-delà de ${num(IR_BAREME.tranches[i - 1][0])} €` : `de ${num(IR_BAREME.tranches[i - 1][0] + 1)} € à ${num(hi)} €`, pc(r)]) }],
        question: "Calculez l'impôt sur le revenu dû (arrondi à l'euro).",
        answer: imp, tol: 2,
        regle: [
          "Quotient familial = revenu net imposable ÷ nombre de parts (1 part pour un célibataire, 2 pour un couple marié ou pacsé).",
          "Le barème progressif s'applique au quotient familial, tranche par tranche ; le résultat est multiplié par le nombre de parts.",
        ],
        calcul,
        conclusion: `${l === 1 ? "Mme Arnaud" : "Le foyer Valette"} doit ${eur(imp)} d'impôt sur le revenu.`,
        astuce: det.length ? `Formule rapide pour une part dans la tranche à ${pc(lastRate)} : impôt = QF × ${co(lastRate)} − ${num(K)}. Vérifie : ${num(q)} × ${co(lastRate)} − ${num(K)} = ${num(t)}.` : "Le quotient familial reste dans la tranche à 0 % : pas d'impôt.",
      };
    },
  },
  {
    key: "pv-pro", titre: "Plus-value professionnelle : court et long terme", theme: "Plus-values", chap: "les plus-values professionnelles",
    gen(R, l) {
      const n = R.pick([5, 10]), P = R.int(12000, 60000, 100);
      const k = l === 3 ? 1 : R.int(3, n - 1), am = r2((P / n) * k), vnc = r2(P - am);
      const S = l === 1 ? R.int(Math.ceil((vnc + 500) / 100) * 100, Math.floor((P - 200) / 100) * 100, 100) : R.int(P + 500, P + 9000, 100);
      const pv = r2(S - vnc), ct = l === 1 || l === 3 ? pv : am, lt = r2(pv - ct);
      const y0 = 2021, acq = l === 3 ? `1er juillet ${y0 + 3}` : `1er janvier ${y0}`, ces = l === 3 ? `30 juin ${y0 + 4}` : `31 décembre ${y0 + k - 1}`;
      const calcul = [["Amortissements pratiqués", `${eur(P)} ÷ ${n} × ${k} an${k > 1 ? "s" : ""}`, eur(am)], ["Valeur nette comptable", `${eur(P)} − ${eur(am)}`, eur(vnc)], ["Plus-value totale", `${eur(S)} − ${eur(vnc)}`, eur(pv)]];
      if (l === 2) calcul.push(["Plus-value à court terme", "dans la limite des amortissements", eur(ct)], ["Plus-value à long terme", `${eur(S)} − ${eur(P)}`, eur(lt)]);
      else calcul.push(["Plus-value à court terme", l === 3 ? "bien détenu moins de 2 ans : tout à court terme" : "prix < coût d'acquisition : tout à court terme", eur(ct)]);
      return {
        enonce: [`M. Roussel, artisan imposé à l'impôt sur le revenu (BIC, régime réel), cède une machine. Acquise le ${acq} pour ${eur(P)} HT, elle était amortie en linéaire sur ${n} ans. Elle est cédée le ${ces} pour ${eur(S)} HT.`],
        annexes: [],
        question: "Calculez le montant de la plus-value à court terme.",
        answer: ct, tol: 1,
        regle: [
          "Plus-value = prix de cession − valeur nette comptable.",
          "Bien amortissable détenu depuis au moins 2 ans : la plus-value est à court terme à hauteur des amortissements déduits, et à long terme pour le surplus (CGI, art. 39 duodecies).",
          "Bien détenu depuis moins de 2 ans : la plus-value est entièrement à court terme.",
        ],
        calcul,
        conclusion: l === 2 ? `Plus-value à court terme : ${eur(ct)} (imposée au barème avec le résultat) ; plus-value à long terme : ${eur(lt)} (taux réduit).` : `Toute la plus-value, ${eur(ct)}, est à court terme.`,
        astuce: "Quand le prix de cession dépasse le coût d'acquisition (bien détenu 2 ans ou plus), pas besoin de la VNC : court terme = amortissements, long terme = prix de cession − coût d'acquisition.",
      };
    },
  },
  {
    key: "deficit-report", titre: "Déficit reportable (IS)", theme: "Déficits", chap: "l'impôt sur les sociétés",
    gen(R, l) {
      let B, D, ans, calcul, question, conclusion;
      if (l === 1) { B = R.int(80000, 400000, 10); D = R.int(20000, B - 10000, 10); ans = B - D; question = "Calculez le résultat imposable de l'exercice après imputation du déficit."; calcul = [["Bénéfice de l'exercice", "", eur(B)], ["Déficit reporté imputable", "bénéfice inférieur à 1 M€ : imputation totale", "− " + eur(D)], ["Résultat imposable", "", eur(ans)]]; conclusion = `Résultat imposable : ${eur(ans)} ; il ne reste plus de déficit à reporter.`; }
      else if (l === 2) { B = R.int(60000, 300000, 10); D = R.int(B + 5000, B + 200000, 10); ans = D - B; question = "Calculez le déficit qui reste reportable sur les exercices suivants."; calcul = [["Bénéfice de l'exercice", "", eur(B)], ["Déficit imputé", "dans la limite du bénéfice", "− " + eur(B)], ["Résultat imposable", "", "0 €"], ["Déficit restant reportable", `${eur(D)} − ${eur(B)}`, eur(ans)]]; conclusion = `Aucun IS cette année ; ${eur(ans)} de déficit restent reportables, sans limite de durée.`; }
      else { B = R.int(1200000, 2400000, 1000); const cap = 1000000 + (B - 1000000) / 2; D = cap + R.int(50000, 400000, 1000); ans = B - cap; question = "Calculez le résultat imposable de l'exercice après imputation du déficit."; calcul = [["Plafond d'imputation", `1 000 000 € + 50 % × (${eur(B)} − 1 000 000 €)`, eur(cap)], ["Déficit imputé", `min(${eur(D)} ; ${eur(cap)})`, "− " + eur(cap)], ["Résultat imposable", `${eur(B)} − ${eur(cap)}`, eur(ans)], ["Déficit restant reportable", `${eur(D)} − ${eur(cap)}`, eur(D - cap)]]; conclusion = `Résultat imposable : ${eur(ans)} ; ${eur(D - cap)} de déficit restent reportables.`; }
      return {
        enonce: [`La SAS Orbe, soumise à l'IS, réalise un bénéfice fiscal de ${eur(B)} avant imputation de ses déficits antérieurs. Le déficit reportable en avant s'élève à ${eur(D)}. Elle n'a pas opté pour le report en arrière.`],
        annexes: [], question, answer: ans, tol: 1,
        regle: ["Report en avant (CGI, art. 209 I) : le déficit s'impute sur les bénéfices suivants, sans limite de durée, dans la limite de 1 000 000 € majoré de 50 % de la fraction du bénéfice qui dépasse 1 000 000 €.", "La part non imputée reste reportable sur les exercices suivants."],
        calcul, conclusion,
        astuce: "Le plafond ne joue que si le bénéfice dépasse 1 M€. Au-delà : 1 M€ + la moitié de ce qui dépasse.",
      };
    },
  },
];
export const MODELE = Object.fromEntries(MODELES.map((m) => [m.key, m]));

/* ---------- Ce qui est débloqué : les calculs déclarés par les chapitres de droit fiscal présents ---------- */
export function unlockedKeys() {
  const out = new Set();
  const fs = (C.index && C.index.matieres.find((x) => x.id === "fs")) || { chapitres: [] };
  for (const ch of fs.chapitres) {
    for (const k of ch.calculs || []) out.add(k);
    const data = contentOf(ch.id);
    for (const k of (data && data.calculs) || []) out.add(k);
  }
  // Jamais un calcul sur une notion que le cours n'a pas encore abordée (réglage « Le cours en est à »).
  const units = K.unitsOf("fs");
  const seen = (k) => { const u = units.find((x) => x.id === KEY_UNIT[k]); return !u || !K.notSeen(u); };
  return MODELES.filter((m) => out.has(m.key) && seen(m.key)).map((m) => m.key);
}
/** Le sous-chapitre où chaque type de calcul est vu en cours. */
const KEY_UNIT = { "tva-liquidation": "fs-02e", "tva-exigibilite": "fs-02c", "tva-coef": "fs-02d", "rf-passage": "fs-03d", "pv-pro": "fs-03f", "is-calcul": "fs-04b", "deficit-report": "fs-04d", "ir-bareme": "fs-05a" };
/** Fois où le type de calcul est tombé dans les annales de droit fiscal (index des annales). */
export function annalesCount(key) {
  const a = C.annales && C.annales.fs;
  if (!a || !Array.isArray(a.questions)) return 0;
  return a.questions.filter((q) => Array.isArray(q.calculs) && q.calculs.includes(key)).length;
}

/* ---------- Données ---------- */
const doc = () => Store.get("calc");
export const records = () => doc().d || {};
export const levelOf = (key) => { const x = (doc().lv || {})[key]; return (x && x.l) || 1; };
function pickKey(seedStr, avoid) {
  const keys = unlockedKeys();
  if (!keys.length) return null;
  const pool = keys.length > 1 && avoid ? keys.filter((k) => k !== avoid) : keys;
  const w = pool.map((k) => 1 + annalesCount(k));
  let x = rng(hashStr(seedStr + ":k")).next() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x < 0) return pool[i]; }
  return pool[pool.length - 1];
}
/** Le calcul du jour (n = 0) ou un calcul d'entraînement (n ≥ 1). Un essai enregistré se reconstruit à l'identique. */
export function problem(d = todayISO(), n = 0) {
  const id = n ? `${d}#${n}` : d, rec = records()[id];
  let key, lvl, seed;
  if (rec && MODELE[rec.k]) { key = rec.k; lvl = rec.l; seed = rec.s; }
  else {
    const prev = records()[addDaysISO(d, -1)];
    key = pickKey(id, prev && prev.k);
    if (!key) return null;
    lvl = levelOf(key); seed = hashStr("verdict:" + id + ":" + key);
  }
  const m = MODELE[key], p = m.gen(rng(seed), lvl);
  return { id, date: d, n, key, lvl, seed, titre: m.titre, theme: m.theme, rec: rec || null, ...p };
}
export const isRight = (p, v) => v != null && Math.abs(v - p.answer) <= (p.tol || 1) + 1e-9;
export function submit(p, value, secs) {
  const ok = isRight(p, value);
  const cur = (doc().lv || {})[p.key] || { l: 1, ok: 0 };
  let l = cur.l || 1, streak = cur.ok || 0;
  if (ok) { streak++; if (streak >= 2 && l < 3) { l++; streak = 0; } } else { streak = 0; if (l > 1) l--; }
  Store.patch("calc", { d: { [p.id]: { k: p.key, l: p.lvl, s: p.seed, r: value, ok: ok ? 1 : 0, t: Math.max(1, Math.round(secs || 0)), p: p.n ? 1 : 0, at: Date.now() } }, lv: { [p.key]: { l, ok: streak } } });
  if (!ok) K.autoError("k-" + p.id, { m: "fs", tag: "calcul", txt: `${p.titre} : ${p.question}`, bon: p.conclusion || "", src: "Calcul du jour" });
  return ok;
}
export function nextPracticeIndex(d = todayISO()) { let n = 1; while (records()[`${d}#${n}`]) n++; return n; }

/** Historique : série de jours avec le calcul du jour fait, nombre de calculs justes, derniers jours. */
export function stats(today = todayISO()) {
  const r = records(), days = Object.keys(r).filter((k) => !k.includes("#")).sort();
  const daily = days.map((d) => ({ d, ...r[d] }));
  const okDaily = daily.filter((x) => x.ok).length;
  let cur = 0, d = r[today] ? today : addDaysISO(today, -1);
  while (r[d]) { cur++; d = addDaysISO(d, -1); }
  let best = 0, run = 0, prev = null;
  for (const x of days) { run = prev && addDaysISO(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; }
  const all = Object.values(r), okAll = all.filter((x) => x && x.ok).length;
  const fast3 = all.some((x) => x && x.ok && x.l === 3 && x.t && x.t <= 180);
  return { cur, best: Math.max(best, cur), daily: daily.length, okDaily, all: all.length, okAll, last: daily.slice(-14), fast3 };
}
