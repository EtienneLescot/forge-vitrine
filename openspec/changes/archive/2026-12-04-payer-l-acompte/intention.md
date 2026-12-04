---
intention: https://github.com/EtienneLescot/forge-vitrine/issues/15
numero: 15
titre: "Intention : payer l'acompte de 20 € pour confirmer la réservation"
figee_le: 2026-12-04T19:24:06.655Z
issue_modifiee_le: 2026-12-04T17:08:46Z
proprietaire: "@EtienneLescot"
curseur: jalons
---

# Intention : payer l'acompte de 20 € pour confirmer la réservation

Copie figée de l'intention au démarrage du build. Ne pas modifier : c'est la référence de la revalidation.

### Le problème et la valeur attendue

Besoin : #11

Une réservation sans engagement ne règle pas les absences. Avec cette intention, le client paie un acompte de 20 € sur la page sécurisée du prestataire de paiement, 3-D Secure compris, sans que l'atelier voie jamais un numéro de carte. La réservation n'est confirmée que lorsque le prestataire confirme le paiement ; le client voit alors sa confirmation, le reste à régler et son lien d'annulation. Le métier le constatera en payant avec une carte de test, puis en essayant une carte refusée.

Dans la démonstration, le prestataire est simulé, et sa page le dit en permanence ; le code est celui de la vraie intégration avec Stripe.

Note de cadrage : https://github.com/EtienneLescot/forge-vitrine/issues/11#issuecomment-7418292952

### Dans le périmètre

- Au départ vers le paiement, une session de paiement de 20,00 € est ouverte chez le prestataire ; le montant est fixé par le site, jamais par le navigateur.
- Le client est redirigé vers la page de paiement du prestataire, clairement marquée « paiement simulé » dans la démonstration.
- Le paiement accepté, l'authentification 3-D Secure réussie ou échouée, la carte refusée ; le client peut réessayer tant que sa retenue court.
- Au retour, la page de confirmation relit le paiement chez le prestataire : la réservation n'est confirmée que s'il est payé, du bon montant, en euros ; sinon, « paiement en cours de confirmation ».
- La page de confirmation : le créneau, l'adresse, l'acompte payé, les 39 € à régler à l'atelier, la référence, et le lien d'annulation, montré une fois, avec la date limite.
- Imprimer ou enregistrer le récapitulatif.
- « Ma réservation » : sur le même navigateur, le client retrouve sa réservation jusqu'au créneau, même s'il a fermé l'onglet ; ailleurs, l'adresse de retour n'affiche aucune donnée personnelle.
- Revenir sans payer libère le créneau tout de suite.
- La fin de la retenue pendant le paiement ferme la session de paiement et libère le créneau.
- Si le prestataire ne répond pas, un message clair avec le téléphone de l'atelier, et le créneau libéré.

### Hors périmètre

- La confirmation par les avis du prestataire, quand le client ne revient pas sur le site, et les paiements arrivés trop tard (intention suivante).
- L'annulation et le remboursement.
- L'e-mail de confirmation : hors de cette démonstration ; il sera obligatoire avant toute mise en service réelle.
- Les vraies clés de Stripe et les autres moyens de paiement que la carte.

### Scénarios métier

**Payer et voir sa réservation confirmée**
Étant donné que Camille Roux a retenu le jeudi 11 mars 2027 à 14 h 30 à 13 h 07
Quand elle paie 20,00 € avec la carte de test 4242 4242 4242 4242
Alors elle arrive sur la page « Votre révision est réservée »
Et elle lit qu'il reste 39 € à régler à l'atelier
Et elle voit son lien d'annulation, valable jusqu'au mercredi 10 mars à 14 h 30

**Passer l'authentification 3-D Secure**
Étant donné que Camille Roux paie avec la carte de test 4000 0027 6000 3184
Quand sa banque lui demande de confirmer le paiement et qu'elle choisit « Valider »
Alors sa réservation est confirmée

**Échouer à l'authentification 3-D Secure**
Étant donné que Camille Roux paie avec la carte de test 4000 0027 6000 3184
Quand elle choisit « Échouer » à l'authentification
Alors la page du prestataire affiche un refus
Et sa réservation n'est pas confirmée
Et elle peut réessayer avec une autre carte jusqu'à 13 h 22

**Carte refusée**
Étant donné que Camille Roux paie avec la carte de test 4000 0000 0000 0002
Quand elle valide le paiement
Alors la page du prestataire lui dit que la carte est refusée
Et le créneau lui reste retenu jusqu'à 13 h 22

