# Tasks

## 1. Le contenu de l'atelier

- [x] 1.1 Écrire les tests unitaires du module de contenu : six prestations et leur tarif exact (« 59 € », « dès 10 € ») [accueil/lire-les-six-prestations-et-leur-tarif], prix de la révision complète [accueil/voir-le-prix-d-une-revision-complete], horaires des sept jours avec « Fermé » le dimanche et le lundi [accueil/lire-les-horaires-des-sept-jours], samedi « 9 h – 17 h » [accueil/savoir-si-l-atelier-est-ouvert-le-samedi], lien d'appel `tel:` [accueil/lire-la-page-et-appeler-depuis-un-telephone] et adresse sur une ligne [accueil/trouver-le-telephone-et-l-adresse-des-l-arrivee] ; vérifier qu'ils échouent sans le module
- [x] 1.2 Écrire le module typé (prestations, tarifs, horaires jour par jour, résumés des horaires, coordonnées, mise en forme) et vérifier que `npm run test` passe

## 2. La page d'accueil

- [x] 2.1 Charger la feuille des tokens et une feuille de style globale depuis la mise en page racine, avec le titre de la page ; vérifier que `npx forge tokens` passe
- [x] 2.2 Construire la page selon la maquette (en-tête, accroche avec les deux appels à l'action, informations pratiques, prestations et tarifs, horaires et venue à l'atelier, pied de page avec la mention fictive) et vérifier le rendu à 1280 et à 375 pixels contre la maquette
- [x] 2.3 Écrire les tests E2E Playwright, un par scénario, et vérifier que `npm run e2e` passe :
  - [accueil/voir-le-prix-d-une-revision-complete]
  - [accueil/lire-les-six-prestations-et-leur-tarif]
  - [accueil/savoir-si-l-atelier-est-ouvert-le-samedi]
  - [accueil/lire-les-horaires-des-sept-jours]
  - [accueil/trouver-le-telephone-et-l-adresse-des-l-arrivee] (fenêtres des ordinateurs courants, de 1280 × 720 à 1920 × 1080)
  - [accueil/venir-a-l-atelier-mene-a-l-adresse-et-aux-horaires]
  - [accueil/lire-la-page-et-appeler-depuis-un-telephone] (fenêtre de 375 pixels, sans défilement de côté, lien `tel:`)
  - [accueil/parcourir-la-page-au-clavier]
  - [accueil/parcourir-les-titres-de-la-page]
  - [accueil/lire-que-l-atelier-est-fictif]
  - [accueil/ne-charger-aucune-ressource-tierce]
- [x] 2.4 Mettre à jour le test E2E existant de la page d'accueil pour le nouveau titre de premier niveau et vérifier qu'il passe

## 3. Vérification sur le poste

- [x] 3.1 Vérifier que `npm run verifier`, `npx forge tokens` et `npm run e2e` sont verts
- [x] 3.2 Resserrer l'accroche sur les écrans d'ordinateur de moins de 800 pixels de haut, après la revue IA, et vérifier que le scénario « ordinateur » passe à chaque taille d'écran courante

## Workflow follow-up

- Archiver le changement (`npx openspec archive presenter-page-accueil --yes`) puis valider (`npx openspec validate --all --strict`).
- Ouvrir la PR avec la skill « livrer ».
