# Design

## Context

Voir `proposal.md` pour le pourquoi. #14 a livré l'application avec serveur et PostgreSQL : la retenue de 15 minutes au départ vers le paiement, des états qui n'avancent que dans un sens, un journal immuable, le cookie de réservation haché, une tâche de fond chaque minute avec bail, et une horloge pilotable en démonstration seulement. L'ADR 0001 fixe Stripe Checkout et le sous-ensemble de l'API qu'imite le simulateur (`outils/psp-simule/`, PR #18) ; l'ADR 0002 fixe la machine à états, le cookie, le jeton d'annulation et ses pages ; l'ADR 0003, les secrets et le garde-fou de branchement ; le modèle de menaces, les parades M4, M5, M6, M8, M9, M10, M22 et M25.

## Goals / Non-Goals

**Goals :**

- Le vrai code d'intégration de Stripe : le SDK officiel `stripe`, version d'API épinglée `2026-11-18.endive`, seul l'hôte change (`PAIEMENT_API_URL`).
- Une réservation n'est confirmée que sur la parole du prestataire, une seule fois, avec le bon montant, et chaque échec laisse un état propre : créneau libéré, session fermée ou jamais remise au client.
- Chaque garantie prouvée contre le simulateur : en intégration (SDK réel, simulateur démarré dans le test, base PGlite) et en E2E sur l'image de production.

**Non-Goals :**

- Les avis signés et la réconciliation (#16) : la confirmation passe ici par la page de retour et par la tâche de fond qui ferme les sessions ; un paiement arrivé sur un créneau repris attend #16 pour son remboursement.
- L'annulation et le remboursement (#17) ; le renouvellement du lien d'annulation depuis « Ma réservation ».
- L'interrupteur de fermeture de la réservation et l'alerte sur les refus de cartes (ADR 0002, 0003).

## Decisions

### 1. Un module de paiement, une interface étroite

`src/paiement/` porte tout ce qui parle au prestataire : la configuration et son garde-fou, le client Stripe, l'ouverture, la relecture et la fermeture d'une session, la confirmation. Le reste de l'application ne voit que trois opérations (`ouvrir`, `lire`, `expirer`) et des issues métier (`payee`, `en-attente`, `fermee`, `injoignable`). C'est le module que la réversibilité de l'ADR 0001 demande de pouvoir récrire seul.

Le client Stripe : `timeout` de 8 s, `maxNetworkRetries: 1`, télémétrie coupée. Le SDK ne réessaie que sans réponse (délai dépassé, connexion coupée), avec la même clé d'idempotence ; la `500` simulée porte `Stripe-Should-Retry: false` et remonte telle quelle.

### 2. Le départ vers le paiement : retenue, puis session

`POST /api/retenues` garde ses contrôles (origine, débit, champs, limites, unicité du créneau en base), puis, la retenue faite :

1. ouvre la session : `mode=payment`, une ligne `price_data` en `eur` de `unit_amount=2000` (constante du serveur), `client_reference_id` et `metadata[reservation]` égaux à la référence opaque de la réservation (aussi dans `payment_intent_data[metadata]`), `locale=fr`, `submit_type=book`, `success_url` et `cancel_url` construites depuis `SITE_URL`, jamais depuis la requête (M9), et la clé d'idempotence `retenue-<référence>` (M6) ;
2. enregistre l'identifiant de session sur la réservation, par une mise à jour conditionnelle sur l'état `retenue` ;
3. rend au navigateur l'adresse `url` de la session, la seule adresse de paiement qu'il suive.

Le libellé de la ligne nomme le créneau et l'heure de fin de la retenue (« Acompte de réservation · Révision complète, jeudi 11 mars 2027 à 14 h 30 · créneau retenu jusqu'à 13 h 22 ») : c'est ce que la page du prestataire affiche au client pendant qu'il paie, et après un refus. Il ne porte aucune coordonnée.

*Alternative écartée* : une page intermédiaire « retenu jusqu'à 13 h 22 » avec un second bouton ; un clic de plus que la maquette, pour une information que la page du prestataire peut porter.

### 3. L'expiration : la retenue fait foi, la session suit

