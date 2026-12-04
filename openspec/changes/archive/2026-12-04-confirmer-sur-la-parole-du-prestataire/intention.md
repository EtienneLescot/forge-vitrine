---
intention: https://github.com/EtienneLescot/forge-vitrine/issues/16
numero: 16
titre: "Intention : confirmer la réservation sur la parole du prestataire, de façon sûre"
figee_le: 2026-12-04T20:57:18.674Z
issue_modifiee_le: 2026-12-04T17:08:50Z
proprietaire: "@EtienneLescot"
curseur: jalons
---

# Intention : confirmer la réservation sur la parole du prestataire, de façon sûre

Copie figée de l'intention au démarrage du build. Ne pas modifier : c'est la référence de la revalidation.

### Le problème et la valeur attendue

Besoin : #11

Le client peut payer puis fermer son navigateur avant de revenir sur le site, et les messages du prestataire peuvent se perdre, arriver deux fois, dans le désordre, ou être imités par un fraudeur. Avec cette intention, chaque paiement réel confirme sa réservation, même sans retour du client, et aucun message faux ou rejoué ne crée de réservation ni n'en défait une. Un paiement arrivé après la reprise de son créneau est remboursé automatiquement. Le métier le constatera dans la démonstration : le simulateur perd, rejoue, inverse et falsifie des messages, et les réservations restent justes.

Note de cadrage : https://github.com/EtienneLescot/forge-vitrine/issues/11#issuecomment-7418292952

### Dans le périmètre

- La confirmation par l'avis signé « paiement réussi » du prestataire, sans que le client revienne sur le site ; « Ma réservation » l'affiche ensuite sur son navigateur.
- Un avis dont la signature est fausse, ou dont la signature date de plus de 5 minutes, est refusé.
- Un avis reçu deux fois n'a qu'un effet.
- Des avis arrivés dans le désordre ne font jamais revenir une réservation en arrière.
- Une vérification auprès du prestataire, toutes les 5 minutes, rattrape un avis perdu.
- Un paiement arrivé après la reprise du créneau par un autre client est remboursé intégralement et automatiquement ; « Ma réservation » l'explique au client.
- Un paiement d'un montant ou d'une devise inattendus ne confirme rien et alerte l'opérateur.
- Un remboursement que le site n'a pas demandé (fait depuis le tableau de bord du prestataire) est repéré : alerte, et le créneau reste réservé jusqu'à la décision de l'atelier.
- Une contestation de paiement est repérée, à toute étape, et alerte Claire.
- Le journal des opérations de paiement, qu'on ne modifie pas.
- Les tâches de fond (libération des retenues, vérification auprès du prestataire) publient l'heure de leur dernier passage ; un retard est signalé sans faire tomber le site.

### Hors périmètre

- L'annulation à l'initiative du client (intention suivante).
- La vue de l'atelier, où Claire décidera d'un remboursement non demandé ou répondra à une contestation.
- Les messages au client par e-mail.
- Les vraies clés et le vrai hébergement.

### Scénarios métier

**Confirmée sans revenir sur le site**
Étant donné que Camille Roux a payé 20 € pour le jeudi 11 mars 2027 à 14 h 30 puis fermé son navigateur avant le retour sur le site
Quand le prestataire envoie son avis signé de paiement réussi
Alors la réservation de Camille est confirmée
Et le créneau n'est plus proposé à personne

**Refuser un avis falsifié**
Étant donné que la retenue de Hugo Lefèvre pour le samedi 13 mars à 12 h n'est pas payée
Quand un avis « paiement réussi » signé avec un mauvais secret arrive
Alors l'avis est refusé
Et la réservation de Hugo reste en attente de paiement

**Un avis reçu deux fois**
Étant donné que l'avis de paiement de Camille Roux a été traité à 13 h 07
Quand le même avis arrive de nouveau à 13 h 09
Alors rien ne change
Et le journal ne compte qu'un acompte de 20 € pour cette réservation

**Un avis trop ancien**
Étant donné qu'un avis authentique de paiement a été capturé à 13 h 07
Quand il est renvoyé tel quel à 13 h 15
Alors il est refusé, sa signature datant de plus de 5 minutes

**Des avis dans le désordre**
Étant donné que la réservation de Camille Roux a été annulée et remboursée le mercredi 10 mars à 10 h 16
Quand l'avis de paiement réussi du mardi 9 mars, retardé, arrive après l'avis de remboursement
Alors la réservation reste « annulée et remboursée »

