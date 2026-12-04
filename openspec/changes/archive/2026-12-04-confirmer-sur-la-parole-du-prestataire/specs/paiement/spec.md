# Spec Delta

## ADDED Requirements

### Requirement: Confirmer la réservation sur l'avis signé du prestataire

L'application SHALL confirmer une réservation sur l'avis « paiement réussi » du prestataire, sans que le client revienne sur le site. Un avis MUST n'être qu'un signal : la session est relue chez le prestataire, puis passe par la même confirmation que la page de retour, avec les mêmes contrôles de montant, de devise et de référence. « Ma réservation » affiche ensuite la réservation confirmée sur le navigateur qui l'a faite.

#### Scenario: Confirmée sans revenir sur le site

- **GIVEN** Camille Roux a payé 20 € pour le jeudi 11 mars 2027 à 14 h 30 puis fermé son navigateur avant le retour sur le site
- **WHEN** le prestataire envoie son avis signé de paiement réussi
- **THEN** la réservation de Camille est confirmée
- **AND** le créneau n'est plus proposé à personne

### Requirement: Refuser un avis faux, trop ancien ou rejoué

Un avis SHALL être authentifié par sa signature sur le corps brut et par son horodatage signé, de moins de 5 minutes ; sinon il MUST être refusé (`400`) sans aucun changement d'état, et plus de 3 refus en une heure alertent l'opérateur. Chaque avis traité MUST être enregistré une seule fois, sous contrainte d'unicité de la base : un avis déjà traité reçoit une réponse positive et n'a aucun effet. Ni le corps brut d'un avis ni les coordonnées renvoyées par le prestataire ne sont gardés.

#### Scenario: Refuser un avis falsifié

- **GIVEN** la retenue de Hugo Lefèvre pour le samedi 13 mars à 12 h n'est pas payée
- **WHEN** un avis « paiement réussi » signé avec un mauvais secret arrive
- **THEN** l'avis est refusé
- **AND** la réservation de Hugo reste en attente de paiement

#### Scenario: Un avis reçu deux fois

- **GIVEN** l'avis de paiement de Camille Roux a été traité à 13 h 07
- **WHEN** le même avis arrive de nouveau à 13 h 09
- **THEN** rien ne change
- **AND** le journal ne compte qu'un acompte de 20 € pour cette réservation

#### Scenario: Un avis trop ancien

- **GIVEN** un avis authentique de paiement a été capturé à 13 h 07
- **WHEN** il est renvoyé tel quel à 13 h 15
- **THEN** il est refusé, sa signature datant de plus de 5 minutes

### Requirement: Ne jamais faire revenir une réservation en arrière

Les états d'une réservation SHALL n'avancer que dans un sens, par des transitions conditionnelles que la base vérifie, selon la machine à états du design. Une fois remboursée, en remboursement, contestée ou remboursée sans demande du site, une réservation MUST NOT redevenir confirmée. Un avis qui demanderait un retour en arrière reste sans effet, et le registre des avis le trace comme tel.

#### Scenario: Des avis dans le désordre

- **GIVEN** la réservation de Camille Roux a été annulée et remboursée le mercredi 10 mars à 10 h 16
- **WHEN** l'avis de paiement réussi du mardi 9 mars, retardé, arrive après l'avis de remboursement
- **THEN** la réservation reste « annulée et remboursée »

### Requirement: Rattraper un avis perdu en 5 minutes au plus

Une vérification auprès du prestataire SHALL passer toutes les 5 minutes et au démarrage : elle relit les événements depuis son dernier repère, avec un chevauchement, et les applique par le même chemin que les avis. Un événement qu'aucun avis n'avait apporté est un écart : il MUST être appliqué et alerter l'opérateur. Elle relance aussi un remboursement à demander et signale un remboursement en attente depuis plus de 7 jours.

#### Scenario: Un avis perdu

- **GIVEN** l'avis de paiement de Camille Roux ne parvient jamais au site
- **WHEN** la vérification auprès du prestataire passe, au plus 5 minutes plus tard
- **THEN** la réservation de Camille est confirmée

