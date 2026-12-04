# paiement Specification

## Purpose

Le paiement de l'acompte de 20 € qui confirme une réservation de révision à La Bicyclerie Mirabelle : sur la page sécurisée du prestataire de paiement, sans qu'aucune donnée de carte passe par le site, avec une confirmation qui ne repose que sur la parole du prestataire.

## Requirements

### Requirement: Ouvrir une session de paiement de 20 € fixée par le serveur

Le départ vers le paiement SHALL ouvrir, chez le prestataire, une session de paiement par carte de 20,00 € en euros, fixés par le serveur, jamais lus depuis le navigateur. La session MUST porter la référence de la réservation, être créée avec une clé d'idempotence propre à la retenue, et être fermée chez le prestataire à la fin de la retenue, au plus tard au passage suivant de la tâche de fond. Un paiement arrivé entre-temps sur un créneau repris MUST NOT être confirmé.

#### Scenario: Une seule session par retenue, même rejouée

- **GIVEN** la création de la session de paiement d'une retenue a été envoyée au prestataire
- **WHEN** elle est envoyée une seconde fois, parce que la réponse n'est pas arrivée à temps
- **THEN** le prestataire rend la même session
- **AND** il n'existe qu'une session de paiement pour cette retenue

### Requirement: Payer sur la page du prestataire

Le client SHALL être redirigé vers la page de paiement du prestataire, dont l'adresse vient de la seule réponse du prestataire, et qui affiche le créneau et l'heure de fin de la retenue ; dans la démonstration, elle est marquée « paiement simulé » sur chaque écran. Une carte refusée ou une authentification 3-D Secure échouée MUST laisser la réservation non confirmée et la session ouverte, pour réessayer tant que la retenue court.

#### Scenario: Payer et voir sa réservation confirmée

- **GIVEN** Camille Roux a retenu le jeudi 11 mars 2027 à 14 h 30 à 13 h 07
- **WHEN** elle paie 20,00 € avec la carte de test 4242 4242 4242 4242
- **THEN** elle arrive sur la page « Votre révision est réservée »
- **AND** elle lit qu'il reste 39 € à régler à l'atelier
- **AND** elle voit son lien d'annulation, valable jusqu'au mercredi 10 mars à 14 h 30

#### Scenario: Passer l'authentification 3-D Secure

- **GIVEN** Camille Roux paie avec la carte de test 4000 0027 6000 3184
- **WHEN** sa banque lui demande de confirmer le paiement et qu'elle choisit « Valider »
- **THEN** sa réservation est confirmée

#### Scenario: Échouer à l'authentification 3-D Secure

- **GIVEN** Camille Roux paie avec la carte de test 4000 0027 6000 3184
- **WHEN** elle choisit « Échouer » à l'authentification
- **THEN** la page du prestataire affiche un refus
- **AND** sa réservation n'est pas confirmée
- **AND** elle peut réessayer avec une autre carte jusqu'à 13 h 22

#### Scenario: Carte refusée

- **GIVEN** Camille Roux paie avec la carte de test 4000 0000 0000 0002
- **WHEN** elle valide le paiement
- **THEN** la page du prestataire lui dit que la carte est refusée
- **AND** le créneau lui reste retenu jusqu'à 13 h 22

### Requirement: Confirmer la réservation sur la seule parole du prestataire

Au retour du client, la page de confirmation SHALL relire la session de paiement chez le prestataire. La réservation MUST n'être confirmée que si la session est payée, de 2 000 centimes, en euros, pour cette réservation ; sinon, la page affiche « Paiement en cours de confirmation » et rien n'est confirmé. L'identifiant de session de l'adresse de retour n'est qu'un indice, jamais cru tel quel.

#### Scenario: La confirmation ne se fie pas à l'adresse

- **GIVEN** la session de paiement de Hugo Lefèvre pour le samedi 13 mars à 12 h n'est pas payée
- **WHEN** quelqu'un ouvre l'adresse de retour de confirmation avec l'identifiant de cette session
- **THEN** la page affiche « Paiement en cours de confirmation »
- **AND** la réservation n'est pas confirmée

#### Scenario: Un paiement d'un autre montant ou d'une autre devise ne confirme rien

