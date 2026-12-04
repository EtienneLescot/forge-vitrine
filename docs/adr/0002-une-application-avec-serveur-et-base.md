# ADR 0002 : Le site statique devient une application avec un serveur et une base PostgreSQL

- **Statut** : proposé, le 4 décembre 2026
- **Besoin** : #11
- **Liée à** : [ADR 0001](0001-prestataire-de-paiement.md), [ADR 0003](0003-hebergement-en-conteneur-et-secrets.md), [modèle de menaces](../securite/modele-de-menaces-paiement.md)

## Contexte

Le site d'aujourd'hui est un export statique de Next.js, publié sur GitHub Pages (`miseEnService: "pages"`). Il n'a ni serveur ni base : il ne peut ni garder un secret, ni recevoir un avis du prestataire, ni garantir qu'un créneau n'est vendu qu'une fois.

La réservation en demande trois :

- **un état partagé** : les créneaux retenus et confirmés, vus de la même façon par tous les clients au même instant ;
- **un serveur** qui parle au prestataire avec une clé secrète, reçoit ses avis signés, et tient les retenues de 15 minutes ;
- **des garanties qui tiennent sous la concurrence** : deux clients qui cliquent sur le même créneau à la même seconde ne peuvent pas l'obtenir tous les deux.

forge-kit sait déjà construire, prévisualiser et mettre en service une application Next.js avec PostgreSQL (`miseEnService: "local"`) : la preview de chaque PR démarre un PostgreSQL éphémère, applique les migrations, attend `/api/sante`, et peut démarrer des services de test, comme un prestataire simulé, avec des variables sans secret (`preview.services`, `preview.attendre`, `preview.env`).

## Options

| Option                                                                 | Pour                                                                                                                  | Contre                                                                                                                                                                                     |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Garder le site statique et intégrer un service de réservation en ligne | Rien à héberger                                                                                                       | Un script tiers sur le site, contraire au design system et au critère d'éligibilité du SAQ A sur les scripts ; données des clients chez un tiers de plus ; règles de Claire peu maîtrisées |
| Site statique, plus des fonctions sans serveur et une base gérée       | Le site reste sur Pages                                                                                               | Deux déploiements à coordonner ; le kit ne le sait pas faire ; la preview ne montrerait pas le tout                                                                                        |
| **Une application Next.js complète, avec PostgreSQL**                  | Un seul livrable ; déjà pris en charge par le kit, preview comprise ; une base qui porte les garanties de concurrence | Un serveur et une base à exploiter, au lieu de pages gratuites                                                                                                                             |

## Décision

**Une seule application Next.js, rendue par un serveur, avec une base PostgreSQL.** La page d'accueil reste telle quelle ; s'y ajoutent les écrans de réservation, le point d'entrée des avis du prestataire et la page d'annulation.

### Ce que la base garantit

Les garanties critiques sont portées par la base, pas par le code applicatif, parce qu'elles doivent tenir quand deux requêtes arrivent en même temps :

1. **Un créneau, une réservation active.** Une contrainte d'unicité sur le créneau, limitée aux réservations retenues ou confirmées, refuse la seconde. Une retenue échue est passée à l'état expiré dans la même transaction, avant la tentative.
2. **Des états qui n'avancent que dans un sens.** Chaque changement d'état est une mise à jour conditionnelle sur l'état attendu, atomique :

   | De                                   | Vers                   | Déclencheur                                                                 |
   | ------------------------------------ | ---------------------- | --------------------------------------------------------------------------- |
   | (aucun)                              | retenue                | le client part payer ; la retenue dure 15 minutes                           |
   | retenue                              | confirmée              | le prestataire confirme le paiement, montant et devise vérifiés             |
   | retenue                              | expirée                | 15 minutes sans paiement, ou retour du client sans payer                    |
   | expirée                              | à rembourser           | un paiement arrive pour une retenue expirée dont le créneau a été repris    |
   | expirée                              | confirmée              | un paiement arrive pour une retenue expirée, et le créneau est encore libre |
   | confirmée                            | remboursement en cours | annulation par le client au moins 24 h avant le créneau                     |
   | à rembourser, remboursement en cours | remboursée             | le prestataire confirme le remboursement                                    |

   Un avis qui demanderait un retour en arrière, par exemple « paiement réussi » après « remboursée », est ignoré et journalisé.

3. **Un avis, un effet.** Les identifiants d'avis déjà traités sont enregistrés sous une contrainte d'unicité.
4. **Une trace.** Chaque opération de paiement (session créée, paiement confirmé, remboursement demandé, remboursement confirmé, avis ignoré) est ajoutée à un journal qu'on ne modifie pas : c'est la pièce comptable et la preuve en cas de contestation.

### Le temps

- Les instants sont stockés en UTC ; les règles de calendrier (horaires, jours fériés, fenêtre de 2 h à 30 jours) se calculent dans le fuseau `Europe/Paris`.
- La règle des 24 h compare des instants absolus : 24 h, c'est 86 400 secondes, changement d'heure ou pas.
- L'horloge du serveur est synchronisée (NTP) ; c'est la seule qui fait foi, jamais celle du navigateur.

### Les tâches de fond

La libération des retenues échues (chaque minute) et la réconciliation avec le prestataire (toutes les 5 minutes, et au démarrage) tournent dans le processus de l'application, sans ordonnanceur externe. Un verrou en base garantit qu'une seule instance les exécute à la fois ; elles sont idempotentes.

### Les migrations

Elles n'avancent que dans un sens et restent compatibles avec la version précédente de l'application (ajouter, migrer, puis retirer dans un changement suivant), pour que le retour arrière d'une version reste possible (ADR 0003).

## Conséquences

- **Configuration de la forge** : `forge.config.json` passe de `"pages"` à une mise en service avec serveur, déclare le dossier des migrations, et décrit la preview (le simulateur de paiement comme service de test, ses variables sans secret). C'est un chemin sensible : le changement se fait dans le premier changement de build, sous l'œil de l'opérateur, et passera au mode conteneur quand le kit le livrera (ADR 0003).
- **GitHub Pages** n'est plus mis à jour une fois la bascule faite : la page d'accueil est servie par l'application, à une nouvelle adresse.
- **Les preuves** : la preview de chaque PR démarre l'application, un PostgreSQL éphémère et le simulateur ; les scénarios de bout en bout y sont joués et filmés. Le test de concurrence (plusieurs réservations simultanées du même créneau, une seule gagnante) est joué contre la vraie base, pas contre un double.
- **Le coût** : un serveur et une base à faire tourner en continu, là où Pages était gratuit. La sobriété reste un principe : aucune ressource tierce, des pages légères.
- **La surface d'attaque** grandit : formulaires, point d'entrée des avis, base de données. Le modèle de menaces en fait l'inventaire et dit ce qui prouve chaque parade.
