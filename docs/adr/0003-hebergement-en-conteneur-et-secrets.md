# ADR 0003 : Une image de conteneur, un hébergeur simulé, et des secrets dans l'environnement `production`

- **Statut** : proposé, le 4 décembre 2026 ; revu après la séance d'experts du même jour
- **Besoin** : #11
- **S'appuie sur** : la note de recherche [`docs/recherche/paiement-en-ligne.md`](../recherche/paiement-en-ligne.md) ; les numéros entre crochets renvoient à ses sources, les lettres aux sources propres à cet ADR
- **Liée à** : [ADR 0001](0001-prestataire-de-paiement.md), [ADR 0002](0002-une-application-avec-serveur-et-base.md), [modèle de menaces](../securite/modele-de-menaces-paiement.md)

## Contexte

L'application de l'ADR 0002 a besoin d'un hébergeur qui la serve en HTTPS, garde sa base, et lui passe trois secrets. L'opérateur a fixé le cadre : la démonstration s'arrête juste avant le vrai hébergement. forge-kit ajoute un **mode de mise en service en conteneur** : une image publiée dans le registre de conteneurs de GitHub (GHCR), lancée sur un **hébergeur simulé**. Ce mode est en cours d'ajout au kit ; cet ADR dit ce que l'application en attend.

Le projet tient déjà un environnement GitHub `production` avec des relecteurs obligatoires et une restriction aux déploiements depuis `main` : c'est la porte d'approbation du curseur « jalons ».

## Options

| Option                                                                                    | Pour                                                                                           | Contre                                                                         |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| L'agent du poste (`npx forge local`), base PGlite                                         | Existe déjà                                                                                    | Pas un mode de production : le poste de l'opérateur ne sert pas un site public |
| **Une image de conteneur sur GHCR, un hébergeur simulé, puis un hébergeur européen réel** | La même image de la démonstration à la production ; l'hébergeur se change sans toucher au code | Le mode conteneur du kit est à terminer ; un hébergeur réel reste à choisir    |
| Une plateforme qui construit elle-même le code (build propriétaire)                       | Rien à construire en CI                                                                        | Le livrable n'est plus celui que la CI a prouvé ; dépendance à la plateforme   |

## Décision

### L'image

- **Construite par la CI**, à partir de `main`, une fois le socle passé ; jamais sur un poste.
- **Publiée sur GHCR**, étiquetée par le commit, **déployée par son empreinte** (digest) : ce qui tourne est exactement ce qui a été prouvé.
- **Sans aucun secret** : la construction n'a pas accès à l'environnement `production`. Un contrôle de l'image (recherche de secrets et de vulnérabilités) précède sa publication.
- **Image de base épinglée par empreinte** ; processus lancé par un utilisateur non privilégié ; système de fichiers en lecture seule hors dossier temporaire ; contrôle de santé sur `/api/sante`.
- **Visibilité publique**, comme le code : une image publiée sur GHCR est privée par défaut, une image publique se tire sans authentification [B]. Rendue publique, elle n'exige aucun jeton de lecture de plus sur l'hébergeur. Si elle devait rester privée, un jeton en lecture seule deviendrait un secret de plus de l'hébergeur.

### L'hébergeur simulé

Un environnement d'exécution de conteneurs sur le poste de l'opérateur, piloté par le mode conteneur du kit : il tire l'image de GHCR, la lance à côté d'un PostgreSQL et du simulateur de paiement de l'ADR 0001, et lui passe les mêmes variables qu'en production, avec des valeurs de démonstration. Le job de déploiement est le même qu'en production ; seule la cible change. La porte d'approbation de l'environnement `production` s'applique donc aussi à l'hébergeur simulé.

### Les secrets

**Les secrets de l'application** :

