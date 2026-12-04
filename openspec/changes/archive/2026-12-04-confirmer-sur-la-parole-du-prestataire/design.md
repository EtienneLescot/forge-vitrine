# Design

## Context

Voir `proposal.md` pour le pourquoi. #15 a livré la session Checkout avec une clé d'idempotence par retenue, la confirmation au retour du client (relecture de la session, contrôles de montant, de devise et de référence, transition conditionnelle), la tâche de fond qui ferme les sessions des retenues échues, « Ma réservation », le garde-fou de branchement, et la page « Votre paiement est arrivé trop tard » pour un paiement sur un créneau repris. Le simulateur (`outils/psp-simule/`) signe et livre les avis, et son pilotage sait les perdre, les retenir, les rejouer, les vieillir, les signer avec un mauvais secret, créer un remboursement non demandé, ouvrir une contestation, garder un remboursement en attente ou le faire échouer. L'ADR 0001 (décisions 3 à 9), l'ADR 0002 (états, avis traités une fois, journal, baux), l'ADR 0003 (tableau des alertes) et le modèle de menaces (M1, M2, M3, M4, M6, M7, M10, M18, M21, M22, M27) fixent le cadre.

## Goals / Non-Goals

**Goals :**

- Une seule confirmation, partagée par la page de retour, l'avis et la vérification : mêmes contrôles, même transition conditionnelle.
- Authenticité, rejeu, ordre, perte, idempotence de l'argent : chaque garantie prouvée contre le simulateur, avec le SDK officiel.
- Un remboursement automatique, une seule fois, pour un paiement tardif ; des états et des alertes pour ce qui tourne mal.

**Non-Goals :**

- L'annulation par le client (#17) : l'état « annulée et remboursée » est dans la machine (confirmée vers remboursement en cours, motif « annulation par le client », puis remboursée), prouvé par un test d'intégration qui fait la transition lui-même.
- La vue de l'atelier, ses gestes (garder ou annuler après un remboursement non demandé, « remboursée hors de l'application »), et l'affichage des alertes.
- Les alertes sur les refus de cartes et sur le taux d'erreur des appels au prestataire (ADR 0003) : elles ne dépendent pas des avis de paiement et restent pour plus tard.

## Decisions

### 1. Le point d'entrée des avis

`POST /api/paiement/avis` lit le corps brut (`request.text()`) et l'en-tête `Stripe-Signature`, puis appelle `stripe.webhooks.constructEvent(corps, entete, secret, 300)` du SDK officiel : HMAC SHA-256 comparé à temps constant, tolérance de 5 minutes sur l'horodatage signé, à l'horloge réelle du serveur.

- Signature fausse, absente ou trop ancienne : `400`, aucun accès à la base, une ligne de journal sans le corps. Les refus sont comptés en mémoire sur une heure glissante ; au quatrième, une alerte « avis refusés » part, une fois par heure au plus. Le compteur est en mémoire, borné aux quatre derniers refus, et l'alerte d'une heure n'est écrite qu'une fois : une rafale de faux avis ne se traduit pas en écritures dans la base. Un corps annoncé de plus de 256 Ko est refusé sans être lu.
- Sans `PAIEMENT_SECRET_AVIS` (poste sans paiement configuré), `503` : rien n'est traité. En production, le garde-fou du démarrage l'exige (décision 9).
- Avis authentique : traité (décision 2), puis `200`. Une erreur pendant le traitement (prestataire injoignable à la relecture) rend `500` : le prestataire réessaiera, et la vérification le rattrapera.

### 2. Le registre des avis traités : un avis, un effet

Une table `avis_traites` garde l'identifiant de chaque événement traité (clé primaire), son type, son instant chez le prestataire, l'instant du traitement, la source (`avis` ou `verification`), la réservation concernée et l'effet, dans un vocabulaire fermé (« confirmation », « paiement tardif, remboursement demandé », « sans effet : réservation déjà remboursée », « non suivi »…). Jamais le corps de l'avis. Comme le journal, elle ne se modifie ni ne s'efface (déclencheurs).

