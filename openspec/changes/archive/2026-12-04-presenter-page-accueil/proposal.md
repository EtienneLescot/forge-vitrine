Intention : #7

# Proposal

## Why

Les clients de La Bicyclerie Mirabelle appellent sans cesse pour connaître les horaires et les prix, et les passants ne savent pas ce que l'atelier répare. Le site n'affiche aujourd'hui qu'une page « en préparation » : une page d'accueil qui donne en quelques secondes les prestations, les tarifs, les horaires et les coordonnées, sur téléphone comme sur ordinateur, répond directement à ces questions.

## What Changes

- La page d'accueil dit en une phrase ce que fait l'atelier, avec deux appels à l'action : appeler et venir à l'atelier.
- Elle présente les six prestations avec leur tarif exact, la mention du devis gratuit et de la réparation souvent faite dans la journée.
- Elle affiche les horaires des sept jours, lisibles par un lecteur d'écran, le dimanche et le lundi marqués « Fermé ».
- Elle donne l'adresse, le téléphone qu'on touche pour appeler et l'e-mail ; sur ordinateur, le téléphone et l'adresse sont visibles sans faire défiler.
- Elle se lit sur un téléphone de 375 pixels sans zoom ni défilement de côté, et chaque lien ou bouton s'atteint au clavier avec un focus visible.
- Le pied de page indique, discrètement, que l'atelier est fictif.
- La page reprend la maquette validée et le design system ; elle ne charge aucune ressource tierce et ne dépose aucun cookie.

### Hors périmètre

Repris de l'intention :

- La prise de rendez-vous en ligne.
- Le formulaire de contact.
- Le paiement en ligne et la vente d'accessoires.
- Une carte interactive ou tout autre service extérieur.
- Les avis clients, les actualités, les autres langues.
- Les photos de l'atelier.

## Capabilities

### New Capabilities

- `accueil` : la page d'accueil du site vitrine, qui présente l'atelier, ses prestations et tarifs, ses horaires et ses coordonnées.

### Modified Capabilities

Aucune.

## Impact

- La page d'accueil du site statique remplace la page « en préparation ».
- Le contenu (prestations, tarifs, horaires, coordonnées) vit dans un module typé, testé unitairement.
- La feuille de style des tokens du design system est chargée par la mise en page racine.
- Aucune dépendance ajoutée, aucun service extérieur.
