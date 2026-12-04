import { describe, expect, it, vi } from "vitest";
import {
  demanderRetenue,
  lireFormulaire,
  messagesDeRefus,
  type CorpsDeDemande,
} from "./formulaire";

const TEL = "03 53 01 42 17";
const CORPS: CorpsDeDemande = {
  creneau: "2027-03-11T13:30:00.000Z",
  prenom: "Camille",
  nom: "Roux",
  email: "camille.roux@example.com",
  telephone: "06 39 98 12 34",
  conditions: true,
  conditionsVersion: "2026-12-04",
  accordMoinsDe24h: false,
};

const repondant = (status: number, corps: unknown) =>
  vi.fn(
    async () => new Response(JSON.stringify(corps), { status }),
  ) as unknown as typeof fetch;

describe("le formulaire des coordonnées", () => {
  it("lit les champs et les cases du formulaire", () => {
    const donnees = new FormData();
    for (const [k, v] of Object.entries({
      prenom: "Camille",
      nom: "Roux",
      email: "camille.roux@example.com",
      telephone: "06 39 98 12 34",
      conditions: "on",
    })) {
      donnees.set(k, v);
    }
    expect(lireFormulaire(donnees, CORPS.creneau, "2026-12-04")).toEqual(CORPS);
    expect(lireFormulaire(new FormData(), CORPS.creneau, "v")).toMatchObject({
      prenom: "",
      conditions: false,
      accordMoinsDe24h: false,
    });
  });

  it("envoie la demande en JSON au point d'entrée de la retenue, et part vers la page du prestataire", async () => {
    const envoyer = repondant(201, {
      statut: "retenue",
      jusqua: "2027-03-09T12:22:00.000Z",
      paiement: "http://localhost:4010/pay/cs_test_1",
    });
    expect(await demanderRetenue(envoyer, CORPS, TEL)).toEqual({
      type: "paiement",
      url: "http://localhost:4010/pay/cs_test_1",
    });
    expect(envoyer).toHaveBeenCalledWith("/api/retenues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(CORPS),
    });
  });

  it("[paiement/le-prestataire-ne-repond-pas] annonce le paiement en ligne indisponible avec le téléphone, et ne suit qu'une adresse de paiement http ou https", async () => {
    expect(
      await demanderRetenue(
        repondant(503, { statut: "paiement-indisponible" }),
        CORPS,
        TEL,
      ),
    ).toEqual({
      type: "message",
      titre: "Le paiement en ligne est momentanément indisponible.",
      texte: `Le créneau n'est pas retenu. Réessayez dans quelques minutes, ou appelez l'atelier au ${TEL} pour réserver.`,
    });
    const piege = await demanderRetenue(
      repondant(201, {
        statut: "retenue",
        jusqua: "x",
        paiement: "javascript:alert(1)",
      }),
      CORPS,
      TEL,
    );
    expect(piege.type).toBe("message");
  });

  it("[reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] traduit « créneau pris » en « Ce créneau vient d'être réservé » avec les créneaux proches", async () => {
    const proches = [{ debut: "2027-03-13T12:00:00.000Z" }];
    expect(
      await demanderRetenue(
        repondant(409, { statut: "creneau-pris", proches }),
        CORPS,
        TEL,
      ),
    ).toEqual({
      type: "creneau-pris",
      titre: "Ce créneau vient d'être réservé.",
      proches,
    });
    expect(
      await demanderRetenue(
        repondant(409, { statut: "creneau-indisponible", proches: [] }),
        CORPS,
        TEL,
      ),
    ).toMatchObject({
      titre: "Ce créneau n'est plus proposé.",
    });
  });

  it("[reservation/limiter-les-retenues-d-une-meme-personne] invite à terminer les paiements en cours ou à appeler l'atelier", async () => {
    expect(
      await demanderRetenue(
        repondant(409, { statut: "limite-atteinte" }),
        CORPS,
        TEL,
      ),
    ).toEqual({
      type: "message",
      titre:
        "Trop de créneaux sont déjà retenus ou réservés avec cet e-mail ou ce téléphone.",
      texte:
        "Terminez les paiements en cours, ou appelez l'atelier au 03 53 01 42 17.",
    });
  });

  it("rend les champs refusés, et un message clair pour le débit, une panne ou un réseau coupé", async () => {
    expect(
      await demanderRetenue(
        repondant(400, { statut: "champs", erreurs: { email: "x" } }),
        CORPS,
        TEL,
      ),
    ).toEqual({
      type: "champs",
      erreurs: { email: "x" },
    });
    const m = messagesDeRefus(TEL);
    expect(
      await demanderRetenue(
        repondant(429, { statut: "trop-de-demandes" }),
        CORPS,
        TEL,
      ),
    ).toEqual({ type: "message", ...m.debit });
    expect(
      await demanderRetenue(
        repondant(503, { statut: "indisponible" }),
        CORPS,
        TEL,
      ),
    ).toEqual({ type: "message", ...m.panne });
    const coupe = vi.fn(async () =>
      Promise.reject(new Error("réseau")),
    ) as unknown as typeof fetch;
    expect(await demanderRetenue(coupe, CORPS, TEL)).toEqual({
      type: "message",
      ...m.panne,
    });
  });
});