- **GIVEN** le prestataire dit payée une session dont le montant n'est pas 20,00 € ou dont la devise n'est pas l'euro
- **WHEN** la page de confirmation la relit
- **THEN** la réservation n'est pas confirmée
- **AND** une alerte est journalisée, sans aucune coordonnée

### Requirement: Confirmer une seule fois et tracer la confirmation

La confirmation SHALL être une transition conditionnelle de la retenue vers « confirmée », inscrite au journal des opérations avec le montant, la devise et les références du prestataire, sans aucune coordonnée ; un rechargement de la page MUST NOT la répéter. Les coordonnées que le client saisit chez le prestataire MUST NOT être gardées ni journalisées par le site.

#### Scenario: Recharger la confirmation ne la répète pas

- **GIVEN** Camille Roux vient de payer sa réservation
- **WHEN** la page de confirmation est chargée deux fois, même en même temps
- **THEN** la réservation est confirmée une seule fois
- **AND** le journal compte une seule ligne de confirmation, avec 20,00 € en euros et les références du prestataire

### Requirement: Afficher la confirmation au seul navigateur de la réservation

La page de confirmation SHALL afficher, au seul navigateur qui porte le cookie de la réservation, le créneau, l'adresse de l'atelier, l'acompte payé et sa date, les 39 € à régler à l'atelier, la référence, le lien d'annulation avec sa date limite, 24 h avant le créneau, et permettre d'imprimer le récapitulatif. Ailleurs, elle MUST n'afficher aucune donnée personnelle. Ces pages MUST NOT être gardées en cache ni transmises en référent.

#### Scenario: L'adresse de retour ne dévoile rien dans un autre navigateur

- **GIVEN** la réservation de Camille Roux est confirmée
- **WHEN** son adresse de retour est ouverte dans un autre navigateur
- **THEN** la page n'affiche ni « Camille », ni le créneau, ni le lien d'annulation

### Requirement: Retrouver sa réservation et ne montrer le lien d'annulation qu'une fois

« Ma réservation » SHALL réafficher la réservation sur le navigateur qui l'a faite, jusqu'au créneau, même après la fermeture de l'onglet, et permettre de reprendre un paiement en cours. Le lien d'annulation MUST porter un jeton aléatoire d'au moins 128 bits, gardé seulement haché et transporté dans le fragment de l'adresse : il n'est montré qu'une fois, à la confirmation ou, s'il n'y a jamais été vu, dans « Ma réservation ».

#### Scenario: Retrouver sa réservation après avoir fermé l'onglet

- **GIVEN** Camille Roux a payé sa réservation puis fermé l'onglet
- **WHEN** elle rouvre le site sur le même navigateur et va dans « Ma réservation »
- **THEN** elle retrouve sa réservation du jeudi 11 mars à 14 h 30

### Requirement: Libérer le créneau quand le client revient sans payer ou que la retenue se termine

Quand le client revient du prestataire sans payer, ou quand la retenue se termine pendant le paiement, la session de paiement SHALL être fermée chez le prestataire et le créneau MUST être de nouveau proposé à tous. La fin de la retenue est inscrite au journal avec son motif.

#### Scenario: Revenir sans payer

- **GIVEN** Camille Roux est sur la page de paiement du prestataire
- **WHEN** elle choisit « Retour à La Bicyclerie Mirabelle »
- **THEN** elle revient au récapitulatif
- **AND** le jeudi 11 mars à 14 h 30 est de nouveau proposé à tous

#### Scenario: La retenue se termine pendant le paiement

- **GIVEN** Camille Roux est sur la page de paiement depuis 13 h 07 sans avoir payé
- **WHEN** il est 13 h 22
- **THEN** la page du prestataire indique « Cette session de paiement a expiré »
- **AND** le créneau est de nouveau proposé

### Requirement: Libérer le créneau quand le prestataire ne répond pas

Si le prestataire ne répond pas au départ vers le paiement, ou répond en erreur, le client MUST lire « Le paiement en ligne est momentanément indisponible » avec le téléphone de l'atelier, et le créneau MUST être libéré. Rien ne reste à moitié fait : aucune session n'est remise au client.

#### Scenario: Le prestataire ne répond pas

- **GIVEN** le prestataire de paiement ne répond plus
- **WHEN** Camille Roux part payer
- **THEN** elle lit « Le paiement en ligne est momentanément indisponible » avec le téléphone de l'atelier
- **AND** le créneau est libéré