### Requirement: Rembourser automatiquement un paiement arrivé après la reprise du créneau

Un paiement confirmé pour une retenue expirée dont le créneau a été repris SHALL passer la réservation à « remboursement en cours », motif « paiement tardif », et demander un remboursement intégral, avec une clé d'idempotence dérivée de la réservation : même découvert en même temps par plusieurs chemins, il n'y a qu'un remboursement. La réservation de l'autre client MUST rester intacte. Le journal trace le paiement, la demande et son issue, avec les références du prestataire.

#### Scenario: Un paiement arrivé après la reprise du créneau

- **GIVEN** la retenue de Camille Roux pour le samedi 13 mars à 12 h a expiré à 13 h 22 et que Hugo Lefèvre a réservé ce créneau à 13 h 23
- **WHEN** le paiement de Camille, validé à la dernière seconde, est confirmé par le prestataire à 13 h 24
- **THEN** Camille est remboursée de 20 € automatiquement
- **AND** « Ma réservation » lui explique que le créneau a été repris et que l'acompte lui est rendu
- **AND** la réservation de Hugo reste confirmée

### Requirement: Tenir l'état d'un remboursement en attente ou en échec

Un remboursement qui reste en attente SHALL garder la réservation en « remboursement en cours », avec une alerte à 7 jours. Un remboursement qui échoue, même après un succès, MUST faire passer la réservation à « remboursement en échec », avec une alerte à Claire et à l'opérateur. Aucun remboursement n'est relancé après un échec : l'atelier rembourse par un autre moyen.

#### Scenario: Un remboursement en attente puis en échec

- **GIVEN** le remboursement du paiement tardif de Camille Roux reste en attente chez le prestataire
- **WHEN** le prestataire annonce ensuite qu'il a échoué
- **THEN** la réservation passe de « remboursement en cours » à « remboursement en échec »
- **AND** une alerte part à Claire et à l'opérateur, et aucun second remboursement n'est demandé

### Requirement: Alerter l'opérateur sur un paiement d'un montant inattendu

Un paiement d'un montant ou d'une devise inattendus SHALL ne rien confirmer et MUST alerter l'opérateur. Chaque alerte a un type, un destinataire et un geste attendu (tableau de supervision de l'ADR 0003) ; elle est écrite en une ligne structurée dans les journaux de l'application et enregistrée une seule fois dans la base, sans aucune donnée personnelle : seulement la référence de la réservation et celles du prestataire.

#### Scenario: Un montant inattendu

- **GIVEN** la réservation de Camille Roux attend un acompte de 20,00 €
- **WHEN** le prestataire confirme un paiement de 1,00 € pour cette réservation
- **THEN** la réservation n'est pas confirmée
- **AND** une alerte part à l'opérateur

### Requirement: Garder le créneau sur un remboursement que le site n'a pas demandé

Un remboursement que le site n'a pas demandé SHALL faire passer une réservation confirmée à « remboursement non demandé » et MUST alerter Claire et l'opérateur ; le créneau reste réservé jusqu'à leur décision.

#### Scenario: Un remboursement que le site n'a pas demandé

- **GIVEN** la réservation de Camille Roux est confirmée
- **WHEN** un remboursement de 20 € est fait depuis le tableau de bord du prestataire
- **THEN** une alerte part à Claire et à l'opérateur
- **AND** le jeudi 11 mars à 14 h 30 reste réservé jusqu'à leur décision

### Requirement: Repérer une contestation à toute étape

Une contestation de paiement SHALL faire passer la réservation à « contestée » depuis tout état où l'acompte a été encaissé, même après le rendez-vous, et MUST alerter Claire dès l'avis, quel que soit l'état.

#### Scenario: Une contestation après le rendez-vous

- **GIVEN** le rendez-vous de Hugo Lefèvre du samedi 13 mars est passé
- **WHEN** le prestataire annonce le 2 avril que Hugo conteste son paiement auprès de sa banque
- **THEN** la réservation passe à « contestée »
- **AND** une alerte part à Claire pour qu'elle réponde à la contestation
