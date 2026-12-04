// Les avis signés (webhooks) : signature au format de Stripe, livraison, réessais, et les règles
// du pilotage (perdre, retenir, mauvais secret).
import { createHmac, randomBytes } from "node:crypto";

/**
 * L'en-tête `Stripe-Signature` : `t=<horodatage>,v1=<HMAC SHA-256 hexadécimal de "<t>.<corps>">`,
 * une signature `v1` par secret actif (rotation).
 */
export function signerAvis(corps, horodatage, secrets) {
  const parties = [`t=${horodatage}`];
  for (const secret of secrets) {
    const signature = createHmac("sha256", secret)
      .update(horodatage + "." + corps)
      .digest("hex");
    parties.push("v1=" + signature);
  }
  return parties.join(",");
}

const ACTIONS = ["perdre", "retenir", "mauvais-secret"];

export class Livreur {
  #url;
  #secrets;
  #reessaiMs;
  #tentativesMax;
  #delaiReponseMs;
  #horloge;
  #journal;
  #regles = [];
  #retenus = [];
  #livraisons = [];
  #premiersHorodatages = new Map();
  #taches = new Set();
  #attentes = new Set();
  #controleurs = new Set();
  #generation = 0;

  constructor(options) {
    this.#url = options.url;
    this.#secrets = options.secrets;
    this.#reessaiMs = options.reessaiMs;
    this.#tentativesMax = options.tentativesMax;
    this.#delaiReponseMs = options.delaiReponseMs;
    this.#horloge = options.horloge;
    this.#journal = options.journal;
  }

  get actif() {
    return Boolean(this.#url);
  }

  get livraisons() {
    return this.#livraisons;
  }

  get retenus() {
    return this.#retenus.map(({ evenement }) => evenement.id);
  }

  /** Une règle à usage unique, appliquée au prochain avis (du type donné, s'il y en a un). */
  ajouterRegle(action, type) {
    if (!ACTIONS.includes(action))
      throw new Error(`Action inconnue : ${action}`);
    this.#regles.push({ action, type });
  }

  #prendreRegle(action, type) {
    const indice = this.#regles.findIndex(
      (regle) =>
        regle.action === action && (!regle.type || regle.type === type),
    );
    if (indice === -1) return false;
    this.#regles.splice(indice, 1);
    return true;
  }

  planifier(evenement) {
    if (!this.actif) return;
    const perdu = this.#prendreRegle("perdre", evenement.type);
    const mauvaisSecret = this.#prendreRegle("mauvais-secret", evenement.type);
    const retenu = this.#prendreRegle("retenir", evenement.type);
    if (perdu) {
      this.#livraisons.push({
        evenement: evenement.id,
        type: evenement.type,
        perdu: true,
      });
    } else if (retenu) {
      this.#retenus.push({ evenement, mauvaisSecret });
    } else {
      this.#lancer(evenement, { mauvaisSecret });
    }
  }

  /** Livre les avis retenus (tous, ou celui dont l'identifiant est donné). */
  liberer(id) {
    const choisis = this.#retenus.filter(
      ({ evenement }) => !id || evenement.id === id,
    );
    this.#retenus = this.#retenus.filter((retenu) => !choisis.includes(retenu));
    for (const { evenement, mauvaisSecret } of choisis) {
      this.#lancer(evenement, { mauvaisSecret });
    }
    return choisis.map(({ evenement }) => evenement.id);
  }

  #lancer(evenement, options) {
    const tache = this.#livrerAvecReessais(evenement, options).finally(() =>
      this.#taches.delete(tache),
    );
    this.#taches.add(tache);
  }

  async #livrerAvecReessais(evenement, options) {
    const generation = this.#generation;
    for (let tentative = 1; tentative <= this.#tentativesMax; tentative++) {
      const { statut } = await this.tenter(evenement, {
        ...options,
        tentative,
      });
      if (generation !== this.#generation || (statut >= 200 && statut < 300))
        return;
      if (tentative < this.#tentativesMax) {
        await this.#attendre(this.#reessaiMs * 2 ** (tentative - 1));
      }
    }
    this.#journal(
      `Avis ${evenement.id} (${evenement.type}) abandonné après ${this.#tentativesMax} tentatives.`,
    );
  }

  /** L'horodatage signé de la première tentative de livraison d'un avis. */
  horodatageOrigine(id) {
    return this.#premiersHorodatages.get(id);
  }

  /**
   * Une tentative de livraison, signée à l'instant présent ou à l'horodatage imposé.
   * Rend la trace de la tentative : son horodatage et le code HTTP de la réponse, 0 sans réponse.
   */
  async tenter(
    evenement,
    { horodatage, mauvaisSecret = false, tentative = 1 } = {},
  ) {
    const t = horodatage ?? Math.floor(this.#horloge() / 1000);
    if (!this.#premiersHorodatages.has(evenement.id)) {
      this.#premiersHorodatages.set(evenement.id, t);
    }
    const livraisons = this.#livraisons;
    const corps = JSON.stringify(evenement, null, 2);
    const secrets = mauvaisSecret
      ? [randomBytes(24).toString("hex")]
      : this.#secrets;
    const entree = {
      evenement: evenement.id,
      type: evenement.type,
      tentative,
      horodatage: t,
      mauvais_secret: mauvaisSecret,
      statut: 0,
    };
    const controleur = new AbortController();
    this.#controleurs.add(controleur);
    const minuterie = setTimeout(
      () => controleur.abort(),
      this.#delaiReponseMs,
    );
    try {
      const reponse = await fetch(this.#url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "User-Agent": "psp-simule/1.0 (compatible Stripe)",
          "Stripe-Signature": signerAvis(corps, t, secrets),
        },
        body: corps,
        signal: controleur.signal,
      });
      await reponse.arrayBuffer();
      entree.statut = reponse.status;
    } catch (erreur) {
      entree.erreur = controleur.signal.aborted
        ? "sans réponse"
        : String(erreur?.cause?.code ?? erreur);
    } finally {
      clearTimeout(minuterie);
      this.#controleurs.delete(controleur);
    }
    livraisons.push(entree);
    return entree;
  }

  #attendre(ms) {
    return new Promise((resoudre) => {
      const attente = {
        resoudre,
        minuterie: setTimeout(() => {
          this.#attentes.delete(attente);
          resoudre();
        }, ms),
      };
      this.#attentes.add(attente);
    });
  }

  /** Attend la fin des livraisons en cours, réessais compris. */
  async attendre() {
    while (this.#taches.size > 0) {
      await Promise.allSettled([...this.#taches]);
    }
  }

  /** Abandonne les livraisons en cours et oublie les règles, les avis retenus et le journal. */
  reinitialiser() {
    this.#generation += 1;
    for (const controleur of this.#controleurs) controleur.abort();
    for (const attente of this.#attentes) {
      clearTimeout(attente.minuterie);
      attente.resoudre();
    }
    this.#attentes.clear();
    this.#regles = [];
    this.#retenus = [];
    this.#livraisons = [];
    this.#premiersHorodatages.clear();
  }
}
