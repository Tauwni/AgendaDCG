<p align="center"><img src="public/img/thumb.png" alt="Verdict" width="720"></p>

# Verdict

Application de révision du DCG : planning adaptatif, fiches, sujets et corrigés, flashcards, annales, calcul du jour et attentes du jury.

**Comptes** : chacun se crée un compte avec un pseudo et un mot de passe, et retrouve sa progression sur tous ses appareils.

**Épreuves couvertes** : UE2 Droit des sociétés · UE4 Droit fiscal · UE6 Finance d'entreprise · UE10 Comptabilité approfondie.

## Organisation

| Dossier | Contenu |
|---|---|
| `public/index.html` | l'application |
| `public/js/` | le code, découpé en modules chargés à la demande |
| `public/data/` | les cours, chapitres, cartes et calendrier (JSON) |
| `public/docs/` | les fiches, sujets et corrigés en PDF |
| `public/presentation/` | la page de présentation |
| `public/img/` | logo et icônes |
| `netlify/functions/api.mjs` | comptes et sauvegarde (Netlify Blobs) |

Le site est servi par Netlify depuis `public/`, sans étape de build. Les comptes et la progression sont gardés dans Netlify Blobs ; les mots de passe sont chiffrés (scrypt).
