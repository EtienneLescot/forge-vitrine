# Design

## Context

Voir `proposal.md` pour le pourquoi. Le site est aujourd'hui un export statique de Next.js publié sur GitHub Pages. Les ADR 0002 (application avec serveur et PostgreSQL) et 0003 (image de conteneur, hébergeur simulé, secrets de l'environnement `production`) et le modèle de menaces fixent le cadre : ce changement fait la bascule d'architecture et livre la première intention qui en a besoin. forge-kit v0.7.2 sait mettre en service une image de conteneur : la preview de chaque PR construit le `Dockerfile`, joue `node migrate.mjs` dans l'image contre un PostgreSQL éphémère, démarre l'image (`--network host`, `PORT`) et y joue les E2E ; après la fusion, l'image publiée tourne sur l'hébergeur simulé et passe les scénarios `@fumee`.

## Goals / Non-Goals

**Goals :**

- Garanties de concurrence portées par la base, prouvées contre un moteur PostgreSQL réel (PGlite en tests unitaires, PostgreSQL 17 en preview).
- Logique de calendrier pure, testée par des exemples et par des propriétés (fast-check), changement d'heure compris.
- Une image de production minimale et reproductible, identique de la preview à la production.

**Non-Goals :**

- Le paiement, les avis du prestataire, la réconciliation (#15 et #16) ; l'annulation et le jeton d'annulation (#17).
- Le garde-fou de branchement des clés du prestataire (ADR 0003, règle 3) : il arrive avec les secrets du paiement (#15).
- L'interrupteur de fermeture de la réservation et l'export du journal (ADR 0002), utiles seulement avec des paiements réels.

## Decisions

### 1. Next.js rendu par un serveur, en sortie autonome

`output: "standalone"` remplace `output: "export"`. La page d'accueil reste un rendu statique (prérendu au build), les pages de réservation sont dynamiques. Le chemin de base de GitHub Pages disparaît.

*Alternative écartée* : `next start` avec tout `node_modules` dans l'image, plus lourd et plus exposé.

### 2. PostgreSQL par Drizzle ORM et `pg`, comme l'application de référence

Mêmes versions et mêmes motifs que forge-resa : schéma dans `src/db/schema.ts`, migrations générées par `drizzle-kit` dans `drizzle/`, `migrate.mjs` qui les applique avec la clé de la mise en service, PGlite en mémoire pour les tests unitaires, serveur PGlite pour les E2E sur le poste.

**Le modèle.**

- `reservations` : référence opaque (UUID aléatoire), début du créneau (instant UTC), état, échéance de la retenue, prénom, nom, e-mail normalisé, téléphone au format E.164, empreinte du cookie de réservation, version et instant d'acceptation des conditions, accord pour un créneau à moins de 24 h, instant du dernier changement d'état, instant d'effacement des coordonnées. Les coordonnées sont nullables : la purge les efface sans effacer la ligne.
- `journal_operations` : la liste fermée de l'ADR 0002 (type, montant, devise, instant, référence de la réservation, références du prestataire, motif), sans clé étrangère, pour survivre aux réservations.
- `baux` : le bail de la tâche de fond, son dernier passage et son issue.

**Les garanties en base.**

1. *Un créneau, une réservation active* : index unique partiel sur le début du créneau, limité aux états `retenue` et `confirmee`. L'insertion passe par `ON CONFLICT DO NOTHING` sur cet index : sous la concurrence, PostgreSQL attend l'issue de l'insertion concurrente et n'en laisse passer qu'une. Une retenue échue est passée à `expiree` dans la même transaction, avant la tentative.
2. *États vers l'avant* : chaque transition est un `UPDATE … WHERE etat = <attendu>` ; un déclencheur refuse en plus toute transition hors de la liste permise (`retenue → expiree`, `retenue → confirmee`, `expiree → confirmee` pour un paiement tardif sur un créneau resté libre, ADR 0002), tout retour en arrière, et tout changement de créneau ou de référence.
3. *Le journal* : un déclencheur ajoute une ligne à chaque insertion et à chaque changement d'état d'une réservation, à l'instant porté par la réservation (horloge de l'application) ; un autre refuse toute modification, tout effacement et tout `TRUNCATE` du journal.
4. *Les limites par personne* : la transaction prend des verrous consultatifs de transaction sur l'e-mail et le téléphone (dans un ordre fixe, pour éviter l'interblocage), puis compte. Deux demandes simultanées avec le même téléphone sont donc sérialisées. Un verrou de transaction tient avec un pool partagé par transaction, contrairement à un verrou de session.

Les états du check sont ceux de cette intention (`retenue`, `confirmee`, `expiree`) ; les intentions suivantes l'étendent par une migration qui ajoute, sans retirer.

### 3. L'horloge et le calendrier, en logique pure

- Le calendrier (horaires, jours fériés légaux, fenêtre de 2 h à 30 jours, 24 h) est un module pur, sans dépendance. Les jours fériés suivent la liste légale de métropole hors Alsace-Moselle (Nancy) : 1er janvier, lundi de Pâques, 1er mai, 8 mai, Ascension, lundi de Pentecôte, 14 juillet, 15 août, 1er novembre, 11 novembre, 25 décembre ; Pâques par l'algorithme grégorien anonyme.
- Le passage d'une heure de Paris à un instant passe par `Intl.DateTimeFormat` (fuseau `Europe/Paris`, données ICU de Node) ; aucun créneau ne tombe dans l'heure sautée ou répétée de la nuit du changement d'heure. Le formatage des dates en français est fait à la main, pour un rendu identique sur le serveur et dans le navigateur.
- 2 h et 24 h sont des durées absolues ; les 30 jours se comptent en dates de Paris (le 30e jour compris).
- Une seule horloge fait foi : celle du serveur. En démonstration seulement (`HORLOGE_PILOTABLE=oui`, posée dans `preview.env` et nulle part ailleurs), un point d'entrée de pilotage fige l'horloge à l'instant d'un scénario et remet la base à zéro entre deux scénarios. Sans cette variable, ces points d'entrée répondent 404. En production réelle, le kit ne passe au conteneur que les secrets déclarés : la variable n'y existe pas.

*Alternative écartée* : une bibliothèque de fuseaux horaires ; `Intl` suffit et ne charge rien.

### 4. Le parcours et le point d'entrée de la retenue

- `/reserver` : le calendrier, rendu par le serveur ; chaque créneau proposé est un lien (l'instant du créneau dans l'adresse, jamais de coordonnées), le récapitulatif suit le choix.
- `/reserver/coordonnees` : le formulaire (composant client) et le récapitulatif. Les coordonnées restent dans la page ; l'envoi part en JSON vers `POST /api/retenues`. Sur un refus pour créneau pris, la réponse donne les trois créneaux libres les plus proches (distance absolue, le plus tôt d'abord à égalité) ; le client en choisit un sans ressaisir.
- `POST /api/retenues` : refuse tout `Origin` étranger (falsification de requête), limite le débit par IP, lit au plus 4 Kio de corps (une demande plus lourde est coupée sans être lue en entier), valide les champs (requêtes paramétrées, formats et longueurs), puis retient en une transaction. Il pose le cookie de réservation (`HttpOnly`, `Secure`, `SameSite=Lax`), dont seule l'empreinte SHA-256 est gardée ; un navigateur qui en a déjà un le garde, pour que ses retenues s'affichent ensemble, et le cookie vit jusqu'au dernier créneau retenu. Sur un refus de champs, la réponse redonne la description du créneau à l'heure du serveur : une page ouverte à plus de 24 h du créneau, envoyée après le seuil, affiche alors l'avertissement et la case d'accord.
- `/reserver/retenue` : affiche au navigateur qui porte le cookie sa dernière retenue, puis les autres ; ailleurs, un message neutre. Les pages de réservation partent avec `Cache-Control: no-store` et `Referrer-Policy: no-referrer`.

*Alternative écartée* : une Server Action. Le point d'entrée explicite se teste directement, y compris par vingt requêtes simultanées en E2E contre le PostgreSQL de la preview.

### 5. L'adresse IP et la limite de débit

Next.js ne remplit `x-forwarded-for` avec l'adresse du socket que si l'en-tête est absent. L'adresse retenue est donc l'entrée posée par le dernier proxy de confiance : la N-ième en partant de la droite, N étant déclaré par `PROXYS_DE_CONFIANCE` (1 par défaut, le proxy de l'hébergeur ; dans la preview, sans proxy, Next.js pose lui-même l'adresse du socket). Ce qui est à gauche est forgeable et ignoré. L'adresse est hachée (HMAC-SHA-256) avec une clé aléatoire renouvelée à chaque fenêtre de 15 minutes, et le compteur vit en mémoire le temps de la fenêtre : 30 demandes de retenue par fenêtre. Avec deux instances, la limite vaut par instance : c'est une limite de débit, la limite qui fait foi est celle par e-mail et téléphone, en base. Sans proxy devant l'application (preview, hébergeur simulé), l'en-tête vient du client et la limite n'est qu'indicative ; le nombre de proxys de l'hébergeur réel est à déclarer dans `PROXYS_DE_CONFIANCE` en passant au réel.

### 6. La tâche de fond

