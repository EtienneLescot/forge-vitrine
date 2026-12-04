# ADR 0001 : Stripe Checkout comme prestataire de paiement, simulé jusqu'aux vraies clés

- **Statut** : proposé, le 4 décembre 2026 ; revu après la séance d'experts du même jour
- **Besoin** : #11
- **S'appuie sur** : la note de recherche [`docs/recherche/paiement-en-ligne.md`](../recherche/paiement-en-ligne.md) ; les numéros entre crochets renvoient à ses sources
- **Liée à** : [ADR 0002](0002-une-application-avec-serveur-et-base.md), [ADR 0003](0003-hebergement-en-conteneur-et-secrets.md), [modèle de menaces](../securite/modele-de-menaces-paiement.md)

## Contexte

Les clients de La Bicyclerie Mirabelle réserveront une révision en ligne et paieront un acompte de 20 € TTC, déduit du prix de la révision (59 €). L'acompte est remboursé si le client annule au moins 24 h avant son créneau. Claire ne veut jamais voir passer de numéro de carte.

L'opérateur a fixé le cadre de la démonstration : elle s'arrête juste avant les vraies clés et le vrai hébergement. Tout doit être techniquement en place (secrets, avis signés, idempotence, déploiement en conteneur), mais le prestataire et l'hébergeur de production sont **simulés**. Le simulateur doit parler le même langage que le prestataire choisi, pour que le code construit soit le vrai code d'intégration.

## Options

| Option                   | Pour                                                                                                                                                                      | Contre                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Stripe Checkout**      | Page hébergée (SAQ A), 3-D Secure géré ; avis signés avec horodatage anti-rejeu ; idempotence 24 h ; cartes de test documentées ; SDK TypeScript officiel à hôte réglable | Maison mère américaine, transferts sous le Data Privacy Framework ; 1,5 % + 0,25 € par paiement                                                  |
| Mollie                   | Européen ; Cartes Bancaires moins chères (1,2 % + 0,25 €)                                                                                                                 | Avis classiques non signés, avis signés sans horodatage et remboursements en bêta ; idempotence 1 h ; pas de carte de test 3-D Secure documentée |
| Adyen                    | Avis signés HMAC, bibliothèque Node officielle                                                                                                                            | Sur devis, minimum de facturation non publié ; taillé pour les grands comptes                                                                    |
| Payplug                  | Français, 1,5 % + 0,25 € HT                                                                                                                                               | Abonnement de 10 € HT par mois ; notifications non signées ; idempotence non documentée ; pas de SDK Node                                        |
| Pas de paiement en ligne | Aucun frais de prestataire                                                                                                                                                | Ne règle pas les absences, qui sont le problème                                                                                                  |

Le détail sourcé est dans la note de recherche.

## Décision

