# Design system : La Bicyclerie Mirabelle

Atelier de réparation de vélos de quartier. Les valeurs vivent dans `design/tokens.json` ; `design/tokens.css` en est généré par `npx forge tokens --css`.

## Intention visuelle

Clair et chaleureux, comme un atelier où l'on est bien accueilli. Des couleurs naturelles : un vert profond, un fond crème, une encre sombre, et une touche de jaune mirabelle. Pas de jargon, pas d'effet : on trouve tout de suite le téléphone, l'adresse, les horaires et les prix.

## Principes

- **L'essentiel d'abord** : le téléphone et l'adresse sont visibles sans faire défiler, sur ordinateur comme sur mobile.
- **Un seul accent** : le jaune mirabelle sert à l'appel à l'action principal (« Appeler ») et à de rares pastilles. Jamais en fond de grande surface.
- **Lisible par tous** : texte d'au moins 4,5:1 sur son fond, cibles tactiles de 44 px au moins, focus clavier toujours visible.
- **Léger** : polices du système uniquement, aucune ressource tierce (ni police, ni carte, ni script externe).

## Palette

| Token                        | Valeur    | Usage                                       |
| ---------------------------- | --------- | ------------------------------------------- |
| `color.fond`                 | `#FBF6EA` | Fond crème de la page                       |
| `color.surface`              | `#FFFDF8` | Cartes posées sur le fond                   |
| `color.surface-teintee`      | `#EAF1E9` | Section alternée                            |
| `color.texte`                | `#1D2621` | Texte courant et titres                     |
| `color.texte-discret`        | `#4E5A53` | Texte secondaire, légendes                  |
| `color.primaire`             | `#1F5240` | Marque, boutons secondaires, prix, liens    |
| `color.primaire-fonce`       | `#173F31` | Survol, pied de page                        |
| `color.sur-primaire`         | `#FBF6EA` | Texte sur vert                              |
| `color.sur-primaire-discret` | `#D3E2D8` | Texte secondaire sur vert                   |
| `color.accent`               | `#F0B429` | Jaune mirabelle : bouton « Appeler »        |
| `color.accent-clair`         | `#FCEFC4` | Pastilles discrètes                         |
| `color.sur-accent`           | `#1D2621` | Texte sur jaune                             |
| `color.bordure`              | `#E3D9C2` | Filets et contours (décor, jamais du texte) |

Contrastes vérifiés (WCAG AA, texte ≥ 4,5:1) :

| Texte                  | Fond              | Ratio  |
| ---------------------- | ----------------- | ------ |
| `texte`                | `fond`            | 14,4:1 |
| `texte-discret`        | `fond`            | 6,7:1  |
| `texte-discret`        | `surface-teintee` | 6,3:1  |
| `primaire`             | `fond`            | 8,3:1  |
| `sur-primaire`         | `primaire`        | 8,3:1  |
| `sur-primaire-discret` | `primaire`        | 6,7:1  |
| `sur-accent`           | `accent`          | 8,3:1  |
| `accent`               | `primaire`        | 4,8:1  |

## Typographie

Deux familles, toutes deux déjà présentes sur l'appareil du visiteur :

- **Titres et prix** : `font.famille.titre`, une serif chaleureuse (Iowan Old Style, Palatino, Georgia).
- **Texte courant** : `font.famille.texte`, la police du système.

Échelle : `legende` 13 px, `petite` 15 px, `texte` 17 px, `intro` 20 px, `titre-3` 22 px, `titre-2` 32 px, `titre-1` 40 px, `affiche` 56 px. Sur mobile, le titre d'accroche passe de `affiche` à `titre-1`. Interlignes : `serre` (1,15) pour les titres, `texte` (1,6) pour le reste.

## Espacements

Une échelle unique, `space.1` à `space.9` : 4, 8, 12, 16, 24, 32, 48, 64 et 96 px. Les sections sont séparées par `space.9` sur ordinateur et `space.7` sur mobile ; les cartes ont un intérieur de `space.5`.

## Formes et ombres

- Rayons : `radius.petit` (6 px) pour les pastilles, `radius.moyen` (12 px) pour les cartes, `radius.grand` (20 px) pour les grands blocs, `radius.pilule` pour les boutons.
- Ombres : `shadow.carte`, légère, pour les cartes ; `shadow.relief` pour le bloc d'informations pratiques de l'accroche.

## Composants

- **Bouton principal** (« Appeler ») : fond `accent`, texte `sur-accent`, graisse `forte`, forme pilule. Un seul par écran visible.
- **Bouton secondaire** (« Venir à l'atelier ») : contour de 2 px en `primaire` sur fond clair, ou en `sur-primaire` sur fond vert.
- **Bouton plein vert** (« Appeler » dans l'en-tête, « Appeler l'atelier ») : fond `primaire`, texte `sur-primaire`, forme pilule. Il laisse le jaune au bouton principal de l'écran.
- **Infos pratiques** : sous l'accroche, un bloc `surface` à rayon `grand` et ombre `relief`, à cheval sur le fond vert, avec horaires, adresse et téléphone ; chaque information a son icône dans une pastille `accent-clair`.
- **Carte de prestation** : fond `surface`, contour `bordure`, rayon `moyen`, ombre `carte`. Le nom en `titre-3`, une phrase en `texte-discret`, le prix en `famille.titre`, couleur `primaire`.
- **Tableau des horaires** : une ligne par jour, du lundi au dimanche ; les jours fermés en `texte-discret`.
- **Encadré « Bon à savoir »** : fond `accent-clair`, rayon `moyen`, texte `texte`.
- **Téléphone** : toujours un lien d'appel, écrit en entier (03 53 01 42 17).
- **Focus clavier** : contour de 3 px en `primaire` sur fond clair, en `accent` sur fond vert, décalé de 2 px.
