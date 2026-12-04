Intention : #16

## Why

Le client peut payer puis fermer son navigateur avant de revenir sur le site, et les avis du prestataire peuvent se perdre, arriver deux fois, dans le désordre, ou être imités par un fraudeur. Il faut que chaque paiement réel confirme sa réservation même sans retour du client, qu'aucun avis faux ou rejoué ne crée ni ne défasse une réservation, et qu'un paiement arrivé après la reprise de son créneau soit remboursé tout seul. C'est la troisième des quatre intentions du besoin #11 ; elle s'appuie sur le paiement de #15.

## What Changes

- Un point d'entrée reçoit les avis signés du prestataire. La signature est vérifiée sur le corps brut, avec une tolérance de 5 minutes ; un avis faux ou trop ancien est refusé sans rien changer. Chaque avis traité est enregistré une fois, sous contrainte de la base : un avis rejoué n'a aucun effet.
- Un avis n'est qu'un signal : l'objet concerné est relu chez le prestataire, puis passe par la même confirmation que la page de retour, avec les mêmes contrôles de montant, de devise et de référence.
- La machine à états s'étend aux états de l'argent : remboursement en cours, remboursée, remboursement en échec, remboursement non demandé, contestée. Les états n'avancent que dans un sens ; un avis qui demanderait un retour en arrière est sans effet et tracé.
- Une vérification auprès du prestataire, toutes les 5 minutes et au démarrage, avec un bail en base, relit les événements depuis son dernier repère et les applique par le même chemin : un avis perdu est rattrapé en 5 minutes au plus.
- Un paiement arrivé après la reprise du créneau est remboursé intégralement et automatiquement, une seule fois ; « Ma réservation » l'explique au client. Un remboursement qui reste en attente ou qui échoue a son état et son alerte.
- Des alertes durables, selon le tableau de l'ADR 0003 : montant inattendu, remboursement non demandé, contestation, remboursement en échec ou en attente, avis refusés en nombre, prestataire en erreur, écarts trouvés par la vérification.
- Les deux tâches de fond publient l'heure de leur dernier passage ; un retard est signalé par le contrôle de santé, sans le faire échouer.
- Le secret des avis rejoint les secrets du conteneur ; le garde-fou du démarrage l'exige en production. La preview et l'hébergeur simulé branchent les avis du simulateur sur l'application.

## Capabilities

### New Capabilities

Aucune.

### Modified Capabilities

- `paiement` : la confirmation sur l'avis signé, le refus des avis faux, anciens ou rejoués, l'ordre, la vérification qui rattrape un avis perdu, le remboursement automatique d'un paiement tardif, les alertes sur l'argent.
- `exploitation` : les deux tâches de fond dans le contrôle de santé, une seule vérification à la fois, le secret des avis dans le garde-fou du démarrage, le point d'entrée des avis une fois en service.

## Hors périmètre

Repris de l'intention :

- L'annulation à l'initiative du client (#17). L'état « annulée et remboursée » qu'elle atteindra est déjà dans la machine à états, pour prouver l'ordre dès maintenant ; l'annulation elle-même n'est pas construite.
- La vue de l'atelier, où Claire décidera d'un remboursement non demandé ou répondra à une contestation.
- Les messages au client par e-mail.
- Les vraies clés et le vrai hébergement.

## Impact

- **Base** : une migration qui ajoute les états de l'argent, les références du remboursement et de la contestation, le registre des avis traités, les alertes, et le repère de la vérification ; le journal trace chaque paiement, demande de remboursement, remboursement, échec et contestation.
- **Points d'entrée** : `POST /api/paiement/avis` ; `/api/sante` expose les deux tâches ; le pilotage de la démonstration fait passer la vérification et lit les alertes (404 hors démonstration).
- **Configuration de la forge** (chemin sensible) : `PAIEMENT_SECRET_AVIS` dans `conteneur.secrets`, et les avis du simulateur branchés sur l'application en preview et en simulation, avec une valeur de démonstration.
- **Pages** : « Ma réservation » explique un paiement tardif remboursé ; la page « Votre paiement est arrivé trop tard » annonce le remboursement automatique.
