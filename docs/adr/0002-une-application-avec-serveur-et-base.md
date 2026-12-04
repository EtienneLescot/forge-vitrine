# ADR 0002 : Le site statique devient une application avec un serveur et une base PostgreSQL

- **Statut** : proposé, le 4 décembre 2026 ; revu après la séance d'experts du même jour
- **Besoin** : #11
- **Liée à** : [ADR 0001](0001-prestataire-de-paiement.md), [ADR 0003](0003-hebergement-en-conteneur-et-secrets.md), [modèle de menaces](../securite/modele-de-menaces-paiement.md) ; les numéros entre crochets renvoient aux sources de la [note de recherche](../recherche/paiement-en-ligne.md)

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
2. **Des états qui n'avancent que dans un sens.** Chaque changement d'état est une mise à jour conditionnelle sur l'état attendu, atomique.
3. **Un avis, un effet.** Les identifiants d'avis déjà traités sont enregistrés sous une contrainte d'unicité.
4. **Une trace.** Chaque opération est ajoutée à un journal qu'on ne modifie pas. Ses champs forment une liste fermée : type d'opération, montant, devise, instant, référence de la réservation, références du prestataire, motif. Aucune coordonnée, aucun corps d'avis. C'est la pièce comptable et la preuve en cas de contestation ; il est pseudonymisé, puisque les références du prestataire permettent de retrouver le payeur chez Stripe.

### Les états d'une réservation

| De                                    | Vers                             | Déclencheur                                                                                                                                                                                                     |
| ------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (aucun)                               | retenue                          | le client accepte les conditions et part payer ; la retenue dure 15 minutes                                                                                                                                     |
| retenue                               | confirmée                        | le prestataire confirme le paiement, montant et devise vérifiés                                                                                                                                                 |
| retenue                               | expirée                          | 15 minutes sans paiement, ou retour du client sans payer                                                                                                                                                        |
| expirée                               | confirmée                        | un paiement arrive pour une retenue expirée, et le créneau est encore libre                                                                                                                                     |
| expirée                               | remboursement en cours           | un paiement arrive pour une retenue expirée dont le créneau a été repris ; motif « paiement tardif »                                                                                                            |
| confirmée                             | remboursement en cours           | annulation par le client au moins 24 h avant le créneau, motif « annulation par le client » ; ou annulation par l'atelier (vue de l'atelier, à venir), motif « annulation par l'atelier »                       |
| confirmée                             | annulée sans remboursement       | l'atelier enregistre une annulation reçue par téléphone à moins de 24 h (vue de l'atelier, à venir) ; le créneau est libéré                                                                                     |
| remboursement en cours                | remboursée                       | le prestataire confirme le remboursement                                                                                                                                                                        |
| remboursement en cours, remboursée    | remboursement en échec           | le prestataire annonce un échec, y compris après un succès, jusqu'à 30 jours plus tard, ou au bout de 45 jours d'attente faute de solde [42]                                                                    |
| remboursement en échec                | remboursée hors de l'application | l'atelier rembourse le client par un autre moyen et l'enregistre ; **seulement depuis cet état**, jamais depuis « remboursement en cours », pour ne pas rembourser deux fois                                    |
| confirmée, honorée, absence           | remboursement non demandé        | la réconciliation trouve un remboursement que l'application n'a pas demandé (geste commercial depuis le tableau de bord, ou clé volée) ; alerte ; le créneau **reste réservé** jusqu'à la décision de l'atelier |
| tout état où l'acompte a été encaissé | contestée                        | le prestataire annonce une contestation du paiement ; l'alerte part sur l'avis lui-même, quel que soit l'état                                                                                                   |
| confirmée                             | honorée, ou absence              | l'atelier enregistre la venue (acompte déduit des 59 €) ou l'absence (acompte conservé) ; vue de l'atelier, à venir                                                                                             |

