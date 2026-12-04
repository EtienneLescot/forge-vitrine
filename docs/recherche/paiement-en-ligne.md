# Recherche : encaisser un acompte de réservation en ligne

Besoin : #11, « réserver une révision en ligne et payer un acompte ». Note rédigée le 4 décembre 2026 ; toutes les sources ont été consultées ce jour-là. Ce qui n'a pas pu être vérifié est marqué **à vérifier**, avec ce qu'il faudrait consulter.

## La question et la recommandation

**La question.** Quel prestataire de paiement retenir pour encaisser un acompte de 20 € TTC au moment de réserver une révision, le rembourser en cas d'annulation, sans que l'atelier voie jamais un numéro de carte ?

**La recommandation.** Retenir **Stripe**, avec sa page de paiement hébergée (Checkout) : c'est la seule option comparée qui réunit des avis signés avec un horodatage contre le rejeu, des clés d'idempotence conservées 24 h, des cartes de test documentées pour 3-D Secure et les refus, et un SDK TypeScript officiel dont l'adresse d'API se règle, ce qui permet de développer contre un simulateur avec le vrai code d'intégration. Son coût pour un acompte de 20 € payé par une carte standard de l'EEE est de 0,55 €, sans abonnement. Trois points juridiques doivent être tranchés avant toute mise en service réelle : la qualification de l'acompte, la règle des 24 h face au droit de rétractation, et la confirmation du contrat sur un support durable (voir « Ce que la réglementation impose »).

## Les critères, et pourquoi ceux-là

| Critère                                | Pourquoi il compte ici                                                                                                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page de paiement hébergée              | Claire ne veut « jamais voir passer les numéros de carte ». Une page hébergée par le prestataire garde l'atelier dans le périmètre PCI DSS le plus léger (SAQ A). |
| 3-D Secure (authentification forte)    | Obligatoire pour les paiements par carte dans l'EEE (DSP2). Le prestataire doit le gérer sur sa page.                                                             |
| Remboursement par API                  | L'annulation à plus de 24 h rembourse l'acompte automatiquement, sans geste de l'atelier.                                                                         |
| Avis signés (webhooks)                 | La réservation n'est confirmée que sur la parole du prestataire. Il faut pouvoir prouver qu'un avis vient de lui et n'est pas rejoué.                             |
| Idempotence                            | Un réessai réseau ne doit jamais créer deux paiements ni deux remboursements.                                                                                     |
| Outillage de test                      | Personne ne lit le code : la confiance vient des tests. Il faut des cartes de test pour le succès, le refus et 3-D Secure, et un mode test isolé.                 |
| Coût pour un acompte de 20 €           | Un petit atelier : pas d'abonnement ni de minimum de facturation si possible.                                                                                     |
| Établissement et données               | Les coordonnées des clients et les données de carte sont des données personnelles (RGPD) : où est le prestataire, qui traite quoi, quels transferts hors de l'UE. |
| SDK TypeScript, adresse d'API réglable | L'application est en TypeScript. Un SDK officiel dont l'hôte se règle permet de brancher un simulateur sans écrire un second code d'intégration (voir ADR 0001).  |

## Les options

Cinq options, dont celle de ne rien acheter.

- **Stripe** : prestataire international, page hébergée Checkout.
- **Mollie** : prestataire européen, page hébergée.
- **Adyen** : prestataire européen orienté grands comptes.
- **Payplug** : prestataire français du groupe BPCE.
- **Ne rien acheter** : garder la prise de rendez-vous par téléphone, avec un acompte payé à l'atelier ou par virement.

### Intégration et sécurité

