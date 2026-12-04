---
intention: https://github.com/EtienneLescot/forge-vitrine/issues/14
numero: 14
titre: "Intention : réserver un créneau de révision"
figee_le: 2026-12-04T17:17:12.111Z
issue_modifiee_le: 2026-12-04T17:08:45Z
proprietaire: "@EtienneLescot"
curseur: jalons
---

# Intention : réserver un créneau de révision

Copie figée de l'intention au démarrage du build. Ne pas modifier : c'est la référence de la revalidation.

### Le problème et la valeur attendue

Besoin : #11

Des clients réservent par téléphone puis ne viennent pas, et ceux qui voudraient réserver le soir ne le peuvent pas. Avec cette intention, le client choisit lui-même un créneau d'une heure libre, donne ses coordonnées, lit les conditions, et le créneau lui est retenu 15 minutes, le temps de payer. Personne d'autre ne peut prendre ce créneau entre-temps, même en cliquant à la même seconde. Le métier le constatera en réservant depuis son téléphone un soir de fermeture.

C'est la première des quatre intentions du besoin : elle fait aussi passer le site d'une vitrine à une application avec une base de données.

Note de cadrage : https://github.com/EtienneLescot/forge-vitrine/issues/11#issuecomment-7418292952

### Dans le périmètre

- Une page « Réserver une révision », accessible depuis la page d'accueil et l'en-tête.
- Le calendrier des créneaux d'une heure, semaine par semaine : du mardi au vendredi de 9 h 30 à 17 h 30, le samedi de 9 h à 16 h ; aucun créneau le dimanche, le lundi et les jours fériés légaux.
- Les créneaux sont proposés au plus tard 2 h avant leur début, et jusqu'au 30e jour inclus.
- Un créneau déjà réservé, ou retenu par un autre client, n'est pas proposé.
- La saisie du prénom, du nom, de l'e-mail et du téléphone, avec la mention d'information sur les données personnelles.
- Les conditions d'annulation, affichées avant le paiement, et leur acceptation explicite ; la version des conditions acceptées et l'heure sont gardées.
- Pour un créneau qui commence dans moins de 24 h, un avertissement propre et un accord explicite : l'acompte ne pourra pas être remboursé en ligne.
- Au départ vers le paiement, le créneau est retenu 15 minutes pour ce client, puis libéré s'il n'est pas payé.
- Deux clients sur le même créneau au même instant : un seul l'obtient ; l'autre lit « Ce créneau vient d'être réservé » et voit les créneaux libres les plus proches.
- Au plus 2 retenues en cours et 3 réservations à venir par e-mail ou par téléphone.
- Le récapitulatif : la révision complète à 59 €, l'acompte de 20 € à payer en ligne, les 39 € qui restent à régler à l'atelier.

### Hors périmètre

- Le paiement de l'acompte (intention suivante) : d'ici là, le départ vers le paiement retient le créneau et affiche l'heure de fin de la retenue.
- Les autres prestations que la révision complète.
- La vue de l'atelier : voir ses réservations, bloquer un créneau.
- L'e-mail de confirmation, le compte client.

### Scénarios métier

**Voir les créneaux libres de la semaine**
Étant donné que nous sommes le mardi 9 mars 2027 à 13 h et que le jeudi 11 mars à 14 h 30 est libre
Quand j'ouvre « Réserver une révision »
Alors je vois la semaine du 9 au 13 mars, du mardi au samedi
Et le jeudi 11 mars à 14 h 30 est proposé
Et le dimanche et le lundi n'apparaissent pas

**Ne pas réserver à moins de 2 h**
Étant donné que nous sommes le mardi 9 mars 2027 à 13 h 30
Quand je regarde les créneaux du jour
Alors le créneau de 14 h 30 n'est pas proposé
Et le créneau de 15 h 30, qui commence dans 2 h pile, est proposé

**Réserver jusqu'à 30 jours à l'avance**
Étant donné que nous sommes le mardi 9 mars 2027
Quand j'avance jusqu'à la semaine du 6 au 10 avril
Alors les créneaux du jeudi 8 avril sont proposés
Et aucun créneau n'est proposé à partir du vendredi 9 avril

**Fermé les jours fériés**
Étant donné que nous sommes le mardi 27 avril 2027 et que le jeudi 6 mai est le jeudi de l'Ascension
Quand j'affiche la semaine du 4 au 8 mai
Alors aucun créneau n'est proposé le jeudi 6 mai ni le samedi 8 mai
Et les créneaux du mardi 4, du mercredi 5 et du vendredi 7 mai sont proposés