Un avis qui demanderait un vrai retour en arrière, par exemple « paiement réussi » après « remboursée », est ignoré et journalisé. Un échec annoncé n'est pas un retour en arrière : il mène à son état, avec une alerte.

**Un geste par cas de remboursement difficile.** Un remboursement en attente faute de solde n'est pas abandonné : Stripe l'exécute dès que le solde suffit, et il ne s'annule que dans les 30 minutes qui suivent sa création [42]. Le geste est donc de recharger le solde ou d'attendre, jamais de rembourser autrement. Un remboursement échoué se règle par un autre moyen. Un échec pour cause de contestation (`charge_for_pending_refund_disputed`) se règle en répondant à la contestation : pendant un litige, on ne rembourse pas en dehors de la procédure [42] [47].

### La page de confirmation et le lien d'annulation

Sans e-mail dans ce périmètre (ADR 0001, « Passer au réel »), la page de confirmation est le seul endroit où le client reçoit son lien d'annulation. Elle est donc liée au navigateur qui a fait la réservation :

1. **Un cookie de réservation** est posé quand le client part payer : aléatoire, `HttpOnly`, `Secure`, `SameSite=Lax`, rattaché à la retenue, valable jusqu'au créneau. La page de confirmation n'affiche le prénom, le créneau et le lien d'annulation qu'à ce navigateur. Ouverte ailleurs, l'adresse de retour n'affiche qu'un message neutre, sans donnée personnelle.
2. **Le client retrouve sa réservation** sur le même navigateur, même après avoir fermé l'onglet ou s'il n'est pas revenu de la page de paiement : une page « Ma réservation » la réaffiche tant que le cookie vit, y compris quand l'issue n'est pas une confirmation (paiement tardif remboursé parce que le créneau a été repris, annulation par l'atelier). Sur ce navigateur, le cookie suffit pour annuler. Le client peut aussi imprimer ou enregistrer le récapitulatif. Le cookie vaut autant que le jeton : il est stocké haché, lui aussi.
3. **Le jeton d'annulation** naît quand le paiement est confirmé. Il est aléatoire, d'au moins 128 bits, jamais dérivé de l'identifiant de session, et stocké haché : il ne peut donc pas être réaffiché. Le lien est montré une fois, à la confirmation ; depuis « Ma réservation », le client peut en demander un nouveau, et l'ancien meurt. Il vaut jusqu'au début du créneau et meurt dès qu'il a servi.
4. **Il voyage dans le fragment de l'adresse** (après `#`), que le navigateur n'envoie jamais au serveur ni dans l'en-tête de référent : il n'apparaît dans aucun journal d'accès. La page le transmet par une requête `POST`.
5. **Ouvrir le lien n'annule rien** : il affiche la réservation ; l'annulation exige un geste explicite, protégé contre la falsification de requête.
6. **Ces pages** ne sont ni mises en cache (`Cache-Control: no-store`) ni transmises en référent (`Referrer-Policy: no-referrer`).

### Les limites contre les abus

- **Retenues** : au plus 2 retenues actives par e-mail et par téléphone ; c'est la limite qui fait foi.
- **Réservations à venir** : au plus 3 réservations confirmées à venir par e-mail et par téléphone, hypothèse à faire confirmer par Claire.
- **Adresse IP** : seulement une limite de débit. L'adresse retenue est celle qu'ajoute le dernier proxy de confiance de l'hébergeur, avec un nombre de proxys déclaré ; une en-tête de transfert envoyée par le client n'est jamais crue. Elle est gardée hachée avec une clé secrète renouvelée à chaque fenêtre de limitation, le temps de cette fenêtre : un simple hachage d'adresse IPv4 se retrouverait en essayant toutes les adresses.
- **Acceptation des conditions** : l'application garde la version des conditions acceptées et l'heure de l'acceptation.

### Le temps

- Les instants sont stockés en UTC ; les règles de calendrier (horaires, jours fériés, fenêtre de 2 h à 30 jours) se calculent dans le fuseau `Europe/Paris`.
- La règle des 24 h compare des instants absolus : 24 h, c'est 86 400 secondes, changement d'heure ou pas.
- L'horloge du serveur est synchronisée (NTP) ; c'est la seule qui fait foi, jamais celle du navigateur.