| Variable               | Rôle                                                                                     | Où elle vit en production                     | Rotation                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `PAIEMENT_CLE_API`     | Clé d'API limitée de Stripe : sessions, remboursements, lecture des événements           | Secret de l'environnement GitHub `production` | Rotation dans le tableau de bord de Stripe, l'ancienne clé valable jusqu'à 7 jours [10]                         |
| `PAIEMENT_SECRET_AVIS` | Secret de signature de l'endpoint d'avis                                                 | Secret de l'environnement GitHub `production` | Renouvellement avec l'ancien secret actif jusqu'à 7 jours, une signature par secret [4]                         |
| `JOURNAL_STOCKAGE`     | Accès en écriture seule au stockage séparé où part l'export mensuel du journal comptable | Secret de l'environnement GitHub `production` | Renouvellement chez l'hébergeur, puis du secret ; l'accès ne permet ni de lire ni d'effacer                     |
| `DATABASE_URL`         | Accès à la base, mot de passe compris                                                    | Secret de l'environnement GitHub `production` | Deux utilisateurs de base en alternance : on crée le nouveau, on déploie, puis on retire l'ancien, sans coupure |

**Les variables sans secret, mais sensibles** : `PAIEMENT_API_URL`, l'adresse de l'API du prestataire, vide en production et pointant vers le simulateur ailleurs ; `SITE_URL`, l'adresse publique d'où sont construites les adresses de retour du paiement. Une erreur sur l'une ou l'autre détourne des paiements ou une clé : elles vivent dans l'environnement `production` et changent sous la même approbation.

**Les accès qui valent plus que les secrets** : ils ne passent pas par l'application, mais ils permettent de lire ou de changer tout le reste.

| Accès                                             | Ce qu'il permet                                                  | Protection                                                                                                                              |
| ------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Les accès de l'hébergeur                          | Lire les variables du conteneur, donc tous les secrets ; la base | Secret de l'environnement `production` pour le déploiement ; comptes nominatifs avec authentification forte                             |
| Le tableau de bord de Stripe                      | Rembourser, changer le compte de versement, créer des clés       | Comptes nominatifs, authentification forte résistante à l'hameçonnage, rôles minimaux ; alerte sur un changement du compte de versement |
| Les comptes GitHub des relecteurs de `production` | Approuver une mise en service, donc libérer les secrets          | Authentification forte ; liste des relecteurs tenue au plus court                                                                       |

Les règles :

1. **La source des secrets est l'environnement GitHub `production`.** Un job n'y accède qu'après les règles de protection, dont l'approbation d'un relecteur, et seuls les jobs qui déclarent l'environnement les reçoivent [A]. Au déploiement, ils sont passés au conteneur comme variables d'environnement. En dehors de l'environnement GitHub, ils n'existent que dans l'exécution du conteneur, que les accès de l'hébergeur permettent de lire : d'où la protection de ces accès, ci-dessus.
2. **Jamais ailleurs** : ni dans le dépôt (le contrôle `secrets` du socle, gitleaks, bloque la PR), ni dans l'image, ni dans les journaux, ni dans les previews. Une PR venant d'un fork ne reçoit aucun secret [C], et les previews n'en ont pas besoin : elles parlent au simulateur avec des valeurs de démonstration, déclarées dans `preview.env`.
3. **Le garde-fou de branchement joue dans les deux sens.** En production, l'application refuse de démarrer si un secret manque, si `PAIEMENT_API_URL` n'est ni vide ni l'adresse HTTPS de Stripe, ou si une valeur de démonstration est présente. Hors production, elle refuse une clé de production de Stripe, reconnaissable à son préfixe, face à tout autre hôte que Stripe. Les valeurs de démonstration ne ressemblent pas à de vraies clés.
4. **La clé de Stripe est une clé limitée** aux sessions Checkout, aux remboursements et à la lecture des événements [10]. Elle ne permet ni de créer des clés ni de changer le compte de versement. Une clé volée permettrait encore de lire les sessions, donc les coordonnées que Stripe renvoie [41], et de rembourser des acomptes vers les cartes d'origine : la réconciliation signale tout remboursement que l'application n'a pas demandé (ADR 0001), et les refus `401` et `403` du prestataire déclenchent une alerte.
5. **La politique d'accès par adresse IP** n'est posée que si l'hébergeur offre une adresse de sortie fixe : c'est un critère de son choix. Sinon, la politique se limite au pays et au réseau de l'hébergeur [10].
6. **Les agents qui construisent n'ont jamais accès à ces secrets** : ils travaillent dans des PR, sans environnement `production`.

