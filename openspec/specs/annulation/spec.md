# annulation Specification

## Purpose

L'annulation en ligne d'une réservation de révision par le client, avec son lien personnel ou sur le navigateur de la réservation : au moins 24 h avant le rendez-vous, l'acompte de 20 € est remboursé sur la carte utilisée et le créneau est remis en vente ; à moins de 24 h, l'annulation en ligne est refusée et le client est invité à appeler l'atelier.

## Requirements

### Requirement: Annuler au moins 24 h avant le créneau

Une réservation confirmée SHALL pouvoir être annulée en ligne tant qu'au moins 24 h la séparent du début du créneau, 24 h pile comprises, à l'horloge du serveur seule, en durée absolue : 86 400 secondes, changement d'heure compris. L'annulation MUST être une seule transition conditionnelle, inscrite au journal des opérations sans aucune coordonnée, et le créneau MUST être de nouveau proposé aussitôt.

#### Scenario: Annuler la veille au matin et être remboursé

- **GIVEN** Camille Roux a réservé le jeudi 11 mars 2027 à 14 h 30 et payé 20 €
- **WHEN** elle ouvre son lien d'annulation le mercredi 10 mars à 10 h 15 et confirme l'annulation
- **THEN** sa réservation est annulée
- **AND** un remboursement de 20 € part sur la carte qu'elle a utilisée
- **AND** le jeudi 11 mars à 14 h 30 est de nouveau proposé

#### Scenario: Annuler à 24 h pile

- **GIVEN** le rendez-vous de Camille Roux est le jeudi 11 mars 2027 à 14 h 30
- **WHEN** elle confirme l'annulation le mercredi 10 mars à 14 h 30 précises
- **THEN** elle est remboursée de 20 €

### Requirement: Rembourser l'acompte d'une annulation une seule fois

Une annulation acceptée SHALL demander le remboursement intégral des 20 € vers la carte utilisée pour payer, avec une clé d'idempotence propre à l'annulation, et la page MUST dire que le crédit apparaît sous 5 à 10 jours ouvrés, selon la banque. Un double clic, ou deux demandes simultanées, MUST NOT demander plus d'un remboursement.

#### Scenario: Un double clic ne rembourse qu'une fois

- **GIVEN** Camille Roux annule le mercredi 10 mars à 10 h 15
- **WHEN** elle clique deux fois de suite sur « Annuler et être remboursé de 20 € »
- **THEN** un seul remboursement de 20 € est demandé

### Requirement: Refuser l'annulation en ligne à moins de 24 h, sans dire que l'acompte est perdu

À moins de 24 h du début du créneau, l'annulation en ligne SHALL être refusée, même à une seconde près : la page affiche « L'annulation en ligne n'est plus possible », la raison (l'annulation en ligne est ouverte jusqu'à 24 h avant le rendez-vous, avec l'heure limite), et un bouton qui appelle l'atelier au 03 53 01 42 17. Aucun remboursement n'est demandé et la réservation reste confirmée. La page MUST NOT dire que l'acompte est perdu ou conservé.

#### Scenario: Refuser l'annulation à moins de 24 h

- **GIVEN** le rendez-vous de Camille Roux est le jeudi 11 mars 2027 à 14 h 30
- **WHEN** elle ouvre son lien d'annulation le mercredi 10 mars à 16 h 40
- **THEN** elle lit « L'annulation en ligne n'est plus possible » et pourquoi
- **AND** elle voit le bouton « Appeler l'atelier au 03 53 01 42 17 »
- **AND** aucun remboursement n'est demandé

### Requirement: N'annuler que sur un geste explicite

Ouvrir le lien d'annulation SHALL seulement afficher la réservation, et l'annulation MUST partir uniquement du bouton « Annuler et être remboursé de 20 € », par une requête protégée contre la falsification. Le jeton reste dans le fragment de l'adresse : une ouverture sans script, comme l'aperçu d'un logiciel de messagerie, ne change rien. Ces pages ne sont ni gardées en cache ni transmises en référent.

#### Scenario: Ouvrir le lien n'annule rien