Le traitement suit l'ordre : (1) l'identifiant est-il déjà au registre ? Alors `200` sans rien faire ; (2) traiter ; (3) inscrire l'identifiant (`on conflict do nothing`). Inscrire après le traitement garantit qu'un avis dont le traitement a échoué sera repris. Deux livraisons simultanées du même avis peuvent toutes deux traiter : l'effet reste unique, parce que chaque changement d'état est une mise à jour conditionnelle, chaque remboursement porte une clé d'idempotence, et chaque alerte une clé d'unicité. Le registre est la trace des avis sans effet que demande l'ADR 0002.

### 3. L'avis n'est qu'un signal : la vérité est relue

| Événement                                          | Ce qui est relu chez le prestataire                                  | Ce qui suit                                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `checkout.session.completed`                       | La session (`GET /v1/checkout/sessions/:id`)                         | La confirmation de #15, étendue au paiement tardif (décision 5)                                 |
| `refund.created`, `refund.updated`, `refund.failed` | Les remboursements du paiement (`GET /v1/refunds?payment_intent=`)   | Le rapprochement des remboursements (décision 6)                                                |
| `charge.dispute.created`                           | L'événement lui-même (`GET /v1/events/:id`), le simulateur n'ayant pas de lecture des contestations | « Contestée » et alerte à Claire (décision 7)                                                   |
| Les autres                                         | Rien                                                                 | Inscrits au registre, « non suivi »                                                             |

La réservation est retrouvée par la session ou par le paiement enregistrés chez elle, jamais par le seul contenu de l'avis. Un paiement qui ne correspond à aucune réservation lève une alerte « écart » à l'opérateur.

### 4. La machine à états

| De                                                                        | Vers                      | Déclencheur                                                                                    |
| ------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------- |
| (aucun)                                                                   | retenue                   | départ vers le paiement (#14)                                                                  |
| retenue                                                                   | confirmée                 | paiement relu : payé, 2 000 centimes, euros, cette réservation                                 |
| retenue                                                                   | expirée                   | fin de la retenue, retour sans payer, prestataire en panne (#14, #15)                          |
| expirée                                                                   | confirmée                 | paiement tardif, créneau encore libre (#15)                                                    |
| expirée                                                                   | remboursement en cours    | paiement tardif, créneau repris ; motif « paiement tardif »                                    |
| confirmée                                                                 | remboursement en cours    | annulation, motif à l'appui (#17, vue de l'atelier) ; seulement la transition, ici             |
| confirmée                                                                 | remboursement non demandé | un remboursement que le site n'a pas demandé                                                   |
| remboursement en cours                                                    | remboursée                | le prestataire confirme le remboursement                                                       |
| remboursement en cours, remboursée                                        | remboursement en échec    | le prestataire annonce un échec, même après un succès                                          |
| confirmée, remboursement en cours, remboursée, remboursement en échec, remboursement non demandé | contestée | une contestation du paiement                                                                  |

« Annulée et remboursée » est l'état « remboursée » avec le motif « annulation par le client » ; « Ma réservation » nomme l'état selon le motif. Le déclencheur `reservations_transition_permise` de la base refuse toute autre transition, quel que soit le code qui lui parle. Le code n'écrit que des mises à jour conditionnelles sur l'état attendu : un avis tardif « paiement réussi » sur une réservation remboursée ne trouve aucune ligne à mettre à jour, et le registre l'inscrit « sans effet ».

**Qui tient le créneau.** Une colonne `tient_le_creneau`, calculée par le même déclencheur, dit si la réservation occupe son créneau : vrai pour retenue, confirmée et remboursement non demandé (le créneau reste réservé jusqu'à la décision de l'atelier, M21) ; pour contestée, la valeur de l'état précédent (une réservation confirmée contestée garde son créneau ; un paiement tardif contesté n'en a jamais eu) ; faux sinon. Un nouvel index unique partiel sur le créneau, `where tient_le_creneau`, remplace l'ancien comme arbitre de la retenue ; l'ancien (`etat in ('retenue', 'confirmee')`) reste, pour la version précédente de l'application, et sera retiré dans un changement suivant. Le calendrier compte comme pris un créneau dont la réservation le tient, sauf une retenue échue.

### 5. Le paiement tardif : rembourser une seule fois

La confirmation de #15 passe la retenue à « confirmée » par une mise à jour conditionnelle ; sur un créneau repris, l'index unique la refuse. Elle fait alors, dans le même appel :

1. une mise à jour conditionnelle (`etat = 'expiree'` et la même session) vers « remboursement en cours », motif « paiement tardif », avec le paiement et l'acompte relus. Une seule des voies concurrentes (avis, vérification, retour du client) la gagne ; le journal reçoit une ligne « paiement tardif » avec 20,00 €, la session et le paiement ;
2. la demande de remboursement, que toute voie qui voit la réservation « remboursement en cours » sans remboursement enregistré peut faire, et que la vérification relance :
   - relire les remboursements du paiement chez le prestataire. S'il en existe un de l'acompte entier, il est adopté : aucun nouveau n'est créé (un échec n'est jamais relancé, ADR 0002). S'il n'en existe qu'un partiel, rien n'est remboursé en double : une alerte « écart » laisse la décision à l'opérateur ;
   - sinon, `POST /v1/refunds` du montant entier, `reason=requested_by_customer`, `metadata[reservation]`, avec la clé d'idempotence `remboursement-<référence>-<essai>`. Deux voies simultanées envoient la même clé : le prestataire ne crée qu'un remboursement ;
   - une `500` ou une absence de réponse est une issue inconnue (ADR 0001, décision 7) : l'essai est incrémenté, et le passage suivant relit d'abord la liste ; il ne crée, avec la nouvelle clé, que s'il n'en existe aucun ;
   - l'identifiant du remboursement est enregistré par une mise à jour conditionnelle (`remboursement is null`) ; le journal reçoit une ligne « demande de remboursement » avec le paiement et le remboursement.

