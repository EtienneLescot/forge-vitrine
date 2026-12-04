# reservation Specification

## Purpose

La réservation en ligne d'une révision complète à La Bicyclerie Mirabelle : le client choisit un créneau d'une heure libre, donne ses coordonnées, lit les conditions, et le créneau lui est retenu le temps de payer, sans que personne d'autre ne puisse le prendre.

## Requirements

### Requirement: Proposer les créneaux d'ouverture, semaine par semaine

La page « Réserver une révision » SHALL afficher, semaine par semaine, les créneaux d'une heure du mardi au samedi : de 9 h 30 à 17 h 30 du mardi au vendredi, de 9 h à 16 h le samedi. Elle MUST n'afficher ni le dimanche ni le lundi, et ne proposer aucun créneau un jour férié légal. Un créneau déjà réservé ou retenu MUST NOT être proposé. La page s'ouvre sur la première semaine qui propose un créneau.

#### Scenario: Voir les créneaux libres de la semaine

- **GIVEN** nous sommes le mardi 9 mars 2027 à 13 h et le jeudi 11 mars à 14 h 30 est libre
- **WHEN** le client ouvre « Réserver une révision »
- **THEN** il voit la semaine du 9 au 13 mars, du mardi au samedi
- **AND** le jeudi 11 mars à 14 h 30 est proposé
- **AND** le dimanche et le lundi n'apparaissent pas

#### Scenario: Fermé les jours fériés

- **GIVEN** nous sommes le mardi 27 avril 2027 et le jeudi 6 mai est le jeudi de l'Ascension
- **WHEN** le client affiche la semaine du 4 au 8 mai
- **THEN** aucun créneau n'est proposé le jeudi 6 mai ni le samedi 8 mai
- **AND** les créneaux du mardi 4, du mercredi 5 et du vendredi 7 mai sont proposés

### Requirement: Ouvrir la réservation de 2 h à 30 jours à l'avance

Un créneau SHALL être proposé seulement s'il commence au moins 2 h après l'instant présent, 2 h pile comprises, et au plus tard le 30e jour après aujourd'hui, ce jour compris. Les jours, les heures et les jours fériés MUST se calculer dans le fuseau Europe/Paris, changement d'heure compris, avec l'horloge du serveur seule : l'heure du navigateur n'est jamais crue.

#### Scenario: Ne pas réserver à moins de 2 h

- **GIVEN** nous sommes le mardi 9 mars 2027 à 13 h 30
- **WHEN** le client regarde les créneaux du jour
- **THEN** le créneau de 14 h 30 n'est pas proposé
- **AND** le créneau de 15 h 30, qui commence dans 2 h pile, est proposé

#### Scenario: Réserver jusqu'à 30 jours à l'avance

- **GIVEN** nous sommes le mardi 9 mars 2027
- **WHEN** le client avance jusqu'à la semaine du 6 au 10 avril
- **THEN** les créneaux du jeudi 8 avril sont proposés
- **AND** aucun créneau n'est proposé à partir du vendredi 9 avril

### Requirement: Retenir le créneau 15 minutes le temps de payer

Le départ vers le paiement d'un client qui a choisi un créneau proposé, donné des coordonnées valides et accepté les conditions SHALL lui retenir le créneau 15 minutes, mesurées par l'horloge du serveur, et le mener à la page de paiement du prestataire, qui lui affiche l'heure de fin de la retenue. Pendant la retenue, le créneau MUST NOT être proposé à un autre client ; à son échéance, s'il n'est pas payé, il MUST être de nouveau proposé à tous.

#### Scenario: Retenir le créneau le temps de payer

- **GIVEN** Camille Roux a choisi le jeudi 11 mars à 14 h 30 et saisi ses coordonnées
- **WHEN** elle accepte les conditions et part payer à 13 h 07
- **THEN** le créneau lui est retenu jusqu'à 13 h 22
- **AND** un autre client ne voit plus ce créneau

#### Scenario: Libérer un créneau qui n'est pas payé

- **GIVEN** le jeudi 11 mars à 14 h 30 est retenu pour Camille Roux depuis 13 h 07 et elle n'a pas payé
- **WHEN** il est 13 h 22
- **THEN** le créneau est de nouveau proposé à tous

### Requirement: Ne montrer la retenue qu'au navigateur qui l'a faite

