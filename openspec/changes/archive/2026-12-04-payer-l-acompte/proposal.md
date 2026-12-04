Intention : #15

## Why

Une réservation sans engagement ne règle pas les absences. Le client doit payer un acompte de 20 € sur la page sécurisée du prestataire de paiement, 3-D Secure compris, sans que l'atelier voie jamais un numéro de carte, et la réservation ne doit être confirmée que lorsque le prestataire confirme le paiement. C'est la deuxième des quatre intentions du besoin #11 ; elle s'appuie sur la retenue de 15 minutes livrée par #14 et sur le prestataire simulé de l'ADR 0001.

## What Changes

- Au départ vers le paiement, la retenue du créneau ouvre une session de paiement Stripe Checkout de 20,00 € en euros, montant fixé par le serveur, avec une clé d'idempotence par retenue ; le client est redirigé vers la page du prestataire, qui affiche la fin de la retenue.
- Le paiement accepté, l'authentification 3-D Secure réussie ou échouée, la carte refusée : la session reste ouverte pour réessayer tant que la retenue court.
- La page de confirmation relit la session chez le prestataire : la réservation n'est confirmée que si elle est payée, de 20,00 €, en euros, pour cette réservation ; sinon « Paiement en cours de confirmation ». La confirmation est une transition conditionnelle, inscrite au journal avec le montant et les références du prestataire, et un rechargement ne la répète pas.
- La page de confirmation, liée au navigateur de la réservation : le créneau, l'adresse, l'acompte payé, les 39 € à régler, la référence, le lien d'annulation montré une fois avec sa date limite, et l'impression du récapitulatif. « Ma réservation » la retrouve sur ce navigateur ; ailleurs, aucune donnée personnelle.
- Revenir sans payer, la fin de la retenue pendant le paiement et la panne du prestataire ferment la session chez le prestataire et libèrent le créneau.
- Un garde-fou de branchement refuse de démarrer l'application avec une clé de démonstration face au vrai prestataire, ou une vraie clé face à un autre hôte.
- La preview et l'hébergeur simulé démarrent le prestataire simulé comme service de test ; il n'entre jamais dans l'image de production.

## Capabilities

### New Capabilities

- `paiement` : payer l'acompte sur la page du prestataire, confirmer la réservation sur sa seule parole, la page de confirmation et « Ma réservation », la libération du créneau quand le paiement n'aboutit pas.

### Modified Capabilities

- `reservation` : la retenue n'est plus suivie d'une simple page d'attente ; le départ vers le paiement mène à la page du prestataire, qui affiche la fin de la retenue.
- `exploitation` : le garde-fou de branchement du prestataire, un scénario de fumée qui ouvre une session de paiement, et l'absence du simulateur dans l'image de production.

## Hors périmètre

Repris de l'intention :

- La confirmation par les avis du prestataire, quand le client ne revient pas sur le site, et les paiements arrivés trop tard (#16).
- L'annulation et le remboursement (#17) : le lien d'annulation mène à une page qui annonce l'annulation en ligne.
- L'e-mail de confirmation, obligatoire avant toute mise en service réelle.
- Les vraies clés de Stripe et les autres moyens de paiement que la carte.

## Impact

- **Base** : une migration qui ajoute la session de paiement, le paiement, l'acompte, le jeton d'annulation haché et le motif de fin de retenue, et qui fait porter au journal le montant, la devise et les références du prestataire d'une confirmation.
- **Dépendance** : le SDK officiel `stripe`, déjà présent, à version d'API épinglée, pointé vers le simulateur par `PAIEMENT_API_URL`.
- **Configuration de la forge** (chemin sensible) : le simulateur comme service de la preview et de l'hébergeur simulé, avec des valeurs de démonstration sans secret ; `PAIEMENT_CLE_API` dans les secrets du conteneur.
- **Pages** : la page de confirmation, « Ma réservation » (qui remplace la page de la retenue), la page du lien d'annulation.