1. **Stripe, avec la page de paiement hébergée Checkout**, en paiement unique par carte. Le client est redirigé vers la page de Stripe ; aucune donnée de carte ne passe par l'application.
2. **Le montant est fixé par le serveur** : 20,00 € (2 000 centimes), en euros. Il n'est jamais lu depuis le navigateur.
3. **La réservation n'est confirmée que sur la parole du prestataire**, obtenue de deux façons, qui appellent le même traitement idempotent, comme Stripe le recommande [13] :
   - l'avis signé `checkout.session.completed` ;
   - au retour du client sur la page de confirmation, une relecture de la session chez Stripe, côté serveur. L'identifiant présent dans l'adresse de retour n'est qu'un indice : il n'est jamais cru tel quel, et le détail de la réservation ne s'affiche qu'au navigateur qui l'a faite (ADR 0002, « La page de confirmation et le lien d'annulation »).
4. **Un avis n'est qu'un signal.** Sa signature et son horodatage sont vérifiés, son identifiant est dédoublonné, puis l'objet concerné est relu par l'API avant toute décision. L'ordre d'arrivée des avis n'est pas garanti [4] : l'état d'une réservation n'avance que dans un sens, et un échec annoncé (remboursement échoué, contestation) a son propre état (ADR 0002).
5. **La retenue de 15 minutes est tenue par l'application.** Une session Checkout expire au plus tôt 30 minutes après sa création [2] : l'application crée la session avec l'expiration la plus courte permise, et l'expire explicitement quand la retenue de 15 minutes se termine [3]. Si l'expiration échoue parce que le client vient de payer, le paiement est traité ; si le créneau a été repris entre-temps, l'acompte est remboursé automatiquement.
6. **Toute écriture chez le prestataire porte une clé d'idempotence** : la référence de la retenue pour la création de session, la référence de l'annulation pour un remboursement [5]. Un réessai ne crée jamais un second paiement ni un second remboursement.
7. **Une erreur `500` est un résultat inconnu.** Stripe rend la même réponse, `500` comprise, à tout réessai avec la même clé [5] : réessayer ne tranche donc rien. Après une `500` sur un remboursement, l'application relit la liste des remboursements du paiement [44] ; elle ne crée un remboursement, avec une nouvelle clé, que s'il n'en existe aucun.
8. **Une réconciliation périodique** relit chez le prestataire, toutes les 5 minutes :
   - les sessions des réservations en attente de paiement, et des retenues expirées depuis moins de 24 h ;
   - les remboursements non terminés, y compris ceux restés en attente faute de solde [42] ;
   - les remboursements des réservations payées, jusqu'à 30 jours après le créneau, pour repérer un remboursement fait hors de l'application, par exemple depuis le tableau de bord de Stripe ;
   - les contestations, par les événements `charge.dispute.created` lus depuis le dernier passage [43] ; une réservation reste surveillée jusqu'à 120 jours après son créneau, car pour un rendez-vous payé d'avance le délai de contestation court à partir de la date du rendez-vous [47].

   Après une restauration de la base, elle relit en plus les événements depuis l'instant de la sauvegarde ; Stripe les garde 30 jours [43] (ADR 0003).

9. **Ce que Stripe recueille ne revient pas dans l'application.** L'application n'envoie au prestataire que le montant et une référence opaque. Stripe demande lui-même l'e-mail du payeur sur sa page [2], traite des données de l'appareil pour la lutte contre la fraude [14], et renvoie ces coordonnées dans le champ `customer_details` de la session [41]. L'application ne garde ni ne journalise `customer_details`, ni le corps brut d'un avis.
10. **Le SDK officiel `stripe` pour Node, version épinglée**, avec la version d'API épinglée. L'hôte, le port et le protocole du SDK se règlent [15] : c'est ce qui branche le simulateur sans changer le code.

## Ce qui est réel, ce qui est simulé

| Élément                                                       | Dans la démonstration                                                        | En production réelle                                            |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Le code d'intégration (appels à l'API, vérification des avis) | **Réel** : SDK officiel de Stripe, mêmes appels, mêmes vérifications         | Identique                                                       |
| L'API du prestataire                                          | **Simulée** : un simulateur compatible avec le sous-ensemble ci-dessous      | `api.stripe.com`                                                |
| La page de paiement hébergée                                  | **Simulée**, marquée « paiement simulé » sur chaque écran                    | La page Checkout de Stripe                                      |
| Les avis signés                                               | **Réels dans leur forme** : signés par le simulateur avec le même algorithme | Signés par Stripe                                               |
| Les cartes                                                    | Les numéros de test publiés par Stripe [6] ; aucun argent ne circule         | Les cartes réelles des clients                                  |
| La clé d'API et le secret des avis                            | Des valeurs de démonstration, qui ne sont pas des secrets                    | Des secrets dans l'environnement GitHub `production` (ADR 0003) |
| Le compte du marchand                                         | Aucun                                                                        | Le compte Stripe de l'atelier, vérifié par Stripe               |

Le simulateur officiel de Stripe ne convient pas : stripe-mock est sans état, ses réponses sont figées et il ne cherche pas à reproduire le comportement de l'API [16]. Il faut donc un simulateur à état, construit par ailleurs à partir de cet ADR.

## Le sous-ensemble que le simulateur doit couvrir

Le simulateur imite l'API v1 de Stripe à la version d'API épinglée par l'application, pour ces seuls usages. Tout le reste peut répondre `404`.

### Règles communes

- **Authentification** : `Authorization: Bearer <clé>`. Une clé inconnue reçoit `401` avec une erreur de type `authentication_error`. L'en-tête `Stripe-Version` est accepté.
- **Format** : requêtes `application/x-www-form-urlencoded` avec la notation à crochets du SDK (`line_items[0][quantity]=1`) ; réponses JSON avec `object`, `id`, `created` et `livemode: false` ; listes au format `{"object": "list", "data", "has_more"}`, paginées par `limit` et `starting_after`.
- **Erreurs** : corps `{"error": {"type", "code", "message", "param"}}`, codes `400`, `401`, `404` et `500`.
- **Idempotence** [5] : tout `POST` accepte `Idempotency-Key`. Même clé et mêmes paramètres : la réponse enregistrée est rendue, code et corps, **`500` comprise**. Même clé et paramètres différents : `400` de type `idempotency_error`. Clés gardées au moins 24 h.

