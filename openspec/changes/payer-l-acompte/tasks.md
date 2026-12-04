# Tasks

## 1. Branchement du prestataire

- [ ] 1.1 Passer à forge-kit v0.8.0 (commit à part)
- [ ] 1.2 Tests du garde-fou de branchement, puis la configuration du paiement et le client Stripe à version d'API épinglée [exploitation/refuser-de-demarrer-sur-un-mauvais-branchement]
- [ ] 1.3 Brancher le simulateur : `preview.services`, `preview.attendre`, `preview.env`, `conteneur.secrets`, `conteneur.variables`, `conteneur.simulation`, et Playwright sur le poste
- [ ] 1.4 Test qui prouve que le simulateur n'entre pas dans l'image : `.dockerignore`, imports, sortie autonome [exploitation/l-image-de-production-ne-contient-pas-le-simulateur]

## 2. Base et journal

- [ ] 2.1 Migration : session, paiement, acompte, session fermée, motif, jeton haché ; contrainte sur une réservation confirmée ; déclencheur du journal qui porte montant, devise, références et motif

## 3. Paiement

- [ ] 3.1 Tests d'intégration contre le simulateur : ouverture de session (montant, devise, référence, expiration, clé d'idempotence), rejeu après un délai dépassé [paiement/une-seule-session-par-retenue-meme-rejouee]
- [ ] 3.2 Tests de la panne : `500`, délai dépassé, connexion refusée ; retenue libérée [paiement/le-prestataire-ne-repond-pas]
- [ ] 3.3 Tests de la confirmation : session non payée, autre montant, autre devise, autre réservation ; double rechargement simultané, une confirmation et une ligne de journal ; rien de `customer_details` gardé [paiement/la-confirmation-ne-se-fie-pas-a-l-adresse] [paiement/un-paiement-d-un-autre-montant-ou-d-une-autre-devise-ne-confirme-rien] [paiement/recharger-la-confirmation-ne-la-repete-pas]
- [ ] 3.4 Tests de la fermeture : retour sans payer, fin de retenue, session déjà payée, prestataire injoignable [paiement/revenir-sans-payer] [paiement/la-retenue-se-termine-pendant-le-paiement]
- [ ] 3.5 Code : ouverture au départ vers le paiement, confirmation, fermeture, jeton d'annulation, tâche de fond, pilotage de la tâche

## 4. Pages

- [ ] 4.1 Départ vers la page du prestataire et message de panne sur la page des coordonnées
- [ ] 4.2 Page de confirmation selon les maquettes 4 (bureau et téléphone), lien d'annulation, impression
- [ ] 4.3 « Ma réservation », lien au pied des pages ; page du lien d'annulation

## 5. Scénarios E2E sur la preview, avec le simulateur

- [ ] 5.1 Payer avec 4242 [paiement/payer-et-voir-sa-reservation-confirmee]
- [ ] 5.2 3-D Secure réussi et échoué [paiement/passer-l-authentification-3-d-secure] [paiement/echouer-a-l-authentification-3-d-secure]
- [ ] 5.3 Carte refusée [paiement/carte-refusee]
- [ ] 5.4 Adresse de retour non payée, et dans un autre navigateur [paiement/la-confirmation-ne-se-fie-pas-a-l-adresse] [paiement/l-adresse-de-retour-ne-devoile-rien-dans-un-autre-navigateur]
- [ ] 5.5 Revenir sans payer, fin de la retenue pendant le paiement, prestataire en panne [paiement/revenir-sans-payer] [paiement/la-retenue-se-termine-pendant-le-paiement] [paiement/le-prestataire-ne-repond-pas]
- [ ] 5.6 Retrouver sa réservation dans « Ma réservation » [paiement/retrouver-sa-reservation-apres-avoir-ferme-l-onglet]
- [ ] 5.7 Retenue affichée sur la page du prestataire ; scénarios de #14 mis à jour [reservation/retenir-le-creneau-le-temps-de-payer]
- [ ] 5.8 Fumée : ouvrir une session de paiement une fois en service [exploitation/ouvrir-une-session-de-paiement-une-fois-en-service]
