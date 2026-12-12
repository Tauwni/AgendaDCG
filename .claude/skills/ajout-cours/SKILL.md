---
name: ajout-cours
description: Ajouter ou mettre à jour un cours (chapitre DCG) dans Verdict à partir d'un cours, d'un PDF ou de notes donnés par l'utilisateur, puis vérifier et pousser sur main pour que Netlify se mette à jour. Utiliser dès que l'utilisateur donne un nouveau cours, chapitre, fiche, flashcards ou annales.
---

# Ajouter un cours dans Verdict

Verdict est un site statique : `public/` est publié tel quel par Netlify à chaque push sur `main`. Pas de build. **Ne modifie que des données** (`public/data/`, `public/docs/`) sauf demande explicite.

## 1. Repérer le chapitre
- Ouvre `public/data/index.json` : `matieres[]` (`so`, `fs`, `cp`, `fi`…) et leurs `chapitres[]` (`id` du type `fs-03`, `num`, `titre`, `contenu`, `sous`).
- Le fichier du chapitre est `public/data/<matière>/<id>.json`. S'il existe, lis-le en entier avant d'y toucher et **complète** : ne supprime jamais de cartes existantes (leurs `id` portent la progression des utilisateurs).
- Prends un chapitre voisin déjà rempli (ex. `public/data/fs/fs-03.json`) comme modèle exact du format.

## 2. Format du fichier chapitre
Clés principales (garde celles du modèle, même vides) :
- `id`, `matiere`, `num`, `titre`, `maj` (date AAAA-MM-JJ du jour)
- `sous_chapitres` : `[{id, num, titre}]`, chaque `id` commence par l'id du chapitre (`fs-03a`).
- `fiche.sections[]` : `{titre, blocs[]}` ; bloc = `{type, titre, texte, tombe?}`. `tombe` = liste de références d'annales existantes dans `public/data/annales/<matière>.json`.
- `cartes[]` : `{id, niveau, type, recto, verso, source, sous, tombe?}`. `id` unique et stable (`fs-03-c041`, continue la numérotation). **Verso court (≤ 220 caractères)** : une carte = une réponse.
- `deja_tombe`, `points_cles`, `seances`, `sujets[]` (sujet `pdf` éventuel), `pdf` (`{fiche, tombe, …}` → chemins `docs/…pdf`).
- Écris en français, fidèle au cours fourni. N'invente pas de références d'annales.

### Format v12 (fiche parfaite) : facultatif, un chapitre sans ces champs s'affiche comme avant
- Blocs en plus : `mot_juste` (`mots: [{terme, clair, copie}]`), `interpreter` (`hausse, baisse, repere, phrase, piege`), `phrase`, `pourquoi`, `comment` (`verbe, forme`), `copie`, `a_toi` (`id` stable, `source, temps, pts, enonce, donnees, corrige, points`).
- Pastilles d'un bloc : `tombe: ["fi-2023-d1-q1-1", …]` (une pastille par question), `jamais: true`, `nouveau: true` (Nouveau 2027), `adaptee: true`, `hors_programme: true` (bloc grisé et replié).
- Fiche-parcours : une section avec `etape: n` (ou contenant un bloc `a_toi`) est une étape ; l'étape suivante est grisée tant que l'« À toi » n'est pas réussi. Si la fiche a des étapes et un PDF, l'appli affiche le parcours, avec un bouton PDF.
- Champs de chapitre : `cas_entree: {enonce, indice, corrige, source, temps}`, `lecture: {questions: [texte ou {q, r}], rappel: [...]}` (onglet Mode cours), `dossier_annales: [{ref, notion, annee, dossier, question, pts, contexte, enonce, donnees, corrige, points_cles, piege, hors_programme?, adaptee?}]` (onglet Dossier annales). Jamais de sujet 2019.
- Le Lexique de chaque matière se construit tout seul à partir des blocs `mot_juste`.
- Fichier `verdict-<id>.json` venu des Projets (éventuellement en morceaux `-1`, `-2`) : fusionne-le dans le chapitre. Convertis les refs `AAAA-dX-qY` de `tombe` et `dossier_annales[].ref` vers les `id` de `public/data/annales/<m>.json` (même année, dossier et numéro) ; une ref introuvable est signalée, jamais inventée. Garde les cartes existantes et donne un `id` aux nouvelles. `programme` des sections → ajoute l'id du chapitre dans les lignes de `public/data/programme/<m>.json` de cette sous-partie. `compte_rendu` et `epreuve` vont dans le résumé à l'utilisateur (épreuve : aussi `points_cles` si utile).
- Carte du programme (E1) : `public/data/programme/<matière>.json` = `{lignes: [{id: "UE6-1.5-ETE", theme, libelle, chapitres: ["fi-03", …]}]}`. Une ligne sans chapitre porte « Pas dans mon cours ». Ces 4 fichiers existent (programme officiel 2027, arrêté du 4 août 2025) : quand un nouveau chapitre arrive, ajoute son id dans `chapitres` des lignes qu'il couvre.

## 3. Index et PDF
- Dans `index.json`, passe `contenu` du chapitre à `true` (et ajoute-le s'il manque), mets `maj` à la date du jour.
- Les PDF vont dans `public/docs/` et sont référencés `docs/<nom>.pdf`.

## 4. Vérifier (obligatoire)
```
node scripts/verifier.mjs
```
Il doit afficher `OK`. Corrige toute erreur `✗` ; corrige aussi les `⚠` (verso trop long, annale inconnue). Ne pousse jamais si le script sort en erreur.

## 5. Publier
```
git add public scripts
git commit -m "Cours : <matière> <id> <titre>"
git push origin main
```
Netlify redéploie tout seul en ~1 min. Pas de pull request.

## Interdits
- Pas de nom de personne dans les pages publiques.
- Ne touche pas à `public/js/`, `netlify/`, `netlify.toml` pour un ajout de cours.
- Ne change pas les `id` de cartes existantes.
