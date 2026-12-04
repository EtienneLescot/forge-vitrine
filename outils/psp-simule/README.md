# Prestataire de paiement simulé

Un simulateur à état du sous-ensemble de l'API v1 de Stripe décrit par l'[ADR 0001](../../docs/adr/0001-prestataire-de-paiement.md) : sessions Checkout, page de paiement hébergée, remboursements, événements et avis signés. L'application y branche le SDK officiel `stripe` en changeant seulement l'hôte : le code d'intégration testé est le vrai.

C'est un outil de test. Aucun argent ne circule, aucune carte réelle n'est acceptée, il n'a ni compte ni clé réelle, et il n'est **jamais déployé en production**. Son état vit en mémoire et repart de zéro à chaque démarrage. Il n'a aucune dépendance : `node:http`, `node:crypto` et `node:url`.

## Démarrer

```sh
PSP_WEBHOOK_URL=http://localhost:3000/api/paiement/avis \
PSP_SECRET_WEBHOOK=<valeur de démonstration> \
PSP_SIMULE_CONTROLES=1 \
node outils/psp-simule/serveur.mjs
```

| Variable                            | Rôle                                                                                                        | Par défaut                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------- |
| `PSP_SIMULE_PORT`                   | Port d'écoute                                                                                               | `4010`                    |
| `PSP_SIMULE_HOTE`                   | Adresse d'écoute (`0.0.0.0` dans un conteneur)                                                              | `127.0.0.1`               |
| `PSP_SIMULE_URL_PUBLIQUE`           | Adresse de la page de paiement vue par le navigateur, reprise dans `session.url`                            | `http://localhost:<port>` |
| `PSP_WEBHOOK_URL`                   | Adresse où livrer les avis ; sans elle, les événements sont gardés mais pas livrés                          | aucune                    |
| `PSP_SECRET_WEBHOOK`                | Secret de signature des avis ; plusieurs, séparés par des virgules, pendant une rotation. Requis avec l'URL | aucun                     |
| `PSP_SIMULE_CONTROLES`              | `1` active le pilotage sous `/_simulateur/`                                                                 | inactif                   |
| `PSP_SIMULE_CLE_API`                | Si réglée, seule cette clé est acceptée ; sinon toute clé non vide                                          | aucune                    |
| `PSP_SIMULE_MARCHAND`               | Nom affiché sur la page de paiement                                                                         | `La Bicyclerie Mirabelle` |
| `PSP_SIMULE_VERSION_API`            | `api_version` des événements                                                                                | celle du SDK épinglé      |
| `PSP_SIMULE_REESSAI_MS`             | Premier délai entre deux tentatives de livraison, doublé à chaque fois                                      | `1000`                    |
| `PSP_SIMULE_TENTATIVES`             | Nombre de tentatives de livraison d'un avis                                                                 | `6`                       |
| `PSP_SIMULE_DELAI_REMBOURSEMENT_MS` | Délai avant qu'un remboursement `pending` passe à `succeeded`                                               | `2000`                    |

Santé : `GET /sante` répond `{"statut": "ok"}`.

## Brancher le SDK

```js
import Stripe from "stripe";

const api = process.env.PAIEMENT_API_URL
  ? new URL(process.env.PAIEMENT_API_URL)
  : null;
const stripe = new Stripe(process.env.PAIEMENT_CLE_API, {
  apiVersion: "2026-11-18.endive",
  ...(api && {
    host: api.hostname,
    port: Number(api.port) || (api.protocol === "https:" ? 443 : 80),
    protocol: api.protocol === "https:" ? "https" : "http",
  }),
});
```

Avec `PAIEMENT_API_URL=http://localhost:4010` hors production, et vide en production (ADR 0003). Les avis se vérifient comme avec Stripe : `stripe.webhooks.constructEvent(corpsBrut, entete, secret)`.

## Ce qui est simulé

- **Règles communes** : `Authorization: Bearer <clé>` exigé (`401 authentication_error` sinon, et toujours pour une clé de production) ; paramètres en notation à crochets ; erreurs `{"error": {"type", "code", "message", "param"}}` ; listes paginées par `limit`, `starting_after` et `ending_before` ; un paramètre inconnu est refusé, comme chez Stripe.
- **Idempotence** : même `Idempotency-Key` et mêmes paramètres, la réponse enregistrée est rejouée (en-tête `Idempotent-Replayed: true`), `500` comprise ; mêmes clé et autres paramètres, `400 idempotency_error`. Une requête refusée à la validation n'est pas enregistrée.
- **Points d'entrée** : `POST /v1/checkout/sessions`, `GET /v1/checkout/sessions/:id`, `POST /v1/checkout/sessions/:id/expire`, `POST /v1/refunds`, `GET /v1/refunds/:id`, `GET /v1/refunds?payment_intent=`, `GET /v1/events` (`type`, `types[]`, `created[gte|gt|lte|lt]`), `GET /v1/events/:id`. Le reste répond `404`.
- **Page de paiement** `GET /pay/:id`, en français, avec le bandeau « Paiement simulé — aucune carte réelle n'est débitée » sur chaque écran. Elle demande l'e-mail, le nom, la carte, l'expiration et le CVC. « Retour » mène à `cancel_url`.