Le client lit sur la page de retour que son paiement est arrivé trop tard et que l'acompte lui est remboursé automatiquement ; « Ma réservation » l'explique, maquette « annulation remboursée » reprise : le paiement reçu après la fin de la retenue, le créneau réservé entre-temps, le remboursement demandé puis effectué, le crédit sous 5 à 10 jours ouvrés. La réservation de l'autre client n'est jamais touchée.

### 6. Le rapprochement des remboursements

Pour un paiement, la liste relue des remboursements est comparée à la réservation :

- **le remboursement du site** (identifiant enregistré, ou adopté par la décision 5) : `pending` laisse « remboursement en cours » ; `succeeded` passe à « remboursée » ; `failed` ou `canceled` passe à « remboursement en échec », avec le motif du prestataire, et une alerte « remboursement en échec » à Claire et à l'opérateur. Un succès suivi d'un échec passe de « remboursée » à « remboursement en échec ». Un remboursement en attente depuis plus de 7 jours lève l'alerte « remboursement en attente » (vérification, décision 8).
- **un remboursement que le site n'a pas demandé** sur une réservation confirmée : « remboursement non demandé », identifiant et montant enregistrés, alerte à Claire et à l'opérateur, créneau gardé. Si l'avis du remboursement arrive avant celui du paiement, il ne trouve aucune réservation et laisse une alerte « écart » ; la confirmation qui suit rapproche alors les remboursements du paiement, et Claire est alertée quand même.

### 7. La contestation

L'événement `charge.dispute.created`, relu chez le prestataire, fait passer la réservation à « contestée » depuis tout état où l'acompte a été encaissé, quelle que soit la date du créneau. L'alerte « contestation » part à Claire sur l'avis lui-même, même si la transition est déjà faite ou impossible, avec le délai de réponse du réseau rappelé dans le geste.

### 8. La vérification auprès du prestataire

Une seconde tâche de fond, `verification-du-prestataire`, toutes les 5 minutes et au démarrage, dans le processus de l'application :

