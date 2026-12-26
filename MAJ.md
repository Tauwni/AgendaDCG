# Verdict · mode d'emploi des mises à jour de contenu (v13)

> **Depuis le 26 décembre 2026, tout se publie directement dans le dépôt GitHub `Tauwni/AgendaDCG` (dossier `public/contenu/`) : le site se met à jour tout seul. Ne passe plus par l'artefact.** Les chemins `contenu/…` ci-dessous sont dans `public/`.

Verdict est l'appli de révision du DCG 2027, ouverte à toute la classe. Le **contenu** (fiches, feuilles de route, cartes, annales, corrigés) est **commun** ; la **progression** (cases cochées, planning, carnet d'erreurs, devoirs, séries) est **personnelle** et rangée dans le compte de chacun.

Ce fichier dit à une conversation de Projet comment ajouter du contenu **sans jamais toucher au code**.

| Code | UE | Matière | Rangement dans Réviser | Examen (9h30-12h30) |
| --- | --- | --- | --- | --- |
| `so` | UE 2 | Droit des sociétés | par forme juridique (tronc commun, SNC, SARL, SAS, SA…) | mardi 25 mai 2027 |
| `fs` | UE 4 | Droit fiscal | par impôt (TVA, BIC, IS, IR…) | mardi 1er juin 2027 |
| `fi` | UE 6 | Finance d'entreprise | par thème | vendredi 28 mai 2027 |
| `cp` | UE 10 | Comptabilité approfondie | par thème | lundi 24 mai 2027 |

## 1. Les fichiers

