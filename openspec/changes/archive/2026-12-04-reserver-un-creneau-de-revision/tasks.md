# Tasks

## 1. Bascule d'architecture

- [x] 1.1 Passer Next.js en sortie autonome, retirer l'export statique et le chemin de GitHub Pages, poser les en-têtes de sécurité
- [x] 1.2 Ajouter Drizzle ORM et `pg`, le schéma, la migration générée et la migration des déclencheurs, `migrate.mjs`, la connexion à la base
- [x] 1.3 Écrire le `Dockerfile` de production (multi-étapes, image épinglée par empreinte, utilisateur non privilégié, migrations comprises) et son `.dockerignore`
- [x] 1.4 Passer `forge.config.json` en mise en service `conteneur` (secret `DATABASE_URL`, simulation, `preview.env`), étendre `code`, `migrations` et `cheminsSensibles`
- [x] 1.5 Brancher Playwright sur un serveur PGlite et l'horloge pilotable sur le poste, avec la vidéo de démo du kit

## 2. Calendrier et horloge

- [x] 2.1 Tests d'exemples et de propriétés (fast-check) du calendrier : horaires, jours fériés, fenêtre de 2 h à 30 jours, 24 h, semaines du changement d'heure
- [x] 2.2 Module de calendrier pur, fuseau Europe/Paris, et formatage des dates en français
- [x] 2.3 Horloge du serveur, pilotable en démonstration seulement

## 3. Retenue et garanties en base

- [x] 3.1 Test de concurrence : vingt retenues simultanées du même créneau par le vrai pilote, une seule réussit ; une seconde réservation active refusée par la base elle-même [reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde]
- [x] 3.2 Tests de la retenue, de son échéance et des limites par personne, y compris sous la concurrence [reservation/retenir-le-creneau-le-temps-de-payer] [reservation/liberer-un-creneau-qui-n-est-pas-paye] [reservation/limiter-les-retenues-d-une-meme-personne]
- [x] 3.3 Tests du journal et de la purge [reservation/tracer-une-retenue-et-son-expiration] [reservation/effacer-les-coordonnees-d-une-retenue-jamais-payee]
- [x] 3.4 Validation des coordonnées, retenue transactionnelle, créneaux les plus proches, tâche de fond avec bail
- [x] 3.5 Tests et code de l'adresse IP et de la limite de débit [reservation/limiter-le-debit-d-une-meme-adresse]
- [x] 3.6 Point d'entrée de la retenue, cookie de réservation, contrôle de santé [exploitation/verifier-que-l-application-joint-sa-base]

## 4. Pages et maquettes

- [x] 4.1 Page « Réserver une révision » : calendrier, navigation de semaine, récapitulatif, selon la maquette 1
- [x] 4.2 Page des coordonnées : formulaire, mention d'information, conditions d'annulation, avertissement à moins de 24 h, selon les maquettes 2 et 2b
- [x] 4.3 Page de la retenue, liée au navigateur ; pages des conditions générales et des données personnelles
- [x] 4.4 Liens vers la réservation dans l'en-tête et sur la page d'accueil

## 5. Scénarios E2E (Playwright, filmés)

- [x] 5.1 [reservation/voir-les-creneaux-libres-de-la-semaine]
- [x] 5.2 [reservation/ne-pas-reserver-a-moins-de-2-h]
- [x] 5.3 [reservation/reserver-jusqu-a-30-jours-a-l-avance]
- [x] 5.4 [reservation/ferme-les-jours-feries]
- [x] 5.5 [reservation/retenir-le-creneau-le-temps-de-payer]
- [x] 5.6 [reservation/liberer-un-creneau-qui-n-est-pas-paye]
- [x] 5.7 [reservation/ouvrir-la-page-de-la-retenue-depuis-un-autre-navigateur]
- [x] 5.8 [reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] : deux navigateurs, puis vingt requêtes simultanées contre la base de la preview
- [x] 5.9 [reservation/prevenir-pour-un-creneau-a-moins-de-24-h]
- [x] 5.10 [reservation/limiter-les-retenues-d-une-meme-personne]
- [x] 5.11 [reservation/lire-le-recapitulatif-et-les-conditions-d-annulation]
- [x] 5.12 [reservation/corriger-des-coordonnees-refusees]
- [x] 5.13 [reservation/reserver-depuis-un-telephone]
- [x] 5.14 [reservation/reserver-au-clavier]
- [x] 5.15 [reservation/aller-a-la-reservation-depuis-l-accueil]
- [x] 5.16 [exploitation/verifier-que-l-application-joint-sa-base], marqué `@fumee`

## 6. Vérifications

- [x] 6.1 `npm run verifier`, `npx forge tokens`, `npm run e2e` verts
- [x] 6.2 Disposition de l'image rejouée sur le poste : migrations puis serveur sur la sortie autonome, santé verte

## Workflow follow-up

- Archiver le changement, puis livrer (skill « livrer »).
