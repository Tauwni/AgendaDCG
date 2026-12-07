// Verdict · ce que dit le rapport du jury DCG, session 2026 (programmes en vigueur pour la session 2027).
// Une seule source pour l'appli (Réviser, fiche et sujet d'un chapitre, séances d'annale) et pour la fiche méthode imprimable.

export const SOURCE = "Rapport du jury DCG, session 2026";

/** Pour toutes les épreuves. */
export const COMMUN = [
  "Lis tout le sujet avant d'écrire (annexes comprises) et repère à quel dossier chaque annexe se rapporte.",
  "Le verbe de la question dit la compétence attendue : qualifier, justifier, calculer, analyser, conseiller.",
  "Structure chaque réponse et termine par une conclusion d'une phrase qui répond explicitement à la question.",
  "Soin, orthographe, stylo noir : les copies sont numérisées et la qualité de l'écrit est évaluée.",
  "Tout le programme officiel peut tomber : aucune impasse.",
  "Entraîne-toi sur les annales et le sujet zéro, en temps limité.",
];

/** Par matière : chiffres de la session 2026, attentes du jury, ce qui est tombé. */
export const UE = {
  so: {
    ue: "UE2", moyenne: "8,8", reussite: "41,5 %",
    attentes: [
      "Pour chaque question : le problème de droit, puis la règle exposée en entier (majeure), puis son application aux faits (mineure), puis une conclusion.",
      "Ce sont la pertinence, la clarté et la cohérence du raisonnement qui rapportent des points, pas la récitation du cours.",
      "Annexes (arrêt, statuts, doctrine, textes) : s'en servir pour raisonner, jamais les recopier ni les paraphraser.",
      "Analyse d'arrêt : reformuler le raisonnement de la Cour de cassation avec tes mots, puis en donner la portée.",
      "C'est le programme officiel qui fait foi, pas le découpage d'un manuel.",
    ],
    tombe2026: "SA à directoire (composition, président du conseil de surveillance, membre du conseil salarié), abus de biens sociaux ou abus de confiance, SNC et révocation du gérant (doctrine à corriger, arrêt de cassation), redressement judiciaire à partir d'un jugement.",
  },
  fs: {
    ue: "UE4", moyenne: "8,5", reussite: "37,0 %",
    attentes: [
      "Calculatrice interdite, maintenu en 2027 : chaque calcul se pose à la main.",
      "Chaque résultat se justifie en droit : la règle, puis l'application chiffrée.",
      "Les calculs font environ la moitié des points ; l'autre moitié : analyse et rédaction, notamment la note structurée qui analyse le contexte et conseille le client.",
      "Tout le programme peut tomber, avec les règles en vigueur au 1er janvier 2027 (veille du CRCF).",
      "Pas de traitement « mécanique » : multiplier les cas progressifs et variés.",
    ],
    tombe2026: "TVA (option pour le paiement d'après les débits, liquidation mensuelle), accompagnement d'un contrôle fiscal, résultat fiscal BIC, changement d'associés d'une SARL (société et associés), revenus d'une infirmière libérale à l'IR.",
  },
  fi: {
    ue: "UE6", moyenne: "7,8", reussite: "35,1 %",
    attentes: [
      "Les notes éliminatoires ont fortement augmenté en 2026 : les annales sont indispensables.",
      "Les techniques financières pèsent autant que l'analyse : chaque calcul doit servir un diagnostic ou une décision.",
      "Comprendre les mécanismes pour pouvoir les refaire, et toujours relier la théorie à l'entreprise du sujet.",
      "Le jour J : 10 minutes de lecture sans écrire, puis l'ordre des dossiers ; une copie par dossier ; un temps proportionnel aux points ; 10 minutes de relecture.",
      "Réponses sobres, sans bavardage, avec une conclusion d'une phrase.",
    ],
    tombe2026: "Diagnostic avec tableau emplois-ressources et flux net de trésorerie lié à l'activité, puis analyse rédigée ; BFRE moyen ; projet d'investissement ; placement des excédents de trésorerie.",
  },
  cp: {
    ue: "UE10", moyenne: "8,6", reussite: "39,6 %",
    attentes: [
      "Près d'un tiers des copies ont une note éliminatoire : l'épreuve demande une préparation rigoureuse.",
      "Les questions d'analyse pèsent autant, voire plus, que la technique : justifier une écriture, commenter ou analyser des données comptables.",
      "Définitions, principes comptables, normalisation : la base que le jury trouve insuffisante chez beaucoup.",
      "Aucune impasse : en 2026, un dossier entier portait sur la comptabilité d'une association.",
      "Relis : numéros de comptes, montants oubliés, cohérence de l'analyse.",
    ],
    tombe2026: "Entrepôt et chariot en crédit-bail, subvention reçue et augmentation de capital (entrée d'un fournisseur), stocks (inventaire physique, changement de méthode), comptabilité d'une association. Le moins réussi : l'emprunt obligataire avec bons de souscription.",
  },
};