### Points d'entrée

| Point d'entrée                               | Paramètres et comportement à reproduire                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/checkout/sessions` [2]             | `mode=payment` ; `line_items[0][price_data][currency]=eur`, `[unit_amount]`, `[product_data][name]`, `line_items[0][quantity]` ; `success_url` contenant `{CHECKOUT_SESSION_ID}`, remplacé au retour ; `cancel_url` ; `client_reference_id` ; `metadata[...]` ; `payment_intent_data[metadata][...]` ; `expires_at` entre 30 min et 24 h après la création, sinon `400` ; `locale=fr` ; `submit_type=book`. Réponse : `status: open`, `payment_status: unpaid`, `url` de la page simulée, `amount_total`, `currency`, `expires_at`, `payment_intent: null`, `customer_details: null`. |
| `GET /v1/checkout/sessions/{id}` [41]        | `status` : `open`, `complete` ou `expired` ; `payment_status` : `unpaid` ou `paid` ; `payment_intent` renseigné une fois payé ; `amount_total`, `currency`, `client_reference_id`, `metadata` ; une fois payé, `customer_details` avec l'e-mail et le nom saisis sur la page simulée, **différents** de ceux du formulaire de l'atelier, pour que les tests prouvent qu'ils ne fuient pas.                                                                                                                                                                                            |
| `POST /v1/checkout/sessions/{id}/expire` [3] | Une session `open` passe à `expired` et émet `checkout.session.expired` ; sa page affiche « session expirée ». Sur toute autre session : `400`. Le paiement et l'expiration d'une même session sont atomiques : l'un des deux gagne.                                                                                                                                                                                                                                                                                                                                                  |
| `POST /v1/refunds` [8]                       | `payment_intent` ; `amount` facultatif, par défaut le reste à rembourser ; `reason=requested_by_customer` ; `metadata[...]`. Refus `400` si le paiement est déjà entièrement remboursé ou si le montant dépasse le reste. Réponse : `status` `pending`, puis `succeeded` ou `failed` avec `failure_reason` [7].                                                                                                                                                                                                                                                                       |
| `GET /v1/refunds/{id}` [7]                   | L'état courant du remboursement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET /v1/refunds?payment_intent=…` [44]      | Les remboursements d'un paiement, du plus récent au plus ancien, y compris ceux créés hors de l'application.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `GET /v1/events` [43]                        | `types[]`, `created[gte]`, `limit`, `starting_after` ; événements gardés 30 jours.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### La page de paiement simulée

Servie à l'adresse `url` de la session, en français, avec un bandeau permanent « Paiement simulé : aucune carte réelle n'est débitée ». Elle affiche le nom de l'atelier, le libellé et le montant, et demande l'e-mail et le nom du titulaire, comme Checkout. Elle accepte les numéros de test publiés par Stripe [6] :

| Carte                 | Résultat                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `4242 4242 4242 4242` | Paiement accepté : session `complete`, `paid` ; redirection vers `success_url`                                |
| `4000 0027 6000 3184` | Défi 3-D Secure : « Valider » accepte le paiement ; « Échouer » affiche un refus et laisse la session ouverte |
| `4000 0000 0000 0002` | Refus `card_declined`, motif `generic_decline` ; la session reste ouverte, le client peut réessayer           |
| `4000 0000 0000 9995` | Refus `card_declined`, motif `insufficient_funds` ; la session reste ouverte                                  |
| Tout autre numéro     | « Carte inconnue du simulateur »                                                                              |

Le bouton de retour mène à `cancel_url`. Une session expirée affiche « Cette session de paiement a expiré ».

### Les avis

- **Événements** [9] : `checkout.session.completed`, `checkout.session.expired`, `refund.created`, `refund.updated`, `refund.failed`, `charge.dispute.created`, et `payment_intent.payment_failed`, que la page simulée émet à chaque carte refusée : c'est la source de l'alerte sur les cartes refusées (ADR 0003).
- **Enveloppe** : `id`, `object: event`, `type`, `created`, `api_version`, `livemode: false`, `data.object`, instantané complet de l'objet.
- **Signature** [4] : en-tête `Stripe-Signature: t=<horodatage>,v1=<signature>`, où la signature est le HMAC SHA-256, en hexadécimal, de la chaîne `<horodatage>.<corps brut>` avec le secret de l'endpoint. Pendant une rotation, une signature `v1` par secret actif.
- **Livraison** : `POST` JSON vers l'adresse configurée ; tout code autre que `2xx` déclenche des réessais avec un délai croissant, sur une échelle de temps raccourcie pour les tests ; nouvelle signature et nouvel horodatage à chaque tentative [4].