**Retenir le créneau le temps de payer**
Étant donné que Camille Roux a choisi le jeudi 11 mars à 14 h 30 et saisi ses coordonnées
Quand elle accepte les conditions et part payer à 13 h 07
Alors le créneau lui est retenu jusqu'à 13 h 22
Et un autre client ne voit plus ce créneau

**Libérer un créneau qui n'est pas payé**
Étant donné que le jeudi 11 mars à 14 h 30 est retenu pour Camille Roux depuis 13 h 07 et qu'elle n'a pas payé
Quand il est 13 h 22
Alors le créneau est de nouveau proposé à tous

**Deux clients sur le même créneau à la même seconde**
Étant donné que Camille Roux et Hugo Lefèvre ont tous deux choisi le samedi 13 mars à 12 h
Quand ils partent payer à la même seconde
Alors un seul des deux obtient le créneau
Et l'autre lit « Ce créneau vient d'être réservé » avec les créneaux libres les plus proches, dont le samedi 13 mars à 13 h

**Prévenir pour un créneau à moins de 24 h**
Étant donné que nous sommes le mardi 9 mars 2027 à 13 h 05 et que Camille Roux choisit le jour même à 16 h 30
Quand elle arrive au récapitulatif
Alors elle lit que l'acompte de 20 € ne pourra pas être remboursé en ligne
Et elle ne peut partir payer qu'après l'avoir accepté

**Limiter les retenues d'une même personne**
Étant donné que deux créneaux sont déjà retenus avec le téléphone 06 39 98 12 34
Quand un troisième est demandé avec ce même téléphone
Alors il est refusé
Et le message invite à terminer les paiements en cours ou à appeler l'atelier au 03 53 01 42 17

### Critères de recette

- Le calendrier propose les bons créneaux, aux bonnes heures, et aucun le dimanche, le lundi ni le 6 mai 2027.
- Un créneau à 1 h 59 n'est pas proposé ; un créneau à 2 h pile l'est ; le 30e jour est le dernier proposé.
- Deux navigateurs qui partent payer le même créneau au même instant : un seul l'obtient.
- Un créneau retenu disparaît du calendrier des autres, puis revient 15 minutes plus tard s'il n'est pas payé.
- Le récapitulatif affiche 59 €, 20 € et 39 €, et les conditions d'annulation avec la date limite exacte.
- Un créneau à moins de 24 h affiche son avertissement et exige un accord explicite.
- La page de réservation se lit sur un téléphone de 375 pixels de large, sans défilement de côté.
- La page reprend les maquettes et le design system.

### Contraintes

- Architecture : ADR 0002, une application avec serveur et PostgreSQL (`docs/adr/0002-une-application-avec-serveur-et-base.md`, PR #13). Le passage de la configuration de la forge en mode serveur est un chemin sensible, relu par l'opérateur.
- Concurrence : un créneau n'a qu'une réservation active, garanti par la base et non par le code ; prouvé par un test de vingt réservations simultanées contre la vraie base (modèle de menaces (`docs/securite/modele-de-menaces-paiement.md`, PR #13), M11).
- Abus : limites par e-mail et téléphone ; l'adresse IP, prise au dernier proxy de confiance, ne sert qu'à limiter le débit (modèle de menaces, M12 et M14).
- Temps : calendrier dans le fuseau Europe/Paris, durées en instants absolus, horloge du serveur seule à faire foi ; bornes de 2 h, de 30 jours et de 24 h testées, ainsi que la semaine du changement d'heure du 28 mars 2027 (modèle de menaces, M13).
- Données personnelles : prénom, nom, e-mail et téléphone seulement ; mention d'information, durées et cookie de réservation selon les exigences D1 à D3 du modèle de menaces ; aucune donnée personnelle dans les journaux ni dans les adresses (M22) ; requêtes paramétrées et champs validés (M23).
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

![Maquette : choisir un créneau](https://github.com/user-attachments/assets/51e60050-c547-46c2-8291-8a2ade9ea5fd)

![Maquette : coordonnées et récapitulatif](https://github.com/user-attachments/assets/28c173dc-ccd6-495e-abc3-a0f23b7880e7)

![Maquette : récapitulatif d'un créneau à moins de 24 h](https://github.com/user-attachments/assets/f6a05fca-f421-4778-ab95-ecd0add1d440)

![Maquette : choisir un créneau, sur téléphone](https://github.com/user-attachments/assets/6e03d956-5921-4a9d-b31a-f9d5e01a71be)

Maquettes à 1280 pixels de large, vérifiées à 375 pixels, sur le design system du site. Les dates sont celles des scénarios : nous sommes le mardi 9 mars 2027.