- **Code (ne jamais modifier lors d'une mise à jour de contenu)** : `index.html`, `css/`, `js/`.
- **Contenu (ce que les Projets modifient)**, tout dans `contenu/` :
  - `contenu/programme.json` : la liste des matières, de leurs thèmes et de leurs chapitres (partie 2). C'est elle qui alimente le planning.
  - `contenu/<matière>/<id du chapitre>.json` : un chapitre (partie 3).
  - `contenu/<matière>/<id du thème>.json` : un thème, avec ses annales et son Éval (parties 4 et 5).
  - `contenu/programme-officiel.json` : les lignes du programme officiel 2027 (Carte du programme, partie 6).
  - `contenu/calendrier.json` : examens, phases, contrôles communs à la classe, semaines sans cours, jours libres, rappels (partie 8).
  - `contenu/profils.json` : les profils de Tony et d'Ethan et les modèles d'horaires (partie 9). À ne modifier que sur demande de Tony.
  - `contenu/pdf/<matière>/…pdf` : tous les PDF (fiches, sujets, corrigés, annexes). Le chemin est écrit tel quel dans les fichiers JSON.
- `data/` et `docs/` : **archive de l'ancienne version (v12), plus utilisée par l'appli**. N'y touche pas et ne t'en sers pas comme modèle.
- `MAJ.md` : ce fichier.

La progression de chacun est dans son compte (`data/users/<id>/p_<profil>_…` de la base de l'artefact). Une mise à jour de contenu n'y touche jamais. Les signalements d'erreurs de la classe sont dans la collection partagée `signalements`.

**Identifiants** : en minuscules, sans espace ni accent, préfixés par la matière. Thème : `so-sa`, `fs-tva`, `fi-diagnostic`. Chapitre : `<thème>-<numéro sur 2 chiffres>`, par exemple `so-sa-01`, `fi-diagnostic-03`. Étape d'une feuille de route : `e1`, `e2`… Un identifiant publié **ne change plus jamais** (la progression de chacun y est accrochée). Pour retirer quelque chose, retire-le du fichier ; ne réutilise pas son identifiant.

## 2. La liste des thèmes et des chapitres (`contenu/programme.json`)

```json
{
  "maj": "2027-01-05",
  "matieres": [
    { "id": "so", "ue": "UE 2", "nom": "Droit des sociétés", "court": "Sociétés", "rangement": "forme juridique",
      "themes": [
        { "id": "so-sa", "nom": "SA", "ordre": 5, "contenu": true,
          "chapitres": [
            { "id": "so-sa-01", "num": "1", "titre": "Constitution de la SA", "ordre": 1, "ordreCours": 12, "vu": true, "contenu": true },
            { "id": "so-sa-02", "num": "2", "titre": "Direction de la SA", "ordre": 2, "ordreCours": 13, "vu": false, "contenu": true }
          ] }
      ],
      "sujetsComplets": [
        { "annee": 2026, "sujet": "contenu/pdf/so/annales-2026-sujet.pdf", "corrige": "contenu/pdf/so/annales-2026-corrige.pdf" }
      ] }
  ]
}
```

- `themes` : en droit des sociétés un thème = une forme juridique (déjà créés : `so-tc` Tronc commun, `so-snc`, `so-sarl`, `so-sas`, `so-sa`) ; en droit fiscal un thème = un impôt (déjà créés : `fs-tva`, `fs-bic`, `fs-is`, `fs-ir`) ; en finance et en compta approfondie, les thèmes du cours. Garde les thèmes existants, ajoute les autres. `ordre` : ordre d'affichage.
- `contenu: true` sur un thème : son fichier `contenu/<matière>/<id>.json` existe (annales, Éval). Sur un chapitre : son fichier existe.
- `ordre` : ordre du chapitre dans son thème. `ordreCours` (facultatif) : ordre dans lequel le prof a fait les chapitres depuis septembre ; le planning suit cet ordre (sinon l'ordre des thèmes puis des chapitres).
- `vu: true` : chapitre **déjà vu en cours** par la classe. C'est essentiel : en phase 1 (« Tout revoir », jusqu'au 31 janvier), le planning ne reprend que les chapitres vus. Les chapitres pas encore vus entrent au planning en phase 2 (sauf en compta approfondie, qui suit le rythme du cours). Chacun peut aussi cocher « Le prof a avancé » dans l'appli.
- Un chapitre sans fichier (pas encore de feuille de route) entre quand même au planning : deux séances de 30 min « relire le cours » puis « exemples et exercices », dans l'ordre du cours. Dès que sa feuille de route arrive, elle les remplace.
- `sujetsComplets` : les annales complètes de la matière (sujet et corrigé, un PDF chacun) pour la phase 3 (un sujet de 3 h le samedi et un le dimanche, du plus récent au plus ancien).
- Les contrôles cumulatifs déjà programmés (DST du 14 et du 15 janvier) se rattachent tout seuls aux chapitres `vu: true` de leur matière.

## 3. Un chapitre (`contenu/<matière>/<id>.json`)

```json
{
  "id": "so-sa-01", "matiere": "so", "titre": "Constitution de la SA", "maj": "2027-01-05",
  "lignes": ["so-5.1", "so-5.2"],
  "pdf": { "fiche": "contenu/pdf/so/so-sa-01-fiche.pdf" },
  "notions": [
    { "terme": "Capital minimum", "texte": "37 000 €, libéré de moitié à la constitution", "gras": true,
      "tombe": ["Tombé 2023 · D1 · Q2"], "nouveau2027": false, "horsProgramme2027": false }
  ],
  "feuille_de_route": {
    "seances": [
      { "num": 1, "titre": "Découverte",
        "etapes": [
          { "id": "e1", "type": "cours", "titre": "Lire le cours, partie I", "source": "Cours p. 1-8", "duree": 20 },
          { "id": "e2", "type": "fiche", "titre": "Relire la fiche", "source": "Fiche", "duree": 15 },
          { "id": "e3", "type": "exercice", "titre": "Exercice 1 : le capital", "source": "TD 3", "duree": 25,
            "pdf": "contenu/pdf/so/so-sa-01-ex1.pdf", "corrige": "contenu/pdf/so/so-sa-01-ex1-corrige.pdf",
            "enonce": "Texte de l'énoncé, si aucun PDF.", "lignes": ["so-5.2"] }
        ] },
      { "num": 2, "titre": "Entraînement", "etapes": [
          { "id": "e4", "type": "annale", "titre": "DCG 2023 · dossier 1", "source": "DCG 2023 D1", "duree": 40, "pdf": "…", "corrige": "…" }
        ] }
    ]
  },
  "cartes": [
    { "id": "so-sa-01-c01", "recto": "Capital minimum d'une SA ?", "verso": "37 000 €.", "source": "Cours p. 3", "tombe": ["Tombé 2023 · D1 · Q2"] }
  ],
  "deja_tombe": [
    { "regle": "Capital minimum", "annee": 2023, "dossier": 1, "question": "2",
      "enonce": "La question telle qu'elle est tombée (résumée).",
      "reponse": "La réponse type, rédigée comme sur une copie." }
  ],
  "deja_tombe_statut": "Phrase affichée tant que deja_tombe est vide.",
  "cas_entree": { "question": "Une question à tenter avant le cours.", "indice": "Facultatif.", "reponse": "Facultatif." },
  "calculs": ["tva-liquidation"]
}
```

- **Feuille de route** : une check-list découpée en séances. Chaque étape a un `type` (`cours` lecture du cours, `fiche`, `cartes`, `exercice`, `annale`, `eval`, `cas`, `quiz`, `synthese`), une `source`, une `duree` en minutes (5 à 60 conseillé, jamais plus de 90), et facultativement `pdf` (affiché dès que la séance est lancée : sujet, documents, annexes), `corrige` (PDF masqué jusqu'au clic) et `enonce` (texte affiché quand il n'y a pas de PDF). `lignes` : les lignes du programme officiel travaillées par l'exercice. Les étapes sont faites dans l'ordre, séance par séance ; c'est le planning qui les place dans les créneaux.
- **Fiche** : le PDF (`pdf.fiche`). `notions` : les termes en gras de la fiche, avec leurs badges : `tombe` (« Tombé AAAA · DX · QX »), `nouveau2027`, `horsProgramme2027`. Chaque notion en gras peut devenir une carte en un clic.
- **Cartes** : 15 à 30 par chapitre, une seule information par carte, réponse d'une ou deux lignes, `source` obligatoire.
- **Dossier annales (« Déjà tombé »)** : chaque question tombée avec sa **réponse type**. L'appli ajoute un lien vers le corrigé complet du thème.
- **Cas d'entrée** : affiché seulement tant que le chapitre n'a pas été vu en cours.
- `lignes` : les lignes du programme officiel couvertes par le chapitre (partie 6).
- `calculs` (droit fiscal seulement) : les types de calcul fiscal du jour qui correspondent au chapitre : `tva-liquidation`, `tva-exigibilite`, `tva-coef`, `rf-passage`, `is-calcul`, `deficit-report`, `ir-bareme`, `pv-pro`. Tant qu'aucun chapitre de fiscal n'en déclare, tous les calculs sont proposés.
- N'oublie pas `"contenu": true` sur le chapitre dans `programme.json`.

**Qualité attendue** (rapport du jury DCG) : en droit des sociétés et en fiscal, le problème de droit, la règle avec l'article, l'application aux faits, une conclusion ; en fiscal la règle toujours avant le calcul, calculs détaillés faisables à la main ; en finance, ordonner les calculs puis interpréter ; en compta approfondie, chaque écriture justifiée, ni compte ni montant manquant, données commentées. Rien d'extérieur au cours du prof ; ce qui paraît dépassé est signalé, pas corrigé en silence.

## 4. Un thème (`contenu/<matière>/<id du thème>.json`)

```json
{
  "id": "so-sa", "matiere": "so", "maj": "2027-01-05",
  "annales": {
    "sujet": "contenu/pdf/so/so-sa-annales-sujets.pdf",
    "corrige": "contenu/pdf/so/so-sa-annales-corrige.pdf",
    "exercices": [
      { "id": "x2024d2", "source": "DCG 2024 · dossier 2", "chapitres": ["so-sa-01", "so-sa-02"], "points": 6, "temps": 54,
        "pdf": "contenu/pdf/so/dcg2024-d2.pdf", "corrige": "contenu/pdf/so/dcg2024-d2-corrige.pdf", "lignes": ["so-5.2"] }
    ]
  },
  "eval": { "exercices": [], "sujets": [] }
}
```

- Onglet **Annales** : le PDF des sujets du thème, le PDF du corrigé du thème, et la liste des exercices (source, chapitres, points, temps). L'état de chaque exercice (à faire, fait, à refaire) est personnel.
- `temps` en minutes ; s'il manque, l'appli compte **9 minutes par point**.
- Les exercices d'annales servent aux séances « Annales » du samedi et aux épreuves chronométrées du dimanche (phases 1 et 2), une fois la feuille de route de leurs chapitres terminée.
- N'oublie pas `"contenu": true` sur le thème dans `programme.json`.

## 5. L'Éval d'un thème (champ `eval` du fichier du thème)

```json
"eval": {
  "exercices": [
    { "id": "ev1", "titre": "Exercice au style du prof : la cession d'actions", "chapitres": ["so-sa-02"], "temps": 45,
      "pdf": "contenu/pdf/so/so-sa-ev1.pdf", "corrige": "contenu/pdf/so/so-sa-ev1-corrige.pdf", "enonce": "…" }
  ],
  "sujets": [
    { "id": "so-sa-cas-synthese", "titre": "Cas de synthèse de la SA (devoir à rendre le 7 janvier 2027)", "controle": "so-devoir-sa",
      "pdf": "contenu/pdf/so/so-sa-cas-synthese.pdf", "corrige": null }
  ]
}
```

- `exercices` : les exercices au style du prof. Quand quelqu'un ajoute un contrôle sur des chapitres, l'appli place 2 séances au style du prof la semaine d'avant, avec ces exercices.
- `sujets` : les sujets d'évaluation ajoutés par Tony. `controle` relie un sujet à un contrôle ou un devoir du calendrier : ses séances ouvrent ce PDF. Les cas de synthèse de la SA vont dans `contenu/so/so-sa.json` (déjà prévu, PDF à ajouter).

## 6. Le programme officiel 2027 (`contenu/programme-officiel.json`)

```json
{ "maj": "2027-01-05", "session": 2027,
  "lignes": [ { "id": "so-5.2", "m": "so", "code": "5.2", "texte": "La société anonyme : constitution", "dansMonCours": true } ] }
```

Chaque ligne a 4 niveaux dans la Carte du programme (Vu, Fiché, Réussi, Maîtrisé = réussi à nouveau au moins 21 jours plus tard), calculés à partir des chapitres et exercices qui la citent dans `lignes`. `dansMonCours: false` affiche le badge « Pas dans mon cours » (la ligne ne compte pas pour le platine). Le platine « Verdict : prêt » demande 100 % des lignes au niveau Maîtrisé.

## 7. Une modification ponctuelle

Exemples : une fiche corrigée, une carte fausse, une réponse type à reprendre.
1. Lis le fichier concerné tel qu'il est publié.
2. Change uniquement ce qui doit l'être, **sans changer les identifiants**. Mets à jour `maj`.
3. Pour un PDF corrigé : dépose le nouveau PDF sous un **nouveau nom** (`…-fiche-v2.pdf`) et mets à jour le chemin dans le JSON.
4. Si l'erreur avait été signalée dans l'appli, Tony la passe à « corrigé » dans Progrès › Signalements.

## 8. Le calendrier (`contenu/calendrier.json`)

- `controles` : contrôles, DS, DST et devoirs **communs à la classe** :
  `{ "id": "fi-ds-diagnostic", "type": "ds", "m": "fi", "date": "2027-01-21", "titre": "DS de finance · thème 1", "chapitres": ["fi-diagnostic-01"], "cumulatif": false }`.
  `type` : `devoir` (avec `seances` et `duree` : séances réparties avant la date), `controle`, `ds`, `dst`. `cumulatif: true` (ou 4 chapitres ou plus) : l'appli réorganise toutes les séances jusqu'à la date (environ 70 % pour la matière, DST blanc le week-end d'avant). `date: null` : affiché « date à saisir ». L'`id` ne change jamais. Chacun peut aussi ajouter ses contrôles dans l'appli (« Ajouter un contrôle »).
- `sansCours` : périodes sans cours (le jeudi et le vendredi soir deviennent des séances). `joursLibres` : jours sans séance pour tous. `rappels` : messages affichés sur Aujourd'hui entre `du` et `au`. `examens`, `phases`, `sujetsZero` : à ne changer que si les dates officielles changent.

### Ce qui appartient à la classe, et ce qui est personnel (depuis la 13.2)
Sur le site, chacun a un compte (pseudo + mot de passe) et suit un **modèle d'horaires** (Tony, Ethan ou le sien). Les contrôles et devoirs ajoutés dans l'appli, les chapitres cochés « vus », les semaines sans cours et les infos (prof absent, cours annulé) sont **partagés avec toute la classe** par le serveur du site. Les cases cochées, cartes, carnet et devoirs barrés restent personnels. Un contrôle modifié dans l'appli l'emporte sur celui du même `id` dans `calendrier.json`. L'artefact Claude et le site ont chacun leurs propres données : le site est l'endroit où la classe se synchronise.

## 9. Les profils et les horaires (`contenu/profils.json`)

Les profils de Tony et d'Ethan et leurs modèles d'horaires (`modeles`). Un modèle donne, pour chaque type de journée (`semaine`, `cours`, `samedi`, `dimanche`, `conge`), la liste des créneaux : `{ "t": "seance" | "chaud" | "devoirs" | "annales" | "rattrapage" | "epreuve" | "mix" | "cartes" | "alternance" | "bloc" | "repas" | "sport" | "libre", "debut": "18:00", "fin": "19:00", "titre": "…" }`. Les périodes d'un profil (`periodes`) s'enchaînent par date d'effet. N'y touche que sur demande de Tony ; chacun règle ses propres horaires dans l'appli (Réglages › Horaires).

## 10. Si la conversation de Projet ne peut pas modifier l'appli : le bloc de données

Elle donne à Tony **un seul bloc** à copier, exactement dans ce format :

````
VERDICT · BLOC DE DONNÉES
```json
{
  "bloc": "verdict-v13",
  "date": "2027-01-05",
  "resume": "Ajout du chapitre so-sa-01 (feuille de route, 22 cartes, 4 questions déjà tombées).",
  "operations": [
    { "action": "ajouter-chapitre", "matiere": "so", "theme": "so-sa",
      "chapitre": { "id": "so-sa-01", "num": "1", "titre": "Constitution de la SA", "ordre": 1, "vu": true, "contenu": true } },
    { "action": "ecrire", "fichier": "contenu/so/so-sa-01.json", "contenu": { "…": "le fichier entier, format de la partie 3" } },
    { "action": "fusionner", "fichier": "contenu/so/so-sa.json", "contenu": { "annales": { "exercices": [ "…" ] } } },
    { "action": "pdf", "fichier": "contenu/pdf/so/so-sa-01-fiche.pdf", "nom_du_fichier_joint": "so-sa-01-fiche.pdf" }
  ]
}
```
````

Actions possibles :
- `ajouter-theme` (`matiere`, `theme` : l'objet thème de la partie 2) et `ajouter-chapitre` (`matiere`, `theme`, `chapitre`) : ajoutent ou remplacent l'entrée dans `contenu/programme.json` (même `id` = remplacement).
- `ecrire` : écrit le fichier entier (`fichier`, `contenu`).
- `fusionner` : fusionne `contenu` dans le fichier existant (objets fusionnés clé par clé, listes remplacées en entier).
- `lignes-programme` : ajoute ou remplace des lignes dans `contenu/programme-officiel.json` (`lignes`, même format que la partie 6).
- `pdf` : un PDF à déposer au chemin `fichier`. Le PDF lui-même est **joint à la conversation** par Tony (il ne peut pas être dans le texte).

Tony colle ce bloc dans une conversation hors Projet avec « Ajoute ce bloc à Verdict » (et joint les PDF nommés).

## 11. « Ajoute ce bloc à Verdict » (conversation hors Projet)

1. Retrouve l'artefact **Verdict** sur le compte de Tony. Lis `MAJ.md` et les fichiers que le bloc modifie.
2. Applique les opérations **dans l'ordre**. Vérifie que chaque JSON reste valide, que les identifiants existants n'ont pas changé, et que chaque chemin de PDF cité existe (déposé ou déjà présent).
3. Republie **seulement les fichiers modifiés** (publication partielle : les autres restent tels quels). L'artefact est public : la publication l'indique. Ne republie jamais `index.html`, `css/` ou `js/`.
4. Ouvre l'appli (ou relis les fichiers) pour vérifier que le chapitre apparaît dans Réviser et que sa feuille de route arrive dans le planning.
5. Rends compte en 3 lignes : ce qui a été ajouté, ce qui manque (PDF non joint…), ce qui est douteux.

Une conversation de Projet qui peut modifier l'appli elle-même suit les mêmes étapes 2 à 5, directement.