/** Ce que le rapport 2026 dit d'un chapitre (ou d'un sous-chapitre, ou de son chapitre parent). */
const CH = {
  "so-07": "Tombé en 2026 : composition du directoire, pouvoirs du président du conseil de surveillance, membre du conseil de surveillance salarié.",
  "so-10": "Tombé en 2026 : la SNC, en particulier la révocation du gérant (note de doctrine à corriger et arrêt de la Cour de cassation).",
  "so-21": "Tombé en 2026 : les conséquences d'un redressement judiciaire, à partir d'un jugement du tribunal de commerce.",
  "so-22": "Tombé en 2026 : distinguer l'abus de biens sociaux de l'abus de confiance.",
  "fs-02c": "Tombé en 2026 : l'option pour le paiement de la TVA d'après les débits.",
  "fs-02e": "Tombé en 2026 : la liquidation mensuelle de la TVA.",
  "fs-03": "Tombé en 2026 : déterminer le résultat fiscal d'une SARL (BIC).",
  "fs-04": "Tombé en 2026 : les conséquences fiscales d'un changement d'associés, pour la société.",
  "fs-05b": "Tombé en 2026 : les revenus imposables d'une infirmière libérale (BNC).",
  "fs-05d": "Tombé en 2026 : les conséquences d'une cession de parts pour les associés personnes physiques.",
  "fs-08": "Tombé en 2026 : accompagner le gérant pendant un contrôle fiscal.",
  "fi-04": "Tombé en 2026 : le BFRE moyen, en hausse depuis plusieurs années.",
  "fi-05": "Tombé en 2026 : le tableau emplois-ressources et le flux net de trésorerie lié à l'activité, suivis d'une analyse rédigée.",
  "cp-02": "Tombé en 2026 : une augmentation de capital avec l'entrée au capital d'un fournisseur historique.",
  "cp-10": "Tombé en 2026 : un chariot élévateur financé par crédit-bail.",
  "cp-11": "Le dossier le moins réussi en 2026 : l'emprunt obligataire avec bons de souscription.",
};
export function chapterNote(id, parent = null) {
  return CH[id] || (parent && CH[parent]) || (id && CH[id.replace(/[a-z]$/, "")]) || null;
}

/** La méthode du jour J, à rappeler sur chaque séance d'annale ou d'épreuve blanche. */
export const METHODE_EPREUVE = "Méthode du jury : 10 min de lecture sans écrire, une copie par dossier, un temps proportionnel aux points, une conclusion d'une phrase par question, 10 min de relecture.";

/** Les points à garder sous les yeux en faisant un sujet de la matière. */
export function sujetConsignes(m) {
  const u = UE[m];
  const base = ["Repère le verbe de chaque question et réponds exactement à ce qui est demandé.", "Conclusion d'une phrase à chaque question."];
  if (m === "so") return [...base, "Problème de droit, règle (majeure), application aux faits (mineure).", "Sers-toi des annexes sans les recopier."];
  if (m === "fs") return [...base, "Sans calculatrice : pose les calculs.", "Justifie chaque chiffre par la règle fiscale."];
  if (m === "fi") return [...base, "Chaque calcul sert un diagnostic : interprète-le.", "Réponses sobres, une copie par dossier."];
  if (m === "cp") return [...base, "Justifie chaque écriture (principe, règle).", "Relis les numéros de comptes et les montants."];
  return u ? base : [];
}