| Option          | Page hébergée                                                                                                                      | 3-D Secure                                                                                   | Remboursement par API                                                                          | Avis signés                                                                                                                                                                                                                              | Idempotence                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Stripe          | Oui, Checkout en mode `hosted_page` par défaut ; la session expire entre 30 min et 24 h après sa création, ou à la demande [2] [3] | Géré automatiquement par Checkout [12]                                                       | Oui, total ou partiel, vers la carte d'origine ; erreur si déjà remboursé [8]                  | Oui : HMAC SHA-256 sur `horodatage.corps`, en-tête `Stripe-Signature` ; tolérance par défaut de 5 min contre le rejeu ; ordre non garanti, doublons possibles [4]                                                                        | Oui, en-tête `Idempotency-Key` sur tout POST, clés gardées au moins 24 h, paramètres comparés [5] |
| Mollie          | Oui, page hébergée ; une page de test remplace la page réelle en mode test [21]                                                    | **À vérifier** : la page de test consultée ne documente pas de carte de test 3-D Secure [21] | Oui ; frais de 0,25 € par remboursement cités pour PayPal, **à vérifier** pour les cartes [24] | Avis classiques non signés : seul l'identifiant est envoyé, l'état est relu par l'API [18]. Avis « next-gen » signés (HMAC SHA-256, `X-Mollie-Signature`), sans horodatage signé documenté ; les remboursements n'y sont qu'en bêta [19] | Oui, `Idempotency-Key` sur les POST, mais clés gardées 1 h seulement [20]                         |
| Adyen           | Oui (Hosted Checkout) ; **à vérifier**, page non consultée                                                                         | **À vérifier**                                                                               | **À vérifier**                                                                                 | Oui : HMAC SHA-256 sur une liste de champs, signature dans `additionalData.hmacSignature` ; pas d'horodatage documenté contre le rejeu [26]                                                                                              | Oui, via l'en-tête d'idempotence de la bibliothèque Node [27]                                     |
| Payplug         | Oui : on redirige vers `payment_url`, valable 15 min [29]                                                                          | `force_3ds` à la demande, sinon selon la configuration de Payplug [29]                       | Oui, total ou partiel, vers la carte d'origine [29]                                            | Non signés : la notification porte l'identifiant, l'objet est relu par un GET [29]                                                                                                                                                       | Non documentée dans la référence de l'API [29]                                                    |
| Ne rien acheter | Sans objet                                                                                                                         | Sans objet                                                                                   | Remboursement manuel                                                                           | Sans objet                                                                                                                                                                                                                               | Sans objet                                                                                        |

### Coût, données et outillage

| Option          | Coût d'un acompte de 20 € (carte de l'EEE)                                                                                                                                                         | Établissement et données                                                                                                                                                                                                                                       | Outillage de test                                                                                                                                                                    | SDK TypeScript                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Stripe          | 1,5 % + 0,25 € = **0,55 €** (carte standard de l'EEE) ; ni abonnement ni frais d'installation ; remboursement gratuit mais frais initiaux non rendus ; litige : 20 € [1]                           | Contrat et DPA avec Stripe Payments Europe, Limited (Irlande) ; Stripe sous-traitant pour le paiement, responsable de traitement pour la lutte contre la fraude ; transferts vers les États-Unis sous le Data Privacy Framework, clauses types en secours [14] | Environnement de test isolé ; cartes documentées : succès, refus générique, fonds insuffisants, 3-D Secure exigé [6] ; réessais d'avis en test et renvoi manuel jusqu'à 30 jours [4] | Oui : `stripe` (Node 20+), types inclus, hôte, port et protocole réglables, version d'API épinglable [15] |
| Mollie          | 1,8 % + 0,25 € = **0,61 €** (Visa ou Mastercard grand public de l'EEE) ; 1,2 % + 0,25 € = **0,49 €** (Cartes Bancaires) ; pas d'abonnement pour le paiement en ligne [17]                          | Prestataire agréé, autorité néerlandaise citée ; certains traitements par des tiers hors de l'EEE sous clauses types [23]                                                                                                                                      | Mode test isolé, page de test où l'on choisit l'issue, remboursement testable depuis la page [21]                                                                                    | Ancien client Node en maintenance ; nouveau SDK `mollie-api-typescript` recommandé [22]                   |
| Adyen           | 0,11 € + interchange++ (environ 0,3 à 0,4 % en Europe) ; la page anglaise ajoute 0,60 % pour Visa et Mastercard ; **minimum de facturation** selon le secteur, montant non publié ; sur devis [25] | **À vérifier**                                                                                                                                                                                                                                                 | **À vérifier**                                                                                                                                                                       | Bibliothèque Node officielle, usage TypeScript documenté, validation HMAC incluse [27]                    |
| Payplug         | Offre Starter : 1,5 % + 0,25 € HT = **0,55 € HT**, plus **10 € HT par mois** ; frais de remboursement et de litige non publiés [28]                                                                | Payplug Enterprise SAS, Paris, supervisée par l'ACPR, groupe BPCE [31] ; localisation des données **à vérifier**                                                                                                                                               | Clés de test et cartes de test documentées ; les cartes de test ne marchent pas en production [29]                                                                                   | Pas de bibliothèque Node officielle : PHP et Python seulement [30]                                        |
| Ne rien acheter | Aucun frais de prestataire ; temps de l'atelier pour vérifier les virements et rembourser                                                                                                          | Aucune donnée de carte ; l'IBAN de l'atelier est communiqué                                                                                                                                                                                                    | Rien à tester automatiquement                                                                                                                                                        | Sans objet                                                                                                |

### Lecture du tableau

- **Ne rien acheter** ne répond pas au besoin : sans paiement au moment de réserver, l'absence ne coûte rien au client, et c'est précisément ce qui fait perdre une demi-journée d'atelier. Un virement arrive trop tard pour confirmer une réservation à deux heures d'avance.
- **Adyen** vise les grands comptes : tarif sur devis et minimum de facturation non publié [25]. Pour quelques dizaines d'acomptes par mois, ce minimum est un risque que rien ne compense.
- **Payplug** est français et bon marché, mais ses notifications ne sont pas signées, l'idempotence n'est pas documentée, et il n'a pas de SDK Node officiel [29] [30] : il faudrait écrire et maintenir un client, et le simulateur ne pourrait pas s'appuyer sur un SDK existant.
- **Mollie** est l'alternative sérieuse, européenne et un peu plus chère sur Visa et Mastercard, moins chère sur Cartes Bancaires [17]. Ses avis classiques ne sont pas signés, mais le modèle « on relit l'objet par l'API » est sûr [18]. Ses clés d'idempotence ne durent qu'une heure [20], et sa page de test ne documente pas de carte 3-D Secure [21]. C'est l'option de repli si un critère européen devient décisif (voir ADR 0001, « Réversibilité »).
- **Stripe** coche tous les critères d'intégration et de test. Son point faible est l'établissement : la maison mère est américaine, et des données peuvent partir aux États-Unis sous le Data Privacy Framework [14]. L'application n'envoie au prestataire que le montant et une référence opaque ; cela réduit ce qu'elle transmet, pas ce que Stripe recueille lui-même sur sa page (section 3).

### Ordre de grandeur mensuel

Pour 40 acomptes par mois, hypothèse à confirmer avec Claire : Stripe 22,00 € ; Mollie 24,40 € sur Visa et Mastercard, 19,60 € sur Cartes Bancaires ; Payplug 22,00 € HT plus 10 € HT d'abonnement ; Adyen non estimable sans le minimum de facturation. Calculs à partir des tarifs publics [1] [17] [28] [25].

## Ce que la réglementation impose

Synthèse d'un non-juriste, à faire relire. Les points marqués **à vérifier** doivent être tranchés avant toute mise en service réelle.

### 1. Authentification forte du client (DSP2)

- Depuis le 14 septembre 2019, les paiements par carte des clients de l'EEE doivent passer par l'authentification forte, c'est-à-dire 3-D Secure pour les cartes ; la banque du client peut refuser un paiement non authentifié [12].
- Certaines transactions peuvent être exemptées, mais c'est la banque qui décide, et elle peut toujours demander l'authentification : l'intégration doit savoir la mener [12]. L'exemption des paiements de moins de 30 € (règlement délégué (UE) 2018/389, article 16) s'appliquerait à un acompte de 20 € : **à vérifier**, EUR-Lex refusant la consultation automatique ce jour-là.
- Un paiement authentifié par 3-D Secure transfère en général la responsabilité d'une fraude à la banque émettrice ; ce n'est plus le cas si la banque applique une exemption [12].
- **Conséquence** : la page hébergée gère 3-D Secure ; les tests couvrent le défi réussi et le défi échoué.

### 2. Sécurité des données de carte (PCI DSS)

- Le questionnaire d'auto-évaluation SAQ A vise les marchands qui ont entièrement externalisé les fonctions touchant aux données de carte auprès de prestataires validés PCI DSS, et ne stockent, ne traitent ni ne transmettent aucune donnée de carte sur leurs systèmes [32].
- La version de janvier 2025, en vigueur depuis le 31 mars 2025, a retiré les exigences 6.4.3 et 11.6.1 du SAQ A, mais le marchand doit confirmer que son site n'est pas exposé à des attaques par des scripts qui pourraient toucher son système de commerce en ligne [32].
- Stripe est certifié prestataire PCI de niveau 1 ; le marchand reste tenu d'attester chaque année sa conformité, et Stripe déconseille les scripts tiers sur les pages de paiement [11].
- **Conséquence** : aucune donnée de carte ne passe par l'application ; aucune ressource tierce sur les pages de réservation (c'est déjà un principe du design system) ; une politique de sécurité du contenu stricte ; HTTPS partout [11].

### 3. Données personnelles (RGPD)

- **Données traitées** : prénom, nom, e-mail, téléphone, créneau, état de la réservation, références du prestataire. Aucune donnée de carte.
- **Adresse IP** : utilisée pour limiter les abus (modèle de menaces, M12) ; c'est une donnée personnelle, à inscrire au registre avec sa finalité et sa durée.
- **Bases légales** : l'exécution du contrat pour la gestion des réservations, pendant la durée de la relation contractuelle [38] ; l'obligation légale pour le journal comptable (section 4) ; l'intérêt légitime de l'atelier pour se défendre en cas de contestation et pour lutter contre les abus. Le tableau des finalités, bases légales et durées est dans le modèle de menaces (exigence D2).
- **Registre** : une entreprise de moins de 250 salariés doit inscrire au registre ses traitements non occasionnels, comme la gestion des clients [39].
- **Prestataire** : Stripe est sous-traitant quand il exécute un paiement pour le marchand, et responsable de traitement pour ses propres finalités, comme la lutte contre la fraude ; un DPA est conclu avec Stripe Payments Europe, Limited ; transferts vers les États-Unis sous le Data Privacy Framework, avec les clauses contractuelles types en secours [14].
- **Minimisation** : l'application n'envoie au prestataire ni nom, ni téléphone, ni e-mail, seulement le montant et une référence de réservation opaque. Cela ne limite pas ce que Stripe recueille : si on ne lui transmet pas d'e-mail, Checkout le demande lui-même au payeur [2], et Stripe traite des données de l'appareil pour la lutte contre la fraude, comme responsable de traitement [14]. Une fois la session payée, Stripe renvoie ces coordonnées à l'application dans le champ `customer_details` de la session [41] : l'application ne les garde pas et ne les journalise pas (modèle de menaces, M18).
- **Cartes** : la CNIL fixe à 13 mois après le débit (15 mois pour un débit différé) la conservation des données de carte pour les contestations, et interdit de garder le cryptogramme [40]. Ici l'atelier ne détient aucune donnée de carte : c'est le prestataire qui les garde.
- **Conséquence** : mention d'information au moment de la saisie des coordonnées, qui nomme Stripe et son rôle pour la lutte contre la fraude ; inscription au registre ; durées de conservation fixées dans le modèle de menaces (exigence D2).

### 4. Conservation comptable

- Chaque acompte et chaque remboursement est une pièce comptable. Les documents comptables et pièces justificatives se conservent dix ans (code de commerce, article L123-22) : **à vérifier** sur Légifrance, la règle n'ayant été lue ce jour-là que dans des sources secondaires.
- **Conséquence** : un journal des opérations de paiement (montant, date, référence du prestataire, motif) conservé dix ans, séparé des coordonnées du client, qui sont purgées plus tôt.

### 5. TVA sur l'acompte

- Pour une prestation de services, la TVA est exigible à l'encaissement des acomptes, du prix ou de la rémunération ; les avances et acomptes sont des encaissements imposables (CGI, article 269, 2-c) [36]. L'acompte de 20 € TTC contient donc de la TVA, au taux de la révision.
- Un acompte remboursé corrige la TVA déjà déclarée : modalités **à vérifier** avec l'expert-comptable.
- Un acompte conservé après une annulation tardive ou une absence : des arrhes qui réparent un préjudice ne sont pas soumises à la TVA, mais les sommes qui rémunèrent une réservation ou une faculté de dédit le sont, que le client vienne ou non [37]. La qualification dépend des conditions générales : **à vérifier** avec l'expert-comptable.
- **Conséquence** : le journal enregistre les faits (encaissement, remboursement, acompte conservé, motif) ; le traitement fiscal est décidé hors de l'application.

### 6. Arrhes ou acompte

- Le code de la consommation, article L214-1, en vigueur depuis le 1er juillet 2016 : « Sauf stipulation contraire, pour tout contrat de vente ou de prestation de services conclu entre un professionnel et un consommateur, les sommes versées d'avance sont des arrhes » ; chacun peut alors revenir sur son engagement, « le consommateur en perdant les arrhes, le professionnel en les restituant au double » [45]. Un acompte, au sens strict, engage les deux parties sur le prix entier : **à vérifier** avec un juriste pour la rédaction des conditions générales.
- La règle de Claire (remboursé à plus de 24 h, conservé ensuite, déduit du prix de la révision) est une clause d'annulation contractuelle. Les conditions générales doivent qualifier la somme et décrire la règle, y compris le cas où **l'atelier** annule.
- **Conséquence** : les écrans parlent d'« acompte », comme Claire, et affichent les conditions d'annulation avant le paiement ; la rédaction juridique des conditions générales est hors du périmètre de ce cadrage.

### 7. Droit de rétractation d'un contrat conclu en ligne

- Une réservation payée sur le site est un contrat conclu à distance. Pour un service, le consommateur dispose de 14 jours à compter du lendemain de la conclusion du contrat pour se rétracter [33].
- Les exceptions visent notamment les services pleinement exécutés avant la fin du délai, les travaux urgents d'entretien ou de réparation **au domicile** du client, l'hébergement, le transport de biens, la location de voitures, la restauration et les activités de loisirs à date fixe [33]. Une révision de vélo en atelier n'y figure pas.
- Sans information sur ce droit, le délai est prolongé de 12 mois ; le remboursement est dû sous 14 jours [33]. Le formulaire type d'information figure en annexe de l'article R221-3, modifiée par le décret du 5 janvier 2026 [35].
- Le professionnel doit fournir la **confirmation du contrat sur un support durable**, dans un délai raisonnable après sa conclusion et au plus tard avant le début de l'exécution du service, avec les informations précontractuelles et le formulaire de rétractation (article L221-13) [46]. Une page web n'est pas un support durable ; un e-mail l'est. Texte en vigueur **à vérifier** sur Légifrance.
- Depuis le 19 juin 2026, un professionnel qui conclut des contrats via une interface en ligne doit y proposer une **fonction de rétractation** : intitulée « renoncer au contrat ici » ou d'une formule équivalente, gratuite, accessible pendant tout le délai, terminée par « confirmer la rétractation », suivie d'un accusé de réception sur support durable (articles L221-21 et D221-5, ordonnance n° 2026-2 et décret n° 2026-3 du 5 janvier 2026) [34]. Texte exact **à vérifier** sur Légifrance.
- **Conséquence pour la règle des 24 h** : un client qui réserve le mardi pour le jeudi et annule le mercredi soir est encore dans son délai de rétractation ; le droit de rétractation pourrait l'emporter sur la clause « pas de remboursement à moins de 24 h ». En revanche, une absence sans annulation n'est pas une rétractation. La portée exacte, et la possibilité de faire commencer la prestation avant la fin du délai, sont **à vérifier** avec un juriste.
- **Recommandation** : pour la démonstration, appliquer la règle de Claire telle qu'elle l'a fixée, sans écrire à l'écran que l'acompte est « perdu » : à moins de 24 h, l'annulation en ligne est refusée et le client est invité à appeler l'atelier. Avant toute mise en service réelle : faire valider les conditions d'annulation par un juriste, construire la fonction de rétractation et l'envoi de la confirmation par e-mail, chacun dans une intention à part. L'opérateur a sorti l'e-mail du périmètre de la démonstration, où aucun vrai client ne paie ; il redevient obligatoire avant le réel.

### 8. Information avant le paiement

- Avant de payer, le client doit connaître le prix, les conditions d'annulation et l'existence ou l'absence d'un droit de rétractation [33] [35].
- **Conséquence** : l'écran de récapitulatif les affiche, avec un lien vers les conditions générales, et le client les accepte explicitement ; l'application garde la version des conditions acceptées et l'heure. Quand le créneau a lieu dans moins de 24 h, l'acompte n'est jamais remboursable en ligne : l'écran le dit à part, avant le paiement.

## Les risques et les inconnues

| Risque ou inconnue                                                                                                          | Ce qui le lèverait                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| La règle « pas de remboursement à moins de 24 h » se heurte au droit de rétractation (section 7)                            | Avis d'un juriste sur les conditions générales ; intention « se rétracter en ligne » avant la mise en service réelle                              |
| Qualification de l'acompte (arrhes ou acompte) et cas où l'atelier annule (section 6)                                       | Avis d'un juriste ; règle à décider par Claire                                                                                                    |
| Confirmation du contrat sur support durable, hors du périmètre de la démonstration (section 7)                              | Intention « confirmer la réservation par e-mail », obligatoire avant la mise en service réelle                                                    |
| Un remboursement par carte peut rester en attente si le solde Stripe est insuffisant, puis échouer au bout de 45 jours [42] | Réserve sur le solde Stripe (rythme des versements) ; état « remboursement en échec » et geste de l'atelier (ADR 0002)                            |
| TVA d'un acompte conservé (section 5)                                                                                       | Avis de l'expert-comptable de l'atelier                                                                                                           |
| Ouverture du compte Stripe : vérification de l'entreprise de Claire, délai inconnu                                          | Création du compte par l'opérateur et Claire, avant la mise en service réelle                                                                     |
| Fidélité du simulateur au comportement réel de Stripe                                                                       | Rejouer toute la suite de tests de bout en bout contre l'environnement de test de Stripe, avec des clés de test créées par l'opérateur (ADR 0001) |
| Transferts vers les États-Unis si le Data Privacy Framework tombe                                                           | Stripe prévoit les clauses contractuelles types en secours [14] ; repli possible sur Mollie (ADR 0001)                                            |
| Volume réel d'acomptes, donc coût mensuel                                                                                   | Chiffre de Claire sur les révisions de printemps                                                                                                  |
| Frais de remboursement Mollie sur carte, minimum de facturation Adyen                                                       | Grilles tarifaires détaillées des deux prestataires, si l'option de repli devient nécessaire                                                      |
| Évolution du cadre européen des paiements (successeur de la DSP2)                                                           | Veille réglementaire ; non vérifié dans cette note                                                                                                |

## Sources

Toutes consultées le 4 décembre 2026.

1. Stripe, « Tarifs » (France) : https://stripe.com/fr/pricing
2. Stripe, référence de l'API, « Create a Checkout Session » : https://docs.stripe.com/api/checkout/sessions/create
3. Stripe, référence de l'API, « Expire a Checkout Session » : https://docs.stripe.com/api/checkout/sessions/expire
4. Stripe, « Recevez les événements Stripe dans votre endpoint de webhook » : https://docs.stripe.com/webhooks
5. Stripe, référence de l'API, « Idempotent requests » : https://docs.stripe.com/api/idempotent_requests
6. Stripe, « Tests » (cartes de test) : https://docs.stripe.com/testing
7. Stripe, référence de l'API, « The Refund object » : https://docs.stripe.com/api/refunds/object
8. Stripe, référence de l'API, « Create a refund » : https://docs.stripe.com/api/refunds/create
9. Stripe, référence de l'API, « Types of events » : https://docs.stripe.com/api/events/types
10. Stripe, « Clés API » : https://docs.stripe.com/keys
11. Stripe, « Guide sur la sécurité en matière d'intégration » : https://docs.stripe.com/security/guide
12. Stripe, « Préparation à l'authentification forte du client » : https://docs.stripe.com/strong-customer-authentication
13. Stripe, « Traiter les commandes » (Checkout, pleine page) : https://docs.stripe.com/checkout/fulfillment.md?ui=full-page
14. Stripe, « Centre de confidentialité » : https://stripe.com/fr/legal/privacy-center
15. Stripe, bibliothèque Node officielle, README : https://github.com/stripe/stripe-node
16. Stripe, stripe-mock, README : https://github.com/stripe/stripe-mock
17. Mollie, « Tarifs » (France) : https://www.mollie.com/fr/pricing
18. Mollie, « Webhooks » (avis classiques) : https://docs.mollie.com/reference/webhooks
19. Mollie, « Next-gen webhooks » : https://docs.mollie.com/reference/webhooks-new
20. Mollie, « API idempotency » : https://docs.mollie.com/reference/api-idempotency
21. Mollie, « Testing » : https://docs.mollie.com/reference/testing
22. Mollie, client Node, README : https://github.com/mollie/mollie-api-node
23. Mollie, « Politique de confidentialité » : https://www.mollie.com/fr/privacy
24. Mollie, centre d'aide, recherche sur les frais de remboursement (article PayPal cité dans les résultats, article cartes inaccessible) : https://help.mollie.com/hc/en-us/articles/115000014489
25. Adyen, « Tarifs » : https://www.adyen.com/fr_FR/tarifs et « Pricing » : https://www.adyen.com/pricing
26. Adyen, « Verify HMAC signatures » : https://docs.adyen.com/development-resources/webhooks/secure-webhooks/verify-hmac-signatures
27. Adyen, bibliothèque Node officielle, README : https://github.com/Adyen/adyen-node-api-library
28. Payplug, « Tarifs » : https://www.payplug.com/fr/tarifs
29. Payplug, référence de l'API : https://docs.payplug.com/api/apiref.html
30. Payplug, dépôts officiels sur GitHub : https://github.com/payplug
31. Payplug, « Mentions légales » : https://www.payplug.com/fr/mentions-legales
32. PCI Security Standards Council, « Important Updates Announced for Merchants Validating to Self-Assessment Questionnaire A », 30 janvier 2025 : https://blog.pcisecuritystandards.org/important-updates-announced-for-merchants-validating-to-self-assessment-questionnaire-a
33. Service-Public (DILA et DGCCRF), « Droit de rétractation pour un achat à distance », vérifié le 1er janvier 2026 : https://www.service-public.gouv.fr/particuliers/vosdroits/F10485
34. CCI Paris Île-de-France, « E-commerce et droit de rétractation : une nouvelle obligation pour les professionnels », 29 janvier 2026 : https://www.entreprises.cci-paris-idf.fr/actualites/e-commerce-et-droit-de-retractation-une-nouvelle-obligation-pour-les-professionnels
35. Légifrance, code de la consommation, annexe à l'article R221-3, en vigueur au 19 juin 2026 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000053303407
36. BOFiP, BOI-TVA-BASE-20-20, exigibilité de la TVA, version du 7 novembre 2018 : https://bofip.impots.gouv.fr/doctrine/BOI-TVA-BASE-20-20
37. BOFiP, BOI-TVA-BASE-10-10-50, subventions et indemnités (§ 260 et § 310), version du 11 décembre 2024 : https://bofip.impots.gouv.fr/doctrine/BOI-TVA-BASE-10-10-50
38. CNIL, « Référentiel relatif aux traitements de données à caractère personnel mis en œuvre aux fins de gestion des activités commerciales » : https://www.cnil.fr/sites/default/files/atoms/files/referentiel_traitements-donnees-caractere-personnel_gestion-activites-commerciales.pdf
39. CNIL, « RGPD : le registre des activités de traitement » : https://www.cnil.fr/fr/RGPD-le-registre-des-activites-de-traitement
40. CNIL, « Le paiement à distance par carte bancaire » : https://www.cnil.fr/fr/le-paiement-distance-par-carte-bancaire
41. Stripe, référence de l'API, « The Checkout Session object » : https://docs.stripe.com/api/checkout/sessions/object
42. Stripe, « Rembourser et annuler des paiements » : https://docs.stripe.com/refunds
43. Stripe, référence de l'API, « List all events » : https://docs.stripe.com/api/events/list
44. Stripe, référence de l'API, « List all refunds » : https://docs.stripe.com/api/refunds/list
45. Légifrance, code de la consommation, partie législative, article L214-1 : https://www.legifrance.gouv.fr/codes/id/LEGISCTA000032227360
46. Code de la consommation, article L221-13, lu dans les extraits de Légifrance renvoyés par une recherche, la page de l'article n'ayant pas pu être ouverte : https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006069565
47. Stripe, « Fonctionnement des litiges » : https://docs.stripe.com/disputes/how-disputes-work
48. CNIL, délibération n° 2021-122 du 14 octobre 2021, recommandation relative à la journalisation : https://www.cnil.fr/sites/cnil/files/atoms/files/recommandation_-_journalisation.pdf
