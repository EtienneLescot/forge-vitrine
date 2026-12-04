---
intention: https://github.com/EtienneLescot/forge-vitrine/issues/7
numero: 7
titre: "Intention : présenter l'atelier, ses tarifs, ses horaires et ses coordonnées sur une page d'accueil"
figee_le: 2026-12-04T14:25:50.394Z
issue_modifiee_le: 2026-12-04T14:24:25Z
proprietaire: "@EtienneLescot"
curseur: jalons
---

# Intention : présenter l'atelier, ses tarifs, ses horaires et ses coordonnées sur une page d'accueil

Copie figée de l'intention au démarrage du build. Ne pas modifier : c'est la référence de la revalidation.

### Le problème et la valeur attendue

Besoin : #3

Les clients de La Bicyclerie Mirabelle appellent sans cesse pour connaître les horaires et les prix, et les gens qui passent devant l'atelier ne savent pas ce qu'on y répare. Les personnes concernées sont les cyclistes du quartier, surtout ceux qui vont travailler à vélo, et les familles qui ressortent les vélos du garage au printemps.

Une fois la page en ligne, chacun trouve en quelques secondes, sur son téléphone comme sur un ordinateur, les prestations et leurs tarifs, les horaires, l'adresse et le téléphone, et peut appeler d'un geste. Le métier le constatera à moins d'appels pour demander les horaires et les prix, et à des clients qui arrivent en connaissant déjà le tarif.

Note de cadrage : https://github.com/EtienneLescot/forge-vitrine/issues/3#issuecomment-7414071433

### Dans le périmètre

- Une page d'accueil qui dit en une phrase ce que fait l'atelier, avec deux appels à l'action : appeler et venir à l'atelier.
- Les six prestations et leur tarif : révision complète 59 € ; réparation de crevaison 15 € ; réglage des freins 12 € ; réglage du dérailleur 15 € ; entretien de vélo électrique 79 € ; montage d'accessoires dès 10 €.
- La mention du devis gratuit et de la réparation souvent faite dans la journée.
- Les horaires jour par jour : du mardi au vendredi de 9 h 30 à 18 h 30, le samedi de 9 h à 17 h, fermé le dimanche et le lundi.
- L'adresse (8 rue des Rayons, 54000 Nancy), le téléphone (03 53 01 42 17) qu'on touche pour appeler, et l'e-mail (contact@bicyclerie-mirabelle.example).
- Un affichage confortable sur téléphone comme sur ordinateur.
- La mention discrète, en pied de page, que l'atelier est fictif : c'est un site de démonstration.

### Hors périmètre

- La prise de rendez-vous en ligne.
- Le formulaire de contact.
- Le paiement en ligne et la vente d'accessoires.
- Une carte interactive ou tout autre service extérieur.
- Les avis clients, les actualités, les autres langues.
- Les photos de l'atelier.

### Scénarios métier

**Voir le prix d'une révision complète**
Étant donné que la révision complète coûte 59 €
Quand j'ouvre la page d'accueil et que je regarde les prestations
Alors je lis « Révision complète » avec le prix « 59 € »
Et je lis que le devis est gratuit

**Savoir si l'atelier est ouvert le samedi**
Étant donné que l'atelier ouvre le samedi de 9 h à 17 h et ferme le dimanche et le lundi
Quand je consulte les horaires sur la page d'accueil
Alors je lis « Samedi » avec « 9 h – 17 h »
Et je lis « Fermé » pour le dimanche et pour le lundi

**Trouver le téléphone et l'adresse dès l'arrivée**
Étant donné que j'ouvre la page d'accueil sur un ordinateur
Quand je regarde le haut de la page, sans la faire défiler
Alors je vois le téléphone « 03 53 01 42 17 » et l'adresse « 8 rue des Rayons, 54000 Nancy »

**Lire la page et appeler depuis un téléphone**
Étant donné que je consulte la page sur un téléphone de 375 pixels de large
Quand je la fais défiler jusqu'en bas
Alors je lis les prestations, les horaires et l'adresse sans zoomer ni faire défiler de côté
Et le bouton « Appeler le 03 53 01 42 17 » propose d'appeler ce numéro

### Critères de recette

- Les six prestations s'affichent, chacune avec son tarif exact.
- Les horaires des sept jours s'affichent, le dimanche et le lundi marqués « Fermé ».
- Sur ordinateur, le téléphone et l'adresse sont visibles sans faire défiler.
- Sur téléphone, toucher « Appeler » propose d'appeler le 03 53 01 42 17.
- « Venir à l'atelier » mène à l'adresse et aux horaires.
- La page se lit sur un téléphone sans zoom ni défilement de côté.
- Chaque lien et chaque bouton s'atteint et s'active au clavier, avec un repère de focus visible.
- Le pied de page indique que l'atelier est fictif.
- La page reprend la maquette et le design system.

### Contraintes

- Accessibilité : contraste d'au moins 4,5:1 pour tout texte (niveau AA), navigation complète au clavier avec focus visible, titres hiérarchisés, horaires lisibles par un lecteur d'écran.
- Légèreté : aucune ressource tierce, ni police, ni carte, ni script, ni mesure d'audience ; polices du système uniquement.
- Données personnelles : aucune donnée collectée sur les visiteurs, ni formulaire, ni cookie, ni traceur.
- Design : couleurs, polices et espacements issus du design system.

### Profil client

Standard

### Appétit : durée

2 h

### Appétit : coût IA

20 $

### Touche l'interface

Oui

### Story map et maquettes

![Maquette : page d'accueil](https://github.com/user-attachments/assets/2f7fc776-44f4-444c-9e90-ed7b2cac8305)

Maquette de la page d'accueil à 1280 pixels de large, vérifiée aussi à 375 pixels. Elle s'appuie sur le design system proposé dans la PR #4 : https://github.com/EtienneLescot/forge-vitrine/pull/4