La page qui affiche une retenue SHALL n'en montrer le prénom, le créneau et l'heure de fin qu'au navigateur qui l'a faite, reconnu par un cookie de réservation aléatoire et protégé, commun à ses retenues et valable jusqu'au dernier créneau retenu. Ailleurs, elle MUST n'afficher qu'un message neutre, sans donnée personnelle. Ces pages MUST NOT être gardées en cache ni transmises en référent.

#### Scenario: Ouvrir la page de la retenue depuis un autre navigateur

- **GIVEN** Camille Roux vient de se faire retenir le jeudi 11 mars à 14 h 30
- **WHEN** quelqu'un ouvre la page de la retenue depuis un autre navigateur
- **THEN** il lit qu'aucune réservation n'est en cours sur ce navigateur
- **AND** il ne lit ni le prénom de Camille ni son créneau

### Requirement: Un créneau n'a qu'une réservation active, même sous la concurrence

Un créneau SHALL avoir au plus une réservation active, retenue ou confirmée, même quand plusieurs clients partent payer le même créneau au même instant ; la base de données MUST porter cette garantie. Le client qui n'obtient pas le créneau MUST lire « Ce créneau vient d'être réservé » et se voir proposer les créneaux libres les plus proches, qu'il peut choisir sans ressaisir ses coordonnées.

#### Scenario: Deux clients sur le même créneau à la même seconde

- **GIVEN** Camille Roux et Hugo Lefèvre ont tous deux choisi le samedi 13 mars à 12 h
- **WHEN** ils partent payer à la même seconde
- **THEN** un seul des deux obtient le créneau
- **AND** l'autre lit « Ce créneau vient d'être réservé » avec les créneaux libres les plus proches, dont le samedi 13 mars à 13 h

### Requirement: Prévenir et faire accepter un créneau à moins de 24 h

Pour un créneau qui commence moins de 24 h après l'instant présent, 24 h valant 86 400 secondes, changement d'heure ou pas, le récapitulatif SHALL afficher un avertissement propre : l'heure qu'il est, l'heure du créneau, et que l'acompte de 20 € ne pourra pas être remboursé en ligne. Le client MUST l'accepter explicitement avant de partir payer ; sans cet accord, rien n'est retenu.

#### Scenario: Prévenir pour un créneau à moins de 24 h

- **GIVEN** nous sommes le mardi 9 mars 2027 à 13 h 05 et Camille Roux choisit le jour même à 16 h 30
- **WHEN** elle arrive au récapitulatif
- **THEN** elle lit que l'acompte de 20 € ne pourra pas être remboursé en ligne
- **AND** elle ne peut partir payer qu'après l'avoir accepté

### Requirement: Limiter les retenues et les réservations d'une même personne

Une même adresse e-mail, comme un même numéro de téléphone, SHALL avoir au plus 2 retenues en cours et au plus 3 réservations à venir, retenues comprises, même quand plusieurs demandes arrivent en même temps. Une demande au-delà MUST être refusée, avec un message qui invite à terminer les paiements en cours ou à appeler l'atelier au 03 53 01 42 17, sans rien dire des autres réservations.

#### Scenario: Limiter les retenues d'une même personne

- **GIVEN** deux créneaux sont déjà retenus avec le téléphone 06 39 98 12 34
- **WHEN** un troisième est demandé avec ce même téléphone
- **THEN** il est refusé
- **AND** le message invite à terminer les paiements en cours ou à appeler l'atelier au 03 53 01 42 17

### Requirement: Limiter le débit des demandes par adresse IP

L'adresse IP du client SHALL servir seulement à limiter le débit des demandes de retenue. Elle MUST être prise au dernier proxy de confiance, jamais dans la partie d'un en-tête de transfert que le client peut forger, et n'être gardée que hachée avec une clé renouvelée, le temps de la fenêtre de limitation. Deux clients derrière le même proxy MUST pouvoir réserver tous les deux.

#### Scenario: Limiter le débit d'une même adresse

- **GIVEN** une adresse IP a déjà envoyé autant de demandes de retenue que la limite de la fenêtre
- **WHEN** elle en envoie une de plus, en forgeant un en-tête de transfert
- **THEN** la demande est refusée
- **AND** une autre adresse IP derrière le même proxy peut encore demander une retenue

### Requirement: Afficher le récapitulatif et faire accepter les conditions

Le récapitulatif SHALL afficher la révision complète à 59 €, l'acompte de 20 € à payer en ligne et les 39 € à régler à l'atelier. Les conditions d'annulation MUST être affichées avant le paiement, avec la date et l'heure limites exactes de l'annulation en ligne, 24 h avant le créneau. Leur acceptation MUST être explicite ; la réservation garde la version des conditions acceptées et l'heure de l'acceptation.

