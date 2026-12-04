# Design

## Context

Voir `proposal.md` pour le pourquoi. #15 a livré le lien d'annulation : un jeton de 256 bits d'aléa, montré une fois, dont seule l'empreinte SHA-256 est gardée (`jeton_annulation_hache`), transporté dans le fragment de l'adresse `/annuler#<jeton>` ; la page `/annuler` annonce aujourd'hui l'annulation pour plus tard. « Ma réservation » retrouve la réservation par le cookie de réservation, haché lui aussi. #16 a livré la machine à états de l'argent, avec la transition confirmée vers remboursement en cours déjà permise par le déclencheur pour ce motif, la colonne `tient_le_creneau` qui libère le créneau, la ligne « annulation » du journal, la demande de remboursement avec relecture préalable et clé d'idempotence, le rapprochement des avis de remboursement, la vérification toutes les 5 minutes et les alertes. L'ADR 0001 (décisions 6 et 7), l'ADR 0002 (le lien d'annulation, le temps) et le modèle de menaces (M13, M15 à M20) fixent le cadre.

## Goals / Non-Goals

**Goals :**

- Une annulation, un remboursement : la transition conditionnelle arbitre, la demande de remboursement réutilise celle de #16.
- La règle des 24 h en un seul endroit, testée aux bornes et par propriétés sur les changements d'heure.
- Rien ne s'annule sans geste ; un lien mort ou inventé ne dit rien.

**Non-Goals :**

- Renouveler le lien depuis « Ma réservation » (ADR 0002) : le cookie suffit à annuler sur ce navigateur.
- Les gestes de l'atelier sur un remboursement en échec (« remboursée hors de l'application ») : vue de l'atelier.
- Une alerte sur les annulations remboursées d'un même client (M14, ADR 0003) : elle demande un capteur sur la durée, pour plus tard.

## Decisions

### 1. La règle des 24 h

`annulableEnLigne(creneau, maintenant)` est vraie si `creneau − maintenant ≥ 86 400 000 ms` : la négation exacte de `moinsDe24h` de #14, en instants absolus. Le créneau est un instant UTC, calculé depuis l'heure de Paris à sa création (#14) ; `maintenant` est l'horloge du serveur (pilotable en démonstration seulement). L'heure limite affichée est `limiteAnnulation` de #14, écrite à l'heure de Paris. Tests : bornes exactes (24 h pile, 23 h 59 min 59 s, une milliseconde de moins), et propriétés (`fast-check`) sur des créneaux réels de toute l'année 2027 et des instants quelconques autour des changements d'heure du 28 mars et du 31 octobre 2027.

### 2. Un point d'entrée, deux gestes

`POST /api/annulation`, corps JSON `{ "geste": "voir" | "annuler", "jeton"?: string, "reservation"?: uuid }`. Dans l'ordre : origine du site (même contrôle que la retenue : `Origin` égale à l'hôte, `Sec-Fetch-Site` à `same-origin`), limite de débit par adresse (60 demandes par fenêtre de 15 minutes, adresse prise au dernier proxy de confiance, hachée avec une clé renouvelée), corps borné à 4 Ko, puis le geste.

- **Par le lien** : `jeton` (43 caractères base64url). La réservation est cherchée par l'empreinte SHA-256 du jeton, à l'état « confirmée » et au créneau encore à venir. Le jeton n'est jamais comparé : seule son empreinte est cherchée en base, et quelqu'un qui essaie des jetons ne maîtrise pas les octets de l'empreinte ; le temps de réponse ne lui apprend rien. Un jeton mal formé, inconnu, usé ou échu donne la même réponse `404 { "statut": "inconnue" }`.
- **Par le cookie** (« Ma réservation ») : sans jeton, le cookie de réservation présenté désigne la réservation confirmée à venir de ce navigateur, la même que « Ma réservation » affiche ; « voir » rend sa référence opaque, et « annuler » exige cette référence **et** le cookie qui la porte. Sans réservation confirmée à venir, « voir » rend la dernière annulation de ce navigateur, pour qu'un rechargement de la page après l'annulation la réaffiche.

Réponses de « voir » : `annulable` (le créneau, le prénom, la référence courte, l'heure du serveur, l'heure limite) ; `trop-tard` (les mêmes, sans geste possible) ; `annulee` ; `inconnue`. Réponses de « annuler » : `annulee` (le créneau, l'heure de l'annulation, l'état du remboursement) ; `trop-tard` ; `inconnue`. `503 indisponible` si la base ou le paiement manquent.

### 3. La page du lien : le fragment ne quitte pas le navigateur

`/annuler` est rendue par le serveur sans aucune donnée, puis un composant client lit `location.hash`, appelle « voir » et affiche la maquette qui correspond. Le jeton ne part qu'en corps de `POST`, jamais dans une adresse : il n'apparaît dans aucun journal d'accès. Une ouverture sans script (aperçu de messagerie, robot) ne reçoit que la coquille, et un `GET` n'a aucun effet de bord. Le bouton « Annuler et être remboursé de 20 € » envoie « annuler » ; il est désactivé dès le premier clic, et la page ignore les réponses suivantes. `/annuler` et `/api/*` sont servis avec `Cache-Control: no-store`, et `/annuler` avec `Referrer-Policy: no-referrer` (#15).

### 4. L'annulation : une transition, puis le remboursement de #16

1. Mise à jour conditionnelle : `etat = 'confirmee'`, la même référence, le même jeton haché (par le lien) ou le même cookie haché (par « Ma réservation »), et `creneau ≥ maintenant + 24 h`, vers `remboursement_en_cours`, `motif_remboursement = 'annulation par le client'`, `etat_depuis = maintenant`, `jeton_annulation_hache = null`. La base libère le créneau (`tient_le_creneau`) et écrit la ligne « annulation » au journal. Deux demandes simultanées : une seule trouve la ligne ; l'autre reçoit « inconnue », et le bouton de la page n'en envoie qu'une.
2. La gagnante, et elle seule, appelle `demanderRemboursement` de #16 : relecture des remboursements du paiement, puis `POST /v1/refunds` de l'acompte entier, `metadata[reservation]`, clé `remboursement-<référence>-<essai>`. Une réservation ne peut être annulée qu'une fois : la clé est propre à l'annulation. Une `500` après enregistrement incrémente l'essai ; la vérification relit la liste et retrouve le remboursement avant toute nouvelle demande (M20).
3. Si le prestataire ne répond pas, l'annulation reste faite : la réservation est « remboursement en cours » sans remboursement enregistré, et la vérification relance la demande dans les 5 minutes. Le client lit que le remboursement est demandé.

Le jeton est mort à l'usage (empreinte effacée dans la transition) et au début du créneau (la recherche exige un créneau à venir). L'aléa du jeton vient de `randomBytes(32)` (#15).

### 5. Ce que le client lit

- **Annulable** (maquette 5) : l'heure du serveur, le rendez-vous, le prénom et la référence courte ; l'encadré « Annulation gratuite jusqu'à aujourd'hui, 14 h 30 » (« demain » ou la date selon le jour) avec le remboursement intégral sur la carte utilisée et le crédit sous 5 à 10 jours ouvrés ; « Annuler et être remboursé de 20 € », « Garder ma réservation », et la note « Ouvrir ce lien n'annule rien ».
- **Annulée** (maquette 5b) : « Réservation annulée », le créneau libéré, la chronologie : annulation enregistrée à telle heure ; remboursement de 20 € demandé, en cours, ou effectué ; crédit sous 5 à 10 jours ouvrés. En échec : le remboursement automatique n'a pas abouti, l'atelier rembourse par un autre moyen. « Ma réservation » affiche la même carte pour une réservation annulée par son client, l'heure d'annulation étant lue au journal.
- **Trop tard** (maquette 6) : « L'annulation en ligne n'est plus possible », le rendez-vous et l'heure du serveur, l'encadré « Pourquoi ? » avec l'heure limite, le bouton `tel:` « Appeler l'atelier au 03 53 01 42 17 » et les horaires. Aucun mot ne dit que l'acompte est perdu ; un test sur le texte de la page le prouve.
- **Inconnue** : une page générique, « Ce lien d'annulation n'est pas valable », les causes possibles en général, « Ma réservation » et le téléphone ; aucune donnée d'une réservation.
- « Ma réservation » d'une réservation confirmée à plus de 24 h mène à `/annuler`, qui passe par le cookie.

Les maquettes sont reproduites avec les classes et les tokens existants ; s'y ajoutent `resultat-icone-neutre`, `lien-discret` et `boutons-centres`, sur les tokens du design system.

### 6. Les suites du remboursement

Rien de nouveau dans le code : la réservation annulée est une « remboursement en cours » avec un remboursement enregistré, que l'avis `refund.updated` ou `refund.failed` et la vérification rapprochent (#16). En attente : l'alerte « remboursement en attente » à 7 jours, geste « recharger ou attendre, ne jamais rembourser autrement ». Échec, même après un succès : « remboursement en échec » et l'alerte « rembourser autrement ». Ces chemins sont prouvés pour l'annulation en intégration, contre le simulateur et avec le SDK officiel.

### 7. Les preuves

- **Intégration** (SDK officiel, simulateur démarré dans le test, PGlite) : annulation la veille, 24 h pile et 23 h 59 min 59 s ; cinq annulations simultanées, un remboursement ; `500` après exécution, le remboursement retrouvé ; en attente puis alerte à 7 jours ; succès puis échec le 20 mars ; jeton mort après usage et au début du créneau ; même réponse pour inconnu, usé, échu ; « Ma réservation » ; origine refusée et débit limité ; journal sans coordonnée.
- **E2E** sur la preview, avec le simulateur et l'horloge pilotable : annuler la veille et revoir le créneau proposé ; 24 h pile ; refus à 16 h 40 ; aperçu sans script ; double clic et lien réutilisé ; lien inventé ; remboursement en attente et alerte ; annuler depuis « Ma réservation ».

## Risks / Trade-offs

- [PGlite exécute une transaction à la fois] → les annulations simultanées y passent l'une après l'autre ; la garantie vient de la mise à jour conditionnelle, que la base réelle applique de la même façon, et l'E2E le rejoue contre PostgreSQL sur la preview.
- [Le cookie suffit à annuler sur le navigateur de la réservation] → c'est le choix de l'ADR 0002 : il vaut autant que le jeton, est stocké haché, `HttpOnly`, `SameSite=Lax`, et le geste reste explicite et protégé par le contrôle d'origine.
- [Le prestataire ne répond pas au moment de l'annulation] → l'annulation tient, la vérification relance la demande ; le client lit « demandé », pas « effectué ».
- [La règle des 24 h face au droit de rétractation] → à faire valider par un juriste avant toute mise en service réelle (note de recherche, section 7) ; la page de refus n'écrit jamais que l'acompte est perdu.

## Migration Plan

Aucune migration : les colonnes, la transition et le journal existent depuis #16. Le retour arrière vers la version précédente reste possible : elle sait afficher une réservation « remboursement en cours » et en suit le remboursement.
