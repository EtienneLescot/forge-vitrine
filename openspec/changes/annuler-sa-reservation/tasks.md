# Tasks

## 1. La règle des 24 h

- [x] 1.1 Tests : bornes exactes et propriétés sur les changements d'heure de 2027 [annulation/annuler-a-24-h-pile] [annulation/refuser-l-annulation-a-moins-de-24-h]
- [x] 1.2 Code : `annulableEnLigne`, l'heure limite et l'heure du serveur écrites à l'heure de Paris

## 2. L'annulation côté serveur

- [x] 2.1 Tests d'intégration (SDK officiel, simulateur démarré dans le test, PGlite) : annuler la veille, créneau de nouveau proposé, journal sans coordonnée [annulation/annuler-la-veille-au-matin-et-etre-rembourse]
- [x] 2.2 Tests : 24 h pile remboursée, 23 h 59 min 59 s refusée sans remboursement [annulation/annuler-a-24-h-pile] [annulation/refuser-l-annulation-a-moins-de-24-h]
- [x] 2.3 Tests : « voir » ne change rien [annulation/ouvrir-le-lien-n-annule-rien] ; cinq annulations simultanées, un remboursement [annulation/un-double-clic-ne-rembourse-qu-une-fois]
- [x] 2.4 Tests : même réponse pour un jeton inventé, mal formé, usé ou échu [annulation/un-lien-invente] [annulation/un-lien-deja-utilise-ou-echu]
- [x] 2.5 Tests : annuler par le cookie de « Ma réservation », référence et cookie exigés [annulation/annuler-depuis-ma-reservation]
- [x] 2.6 Tests : remboursement en attente puis alerte à 7 jours [annulation/un-remboursement-en-attente-chez-le-prestataire] ; succès puis échec le 20 mars [annulation/un-remboursement-qui-echoue] ; `500` après exécution [annulation/une-reponse-incertaine-du-prestataire]
- [x] 2.7 Tests : origine refusée, débit limité, corps invalide
- [x] 2.8 Code : recherche par empreinte, transition conditionnelle, demande de remboursement de #16, point d'entrée `POST /api/annulation`

## 3. Pages

- [x] 3.1 Tests de rendu : annulable, annulée (demandé, en cours, effectué, en échec), trop tard sans mot sur un acompte perdu, page générique sans donnée [annulation/refuser-l-annulation-a-moins-de-24-h] [annulation/un-lien-invente]
- [x] 3.2 Code : la page `/annuler` sur les trois maquettes, avec les tokens du design system
- [x] 3.3 Code : « Ma réservation » mène à l'annulation et affiche une réservation annulée et son remboursement

## 4. Scénarios E2E sur la preview, avec le simulateur et l'horloge pilotable

- [x] 4.1 Annuler la veille au matin, le créneau de nouveau proposé [annulation/annuler-la-veille-au-matin-et-etre-rembourse]
- [x] 4.2 Annuler à 24 h pile [annulation/annuler-a-24-h-pile]
- [x] 4.3 Refus à 16 h 40 la veille, bouton d'appel, aucun remboursement [annulation/refuser-l-annulation-a-moins-de-24-h]
- [x] 4.4 Aperçu de messagerie sans script, la réservation reste confirmée [annulation/ouvrir-le-lien-n-annule-rien]
- [x] 4.5 Double clic, un seul remboursement, puis le lien réutilisé affiche la page générique [annulation/un-double-clic-ne-rembourse-qu-une-fois] [annulation/un-lien-deja-utilise-ou-echu]
- [x] 4.6 Lien inventé, page générique [annulation/un-lien-invente]
- [x] 4.7 Remboursement en attente : « en cours », puis l'alerte à 7 jours [annulation/un-remboursement-en-attente-chez-le-prestataire]
- [x] 4.8 Annuler depuis « Ma réservation » [annulation/annuler-depuis-ma-reservation]

## 5. Vérifier et archiver

- [ ] 5.1 `npm run verifier`, `npx forge tokens`, `npm run e2e`
- [ ] 5.2 Archiver le changement et valider toute la spec
