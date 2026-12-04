// Démarre le simulateur de paiement : `node outils/psp-simule/serveur.mjs`.
// Outil de test : il ne manipule aucun argent et n'est jamais déployé en production.
import process from "node:process";
import { creerSimulateur, lireConfiguration } from "./simulateur.mjs";

const configuration = lireConfiguration(process.env);
const simulateur = creerSimulateur(configuration);
const { port, url } = await simulateur.ecouter(
  configuration.port,
  configuration.hote,
);

const avis = configuration.urlAvis
  ? `avis livrés à ${configuration.urlAvis}`
  : "avis non livrés (PSP_WEBHOOK_URL absente)";
const pilotage = configuration.controles
  ? "pilotage actif sous /_simulateur/"
  : "pilotage inactif";
console.log(
  `Simulateur de paiement prêt sur ${url} (port ${port}) : ${avis} ; ${pilotage}.`,
);

async function arreter() {
  await simulateur.fermer();
  process.exit(0);
}

process.on("SIGINT", arreter);
process.on("SIGTERM", arreter);