Stripe refuse une session qui expire moins de 30 minutes après sa création. La session est donc créée avec l'expiration la plus courte permise, **31 minutes** après l'horloge réelle du serveur (une minute de marge contre un décalage d'horloge avec le prestataire), puis expirée explicitement (`POST /v1/checkout/sessions/:id/expire`) quand la retenue de 15 minutes se termine. `expires_at` se calcule sur l'horloge réelle, jamais sur l'horloge pilotable de la démonstration : c'est l'horloge du prestataire qui le juge.

La disponibilité ne dépend pas du prestataire : le créneau redevient libre à l'échéance de la retenue, à l'horloge du serveur, comme dans #14. La fermeture de la session est l'affaire de la tâche de fond, chaque minute :

- elle prend les réservations dont la session n'est pas encore fermée et dont la retenue est échue (état `retenue` passé l'échéance, ou déjà `expiree`) ;
- elle expire la session chez le prestataire, **avant** de passer la retenue à `expiree` ;
- si le prestataire répond que la session est déjà payée, le paiement est traité comme au retour du client : la réservation est confirmée, sauf si le créneau a été repris, ce que l'index unique de la base refuse ; ce cas attend le remboursement de #16, journalisé en alerte ;
- si le prestataire ne répond pas, la retenue passe quand même à `expiree` et la session reste à fermer : le passage suivant réessaie. Au pire, la session meurt seule chez le prestataire 16 minutes après la retenue.

Une colonne `session_fermee_le` dit qu'une session est fermée ; les réservations confirmées sortent de la boucle.

En démonstration, le pilotage fait passer la tâche à la demande (`POST /api/pilotage/tache`, 404 hors démonstration), comme le ferait le passage de la minute : le scénario « il est 13 h 22 » règle l'horloge, puis fait passer la tâche.

### 4. Revenir sans payer

`cancel_url` mène à `/reserver/paiement/retour?reference=<référence>`. Le point d'entrée n'agit que pour le navigateur qui porte le cookie de cette réservation : il ferme la session chez le prestataire, passe la retenue à `expiree` avec le motif « retour sans payer », puis redirige vers le récapitulatif du créneau, de nouveau libre. Si la session était déjà payée (le client a payé dans un autre onglet), il mène à la confirmation. Sans le cookie, il ne fait rien et renvoie au calendrier. C'est un `GET` à effet, parce que c'est ainsi que Stripe ramène le client ; son effet se limite à libérer sa propre retenue.

### 5. La panne du prestataire et le délai dépassé

Si l'ouverture de la session échoue (erreur `500`, délai dépassé après le réessai du SDK, connexion refusée), la retenue passe aussitôt à `expiree`, motif « paiement en ligne indisponible », et le navigateur reçoit `503` : la page affiche « Le paiement en ligne est momentanément indisponible » et le téléphone de l'atelier.

Le cas délicat est le délai dépassé alors que le prestataire a créé la session. Deux protections :

- le SDK réessaie une fois sans réponse avec la **même clé d'idempotence** : le prestataire rend la session déjà créée (`Idempotent-Replayed`), et le client part payer normalement ; il n'y a jamais deux sessions pour une retenue ;
- si le réessai échoue aussi, l'adresse de la session n'a jamais quitté le serveur : personne ne peut la payer, et elle meurt seule chez le prestataire. Une `500` est un résultat inconnu (ADR 0001, décision 7) ; elle est rejouée telle quelle sous la même clé, donc on ne la réessaie pas. Si un paiement arrivait malgré tout sur cette session, les avis de #16 le traiteraient comme un paiement tardif.

### 6. La confirmation : relire, vérifier, transition conditionnelle

`success_url` mène à `/reserver/confirmation?session_id={CHECKOUT_SESSION_ID}`. La page :

1. retrouve la réservation par l'identifiant de session enregistré au départ ; un identifiant inconnu ou mal formé mène au même message neutre ;
2. relit la session chez le prestataire, côté serveur (M5) ;
3. confirme seulement si `status=complete`, `payment_status=paid`, `amount_total=2000`, `currency=eur`, `client_reference_id` et `metadata[reservation]` égaux à la référence (M4) ; une session payée qui ne correspond pas lève une alerte dans le journal de l'application, sans coordonnée ;
4. confirme par une seule mise à jour conditionnelle : `etat` dans (`retenue`, `expiree`) et la même session ; elle écrit le paiement (`payment_intent`), l'acompte (2 000, `eur`) et l'instant. Un rechargement, même simultané, ne trouve plus de ligne à mettre à jour : une seule confirmation, une seule ligne de journal.