`instrumentation.ts` démarre, dans le processus Node de l'application, une tâche chaque minute et au démarrage : passer les retenues échues à `expiree`, puis effacer les coordonnées des retenues expirées depuis plus de 24 h. Une seule instance à la fois, par un bail en base qui expire de lui-même (pas de verrou de session). La tâche est idempotente et publie son dernier passage et son issue, que `/api/sante` expose sans jamais échouer pour un retard. La disponibilité ne dépend pas d'elle : une retenue échue n'est plus comptée dès son échéance.

### 7. L'image de production

`Dockerfile` multi-étapes, toutes sur `node:26.13.1-alpine3.24` épinglée par empreinte : dépendances (`npm ci --ignore-scripts`), construction (`next build`, sortie autonome), exécution. L'image d'exécution ne garde que la sortie autonome (serveur, fichiers tracés de `node_modules`), `.next/static`, `public/`, `migrate.mjs` et `drizzle/`. Le traçage de Next.js ne suit que le code de l'application : `drizzle-orm` est déclaré paquet externe, pour que ses modules soient tracés fichier par fichier dans `node_modules` au lieu d'être fondus dans le serveur, et le migrateur, utilisé par le seul `migrate.mjs`, y est ajouté par `outputFileTracingIncludes`. La bibliothèque d'images de Next.js, inutile puisque les images ne sont pas optimisées par le serveur, est retirée de l'image. L'image ne garde ni npm, ni npx. L'image tourne sous l'utilisateur `node` (non privilégié), sans écrire ailleurs que dans le dossier temporaire, écoute sur `0.0.0.0:3000`, et se surveille par `/api/sante`. `docker run <image> node migrate.mjs` applique les migrations. Docker n'étant pas sur le poste de construction, l'image est construite pour la première fois par la CI (preview de la PR) ; sur le poste, la disposition de l'image est rejouée à partir de la sortie autonome.

### 8. Sécurité des réponses

En-têtes posés par `next.config.ts` : une politique de sécurité du contenu qui n'autorise que le site lui-même (`default-src 'self'`, aucun script ni style tiers, `frame-ancestors 'none'`, `form-action 'self'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy` stricte. Next.js injecte des scripts en ligne pour l'hydratation : `script-src` garde `'unsafe-inline'`, sans aucune origine tierce ; un nonce par requête est une amélioration possible.

## Risks / Trade-offs

- [PGlite exécute une transaction à la fois] → les tests unitaires lancent vingt retenues ensemble et un test direct prouve que la base refuse d'elle-même une seconde réservation active ; la vraie simultanéité, vingt requêtes à la fois sur un pool de connexions, est jouée en E2E contre le PostgreSQL 17 de la preview. Le serveur PGlite du poste ne sait pas entrelacer des requêtes de plusieurs connexions : sur le poste, le pool est réduit à une connexion.
- [Horloge pilotable oubliée en production] → seule `preview.env` la pose, le kit ne passe au conteneur réel que les secrets déclarés, et `/api/sante` affiche le mode démonstration.
- [Traçage incomplet de l'image] → la disposition de l'image est rejouée sur le poste (migrations puis serveur sur la sortie autonome), et la preview de la PR construit et démarre l'image réelle avant toute fusion.
- [Limite de débit en mémoire] → par instance, assumée : la limite dure est en base.
- [Nombre de proxys mal déclaré] → derrière plus de proxys que déclaré, tous les clients partageraient une adresse ; derrière moins, l'adresse serait forgeable. À régler avec l'hébergeur réel ; le mode conteneur du kit ne passe aujourd'hui au conteneur réel que des secrets, pas de variable ordinaire.
- [Le journal et le propriétaire des tables] → les déclencheurs refusent toute modification par des requêtes ordinaires, mais le compte qui possède les tables pourrait les désactiver. Avant le réel : un compte de base pour les migrations, un autre, sans droit sur le schéma, pour l'application, et l'export mensuel du journal (ADR 0002, ADR 0003). Le kit ne distingue pas encore l'accès de migration de celui de l'application.
- [GitHub Pages figé] → l'ancien site reste en ligne sans mise à jour ; à dépublier par l'opérateur.

## Migration Plan

1. La PR passe la configuration en `conteneur` ; la preview construit l'image, joue les migrations, démarre l'application et joue les E2E.
2. Après la fusion et l'approbation de `production`, l'image est publiée sur GHCR, puis lancée sur l'hébergeur simulé avec ses migrations ; les scénarios `@fumee` y sont joués.
3. Retour arrière : le job de déploiement relancé sur l'image précédente (forge-kit v0.7.2). La migration de ce changement ne fait qu'ajouter des tables.
