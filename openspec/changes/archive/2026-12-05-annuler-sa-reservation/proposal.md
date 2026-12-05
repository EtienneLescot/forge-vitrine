Intention : #17

## Why

Un client empêché doit pouvoir libérer son créneau à temps, pour qu'un autre en profite, sans appeler l'atelier. Aujourd'hui, le lien d'annulation montré à la confirmation mène à une page qui annonce l'annulation pour plus tard. C'est la dernière des quatre intentions du besoin #11 : elle s'appuie sur le lien d'annulation de #15 et sur les remboursements, l'état de l'argent, la vérification et les alertes de #16.

## What Changes

- La page du lien d'annulation lit le jeton dans le fragment de l'adresse, dans le navigateur, et demande au serveur quoi afficher. L'ouvrir n'annule rien : l'annulation part seulement sur le geste « Annuler et être remboursé de 20 € ». Un aperçu de messagerie, sans script, ne change rien.
- La règle des 24 h, à l'horloge du serveur, en durée absolue : à 24 h pile ou plus, l'annulation est acceptée ; à moins de 24 h, elle est refusée avec « L'annulation en ligne n'est plus possible », pourquoi, et le bouton pour appeler l'atelier. Aucun texte ne dit que l'acompte est perdu.
- Acceptée, l'annulation est une seule transition conditionnelle vers « remboursement en cours », motif « annulation par le client » : le créneau est de nouveau proposé aussitôt, et le remboursement intégral de 20 € part vers la carte utilisée, par le chemin des remboursements de #16, avec une clé d'idempotence propre à l'annulation. Un double clic ou deux demandes simultanées ne remboursent qu'une fois.
- Le jeton meurt à l'usage et au début du créneau. Un lien inventé, déjà utilisé ou échu affiche la même page générique, sans aucune information sur une réservation.
- Sur le navigateur de la réservation, « Ma réservation » mène à la même page d'annulation, avec les mêmes règles et le même geste, puis affiche l'annulation et l'état du remboursement.
- Un remboursement en attente reste « en cours » pour le client, et l'alerte de 7 jours demande de recharger le solde ; un remboursement qui échoue, même des jours après un succès, passe à « remboursement en échec » avec l'alerte de rembourser autrement ; une réponse incertaine du prestataire ne crée jamais un second remboursement. Ces suites existent depuis #16 : elles sont prouvées ici pour l'annulation.

## Capabilities

### New Capabilities

- `annulation` : l'annulation en ligne d'une réservation par le client, la règle des 24 h, le lien d'annulation et sa vie, le remboursement de l'acompte et ses suites.

### Modified Capabilities

Aucune.

## Hors périmètre

Repris de l'intention :

- L'annulation à l'initiative de l'atelier et l'enregistrement d'une annulation reçue par téléphone (vue de l'atelier).
- La fonction de rétractation en ligne, exigée par la loi depuis juin 2026, et la validation juridique de la règle des 24 h : à faire avant toute mise en service réelle. La mention qui le rappelle reste.
- Le message de remboursement par e-mail.
- Le déplacement d'un rendez-vous sur un autre créneau.

## Impact

- **Base** : aucune migration. La transition « confirmée » vers « remboursement en cours », le motif, la libération du créneau et la ligne « annulation » du journal existent depuis #16 ; l'annulation efface l'empreinte du jeton dans la même mise à jour.
- **Points d'entrée** : `POST /api/annulation`, pour voir puis annuler, protégé contre la falsification de requête et limité en débit par adresse.
- **Pages** : la page du lien d'annulation, sur les trois maquettes ; « Ma réservation » mène à l'annulation et affiche une annulation et son remboursement.