#### Scenario: Lire le récapitulatif et les conditions d'annulation

- **GIVEN** nous sommes le mardi 9 mars 2027 à 13 h et Camille Roux a choisi le jeudi 11 mars à 14 h 30
- **WHEN** elle arrive au récapitulatif
- **THEN** elle lit la révision complète à 59 €, l'acompte de 20 € à payer en ligne et 39 € à régler à l'atelier
- **AND** elle lit qu'elle peut annuler en ligne jusqu'au mercredi 10 mars 2027 à 14 h 30
- **AND** elle ne peut partir payer qu'après avoir accepté les conditions

### Requirement: Recueillir et valider les coordonnées

La page SHALL demander le prénom, le nom, l'e-mail et le téléphone, et rien d'autre, avec la mention d'information sur les données personnelles. Le serveur MUST valider chaque champ ; un champ refusé est signalé à côté du champ et annoncé aux lecteurs d'écran, et rien n'est retenu. Les coordonnées MUST NOT apparaître dans l'adresse d'une page ni dans un journal de l'application.

#### Scenario: Corriger des coordonnées refusées

- **GIVEN** Camille Roux a choisi un créneau proposé
- **WHEN** elle part payer avec un e-mail sans arobase et un téléphone trop court
- **THEN** elle lit, à côté de chacun de ces champs, ce qu'il faut corriger
- **AND** le créneau n'est pas retenu

### Requirement: Réserver depuis un téléphone ou au clavier

La page de réservation SHALL se lire sur un écran de 375 pixels de large, sans défilement de côté, avec des cibles tactiles d'au moins 44 pixels. Tout le parcours, du choix du créneau au départ vers le paiement, MUST se faire au clavier, avec un focus visible. Les couleurs, polices et espacements MUST venir du design system, et la page MUST NOT charger de ressource d'un autre site.

#### Scenario: Réserver depuis un téléphone

- **GIVEN** le client utilise un téléphone de 375 pixels de large
- **WHEN** il ouvre « Réserver une révision » et choisit un créneau
- **THEN** il lit le calendrier et le récapitulatif sans faire défiler la page de côté
- **AND** chaque créneau proposé offre une cible d'au moins 44 pixels

#### Scenario: Réserver au clavier

- **GIVEN** le client n'utilise que le clavier
- **WHEN** il choisit un créneau, saisit ses coordonnées, accepte les conditions et part payer
- **THEN** chaque élément qu'il atteint montre un focus visible
- **AND** le créneau lui est retenu

### Requirement: Accéder à la réservation depuis le site

La page « Réserver une révision » SHALL être accessible depuis l'en-tête du site et depuis la page d'accueil.

#### Scenario: Aller à la réservation depuis l'accueil

- **GIVEN** le client est sur la page d'accueil
- **WHEN** il suit le lien « Réserver une révision »
- **THEN** il arrive sur la page « Réserver une révision »

### Requirement: Tracer les opérations dans un journal qu'on ne modifie pas

Chaque retenue et chaque expiration d'une retenue SHALL ajouter une ligne à un journal des opérations, que personne ne peut modifier ni effacer. Une ligne MUST ne contenir que le type d'opération, le montant, la devise, l'instant, la référence de la réservation, les références du prestataire de paiement et le motif, sans aucune coordonnée. Une réservation MUST ne changer d'état que vers l'avant.

#### Scenario: Tracer une retenue et son expiration

- **GIVEN** un créneau est retenu à 13 h 07 pour Camille Roux
- **WHEN** la retenue expire sans paiement à 13 h 22
- **THEN** le journal compte une ligne pour la retenue et une pour son expiration, sans aucune coordonnée
- **AND** aucune ligne du journal ne peut être modifiée ni effacée

### Requirement: Effacer les coordonnées d'une retenue jamais payée

Les prénom, nom, e-mail et téléphone d'une retenue jamais payée SHALL être effacés 24 h après son expiration, par une tâche de fond qui passe aussi les retenues échues à l'état expiré.

#### Scenario: Effacer les coordonnées d'une retenue jamais payée

- **GIVEN** une retenue de Camille Roux a expiré sans paiement à 13 h 22
- **WHEN** 24 h ont passé depuis son expiration
- **THEN** ses prénom, nom, e-mail et téléphone ne sont plus gardés
