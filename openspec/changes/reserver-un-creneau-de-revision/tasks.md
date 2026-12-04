# Tasks

## 1. Bascule d'architecture

- [ ] 1.1 Passer Next.js en sortie autonome, retirer l'export statique et le chemin de GitHub Pages, poser les en-têtes de sécurité
- [ ] 1.2 Ajouter Drizzle ORM et `pg`, le schéma, la migration générée et la migration des déclencheurs, `migrate.mjs`, la connexion à la base
- [ ] 1.3 Écrire le `Dockerfile` de production (multi-étapes, image épinglée par empreinte, utilisateur non privilégié, migrations comprises) et son `.dockerignore`
- [ ] 1.4 Passer `forge.config.json` en mise en service `conteneur` (secret `DATABASE_URL`, simulation, `preview.env`), étendre `code`, `migrations` et `cheminsSensibles`
- [ ] 1.5 Brancher Playwright sur un serveur PGlite et l'horloge pilotable sur le poste, avec la vidéo de démo du kit

## 2. Calendrier et horloge

- [ ] 2.1 Tests d'exemples et de propriétés (fast-check) du calendrier : horaires, jours fériés, fenêtre de 2 h à 30 jours, 24 h, semaines du changement d'heure
- [ ] 2.2 Module de calendrier pur, fuseau Europe/Paris, et formatage des dates en français
- [ ] 2.3 Horloge du serveur, pilotable en démonstration seulement

## 3. Retenue et garanties en base

- [ ] 3.1 Test de concurrence : vingt retenues simultanées du même créneau par le vrai pilote, une seule réussit ; une seconde réservation active refusée par la base elle-même [reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde]
- [ ] 3.2 Tests de la retenue, de son échéance et des limites par personne, y compris sous la concurrence [reservation/retenir-le-creneau-le-temps-de-payer] [reservation/liberer-un-creneau-qui-n-est-pas-paye] [reservation/limiter-les-retenues-d-une-meme-personne]
- [ ] 3.3 Tests du journal et de la purge [reservation/tracer-une-retenue-et-son-expiration] [reservation/effacer-les-coordonnees-d-une-retenue-jamais-payee]
- [ ] 3.4 Validation des coordonnées, retenue transactionnelle, créneaux les plus proches, tâche de fond avec bail
- [ ] 3.5 Tests et code de l'adresse IP et de la limite de débit [reservation/limiter-le-debit-d-une-meme-adresse]
- [ ] 3.6 Point d'entrée de la retenue, cookie de réservation, contrôle de santé [exploitation/verifier-que-l-application-joint-sa-base]

## 4. Pages et maquettes

- [ ] 4.1 Page « Réserver une révision » : calendrier, navigation de semaine, récapitulatif, selon la maquette 1
- [ ] 4.2 Page des coordonnées : formulaire, mention d'information, conditions d'annulation, avertissement à moins de 24 h, selon les maquettes 2 et 2b
- [ ] 4.3 Page de la retenue, liée au navigateur ; pages des conditions générales et des données personnelles
- [ ] 4.4 Liens vers la réservation dans l'en-tête et sur la page d'accueil

## 5. Scénarios E2E (Playwright, filmés)

- [ ] 5.1 [reservation/voir-les-creneaux-libres-de-la-semaine]
- [ ] 5.2 [reservation/ne-pas-reserver-a-moins-de-2-h]
- [ ] 5.3 [reservation/reserver-jusqu-a-30-jours-a-l-avance]
- [ ] 5.4 [reservation/ferme-les-jours-feries]
- [ ] 5.5 [reservation/retenir-le-creneau-le-temps-de-payer]
- [ ] 5.6 [reservation/liberer-un-creneau-qui-n-est-pas-paye]
- [ ] 5.7 [reservation/ouvrir-la-page-de-la-retenue-depuis-un-autre-navigateur]
- [ ] 5.8 [reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] : deux navigateurs, puis vingt requêtes simultanées contre la base de la preview
- [ ] 5.9 [reservation/prevenir-pour-un-creneau-a-moins-de-24-h]
- [ ] 5.10 [reservation/limiter-les-retenues-d-une-meme-personne]
- [ ] 5.11 [reservation/lire-le-recapitulatif-et-les-conditions-d-annulation]
- [ ] 5.12 [reservation/corriger-des-coordonnees-refusees]
- [ ] 5.13 [reservation/reserver-depuis-un-telephone]
- [ ] 5.14 [reservation/reserver-au-clavier]
- [ ] 5.15 [reservation/aller-a-la-reservation-depuis-l-accueil]
- [ ] 5.16 [exploitation/verifier-que-l-application-joint-sa-base], marqué `@fumee`

## 6. Vérifications

- [ ] 6.1 `npm run verifier`, `npx forge tokens`, `npm run e2e` verts
- [ ] 6.2 Disposition de l'image rejouée sur le poste : migrations puis serveur sur la sortie autonome, santé verte

## Workflow follow-up

- Archiver le changement, puis livrer (skill « livrer »).
