# ADR 0003 : Une image de conteneur, un hébergeur simulé, et des secrets dans l'environnement `production`

- **Statut** : proposé, le 4 décembre 2026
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
- **Visibilité publique**, comme le code : une image publiée sur GHCR est privée par défaut, une image publique se tire sans authentification [B]. Rendue publique, elle n'exige aucun jeton de lecture de plus sur l'hébergeur. Si elle devait rester privée, un jeton en lecture seule deviendrait un quatrième secret de l'hébergeur.

### L'hébergeur simulé

Un environnement d'exécution de conteneurs sur le poste de l'opérateur, piloté par le mode conteneur du kit : il tire l'image de GHCR, la lance à côté d'un PostgreSQL et du simulateur de paiement de l'ADR 0001, et lui passe les mêmes variables qu'en production, avec des valeurs de démonstration. Le job de déploiement est le même qu'en production ; seule la cible change. La porte d'approbation de l'environnement `production` s'applique donc aussi à l'hébergeur simulé.

### Les secrets

| Variable               | Rôle                                                                       | Secret ? | Où elle vit en production                                                        | Rotation                                                                                |
| ---------------------- | -------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `PAIEMENT_CLE_API`     | Clé d'API limitée de Stripe : sessions et remboursements                   | Oui      | Secret de l'environnement GitHub `production`                                    | Rotation dans le tableau de bord de Stripe, l'ancienne clé valable jusqu'à 7 jours [10] |
| `PAIEMENT_SECRET_AVIS` | Secret de signature de l'endpoint d'avis                                   | Oui      | Secret de l'environnement GitHub `production`                                    | Renouvellement avec l'ancien secret actif jusqu'à 7 jours, une signature par secret [4] |
| `DATABASE_URL`         | Accès à la base, mot de passe compris                                      | Oui      | Secret de l'environnement GitHub `production`                                    | Changement du mot de passe chez l'hébergeur, puis du secret                             |
| `PAIEMENT_API_URL`     | Adresse de l'API du prestataire                                            | Non      | Variable de l'environnement ; vide en production, adresse du simulateur ailleurs | Sans objet                                                                              |
| `SITE_URL`             | Adresse publique, d'où sont construites les adresses de retour du paiement | Non      | Variable de l'environnement                                                      | Sans objet                                                                              |

Les règles :

1. **Les secrets ne vivent que dans l'environnement GitHub `production`.** Un job n'y accède qu'après les règles de protection, dont l'approbation d'un relecteur, et seuls les jobs qui déclarent l'environnement les reçoivent [A]. Ils sont passés à l'hébergeur au moment du déploiement, comme variables d'environnement du conteneur.
2. **Jamais ailleurs** : ni dans le dépôt (le contrôle `secrets` du socle, gitleaks, bloque la PR), ni dans l'image, ni dans les journaux, ni dans les previews. Une PR venant d'un fork ne reçoit aucun secret [C], et les previews n'en ont pas besoin : elles parlent au simulateur avec des valeurs de démonstration, déclarées dans `preview.env`.
3. **Les valeurs de démonstration ne ressemblent pas à de vraies clés** et sont refusées par l'application dès que `PAIEMENT_API_URL` est vide, c'est-à-dire face à la vraie API. À l'inverse, l'application refuse de démarrer en production si un secret manque.
4. **La clé de Stripe est une clé limitée**, pas la clé secrète complète, avec une politique d'accès aux seules adresses de l'hébergeur réel [10]. Une fuite ne permettrait ni de lire le compte, ni de virer de l'argent.
5. **Les agents qui construisent n'ont jamais accès à ces secrets** : ils travaillent dans des PR, sans environnement `production`.

### Le retour arrière et l'exploitation

- **Retour arrière** : redéployer l'empreinte de l'image précédente (workflow `forge-retour-arriere` du kit). Les migrations restent compatibles avec la version précédente (ADR 0002).
- **Supervision** : contrôle de santé ; journaux structurés sans donnée personnelle ; compteurs d'alerte : avis refusés pour signature, écarts trouvés par la réconciliation, remboursements en échec, retenues expirées rapportées aux paiements, appels au prestataire en erreur. Sur l'hébergeur simulé, ils vont dans les journaux ; chez l'hébergeur réel, dans son outil de supervision.
- **Sauvegardes** : une sauvegarde quotidienne de la base, et un essai de restauration avant la mise en service réelle.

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

1. **Choisir l'hébergeur** : conteneurs et PostgreSQL gérés, données en Union européenne, HTTPS, sauvegardes. La documentation du kit cite Scaleway en exemple ; le choix fera l'objet d'un ADR.
2. **Régler la cible** du mode conteneur dans la configuration de la forge, et déposer les accès de l'hébergeur comme secrets de l'environnement `production`.
3. **Déposer les secrets de Stripe** (ADR 0001, « Passer au réel ») et vider `PAIEMENT_API_URL`.
4. **Vérifier** : essai de restauration de la base, test de bout en bout sur l'adresse publique avec une carte de test dans l'environnement de test de Stripe, puis bascule vers les clés de production.

## Conséquences

- **Positives** : une seule image, prouvée par la CI, de la preview à la production ; les secrets ne passent que par une porte humaine ; changer d'hébergeur ne touche pas l'application.
- **Négatives** : le mode conteneur du kit doit être livré avant la première mise en service de l'application ; d'ici là, la preview de chaque PR suffit à prouver le comportement. Un hébergeur réel coûte, là où Pages était gratuit.
- **À surveiller** : la provenance de l'image (attestation de construction) et l'analyse de ses vulnérabilités dans le temps, à prévoir dans le mode conteneur du kit.

## Sources propres à cet ADR

Consultées le 4 décembre 2026.

- [A] GitHub Docs, « Managing environments for deployment » : https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments
- [B] GitHub Docs, « Working with the Container registry » : https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry
- [C] GitHub Docs, « Using secrets in GitHub Actions » : https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets
