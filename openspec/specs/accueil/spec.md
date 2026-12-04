# accueil Specification

## Purpose

La page d'accueil du site vitrine de La Bicyclerie Mirabelle : elle dit ce que fait l'atelier et donne en quelques secondes, sur téléphone comme sur ordinateur, ses prestations et leurs tarifs, ses horaires et ses coordonnées.

## Requirements

### Requirement: Présenter les prestations et leurs tarifs

La page d'accueil SHALL présenter les six prestations de l'atelier, chacune avec son tarif exact : révision complète 59 € ; réparation de crevaison 15 € ; réglage des freins 12 € ; réglage du dérailleur 15 € ; entretien de vélo électrique 79 € ; montage d'accessoires dès 10 €. Elle MUST mentionner que le devis est gratuit et que la réparation est souvent faite dans la journée.

#### Scenario: Voir le prix d'une révision complète

- **GIVEN** la révision complète coûte 59 €
- **WHEN** le visiteur ouvre la page d'accueil et regarde les prestations
- **THEN** il lit « Révision complète » avec le prix « 59 € »
- **AND** il lit que le devis est gratuit

#### Scenario: Lire les six prestations et leur tarif

- **WHEN** le visiteur regarde les prestations sur la page d'accueil
- **THEN** il lit six prestations, chacune avec son tarif exact, dont « Montage d'accessoires » à « dès 10 € »
- **AND** il lit que la plupart des réparations sont faites dans la journée

### Requirement: Afficher les horaires jour par jour

La page d'accueil SHALL afficher les horaires d'ouverture des sept jours, du lundi au dimanche : du mardi au vendredi de 9 h 30 à 18 h 30, le samedi de 9 h à 17 h, « Fermé » le dimanche et le lundi. Les horaires MUST être lisibles par un lecteur d'écran, chaque jour associé à ses horaires.

#### Scenario: Savoir si l'atelier est ouvert le samedi

- **GIVEN** l'atelier ouvre le samedi de 9 h à 17 h et ferme le dimanche et le lundi
- **WHEN** le visiteur consulte les horaires sur la page d'accueil
- **THEN** il lit « Samedi » avec « 9 h – 17 h »
- **AND** il lit « Fermé » pour le dimanche et pour le lundi

#### Scenario: Lire les horaires des sept jours

- **WHEN** un lecteur d'écran parcourt les horaires d'ouverture
- **THEN** il annonce les sept jours, du lundi au dimanche, chacun avec ses horaires
- **AND** du mardi au vendredi il annonce « 9 h 30 – 18 h 30 »

### Requirement: Donner les coordonnées dès l'arrivée

La page d'accueil SHALL dire en une phrase ce que fait l'atelier et offrir deux appels à l'action : appeler et venir à l'atelier. Sur ordinateur, le téléphone « 03 53 01 42 17 » et l'adresse « 8 rue des Rayons, 54000 Nancy » MUST être visibles sans faire défiler. L'e-mail contact@bicyclerie-mirabelle.example MUST figurer sur la page.

#### Scenario: Trouver le téléphone et l'adresse dès l'arrivée

- **GIVEN** le visiteur ouvre la page d'accueil sur un ordinateur
- **WHEN** il regarde le haut de la page, sans la faire défiler
- **THEN** il voit le téléphone « 03 53 01 42 17 » et l'adresse « 8 rue des Rayons, 54000 Nancy »

#### Scenario: Venir à l'atelier mène à l'adresse et aux horaires

- **WHEN** le visiteur active « Venir à l'atelier » en haut de la page
- **THEN** la page l'amène à l'adresse et aux horaires d'ouverture
- **AND** il y lit l'adresse, le téléphone et l'e-mail de l'atelier

### Requirement: Lire la page et appeler depuis un téléphone

Sur un téléphone de 375 pixels de large, la page d'accueil SHALL se lire en entier sans zoom ni défilement de côté. Le bouton « Appeler le 03 53 01 42 17 » MUST proposer d'appeler ce numéro.

#### Scenario: Lire la page et appeler depuis un téléphone

- **GIVEN** le visiteur consulte la page sur un téléphone de 375 pixels de large
- **WHEN** il la fait défiler jusqu'en bas
- **THEN** il lit les prestations, les horaires et l'adresse sans zoomer ni faire défiler de côté
- **AND** le bouton « Appeler le 03 53 01 42 17 » propose d'appeler ce numéro

### Requirement: Naviguer au clavier et par les titres

Chaque lien et chaque bouton de la page d'accueil SHALL s'atteindre et s'activer au clavier, avec un repère de focus visible. Les titres MUST être hiérarchisés : un seul titre de premier niveau, puis un titre par section.

#### Scenario: Parcourir la page au clavier

- **WHEN** le visiteur parcourt la page avec la touche Tab
- **THEN** chaque lien et chaque bouton reçoit le focus à son tour, avec un repère visible
- **AND** activer « Venir à l'atelier » au clavier l'amène à l'adresse et aux horaires

#### Scenario: Parcourir les titres de la page

- **WHEN** un lecteur d'écran liste les titres de la page
- **THEN** il trouve un seul titre de premier niveau, la phrase qui dit ce que fait l'atelier
- **AND** les prestations, les horaires et la venue à l'atelier ont chacun leur titre de section

### Requirement: Signaler que l'atelier est fictif

Le pied de page SHALL indiquer, discrètement, que La Bicyclerie Mirabelle est un atelier fictif et que le site est un site de démonstration.

#### Scenario: Lire que l'atelier est fictif

- **WHEN** le visiteur arrive en bas de la page d'accueil
- **THEN** il lit dans le pied de page que l'atelier est fictif et que le site est un site de démonstration

### Requirement: Ne dépendre d'aucun service extérieur

La page d'accueil SHALL se charger sans aucune ressource tierce : ni police, ni carte, ni script, ni mesure d'audience. Elle MUST ne déposer aucun cookie et ne collecter aucune donnée sur le visiteur.

#### Scenario: Ne charger aucune ressource tierce

- **WHEN** le visiteur ouvre la page d'accueil
- **THEN** toutes les ressources chargées viennent du site lui-même
- **AND** aucun cookie n'est déposé