### Le pilotage des tests

Hors du sous-ensemble de Stripe, sous un préfixe à part, et absent en production puisque Stripe ne l'a pas :

- renvoyer un avis déjà livré (même identifiant, nouvelle signature) ;
- renvoyer un avis avec son horodatage d'origine, vieux de plus de 5 minutes ;
- retenir un avis pour en livrer un autre avant lui ;
- ne jamais livrer un avis ;
- livrer un avis signé avec un mauvais secret ;
- garder un remboursement en `pending` aussi longtemps que voulu, le faire échouer avec un `failure_reason` choisi, ou le faire passer de `succeeded` à `failed`, comme Stripe peut le faire jusqu'à 30 jours plus tard [42] ;
- créer un remboursement que l'application n'a pas demandé, comme depuis le tableau de bord ;
- ouvrir une contestation sur un paiement ;
- faire répondre l'API en `500`, ou trop lentement, à l'appel suivant ; une `500` sur un `POST` avec clé d'idempotence est enregistrée sous cette clé, comme chez Stripe ;
- lister les requêtes reçues, pour les vérifier dans les tests.

## Passer au réel

Le code d'intégration ne change pas. Les règles métier peuvent changer après l'avis du juriste : chaque changement passera alors par une intention. La mise en service réelle reste **interdite** tant que ces étapes ne sont pas faites, dans cet ordre :

1. **Juridique** (hors code) : faire valider par un juriste les conditions générales, la qualification de l'acompte et la règle des 24 h face au droit de rétractation ; faire trancher par l'expert-comptable la TVA des acomptes conservés. Voir la note de recherche, sections 5 à 7.
2. **Les intentions manquantes**, chacune cadrée puis construite : la confirmation de la réservation par e-mail, support durable exigé par la loi (note de recherche, section 7) ; la fonction de rétractation en ligne ; la vue de l'atelier (ADR 0002, « Les gestes de l'atelier »).
3. **Données personnelles** (hors code) : Claire valide les durées de conservation, tient le registre, relit la mention d'information ; un contrat de sous-traitance est signé avec l'hébergeur ; une procédure répond aux demandes d'accès et d'effacement (modèle de menaces, D2 à D5).
4. **Le compte** : Claire ouvre le compte Stripe de l'atelier et passe la vérification de l'entreprise. Les accès au tableau de bord sont nominatifs, avec authentification forte et rôles minimaux ; un changement du compte de versement déclenche une alerte ; le rythme des versements garde une réserve sur le solde pour les remboursements [42].
5. **Les clés de test** : l'opérateur crée, dans l'environnement de test de Stripe, une clé d'API limitée aux sessions Checkout, aux remboursements et à la lecture des événements [10], et un endpoint d'avis pour les sept événements ; on rejoue toute la suite de bout en bout contre Stripe, ce qui prouve la fidélité du simulateur.
6. **Les clés de production** : l'opérateur crée la clé limitée de production et l'endpoint d'avis de production à l'adresse publique de l'application ; une politique d'accès limite la clé aux adresses de sortie de l'hébergeur, si elles sont fixes [10] (ADR 0003).
7. **Les secrets** : l'opérateur les dépose dans l'environnement GitHub `production` et vide `PAIEMENT_API_URL` (ADR 0003).
8. **La mise en service** passe par la porte habituelle : approbation de l'environnement `production` par l'opérateur.

## Conséquences

- **Positives** : aucune donnée de carte chez l'atelier (SAQ A) ; 3-D Secure géré par Stripe ; chaque garantie (signature, rejeu, idempotence, ordre, perte, échec de remboursement) se prouve par un test contre le simulateur ; coût de 0,55 € par acompte, sans abonnement [1].
- **Négatives** : des données partent chez un prestataire dont la maison mère est américaine [14]. L'application limite ce qu'elle envoie, mais Stripe recueille lui-même l'e-mail, le nom du titulaire et des données de l'appareil : la mention d'information le dit. Le simulateur est un composant de plus à tenir fidèle à Stripe ; l'étape 5 de « Passer au réel » le vérifie.
- **Frais à connaître** : un remboursement ne rend pas les frais initiaux, soit 0,55 € perdus par annulation remboursée ; un litige coûte 20 € [1].
- **Réversibilité** : les appels au prestataire passent par un seul module de l'application. Mollie est l'option de repli ; y passer demanderait de récrire ce module et le simulateur, pas le reste de l'application.