**La confirmation ne se fie pas à l'adresse**
Étant donné que la session de paiement de Hugo Lefèvre pour le samedi 13 mars à 12 h n'est pas payée
Quand quelqu'un ouvre l'adresse de retour de confirmation avec l'identifiant de cette session
Alors la page affiche « Paiement en cours de confirmation »
Et la réservation n'est pas confirmée

**L'adresse de retour ne dévoile rien dans un autre navigateur**
Étant donné que la réservation de Camille Roux est confirmée
Quand son adresse de retour est ouverte dans un autre navigateur
Alors la page n'affiche ni « Camille », ni le créneau, ni le lien d'annulation

**Revenir sans payer**
Étant donné que Camille Roux est sur la page de paiement du prestataire
Quand elle choisit « Retour à La Bicyclerie Mirabelle »
Alors elle revient au récapitulatif
Et le jeudi 11 mars à 14 h 30 est de nouveau proposé à tous

**La retenue se termine pendant le paiement**
Étant donné que Camille Roux est sur la page de paiement depuis 13 h 07 sans avoir payé
Quand il est 13 h 22
Alors la page du prestataire indique « Cette session de paiement a expiré »
Et le créneau est de nouveau proposé

**Le prestataire ne répond pas**
Étant donné que le prestataire de paiement ne répond plus
Quand Camille Roux part payer
Alors elle lit « Le paiement en ligne est momentanément indisponible » avec le téléphone de l'atelier
Et le créneau est libéré

**Retrouver sa réservation après avoir fermé l'onglet**
Étant donné que Camille Roux a payé sa réservation puis fermé l'onglet
Quand elle rouvre le site sur le même navigateur et va dans « Ma réservation »
Alors elle retrouve sa réservation du jeudi 11 mars à 14 h 30

### Critères de recette

- Un paiement avec 4242 4242 4242 4242 mène à la confirmation, avec 39 € à régler et le lien d'annulation.
- Le défi 3-D Secure réussi confirme ; échoué, il ne confirme pas et laisse réessayer.
- Une carte refusée ne confirme rien et garde le créneau retenu.
- La page de paiement simulée dit en permanence qu'aucune carte réelle n'est débitée.
- L'adresse de retour ouverte dans un autre navigateur ne montre aucune donnée personnelle.
- Le retour sans payer, la fin de la retenue et la panne du prestataire libèrent le créneau.
- « Ma réservation » retrouve la réservation sur le même navigateur.
- Les pages reprennent les maquettes et le design system.

### Contraintes

- Prestataire : ADR 0001, Stripe Checkout simulé jusqu'aux vraies clés (`docs/adr/0001-prestataire-de-paiement.md`, PR #13). Page de paiement hébergée, SDK officiel à version épinglée, montant fixé par le serveur, session expirée explicitement à la fin de la retenue, clé d'idempotence par retenue.
- Simulateur : le build s'appuie sur le simulateur dont l'ADR 0001 fixe le sous-ensemble de l'API ; la preview le démarre comme service de test, avec des valeurs de démonstration sans secret.
- Sécurité : modèle de menaces (`docs/securite/modele-de-menaces-paiement.md`, PR #13), M4 (montant), M5 (retour détourné), M6 (double paiement), M8 (prestataire en panne), M9 (pas de redirection ouverte), M10 (cartes volées), M25 (garde-fou de branchement).
- Cartes : aucune donnée de carte ne passe par le site (PCI DSS, SAQ A) ; aucune ressource tierce sur les pages de réservation ; politique de sécurité du contenu stricte.
- Données personnelles : l'e-mail et le nom saisis chez le prestataire ne sont ni gardés ni journalisés par le site (exigence D1, M22).
- Secrets : aucun dans le dépôt ni dans les previews (ADR 0003, conteneur et secrets (`docs/adr/0003-hebergement-en-conteneur-et-secrets.md`, PR #13)).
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

![Maquette : page de paiement du prestataire, simulée](https://github.com/user-attachments/assets/2c4201a3-7a15-40e0-bd12-09b2b5f2e76c)

![Maquette : authentification 3-D Secure, simulée](https://github.com/user-attachments/assets/0f28bfd0-6a2b-4a7c-bf4a-06b166a58733)

![Maquette : confirmation](https://github.com/user-attachments/assets/ea69650d-d498-4538-b48a-cee4728be182)

![Maquette : confirmation, sur téléphone](https://github.com/user-attachments/assets/fbf82e82-44d5-4745-8870-1b34b71dd6ed)

Maquettes à 1280 pixels de large, vérifiées à 375 pixels, sur le design system du site. Les dates sont celles des scénarios : nous sommes le mardi 9 mars 2027.
