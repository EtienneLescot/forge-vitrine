Intention : #14

## Why

Des clients réservent leur révision par téléphone puis ne viennent pas, et ceux qui voudraient réserver le soir ne le peuvent pas. Le client doit pouvoir choisir lui-même un créneau d'une heure libre, donner ses coordonnées, lire les conditions, et se voir retenir le créneau 15 minutes le temps de payer, sans que personne d'autre ne puisse le prendre entre-temps, même à la même seconde. C'est la première des quatre intentions du besoin #11 : elle fait passer le site d'une vitrine statique à une application avec un serveur et une base de données (ADR 0002 et 0003).

## What Changes

- Une page « Réserver une révision », accessible depuis l'en-tête et depuis la page d'accueil : le calendrier des créneaux d'une heure, semaine par semaine, avec les horaires d'ouverture, la fenêtre de 2 h à 30 jours, la fermeture le dimanche, le lundi et les jours fériés légaux.
- La saisie du prénom, du nom, de l'e-mail et du téléphone, validés, avec la mention d'information sur les données personnelles ; les conditions d'annulation avec leur date limite exacte, et leur acceptation explicite, dont la version et l'heure sont gardées ; un avertissement et un accord propres pour un créneau à moins de 24 h.
- La retenue du créneau pendant 15 minutes au départ vers le paiement, puis sa libération s'il n'est pas payé ; une page qui affiche la fin de la retenue au seul navigateur qui l'a faite.
- Un créneau n'a jamais qu'une réservation active, garanti par la base ; le second client lit « Ce créneau vient d'être réservé » avec les créneaux libres les plus proches.
- Au plus 2 retenues en cours et 3 réservations à venir par e-mail et par téléphone ; une limite de débit par adresse IP, prise au dernier proxy de confiance.
- Un journal des opérations qu'on ne modifie pas ; l'effacement des coordonnées d'une retenue jamais payée 24 h après son expiration.
- **BREAKING** (mise en service) : le site n'est plus un export statique publié sur GitHub Pages, mais une application Next.js rendue par un serveur, avec PostgreSQL, livrée en image de conteneur. GitHub Pages n'est plus mis à jour. La configuration de la forge passe en mise en service « conteneur ».

## Capabilities

### New Capabilities

- `reservation` : réserver un créneau de révision en ligne, du calendrier jusqu'à la retenue du créneau le temps de payer, avec ses règles de calendrier, de concurrence, d'abus et de données personnelles.
- `exploitation` : ce que l'application expose pour être mise en service et surveillée, à commencer par son contrôle de santé.

### Modified Capabilities

(aucune : la page d'accueil garde ses exigences ; elle gagne seulement un lien vers la réservation, couvert par la capacité `reservation`.)

## Hors périmètre

Repris de l'intention :

- Le paiement de l'acompte (intention suivante, #15) : d'ici là, le départ vers le paiement retient le créneau et affiche l'heure de fin de la retenue.
- Les autres prestations que la révision complète.
- La vue de l'atelier : voir ses réservations, bloquer un créneau.
- L'e-mail de confirmation, le compte client.

## Impact

- **Architecture** : application Next.js en sortie autonome, PostgreSQL par Drizzle ORM et `pg`, migrations versionnées, script de migration, route de santé ; image de conteneur multi-étapes, image de base épinglée par empreinte, utilisateur non privilégié.
- **Configuration de la forge** (chemin sensible) : `miseEnService` passe de `pages` à `conteneur`, avec `DATABASE_URL` comme secret de l'environnement `production` ; nouveaux chemins de code et chemins sensibles ; variables sans secret de la preview.
- **Dépendances** : `drizzle-orm`, `pg` ; en développement, PGlite et son serveur, `drizzle-kit`, `fast-check`.
- **Kit** : forge-kit v0.7.2, dont la preview tourne sur l'image de production.
