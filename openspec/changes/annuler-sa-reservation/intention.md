---
intention: https://github.com/EtienneLescot/forge-vitrine/issues/17
numero: 17
titre: "Intention : annuler sa réservation et être remboursé à plus de 24 h"
figee_le: 2026-12-04T22:23:15.380Z
issue_modifiee_le: 2026-12-04T17:08:47Z
proprietaire: "@EtienneLescot"
curseur: jalons
---

# Intention : annuler sa réservation et être remboursé à plus de 24 h

Copie figée de l'intention au démarrage du build. Ne pas modifier : c'est la référence de la revalidation.

### Le problème et la valeur attendue

Besoin : #11

Un client empêché doit pouvoir libérer son créneau à temps, pour qu'un autre en profite, sans appeler l'atelier. Avec cette intention, le client annule en ligne avec son lien personnel : au moins 24 h avant le rendez-vous, l'acompte de 20 € lui est remboursé automatiquement sur la carte utilisée et le créneau est remis en vente ; à moins de 24 h, l'annulation en ligne est refusée, avec une explication et le téléphone de l'atelier. Le métier le constatera en annulant une réservation de test la veille au matin, puis la veille au soir.

Note de cadrage : https://github.com/EtienneLescot/forge-vitrine/issues/11#issuecomment-7418292952

### Dans le périmètre

- Le lien d'annulation, personnel : l'ouvrir affiche la réservation ; l'annulation exige un geste explicite.
- Au moins 24 h avant le créneau, 24 h pile compris : annulation, remboursement intégral de 20 € vers la carte utilisée, créneau de nouveau proposé.
- La page d'annulation dit que le crédit apparaît sous 5 à 10 jours ouvrés, selon la banque.
- À moins de 24 h : « L'annulation en ligne n'est plus possible », pourquoi, et le bouton pour appeler l'atelier ; aucun texte ne dit que l'acompte est perdu.
- Sur le navigateur de la réservation, « Ma réservation » permet aussi d'annuler.
- Un double clic ne rembourse qu'une fois ; un lien inventé, déjà utilisé ou échu affiche une page générique.
- Un remboursement en attente chez le prestataire reste « en cours » ; au-delà de 7 jours, une alerte demande de recharger le solde, jamais de rembourser autrement.
- Un remboursement échoué passe à « remboursement en échec » et demande à l'atelier de rembourser par un autre moyen.
- Une réponse incertaine du prestataire ne crée jamais un second remboursement.

### Hors périmètre

- L'annulation à l'initiative de l'atelier et l'enregistrement d'une annulation reçue par téléphone (vue de l'atelier).
- La fonction de rétractation en ligne, exigée par la loi depuis juin 2026, et la validation juridique de la règle des 24 h : à faire avant toute mise en service réelle.
- Le message de remboursement par e-mail.
- Le déplacement d'un rendez-vous sur un autre créneau.

### Scénarios métier

**Annuler la veille au matin et être remboursé**
Étant donné que Camille Roux a réservé le jeudi 11 mars 2027 à 14 h 30 et payé 20 €
Quand elle ouvre son lien d'annulation le mercredi 10 mars à 10 h 15 et confirme l'annulation
Alors sa réservation est annulée
Et un remboursement de 20 € part sur la carte qu'elle a utilisée
Et le jeudi 11 mars à 14 h 30 est de nouveau proposé

**Annuler à 24 h pile**
Étant donné que le rendez-vous de Camille Roux est le jeudi 11 mars 2027 à 14 h 30
Quand elle confirme l'annulation le mercredi 10 mars à 14 h 30 précises
Alors elle est remboursée de 20 €

**Refuser l'annulation à moins de 24 h**
Étant donné que le rendez-vous de Camille Roux est le jeudi 11 mars 2027 à 14 h 30
Quand elle ouvre son lien d'annulation le mercredi 10 mars à 16 h 40
Alors elle lit « L'annulation en ligne n'est plus possible » et pourquoi
Et elle voit le bouton « Appeler l'atelier au 03 53 01 42 17 »
Et aucun remboursement n'est demandé

**Ouvrir le lien n'annule rien**
Étant donné que la réservation de Camille Roux est confirmée
Quand un logiciel de messagerie ouvre son lien d'annulation pour en afficher un aperçu
Alors la réservation reste confirmée