### Le retour arrière

- **Le retour arrière est le job de déploiement lui-même**, relancé sur l'empreinte de l'image précédente : même environnement `production`, mêmes secrets, même approbation. Le workflow de retour arrière actuel du kit republie un commit pour l'agent du poste et ne déclare aucun environnement : il ne recevrait pas les secrets, et l'application refuserait de démarrer. C'est une exigence pour le mode conteneur du kit, à exercer avant la mise en service réelle.
- Les migrations restent compatibles avec la version précédente (ADR 0002).

### La base : sauvegardes et restauration

- **Restauration à un instant précis**, avec une perte de quelques minutes au plus : c'est un critère du choix de l'hébergeur. Une sauvegarde quotidienne seule ferait perdre jusqu'à 24 h de réservations et de lignes de journal.
- **Sauvegardes gardées 30 jours**, puis détruites : la purge des données personnelles (modèle de menaces, D2) s'y applique quand elles expirent.
- **Après une restauration**, une procédure écrite : fermer la réservation en ligne, pour qu'un créneau payé pendant la période perdue ne soit pas revendu ; relire chez le prestataire les événements depuis l'instant de la sauvegarde [43] ; signaler les paiements sans réservation et les remboursements inconnus ; prévenir l'atelier ; rouvrir. L'essai de restauration, avant la mise en service réelle, exerce cette procédure contre le simulateur.
- **Le journal comptable**, gardé 10 ans, est exporté chaque mois hors de la base, vers un stockage séparé : il survit à une corruption découverte tard ou à un changement d'hébergeur.

### La supervision

Chaque alerte a un seuil, un destinataire et un geste attendu. Sur l'hébergeur simulé, elles vont dans les journaux ; chez l'hébergeur réel, dans son outil de supervision, qui prévient le destinataire.

| Alerte                                                         | Seuil de départ                  | Destinataire          | Geste attendu                                                                                                                                                                                          |
| -------------------------------------------------------------- | -------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Une tâche de fond ne tourne pas                                | Deux périodes sans passage       | Opérateur             | Vérifier le bail en base et les journaux de l'application                                                                                                                                              |
| La réconciliation tourne, mais le prestataire répond en erreur | Deux périodes de suite           | Opérateur             | Consulter l'état du prestataire ; rien à redémarrer ; le téléphone reste ouvert                                                                                                                        |
| Avis refusés pour signature                                    | Plus de 3 en une heure           | Opérateur             | Vérifier le secret des avis, chercher une tentative de falsification                                                                                                                                   |
| Écarts trouvés par la réconciliation                           | Dès le premier                   | Opérateur             | Lire l'écart : avis perdu, ou paiement sans réservation                                                                                                                                                |
| Remboursement non demandé                                      | Dès le premier                   | Claire et l'opérateur | Vérifier qu'il vient de l'atelier ; garder ou annuler la réservation ; sinon, traiter comme une clé compromise                                                                                         |
| Remboursement en attente depuis plus de 7 jours                | Dès le premier                   | Claire et l'opérateur | Recharger le solde Stripe, ou attendre ; **ne jamais rembourser autrement** : Stripe exécutera le remboursement [42]. Quand la rétractation existera, recharger, pour tenir le délai légal de 14 jours |
| Remboursement en échec                                         | Dès le premier                   | Claire et l'opérateur | Rembourser le client par un autre moyen et l'enregistrer ; si l'échec vient d'une contestation, répondre à la contestation [42]                                                                        |
| Contestation d'un paiement                                     | Dès la première, sur l'avis même | Claire                | Répondre dans le tableau de bord de Stripe, dans le délai du réseau, de 7 à 21 jours [47]                                                                                                              |
| Refus `401` ou `403` du prestataire                            | Dès le premier                   | Opérateur             | Vérifier la clé, sa rotation, la politique d'accès                                                                                                                                                     |
| Appels au prestataire en erreur                                | Plus de 5 % sur 15 minutes       | Opérateur             | Consulter l'état du prestataire ; le téléphone reste ouvert                                                                                                                                            |
| Cartes refusées (avis `payment_intent.payment_failed`)         | Plus de 10 refus en une heure    | Opérateur             | Chercher un test de cartes volées (modèle de menaces, M10) ; durcir la limite de débit                                                                                                                 |
| Retenues expirées rapportées aux paiements                     | Plus de 5 pour 1 sur une journée | Opérateur             | Chercher un accaparement (modèle de menaces, M12)                                                                                                                                                      |
| Annulations remboursées d'un même client                       | Plus de 3 en 30 jours            | Claire                | Chercher un accaparement payé (modèle de menaces, M14)                                                                                                                                                 |
| Export mensuel du journal manquant                             | Un mois sans export              | Opérateur             | Relancer l'export, vérifier l'accès au stockage séparé                                                                                                                                                 |

