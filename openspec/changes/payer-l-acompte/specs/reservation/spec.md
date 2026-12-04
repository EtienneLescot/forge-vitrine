# Spec Delta

## MODIFIED Requirements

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
