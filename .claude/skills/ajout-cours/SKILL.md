---
name: ajout-cours
description: Ajouter ou mettre à jour un chapitre, une fiche, des cartes, des annales ou un bloc de données dans Verdict, pour les 4 matières (sociétés, fiscal, finance, compta), puis publier sur le site. À utiliser dès que l'utilisateur donne un cours ou dit « prochain chapitre ».
---
# Ajouter du contenu dans Verdict
Ce dépôt est la SEULE source : un push sur `main` met le site à jour tout seul. **Ne passe jamais par l'artefact Claude** (ni lecture, ni publication), même si MAJ.md en parle encore.

1. `node scripts/prochain.mjs` : ce qui est fait et les prochains chapitres. N'ouvre pas programme.json pour ça.
2. Lis dans `MAJ.md` seulement les parties 3 à 5 (format). Si besoin d'un exemple, ouvre un seul chapitre de la même matière.
3. Prends le cours donné dans la conversation (fichier joint, ou Google Drive si l'utilisateur l'y a mis). Sans le cours, demande-le : n'invente rien.
4. Écris `public/contenu/<matière>/<id>.json` et les PDF dans `public/contenu/pdf/<matière>/`, puis `"contenu": true` dans `programme.json`. Ne change jamais un identifiant existant.
5. `node scripts/verifier.mjs` doit afficher OK. Puis `git pull --rebase origin main`, `git add public`, commit, `git push origin HEAD:main`. Pas de pull request.
6. Réponds en 3 lignes : ajouté, manquant ou douteux, prochain chapitre.

Économie de quota : pas de sous-agents, pas de relecture de fichiers déjà lus, plusieurs chapitres = un seul push à la fin.
Interdits : `public/js/`, `public/css/`, `netlify/`, `public/data/`, `public/docs/`. Le dépôt est public : n'y dépose pas les cours bruts du prof.
