import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { baux, reservations } from "@/db/schema";
import { verifierSante } from "@/db/sante";
import { baseDeTest } from "@/db/test-db";
import { retenir } from "./retenue";
import {
  demarrerTacheDeFond,
  passerMaintenant,
  passer,
  prendreBail,
  TACHE,
} from "./tache-de-fond";

const t = (texte: string) => new Date(texte);
const A_13H07 = t("2027-03-09T13:07:00+01:00");

async function retenirCamille(db: Db) {
  await retenir(
    db,
    {
      creneau: t("2027-03-11T14:30:00+01:00"),
      coordonnees: {
        prenom: "Camille",
        nom: "Roux",
        email: "camille.roux@example.com",
        telephone: "+33639981234",
      },
      accordMoinsDe24h: false,
      conditionsVersion: "2026-12-04",
      cookieHache: "empreinte",
    },
    A_13H07,
  );
}

describe("la tache de fond", () => {
  afterEach(() => vi.restoreAllMocks());

  it("[reservation/effacer-les-coordonnees-d-une-retenue-jamais-payee] passe la retenue à expirée, puis efface ses coordonnées 24 h plus tard", async () => {
    const db = await baseDeTest();
    await retenirCamille(db);
    const reel = t("2026-12-04T10:00:00Z");
    expect(
      await passer(db, "instance-a", {
        metier: t("2027-03-09T13:30:00+01:00"),
        reel,
      }),
    ).toEqual({
      tenu: true,
      sessions: 0,
      expirees: 1,
      effacees: 0,
    });
    const lendemain = t("2027-03-10T13:22:00+01:00");
    expect(await passer(db, "instance-a", { metier: lendemain, reel })).toEqual(
      { tenu: true, sessions: 0, expirees: 0, effacees: 1 },
    );
    const [ligne] = await db.select().from(reservations);
    expect([ligne.etat, ligne.prenom, ligne.email]).toEqual([
      "expiree",
      null,
      null,
    ]);
  });

  it("une seule instance tient le bail ; une instance figée le perd à échéance et une autre reprend", async () => {
    const db = await baseDeTest();
    const reel = t("2026-12-04T10:00:00Z");
    expect(await prendreBail(db, "instance-a", reel)).toBe(true);
    expect(await prendreBail(db, "instance-b", t("2026-12-04T10:01:00Z"))).toBe(
      false,
    );
    expect(
      await passer(db, "instance-b", {
        metier: A_13H07,
        reel: t("2026-12-04T10:01:00Z"),
      }),
    ).toEqual({ tenu: false });
    expect(await prendreBail(db, "instance-a", t("2026-12-04T10:01:00Z"))).toBe(
      true,
    );
    // L'instance A ne renouvelle plus : son bail échoit trois minutes après le dernier renouvellement.
    expect(await prendreBail(db, "instance-b", t("2026-12-04T10:04:00Z"))).toBe(
      true,
    );
    const [bail] = await db.select().from(baux);
    expect(bail.titulaire).toBe("instance-b");
  });

  it("[exploitation/verifier-que-l-application-joint-sa-base] le contrôle de santé expose le dernier passage, et signale un retard sans échouer", async () => {
    const db = await baseDeTest();
    const reel = t("2026-12-04T10:00:00Z");
    expect(await verifierSante(db, reel, false)).toEqual({
      statut: "ok",
      tache: { dernierPassage: null, issue: null, enRetard: true },
      verification: { dernierPassage: null, issue: null, enRetard: true },
      demonstration: false,
    });
    await passer(db, "instance-a", { metier: A_13H07, reel });
    expect(
      await verifierSante(db, t("2026-12-04T10:01:30Z"), true),
    ).toMatchObject({
      statut: "ok",
      tache: {
        dernierPassage: "2026-12-04T10:00:00.000Z",
        issue: "ok",
        enRetard: false,
      },
      demonstration: true,
    });
    const tard = await verifierSante(db, t("2026-12-04T10:05:00Z"), false);
    expect(tard).toMatchObject({ statut: "ok", tache: { enRetard: true } });
  });

  it("note l'issue « erreur » quand un passage échoue", async () => {
    const db = await baseDeTest();
    const panne = new Proxy(db, {
      get: (cible, cle) =>
        cle === "update"
          ? (table: unknown) => {
              if (table === reservations) throw new Error("panne");
              return cible.update(baux);
            }
          : Reflect.get(cible, cle),
    }) as Db;
    await expect(
      passer(panne, "instance-a", {
        metier: A_13H07,
        reel: t("2026-12-04T10:00:00Z"),
      }),
    ).rejects.toThrow();
    const [bail] = await db.select().from(baux);
    expect([bail.nom, bail.issue]).toEqual([TACHE, "erreur"]);
  });

  it("tourne au démarrage puis chaque minute, sans retenir le processus, et journalise un échec sans détail", async () => {
    vi.useFakeTimers();
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const enPanne = {
      insert: () => {
        throw new Error("base coupée : camille.roux@example.com");
      },
    } as unknown as Db;
    const minuterie = demarrerTacheDeFond(
      () => enPanne,
      () => A_13H07,
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(journal).toHaveBeenCalledTimes(2);
    expect(journal).toHaveBeenCalledWith(
      `Tâche de fond « ${TACHE} » : le passage a échoué.`,
    );
    clearInterval(minuterie);
    vi.useRealTimers();
  });
});

describe("le passage à la demande", () => {
  it("fait passer la tâche tout de suite, comme le passage de la minute", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const insert = vi.fn(() => {
      throw new Error("base coupée");
    });
    const minuterie = demarrerTacheDeFond(
      () => ({ insert }) as unknown as Db,
      () => A_13H07,
    );
    const avant = insert.mock.calls.length;
    expect(await passerMaintenant()).toBe(true);
    expect(insert.mock.calls).toHaveLength(avant + 1);
    clearInterval(minuterie);
  });
});

describe("le contrôle de santé", () => {
  it("signale une base injoignable", async () => {
    const enPanne = {
      execute: () => Promise.reject(new Error("connexion refusée")),
    } as unknown as Db;
    expect(await verifierSante(enPanne, new Date(), false)).toEqual({
      statut: "degrade",
      raison: "base injoignable",
    });
  });
});