**Un avis perdu**
Étant donné que l'avis de paiement de Camille Roux ne parvient jamais au site
Quand la vérification auprès du prestataire passe, au plus 5 minutes plus tard
Alors la réservation de Camille est confirmée

**Un paiement arrivé après la reprise du créneau**
Étant donné que la retenue de Camille Roux pour le samedi 13 mars à 12 h a expiré à 13 h 22 et que Hugo Lefèvre a réservé ce créneau à 13 h 23
Quand le paiement de Camille, validé à la dernière seconde, est confirmé par le prestataire à 13 h 24
Alors Camille est remboursée de 20 € automatiquement
Et « Ma réservation » lui explique que le créneau a été repris et que l'acompte lui est rendu
Et la réservation de Hugo reste confirmée

**Un montant inattendu**
Étant donné que la réservation de Camille Roux attend un acompte de 20,00 €
Quand le prestataire confirme un paiement de 1,00 € pour cette réservation
Alors la réservation n'est pas confirmée
Et une alerte part à l'opérateur

**Un remboursement que le site n'a pas demandé**
Étant donné que la réservation de Camille Roux est confirmée
Quand un remboursement de 20 € est fait depuis le tableau de bord du prestataire
Alors une alerte part à Claire et à l'opérateur
Et le jeudi 11 mars à 14 h 30 reste réservé jusqu'à leur décision

**Une contestation après le rendez-vous**
Étant donné que le rendez-vous de Hugo Lefèvre du samedi 13 mars est passé
Quand le prestataire annonce le 2 avril que Hugo conteste son paiement auprès de sa banque
Alors la réservation passe à « contestée »
Et une alerte part à Claire pour qu'elle réponde à la contestation

### Critères de recette

- Un paiement fait sans retour sur le site confirme la réservation.
- Les avis faux, trop anciens, en double ou dans le désordre ne créent ni ne défont aucune réservation ; le simulateur le montre en direct.
- Un avis perdu est rattrapé en 5 minutes au plus.
- Un paiement tardif sur un créneau repris est remboursé, et la réservation de l'autre client est intacte.
- Un montant inattendu, un remboursement non demandé et une contestation déclenchent chacun leur alerte.
- Le journal des opérations retrace chaque paiement et chaque remboursement.

### Contraintes

- Prestataire : ADR 0001, Stripe Checkout simulé jusqu'aux vraies clés (`docs/adr/0001-prestataire-de-paiement.md`, PR #13), décisions 3 à 9 : l'avis n'est qu'un signal, la vérité est relue chez le prestataire ; une erreur 500 est une issue inconnue ; ce que Stripe renvoie n'est pas gardé.
- États et garanties : ADR 0002, une application avec serveur et PostgreSQL (`docs/adr/0002-une-application-avec-serveur-et-base.md`, PR #13) : états qui n'avancent que dans un sens, avis traités une seule fois, journal à champs fermés, tâches de fond avec un bail en base.
- Sécurité et preuves : modèle de menaces (`docs/securite/modele-de-menaces-paiement.md`, PR #13), M1 (avis falsifié), M2 (rejeu), M3 (désordre), M4 (montant), M6 (paiement tardif), M7 (avis perdu), M10 (contestation), M18 (journal), M21 (remboursement non demandé), M27 (tâches de fond). Chaque cas est joué contre le pilotage du simulateur.
- Supervision : alertes avec seuil, destinataire et geste, selon le tableau de l'ADR 0003, conteneur et secrets (`docs/adr/0003-hebergement-en-conteneur-et-secrets.md`, PR #13).
- Données personnelles : ni les coordonnées renvoyées par le prestataire ni le corps brut des avis ne sont gardés ou journalisés (M22).
- Accessibilité : contraste d'au moins 4,5:1 (AA), tout se fait au clavier avec un focus visible, cibles tactiles de 44 px au moins, messages d'erreur annoncés aux lecteurs d'écran.
- Design : couleurs, polices et espacements issus du design system ; aucune ressource tierce (ni police, ni script, ni mesure d'audience).

### Profil client

Standard

### Appétit : durée

3 h

### Appétit : coût IA

35 $

### Touche l'interface

Oui

### Story map et maquettes

![Maquette : confirmation, atteinte par l'avis du prestataire](https://github.com/user-attachments/assets/1deb78f2-207f-4d88-adc5-9ec158d73241)

Maquettes à 1280 pixels de large, vérifiées à 375 pixels, sur le design system du site. Les dates sont celles des scénarios : nous sommes le mardi 9 mars 2027.