| Carte                 | Résultat                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `4242 4242 4242 4242` | Paiement accepté, redirection `303` vers `success_url`, `{CHECKOUT_SESSION_ID}` remplacé         |
| `4000 0027 6000 3184` | Écran 3-D Secure : « Valider » accepte ; « Échouer » refuse et laisse la session ouverte         |
| `4000 0000 0000 0002` | Refus `card_declined` / `generic_decline`, session ouverte, avis `payment_intent.payment_failed` |
| `4000 0000 0000 9995` | Refus `card_declined` / `insufficient_funds`, session ouverte, même avis                         |
| Tout autre numéro     | « Carte inconnue du simulateur »                                                                 |

- **Avis** : `checkout.session.completed`, `checkout.session.expired`, `refund.created`, `refund.updated`, `refund.failed`, `charge.dispute.created`, `payment_intent.payment_failed`. En-tête `Stripe-Signature: t=<horodatage>,v1=<HMAC SHA-256 de "<t>.<corps>">`, une signature par secret ; tout code autre que `2xx` est réessayé avec un délai croissant et une nouvelle signature.

## Le pilotage des tests

Actif seulement avec `PSP_SIMULE_CONTROLES=1`. Corps et réponses en JSON. Le paramètre `type`, quand il est permis, limite la règle au prochain avis de ce type ; sans lui, elle vise le prochain avis.

| Commande                                      | Corps                                                                              | Effet                                                                                                                                                                                                                                                                             |
| --------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /_simulateur/avis/:evt/renvoyer`        | `{}`, `{"horodatage": "origine"}` ou `{"age_secondes": 360}`                       | Relivre l'avis, même identifiant, nouvelle signature ; ou signé à son horodatage d'origine, ou vieilli. Rend le code répondu                                                                                                                                                      |
| `POST /_simulateur/avis/retenir`              | `{"type"?}`                                                                        | Retient le prochain avis, pour en livrer d'autres avant lui                                                                                                                                                                                                                       |
| `POST /_simulateur/avis/liberer`              | `{"id"?}`                                                                          | Livre les avis retenus, ou celui-là                                                                                                                                                                                                                                               |
| `POST /_simulateur/avis/perdre`               | `{"type"?}`                                                                        | Ne livre jamais le prochain avis ; il reste lisible par `GET /v1/events`                                                                                                                                                                                                          |
| `POST /_simulateur/avis/mauvais-secret`       | `{"type"?}`                                                                        | Signe le prochain avis avec un secret inconnu de l'application                                                                                                                                                                                                                    |
| `POST /_simulateur/remboursements/prochain`   | `{"issue": "en_attente"}` ou `{"issue": "echec", "failure_reason"?}`               | Le prochain remboursement reste `pending`, ou échoue avec ce motif                                                                                                                                                                                                                |
| `POST /_simulateur/remboursements/:re/statut` | `{"status": "succeeded" \| "failed" \| "canceled", "failure_reason"?}`             | Termine un remboursement en attente, ou fait passer un `succeeded` à `failed`                                                                                                                                                                                                     |
| `POST /_simulateur/remboursements`            | `{"payment_intent", "amount"?}`                                                    | Crée un remboursement que l'application n'a pas demandé, comme depuis le tableau de bord                                                                                                                                                                                          |
| `POST /_simulateur/contestations`             | `{"payment_intent", "reason"?}`                                                    | Ouvre une contestation (`charge.dispute.created`) ; un remboursement en attente échoue avec `charge_for_pending_refund_disputed`                                                                                                                                                  |
| `POST /_simulateur/pannes`                    | `{"mode": "erreur" \| "lenteur", "delai_ms"?, "methode"?, "chemin"?, "executer"?}` | Le prochain appel à l'API (de cette méthode, sous ce chemin) répond `500`, ou attend `delai_ms` (30 s par défaut, 120 s au plus) après traitement. Avec `executer`, la `500` arrive après l'opération. Une `500` sur un `POST` avec clé d'idempotence est enregistrée sous la clé |
| `GET /_simulateur/requetes?methode=&chemin=`  |                                                                                    | Les requêtes reçues par l'API : méthode, chemin, paramètres, clé d'idempotence, code rendu ; jamais la clé d'API                                                                                                                                                                  |
| `GET /_simulateur/livraisons?attendre=1`      |                                                                                    | Les tentatives de livraison des avis et les avis retenus ; avec `attendre=1`, après la fin des livraisons en cours                                                                                                                                                                |
| `POST /_simulateur/reinitialiser`             | `{}`                                                                               | Oublie tout : sessions, paiements, événements, clés d'idempotence, règles, livraisons                                                                                                                                                                                             |

La `500` simulée porte `Stripe-Should-Retry: false` : le SDK ne la réessaie pas en silence, l'application la voit.

## Limites connues

- `expand` est refusé ; seuls `mode=payment`, la carte, la page hébergée et des articles en `price_data` sont pris en charge.
- Le simulateur n'émet que les sept événements de l'ADR, quand Stripe en émet d'autres (`payment_intent.succeeded`, `charge.*`).
- Les échelles de temps sont raccourcies : réessais des avis en secondes au lieu de trois jours, passage d'un remboursement à `succeeded` après `PSP_SIMULE_DELAI_REMBOURSEMENT_MS`, expiration d'une session vérifiée chaque seconde.
- La fidélité au vrai Stripe se prouve à l'étape 5 de « Passer au réel » de l'ADR 0001 : la suite de bout en bout rejouée contre l'environnement de test de Stripe.

## Tests

`npx vitest run outils` : compatibilité avec le SDK officiel, idempotence, signature, réessais, cartes de test et pilotage, contre un simulateur démarré dans le test.