Rien de `customer_details` n'est lu, gardé ni journalisé (D1, M22). Une erreur du prestataire à la relecture mène à « Paiement en cours de confirmation ».

**Le journal** : le déclencheur de #14 est remplacé pour que la ligne de confirmation porte le montant, la devise et les références du prestataire (session et paiement), et que la ligne d'expiration porte son motif. Une contrainte de la base exige qu'une réservation confirmée ait sa session, son paiement, et un acompte de 2 000 centimes en euros.

### 7. Le lien d'annulation : un jeton émis une fois, au navigateur de la réservation

Le jeton (32 octets aléatoires, 256 bits) naît quand le navigateur qui porte le cookie de la réservation affiche une réservation confirmée qui n'a pas encore de jeton : une mise à jour conditionnelle (`jeton_annulation_hache is null`) garde son empreinte SHA-256 et rend le jeton une seule fois. Une confirmation obtenue ailleurs (autre navigateur, tâche de fond) n'émet donc pas de jeton que personne ne verrait. Le lien est `SITE_URL/annuler#<jeton>` : le fragment ne part ni au serveur ni en référent. La page `/annuler` annonce l'annulation en ligne (#17) et donne le téléphone de l'atelier ; elle n'a besoin d'aucun script. Pour un créneau à moins de 24 h, il n'y a pas d'annulation en ligne : la page invite à appeler l'atelier.

### 8. Les pages

- **Confirmation** (maquettes 4 et 4 sur téléphone) : au navigateur de la réservation, « Votre révision est réservée », le rendez-vous, l'adresse, l'acompte payé avec sa date, les 39 €, la référence courte (dérivée de la référence opaque, `R-XXXX-XX`), le contact, puis la carte du lien d'annulation avec « Copier le lien », « Imprimer ou enregistrer le récapitulatif » et « Ma réservation sur cet appareil ». Ailleurs, un message neutre.
- **Ma réservation** (`/reserver/ma-reservation`, qui remplace la page de la retenue) : elle relit d'abord chez le prestataire la session de la retenue en cours du navigateur. Payée (le client a fermé l'onglet avant d'être ramené), la réservation est confirmée et le lien d'annulation, jamais montré, l'est ici une fois. Encore ouverte (bouton « Précédent », onglet fermé), « Reprendre le paiement » mène à son adresse, celle que le prestataire a rendue. Puis la réservation confirmée à venir, sinon la retenue en cours ou terminée ; un lien « Ma réservation » au pied des pages de la réservation et de l'accueil.
- **Paiement arrivé trop tard** : payée dans la minute qui suit la fin de la retenue, sur un créneau repris entre-temps, la session n'est jamais confirmée ; la page de retour le dit et donne le téléphone de l'atelier, le remboursement automatique venant avec #16. Une session que le prestataire ne connaît pas (404) compte pour fermée, et la tâche de fond prend les sessions les plus récentes d'abord.
- L'impression masque l'en-tête, le pied et les boutons.
- Tout passe par les tokens du design system ; aucune ressource tierce.

### 9. Le garde-fou de branchement (M25)

Au démarrage du serveur, avant la tâche de fond, la configuration du paiement est lue et vérifiée ; en cas de refus, le serveur s'arrête avec un message qui ne contient pas la clé :

- en production (`NODE_ENV=production`), `PAIEMENT_CLE_API` et `SITE_URL` sont exigées ;
- une clé de production (`sk_live_`, `rk_live_`) n'est acceptée que face à l'API de Stripe (`PAIEMENT_API_URL` vide ou `https://api.stripe.com`), avec un `SITE_URL` en HTTPS et sans horloge de démonstration ;
- une clé de démonstration (ni `sk_` ni `rk_`) est refusée face à l'API de Stripe ;
- `PAIEMENT_API_URL` doit être une adresse http ou https.