**Un double clic ne rembourse qu'une fois**
Étant donné que Camille Roux annule le mercredi 10 mars à 10 h 15
Quand elle clique deux fois de suite sur « Annuler et être remboursé de 20 € »
Alors un seul remboursement de 20 € est demandé

**Un lien inventé**
Étant donné qu'aucune réservation ne correspond à un lien d'annulation inventé
Quand quelqu'un l'ouvre
Alors il voit une page générique, sans aucune information sur une réservation

**Un remboursement en attente chez le prestataire**
Étant donné que le solde de l'atelier chez le prestataire ne couvre pas, pour l'instant, le remboursement de Camille Roux
Quand Camille annule le mercredi 10 mars à 10 h 15
Alors elle lit que son remboursement est en cours
Et après 7 jours d'attente, une alerte demande à l'atelier de recharger son solde, sans jamais rembourser autrement

**Un remboursement qui échoue**
Étant donné que le remboursement de Camille Roux a été accepté le mercredi 10 mars
Quand le prestataire annonce le samedi 20 mars qu'il a échoué, la carte ayant expiré
Alors la réservation passe à « remboursement en échec »
Et une alerte demande à l'atelier de rembourser Camille par un autre moyen

**Une réponse incertaine du prestataire**
Étant donné que le prestataire répond par une erreur à la demande de remboursement de Camille Roux alors qu'il l'a enregistrée
Quand le site reprend la demande
Alors il retrouve ce remboursement
Et il n'en crée pas un second

### Critères de recette

- Une annulation la veille au matin rembourse 20 € et remet le créneau en vente.
- À 24 h pile, l'annulation est remboursée ; à 23 h 59, elle est refusée avec son explication.
- Le refus à moins de 24 h n'écrit nulle part que l'acompte est perdu et propose d'appeler l'atelier.
- Ouvrir le lien n'annule rien ; un double clic ne rembourse qu'une fois ; un lien inventé ne dévoile rien.
- Les remboursements en attente, échoués ou incertains suivent chacun leur geste, sans jamais rembourser deux fois.
- Les pages reprennent les maquettes et le design system.

### Contraintes

- Lien d'annulation : ADR 0002, une application avec serveur et PostgreSQL (`docs/adr/0002-une-application-avec-serveur-et-base.md`, PR #13) : jeton de 128 bits, stocké haché, transporté dans le fragment de l'adresse, mort après usage ou au début du créneau ; pages sans cache ni référent ; annulation par geste explicite.
- Remboursement : ADR 0001, Stripe Checkout simulé jusqu'aux vraies clés (`docs/adr/0001-prestataire-de-paiement.md`, PR #13), décisions 6 et 7 : clé d'idempotence par annulation ; une erreur 500 est une issue inconnue, on relit les remboursements du paiement avant tout nouvel essai.
- Sécurité et preuves : modèle de menaces (`docs/securite/modele-de-menaces-paiement.md`, PR #13), M13 (bornes de 24 h), M15 (lien deviné), M16 (double remboursement), M17 (annulation involontaire), M18 (contestation), M19 (remboursement bloqué ou échoué), M20 (issue inconnue).
- Droit : la règle des 24 h est celle fixée par Claire ; sa validité face au droit de rétractation est à faire valider par un juriste avant toute mise en service réelle (note de recherche, section 7, PR #13).
- Supervision : alertes « remboursement en attente » et « remboursement en échec » avec leur geste, selon l'ADR 0003, conteneur et secrets (`docs/adr/0003-hebergement-en-conteneur-et-secrets.md`, PR #13).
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

![Maquette : annulation possible, plus de 24 h avant](https://github.com/user-attachments/assets/825e25e1-8e21-42c4-859c-4231abd8ee0a)

![Maquette : annulation enregistrée, remboursement en cours](https://github.com/user-attachments/assets/3024d4ee-f86b-40af-b115-beff296f69a8)

![Maquette : annulation refusée, moins de 24 h avant](https://github.com/user-attachments/assets/eee30e8b-4d1c-4a50-8f80-ec08ce56160b)

Maquettes à 1280 pixels de large, vérifiées à 375 pixels, sur le design system du site. Les dates sont celles des scénarios : nous sommes le mardi 9 mars 2027.