- **un bail en base** (table `baux`, la même que la tâche de #14, généralisée par nom) : 15 minutes, renouvelé à chaque passage par son titulaire, repris par une autre instance à échéance. Deux instances au même instant : une seule passe ;
- **un repère** (`baux.repere`) : l'instant chez le prestataire du dernier événement lu. Elle liste les événements des cinq types suivis depuis le repère moins 10 minutes de chevauchement (`created[gte]`, pagination complète du SDK), au premier passage depuis 3 jours, et les applique du plus ancien au plus récent par le chemin des avis (décisions 2 et 3) ; ceux déjà au registre sont ignorés. Le repère avance au plus récent événement lu ;
- **un écart** : un événement appliqué par la vérification n'avait pas été apporté par un avis. Il est inscrit au registre avec la source `verification` et lève l'alerte « écart » à l'opérateur ;
- elle relance les remboursements à demander (décision 5) et signale les remboursements en attente depuis plus de 7 jours ;
- **un élément qui échoue n'arrête pas le passage** : les autres événements et remboursements sont traités, le repère s'arrête au plus ancien événement en échec, que le passage suivant reprend ; au deuxième passage de suite en échec, l'alerte « prestataire en erreur » ou « vérification en erreur » part ;
- **le prestataire en erreur** : le passage note l'issue « prestataire en erreur » et compte les passages de suite en erreur ; au deuxième, l'alerte « prestataire en erreur » part. Un refus `401` ou `403` lève aussitôt l'alerte « refus du prestataire ».

En démonstration, `POST /api/pilotage/tache?nom=verification` la fait passer à la demande (404 hors démonstration), comme `POST /api/pilotage/tache` le fait pour l'entretien. Le libellé d'avis de #15 est inchangé.

### 9. Les alertes

Une alerte a un type, un destinataire, un geste attendu, l'instant, la référence de la réservation et les références du prestataire ; jamais de coordonnée, ni de corps d'avis, ni de montant saisi par le client.

| Type                        | Seuil                              | Destinataire          | Geste attendu (ADR 0003)                                                                    |
| --------------------------- | ---------------------------------- | --------------------- | ------------------------------------------------------------------------------------------- |
| montant inattendu           | dès le premier                     | opérateur             | lire le paiement chez le prestataire ; rembourser si besoin                                 |
| avis refusés                | plus de 3 en une heure             | opérateur             | vérifier le secret des avis, chercher une tentative de falsification                        |
| écart                       | dès le premier                     | opérateur             | lire l'écart : avis perdu, ou paiement sans réservation                                     |
| remboursement non demandé   | dès le premier                     | Claire et l'opérateur | vérifier qu'il vient de l'atelier ; garder ou annuler ; sinon, clé compromise               |
| remboursement en attente    | plus de 7 jours                    | Claire et l'opérateur | recharger le solde ou attendre ; ne jamais rembourser autrement                             |
| remboursement en échec      | dès le premier                     | Claire et l'opérateur | rembourser autrement et l'enregistrer ; si contestation, y répondre                         |
| contestation                | dès la première, sur l'avis        | Claire                | répondre dans le tableau de bord du prestataire, sous 7 à 21 jours                          |
| prestataire en erreur       | deux passages de suite             | opérateur             | consulter l'état du prestataire ; rien à redémarrer                                         |
| refus du prestataire        | dès le premier (`401`, `403`)      | opérateur             | vérifier la clé, sa rotation, la politique d'accès                                          |
| tâche en retard             | deux périodes sans passage         | opérateur             | lu par la supervision de l'hébergeur dans le contrôle de santé (décision 10)                |

**La forme la plus simple qui soit honnête** : chaque alerte est (1) une ligne de journal structurée, `ALERTE {"type", "destinataires", "geste", "reservation", "references"}`, que l'hébergeur simulé garde dans ses journaux et que l'hébergeur réel transmettra à son outil de supervision ; (2) une ligne de la table `alertes`, avec une clé d'unicité (par exemple `contestation:<dp_…>`) : rejouée, elle n'est enregistrée qu'une fois. L'opérateur les lit dans les journaux de l'hébergeur, ou dans la table ; la vue de l'atelier les affichera. En démonstration, `GET /api/pilotage/alertes` les rend (404 hors démonstration). Il n'y a pas d'e-mail.

### 10. Le contrôle de santé

`/api/sante` garde sa réponse et son code : `200` dès que la base répond. Il expose l'entretien (`tache`, inchangé) et la vérification (`verification`) : dernier passage, issue (`ok`, `erreur`, `prestataire en erreur`), en retard après deux périodes. Un retard ou une erreur du prestataire ne change pas le code : une panne du prestataire ne fait ni redémarrer l'application ni tomber l'accueil.

### 11. Le journal des opérations

Le déclencheur du journal est remplacé, compatible avec la version précédente. Il écrit une ligne à chaque changement d'état et à l'enregistrement du remboursement du site, avec des champs fermés :

| Ligne                        | Montant      | Références du prestataire | Motif                                       |
| ---------------------------- | ------------ | ------------------------- | ------------------------------------------- |
| paiement tardif              | 20,00 €      | session, paiement         | payé après la reprise du créneau            |
| annulation                   | aucun        | paiement                  | motif de l'annulation                       |
| demande de remboursement     | 20,00 €      | paiement, remboursement   | motif du remboursement                      |
| remboursement                | 20,00 €      | paiement, remboursement   | motif du remboursement                      |
| échec du remboursement       | aucun        | paiement, remboursement   | code d'échec du prestataire                 |
| remboursement non demandé    | son montant  | paiement, remboursement   | remboursement fait hors du site             |
| contestation                 | 20,00 €      | paiement, contestation    | code de motif du prestataire                |

### 12. Le branchement

- **Le secret** : `PAIEMENT_SECRET_AVIS`, dans `conteneur.secrets` (le mode réel l'exige ; sans lui, l'hébergeur simulé prend le relais). Le garde-fou du démarrage refuse la production sans lui, sans jamais l'afficher.
- **La preview et l'hébergeur simulé** (`--network host`) : `preview.env` et `conteneur.simulation.env` donnent la même valeur de démonstration, `secret-avis-demonstration`, à l'application (`PAIEMENT_SECRET_AVIS`) et au simulateur (`PSP_SECRET_WEBHOOK`), et `PSP_WEBHOOK_URL=http://localhost:3000/api/paiement/avis`. La valeur ne ressemble à aucune clé réelle.
- **Le poste** : Playwright donne les mêmes réglages au simulateur (port 4410) et à l'application (port 3140).
- **Fumée** : le point d'entrée des avis refuse une requête non signée (`400`), sans carte, sur l'hébergeur simulé.

## Risks / Trade-offs

- [Une vérification qui suit un avis en cours de livraison le compte comme écart] → toutes les 5 minutes, contre des avis livrés en secondes : rare, et l'alerte dit « à lire ». L'effet reste unique.
- [Le compteur des avis refusés vit en mémoire] → il repart de zéro au redémarrage et ne compte qu'une instance ; il protège la base d'une rafale de faux avis.
- [Une contestation sur une réservation à venir garde le créneau] → choix prudent : l'atelier décide, comme pour un remboursement non demandé.
- [Les remboursements en attente faute de solde chez le vrai prestataire durent jusqu'à 45 jours] → l'état reste « remboursement en cours », l'alerte part à 7 jours, et le geste n'est jamais de rembourser autrement.
- [Le repère de la vérification après une longue panne] → les événements restent 30 jours chez le prestataire ; au-delà de 3 jours sans passage, la procédure de restauration de l'ADR 0003 s'applique.

## Migration Plan

1. Une migration ajoute les colonnes (toutes nullables ou avec défaut), `tient_le_creneau` calculée pour l'existant, le nouvel index unique partiel à côté de l'ancien, les nouveaux états dans la contrainte, les tables `avis_traites` et `alertes`, le repère et le compteur d'erreurs des baux, et remplace les déclencheurs de transition et de journal.
2. Compatibilité : la version précédente n'écrit aucune des nouvelles colonnes, ses transitions restent permises, son arbitre de retenue (l'ancien index) existe toujours, et elle ignore les nouvelles tables.
3. La preview démarre le simulateur avec ses avis branchés, joue les migrations dans l'image et les E2E ; après la fusion et l'approbation, l'hébergeur simulé passe les scénarios de fumée.