- **GIVEN** la réservation de Camille Roux est confirmée
- **WHEN** un logiciel de messagerie ouvre son lien d'annulation pour en afficher un aperçu
- **THEN** la réservation reste confirmée

### Requirement: Un lien personnel qui meurt à l'usage et au début du créneau

Le lien d'annulation SHALL ne valoir que pour sa réservation confirmée, jusqu'au début du créneau, et MUST mourir dès qu'il a servi. Un lien inventé, déjà utilisé ou échu MUST afficher la même page générique, sans aucune information sur une réservation. Le jeton n'est jamais gardé qu'haché ; il est retrouvé par son empreinte, sans comparaison qui dépende de son contenu, et les demandes sont limitées en débit par adresse.

#### Scenario: Un lien inventé

- **GIVEN** aucune réservation ne correspond à un lien d'annulation inventé
- **WHEN** quelqu'un l'ouvre
- **THEN** il voit une page générique, sans aucune information sur une réservation

#### Scenario: Un lien déjà utilisé ou échu

- **GIVEN** Camille Roux a annulé sa réservation avec son lien, ou son rendez-vous a commencé
- **WHEN** le même lien est ouvert de nouveau
- **THEN** il affiche la même page générique que pour un lien inventé
- **AND** il ne permet plus d'annuler

### Requirement: Annuler depuis « Ma réservation »

Sur le navigateur qui a fait la réservation, « Ma réservation » SHALL permettre d'annuler la réservation confirmée à venir, avec les mêmes règles et le même geste explicite que le lien. Elle MUST ensuite afficher l'annulation, sa date, et l'état du remboursement : demandé et en cours, effectué, ou en échec avec le remboursement par un autre moyen.

#### Scenario: Annuler depuis « Ma réservation »

- **GIVEN** Camille Roux a réservé le jeudi 11 mars 2027 à 14 h 30 sur son navigateur
- **WHEN** le mercredi 10 mars à 10 h 15, elle va dans « Ma réservation » et confirme l'annulation
- **THEN** sa réservation est annulée et le remboursement de 20 € demandé
- **AND** « Ma réservation » affiche l'annulation et son remboursement

### Requirement: Garder « en cours » un remboursement en attente

Le remboursement d'une annulation SHALL suivre le chemin des remboursements de l'application. En attente chez le prestataire, il MUST rester « en cours » pour le client ; au-delà de 7 jours, une alerte demande à l'atelier de recharger son solde ou d'attendre, jamais de rembourser autrement.

#### Scenario: Un remboursement en attente chez le prestataire

- **GIVEN** le solde de l'atelier chez le prestataire ne couvre pas, pour l'instant, le remboursement de Camille Roux
- **WHEN** Camille annule le mercredi 10 mars à 10 h 15
- **THEN** elle lit que son remboursement est en cours
- **AND** après 7 jours d'attente, une alerte demande à l'atelier de recharger son solde, sans jamais rembourser autrement

### Requirement: Signaler un remboursement d'annulation qui échoue

Un remboursement d'annulation qui échoue, même des jours après un succès, SHALL faire passer la réservation à « remboursement en échec », avec une alerte qui demande à l'atelier de rembourser le client par un autre moyen. Aucun second remboursement n'est demandé.

#### Scenario: Un remboursement qui échoue

- **GIVEN** le remboursement de Camille Roux a été accepté le mercredi 10 mars
- **WHEN** le prestataire annonce le samedi 20 mars qu'il a échoué, la carte ayant expiré
- **THEN** la réservation passe à « remboursement en échec »
- **AND** une alerte demande à l'atelier de rembourser Camille par un autre moyen

### Requirement: Ne jamais doubler un remboursement sur une réponse incertaine

Une erreur du prestataire alors qu'il a enregistré la demande de remboursement SHALL être traitée comme une issue inconnue : avant toute nouvelle demande, ses remboursements du paiement MUST être relus, et un remboursement existant est retrouvé, jamais doublé.

#### Scenario: Une réponse incertaine du prestataire

- **GIVEN** le prestataire répond par une erreur à la demande de remboursement de Camille Roux alors qu'il l'a enregistrée
- **WHEN** le site reprend la demande
- **THEN** il retrouve ce remboursement
- **AND** il n'en crée pas un second