Les valeurs de démonstration ne ressemblent pas à des clés : `cle-simulee-demonstration`.

### 10. Le simulateur dans la forge, et jamais dans l'image

- **Preview** : `preview.services` démarre `node outils/psp-simule/serveur.mjs`, `preview.attendre` attend son `/sante`. `preview.env` va à la fois aux services et au conteneur de l'application (`--network host`) : il porte les réglages du simulateur (`PSP_SIMULE_PORT`, `PSP_SIMULE_URL_PUBLIQUE`, `PSP_SIMULE_CONTROLES=1` pour les scénarios) et ceux de l'application (`PAIEMENT_API_URL`, `PAIEMENT_CLE_API` de démonstration, `SITE_URL=http://localhost:3000`). Le navigateur de Playwright, dans le même runner, joint la page de paiement sur `localhost:4010`. Les avis restent pour #16.
- **Hébergeur simulé et mode réel** (forge-kit v0.8.0) : `PAIEMENT_CLE_API` rejoint `conteneur.secrets` ; `SITE_URL` et `PAIEMENT_API_URL` sont des `conteneur.variables`, lues dans les variables de l'environnement `production`, exigées en mode réel, où `PAIEMENT_API_URL` vaut `https://api.stripe.com` (une variable GitHub ne peut pas être vide ; le garde-fou la traite comme l'API réelle). Tant que le secret manque, `conteneur.simulation` démarre le simulateur (sans pilotage) avec les mêmes valeurs de démonstration, qui l'emportent sur les variables. Le scénario de fumée ouvre une session, arrive sur la page de paiement, puis revient sans payer : le créneau est libéré.
- **Sur le poste** : Playwright démarre le simulateur à côté de la base PGlite et de la sortie autonome.
- **Jamais dans l'image** : `.dockerignore` exclut `outils/`, le code de l'application n'importe rien de `outils/`, et la sortie autonome n'en trace aucun fichier. Un test le vérifie sur le dépôt et, quand elle existe, sur la sortie autonome construite ; l'E2E vérifie que l'application ne sert aucun point d'entrée du simulateur.

## Risks / Trade-offs

- [Une minute entre la fin de la retenue et la fermeture de la session] → le créneau est libre dès l'échéance ; un paiement dans cette minute confirme la réservation si le créneau est encore libre, sinon il attend le remboursement de #16, signalé par une alerte. La tâche de fond ferme la session avant de libérer.
- [Le prestataire injoignable à la fin de la retenue] → la retenue se termine quand même, la fermeture est réessayée chaque minute, et la session meurt seule 31 minutes après sa création au plus tard.
- [Un `GET` à effet pour le retour sans payer] → limité au navigateur qui porte le cookie de la réservation, et à libérer sa propre retenue.
- [Le jeton perdu si la page de confirmation ne s'affiche pas] → la réservation reste confirmée et visible dans « Ma réservation » ; le renouvellement du lien viendra avec l'annulation (#17).
- [`SITE_URL` et `PAIEMENT_API_URL` oubliées en mode réel] → `forge production` échoue en les nommant, avant tout démarrage ; et le garde-fou refuse de démarrer sans `SITE_URL`.
- [`npx forge essayer`] → il sert l'application sur le port 3200 alors que `SITE_URL` de la preview vise le port 3000 : le retour du prestataire y mène ailleurs, sauf avec `--port 3000`.
- [Le simulateur diffère de Stripe] → libellés de la page (« Retour » au lieu de « Retour à La Bicyclerie Mirabelle »), échelles de temps raccourcies ; l'étape 5 de « Passer au réel » rejoue la suite contre Stripe.

## Migration Plan

1. Une migration ajoute des colonnes nullables, un index unique partiel sur la session, une contrainte sur les réservations confirmées (aucune ne l'est encore), et remplace la fonction du déclencheur du journal ; elle reste compatible avec la version précédente, qui n'écrit pas ces colonnes.
2. La preview démarre le simulateur, joue les migrations dans l'image et les E2E.
3. Après la fusion et l'approbation, l'hébergeur simulé démarre le simulateur et passe les scénarios de fumée.
4. Retour arrière : l'image précédente ignore les nouvelles colonnes ; le déclencheur remplacé reste compatible avec elle.