Les seuils sont des points de départ, à ajuster avec les premiers mois de données.

## Ce qui est réel, ce qui est simulé

| Élément                                                | Dans la démonstration                       | En production réelle                                               |
| ------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------ |
| L'image, sa construction, sa publication sur GHCR      | **Réelles**                                 | Identiques                                                         |
| La porte d'approbation de l'environnement `production` | **Réelle**                                  | Identique                                                          |
| Le passage des variables au conteneur                  | **Réel**, avec des valeurs de démonstration | Identique, avec les secrets                                        |
| L'hébergeur                                            | **Simulé** sur le poste de l'opérateur      | Un hébergeur européen de conteneurs, avec PostgreSQL géré          |
| HTTPS, nom de domaine                                  | Simulés (adresse locale)                    | Fournis par l'hébergeur ; obligatoires pour l'endpoint d'avis [11] |

## Passer au réel

Rien ne change dans le code de l'application :

1. **Choisir l'hébergeur**, dans un ADR : conteneurs et PostgreSQL gérés, données en Union européenne, HTTPS, restauration à un instant précis, adresse de sortie fixe si possible, contrat de sous-traitance (article 28 du RGPD) et liste de ses propres sous-traitants. La documentation du kit cite Scaleway en exemple.
2. **Régler la cible** du mode conteneur dans la configuration de la forge, et déposer les accès de l'hébergeur comme secrets de l'environnement `production`.
3. **Déposer les secrets de Stripe** (ADR 0001, « Passer au réel ») et vider `PAIEMENT_API_URL`.
4. **Exercer** : un retour arrière, une restauration de la base avec sa procédure, et un test de bout en bout sur l'adresse publique avec une carte de test dans l'environnement de test de Stripe ; puis bascule vers les clés de production.

## Conséquences

- **Positives** : une seule image, prouvée par la CI, de la preview à la production ; les secrets ne passent que par une porte humaine ; changer d'hébergeur ne touche pas l'application.
- **Négatives** : le mode conteneur du kit doit être livré, retour arrière compris, avant la première mise en service de l'application ; d'ici là, la preview de chaque PR suffit à prouver le comportement. Un hébergeur réel coûte, là où Pages était gratuit.
- **À surveiller** : la provenance de l'image (attestation de construction) et l'analyse de ses vulnérabilités dans le temps, à prévoir dans le mode conteneur du kit.

## Sources propres à cet ADR

Consultées le 4 décembre 2026.

- [A] GitHub Docs, « Managing environments for deployment » : https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments
- [B] GitHub Docs, « Working with the Container registry » : https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry
- [C] GitHub Docs, « Using secrets in GitHub Actions » : https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets
