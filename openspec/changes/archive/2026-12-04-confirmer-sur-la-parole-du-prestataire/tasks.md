# Tasks

## 1. Base

- [x] 1.1 Migration : états de l'argent, `tient_le_creneau` et son index unique partiel, colonnes du remboursement et de la contestation, tables `avis_traites` et `alertes`, repère et erreurs des baux ; déclencheurs de transition et de journal remplacés

## 2. Branchement

- [x] 2.1 Le secret des avis dans le garde-fou du démarrage, testé [exploitation/refuser-de-demarrer-sur-un-mauvais-branchement]
- [x] 2.2 `forge.config.json` : `PAIEMENT_SECRET_AVIS` dans `conteneur.secrets`, avis du simulateur branchés en preview et en simulation ; Playwright sur le poste

## 3. Avis, remboursements, alertes

- [x] 3.1 Tests d'intégration (SDK officiel, simulateur démarré dans le test, PGlite) : confirmation par l'avis [paiement/confirmee-sans-revenir-sur-le-site]
- [x] 3.2 Tests : avis falsifié, mauvais secret du simulateur, avis bien signé pour une session impayée, alerte après 3 refus [paiement/refuser-un-avis-falsifie]
- [x] 3.3 Tests : rejeu du même avis, un acompte au journal [paiement/un-avis-recu-deux-fois] ; avis vieilli et horodatage d'origine [paiement/un-avis-trop-ancien]
- [x] 3.4 Test : avis de paiement retenu puis libéré après l'annulation remboursée [paiement/des-avis-dans-le-desordre]
- [x] 3.5 Tests : paiement tardif remboursé une fois quand l'avis, la vérification et le retour du client se croisent ; `500` sur le remboursement [paiement/un-paiement-arrive-apres-la-reprise-du-creneau]
- [x] 3.6 Tests : remboursement en attente, alerte à 7 jours, puis échec ; succès puis échec [paiement/un-remboursement-en-attente-puis-en-echec]
- [x] 3.7 Tests : montant inattendu [paiement/un-montant-inattendu] ; remboursement non demandé, créneau gardé [paiement/un-remboursement-que-le-site-n-a-pas-demande] ; contestation après le rendez-vous [paiement/une-contestation-apres-le-rendez-vous]
- [x] 3.8 Code : point d'entrée des avis, registre, rapprochement, paiement tardif, alertes

## 4. Vérification et santé

- [x] 4.1 Tests : avis perdu rattrapé, écart signalé [paiement/un-avis-perdu]
- [x] 4.2 Tests : deux vérifications au même instant, bail repris à échéance, repère gardé [exploitation/deux-verifications-en-meme-temps]
- [x] 4.3 Tests : tâche en retard, prestataire en erreur, santé toujours « ok » [exploitation/signaler-une-tache-de-fond-en-retard-sans-faire-tomber-le-site]
- [x] 4.4 Code : tâche de vérification, bail généralisé, santé, pilotage de la vérification et des alertes

## 5. Pages

- [x] 5.1 « Ma réservation » : paiement tardif remboursé, remboursement en cours ou en échec, réservation en vérification
- [x] 5.2 Page « Votre paiement est arrivé trop tard » : remboursement automatique

## 6. Scénarios E2E sur la preview, avec le simulateur

Les avis faux, trop anciens, en double, dans le désordre ou perdus sont prouvés en intégration (3.2 à 3.4, 4.1), contre le même simulateur et le SDK officiel : le pilotage y est rejoué à l'identique, sans dépendre du passage de la tâche de fond de la preview.


- [x] 6.1 Confirmée par l'avis sans revenir sur le site, « Ma réservation » l'affiche [paiement/confirmee-sans-revenir-sur-le-site]
- [x] 6.2 Paiement tardif remboursé, expliqué dans « Ma réservation », réservation de Hugo intacte [paiement/un-paiement-arrive-apres-la-reprise-du-creneau]
- [x] 6.3 Fumée : le point d'entrée des avis refuse une requête non signée [exploitation/refuser-un-avis-non-signe-une-fois-en-service]
