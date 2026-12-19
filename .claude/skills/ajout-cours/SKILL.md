---
name: ajout-cours
description: Ajouter ou mettre à jour un cours (chapitre DCG) dans Verdict v13 à partir d'un cours, d'un PDF, de notes ou d'un « bloc de données » Verdict, puis vérifier et pousser sur main pour que Netlify se mette à jour. Utiliser dès que l'utilisateur donne un nouveau cours, chapitre, fiche, flashcards, annales ou un bloc de données.
---

# Ajouter un cours dans Verdict (v13)

Verdict est un site statique : `public/` est publié tel quel par Netlify à chaque push sur `main`. Pas de build.
**Le format du contenu est décrit dans `MAJ.md` (à la racine du dépôt) : lis-le en entier avant tout ajout.**
Le contenu est dans `public/contenu/` (même arborescence que l'artefact Claude « Verdict », dossier `contenu/`).
`public/data/` et `public/docs/` sont l'archive de l'ancienne version : n'y touche pas.

## Étapes
1. Lis `MAJ.md`, `public/contenu/programme.json` et les fichiers que tu vas modifier.
2. Applique l'ajout (ou le bloc de données) au format de `MAJ.md` : chapitre `public/contenu/<matière>/<id>.json`, thème `public/contenu/<matière>/<thème>.json`, PDF dans `public/contenu/pdf/<matière>/`, chemins écrits `contenu/pdf/…`. Passe `"contenu": true` dans `programme.json`. Ne change jamais un identifiant existant.
3. Vérifie : `node scripts/verifier.mjs` doit afficher `OK`.
4. Publie : `git add public && git commit -m "Contenu : <matière> <id>" && git push origin main`. Netlify redéploie en ~1 min.
5. Si l'artefact Claude « Verdict » doit aussi recevoir le contenu, republie-y les mêmes fichiers (chemins sans `public/`).

## Interdits
- Ne touche pas à `public/js/`, `public/css/`, `netlify/`, `netlify.toml` pour un ajout de contenu.
- Pas de nom de personne dans les pages publiques.