### Les tâches de fond

La libération des retenues échues (chaque minute), la réconciliation avec le prestataire (toutes les 5 minutes, et au démarrage) et la purge des données personnelles tournent dans le processus de l'application, sans ordonnanceur externe.

- **Une seule instance à la fois** : un bail en base, qui expire de lui-même si l'instance qui le tient se fige. Pas de verrou de session, qui ne survit pas à un pool de connexions partagées par transaction.
- **Elles sont idempotentes**, et chacune publie l'heure de son dernier passage et son issue, que le contrôle de santé expose ; au-delà de deux périodes sans passage, une alerte part (ADR 0003). Le contrôle distingue « la tâche ne tourne pas » de « elle tourne, mais le prestataire répond en erreur ». Un retard est signalé, mais ne fait jamais échouer le contrôle de vie du conteneur : une panne de Stripe ne doit pas faire redémarrer l'application en boucle, ni tomber la page d'accueil.
- **La purge des données personnelles** (modèle de menaces, D2) est la troisième tâche de fond : chaque nuit et au démarrage, pour qu'une base restaurée ne fasse pas revenir des données déjà purgées. Elle publie aussi l'heure de son dernier passage.
- **L'export du journal comptable** est la quatrième : chaque mois, vers le stockage séparé de l'hébergeur (ADR 0003) ; un mois manquant déclenche une alerte.
- **La réservation en ligne peut être fermée** par un interrupteur en base, sans redéploiement, réservé à l'opérateur : il sert pendant une restauration (ADR 0003) ; les pages affichent alors le téléphone de l'atelier.

### Les gestes de l'atelier

La vue de l'atelier est hors de ce cadrage, mais ses gestes minimaux sont fixés dès maintenant, pour que l'état des réservations reste juste quand elle viendra : bloquer un créneau (rendez-vous pris par téléphone, fermeture, absence d'un mécanicien) ; annuler une réservation et rembourser ; enregistrer une annulation tardive reçue par téléphone, sans remboursement, pour libérer le créneau ; enregistrer la venue ou l'absence ; décider d'un remboursement non demandé (garder la réservation ou l'annuler) ; enregistrer un remboursement fait par un autre moyen après un échec ; voir les alertes. Elle est requise avant toute mise en service réelle (ADR 0001, « Passer au réel ») et demandera une authentification, à modéliser alors.

### Les migrations

Elles n'avancent que dans un sens et restent compatibles avec la version précédente de l'application (ajouter, migrer, puis retirer dans un changement suivant), pour que le retour arrière d'une version reste possible (ADR 0003).

## Conséquences

- **Configuration de la forge** : `forge.config.json` passe de `"pages"` à une mise en service avec serveur, déclare le dossier des migrations, et décrit la preview (le simulateur de paiement comme service de test, ses variables sans secret). C'est un chemin sensible : le changement se fait dans le premier changement de build, sous l'œil de l'opérateur, et passera au mode conteneur quand le kit le livrera (ADR 0003).
- **GitHub Pages** n'est plus mis à jour une fois la bascule faite : la page d'accueil est servie par l'application, à une nouvelle adresse.
- **Les preuves** : la preview de chaque PR démarre l'application, un PostgreSQL éphémère et le simulateur ; les scénarios de bout en bout y sont joués et filmés. Le test de concurrence (plusieurs réservations simultanées du même créneau, une seule gagnante) est joué contre la vraie base, pas contre un double.
- **Le coût** : un serveur et une base à faire tourner en continu, là où Pages était gratuit. La sobriété reste un principe : aucune ressource tierce, des pages légères.
- **La surface d'attaque** grandit : formulaires, point d'entrée des avis, base de données. Le modèle de menaces en fait l'inventaire et dit ce qui prouve chaque parade.
