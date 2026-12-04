# Design

## Context

Le site est un export statique Next.js publié sur GitHub Pages. La page d'accueil n'affiche qu'un titre et « Site en préparation ». Le design system (`DESIGN.md`, `design/tokens.json`, `design/tokens.css`) est en place, et la maquette validée par le métier est jointe à l'intention, à 1280 pixels de large et vérifiée à 375 pixels. Voir `proposal.md` pour la motivation, et la spec `accueil` pour le comportement attendu.

Contraintes qui pèsent sur l'approche : aucune ressource tierce, polices du système uniquement, aucune collecte de données, et les couleurs, polices et espacements uniquement par les tokens (`npx forge tokens`).

## Goals / Non-Goals

**Goals:**

- Reproduire fidèlement la maquette : mêmes sections, mêmes textes, même hiérarchie, même rendu, sur ordinateur et sur téléphone.
- Garder une seule source pour le contenu métier (prestations, tarifs, horaires, coordonnées), testée unitairement.
- Une page entièrement statique, servie telle quelle, sans code côté client propre à la page.

**Non-Goals:**

- Un système de gestion de contenu ou une page d'administration des tarifs.
- Un découpage en bibliothèque de composants réutilisables : une seule page en a besoin.

## Decisions

### Le contenu dans un module typé

Les prestations, les tarifs, les horaires et les coordonnées vivent dans un module TypeScript typé, avec les fonctions de mise en forme : le prix (« 59 € », « dès 10 € »), la plage horaire (« 9 h 30 – 18 h 30 », « Fermé »), le résumé des horaires (« Mar. au ven. », « Du mardi au vendredi », « Fermé le dimanche et le lundi »), le lien d'appel (`tel:+33353014217`) et l'adresse sur une ligne. Les horaires sont décrits jour par jour, en heures et minutes ; les résumés de l'en-tête et du pied de page en sont déduits, pour qu'un changement d'horaire ne laisse jamais deux versions contradictoires sur la page.

Alternative écartée : écrire les textes en dur dans la page. Plus court, mais les horaires apparaîtraient en trois endroits à tenir d'accord à la main, et rien ne serait testé unitairement.

### Une page serveur, des styles globaux sur les tokens

La page est un composant serveur rendu au build ; elle n'ajoute aucun script. La mise en page racine charge la feuille des tokens, puis une feuille de style globale qui reprend les classes de la maquette, en n'utilisant que des `var(--…)` pour les couleurs, les polices et les espacements. Les largeurs, points de rupture et bordures restent en valeurs simples, comme le permet le contrôle des tokens.

Alternative écartée : des modules CSS par composant. Ils n'apportent rien pour une seule page, et éloignent le code de la maquette qu'il reproduit.

### Les icônes et l'illustration en SVG en ligne

Les icônes et le vélo de l'accroche sont des SVG écrits dans la page, décoratifs (`aria-hidden`), colorés par `currentColor` et par les tokens. Aucune image ni police d'icônes à charger.

### Accessibilité

- Un seul titre de premier niveau (la phrase d'accroche), un titre de deuxième niveau par section, un titre de troisième niveau par prestation.
- Les horaires sont un tableau, avec une légende masquée visuellement et un en-tête de ligne par jour : un lecteur d'écran annonce chaque jour avec ses horaires.
- Le focus clavier est un contour de 3 px décalé de 2 px, en `primaire` sur fond clair et en `accent` sur fond vert, comme le prévoit le design system.
- Les contrastes viennent des paires de tokens vérifiées AA dans `DESIGN.md`.

### Les tests

- Tests unitaires (Vitest) sur le module de contenu : tarifs, horaires des sept jours, résumés, lien d'appel.
- Un test E2E Playwright par scénario de la spec, joué sur la preview et filmé. Le scénario « ordinateur » se joue dans une fenêtre de 1280 × 800 pixels (la largeur de la maquette, la hauteur d'un écran d'ordinateur portable courant) ; le scénario « téléphone » dans une fenêtre de 375 × 812 pixels.

## Risks / Trade-offs

- [Les polices du système varient d'un poste à l'autre ; un titre plus large peut passer sur une ligne de plus et repousser les informations pratiques] → le test « ordinateur » vérifie que le téléphone et l'adresse sont entièrement visibles sans défilement ; il est joué sur la preview en CI, avec les polices du runner.
- [Le serveur de développement de Next.js ajoute un bouton d'outils qui peut prendre le focus] → le test clavier ne compte que les liens et boutons de la page.
