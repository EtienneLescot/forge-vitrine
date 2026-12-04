import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { journalOperations, reservations } from "@/db/schema";
import { baseDeTest } from "@/db/test-db";
import type { Coordonnees } from "./coordonnees";
import {
  avecReprise,
  creneauxPris,
  effacerCoordonneesEchues,
  expirerRetenuesEchues,
  retenir,
  dernierCreneauDuNavigateur,
  retenuesDuNavigateur,
  type DemandeDeRetenue,
} from "./retenue";
import { ecrireHeureDe } from "./temps";

const t = (texte: string) => new Date(texte);
const JEUDI = t("2027-03-11T14:30:00+01:00");
const SAMEDI_MIDI = t("2027-03-13T12:00:00+01:00");
const A_13H07 = t("2027-03-09T13:07:00+01:00");
const CAMILLE: Coordonnees = {
  prenom: "Camille",
  nom: "Roux",
  email: "camille.roux@example.com",
  telephone: "+33639981234",
};

let cookies = 0;
function demande(
  creneau: Date,
  coordonnees: Coordonnees = CAMILLE,
  autres: Partial<DemandeDeRetenue> = {},
): DemandeDeRetenue {
  cookies += 1;
  return {
    creneau,
    coordonnees,
    accordMoinsDe24h: false,
    conditionsVersion: "2026-12-04",
    cookieHache: `empreinte-${cookies}`,
    ...autres,
  };
}

/** Un client différent à chaque numéro : e-mail et téléphone à lui. */
const client = (n: number): Coordonnees => ({
  prenom: "Client",
  nom: `Numéro ${n}`,
  email: `client${n}@example.com`,
  telephone: `+3361200${String(n).padStart(4, "0")}`,
});

const unJourPlusTard = (d: Date) => new Date(d.getTime() + 86_400_000);
const semaine = {
  debut: t("2027-03-09T00:00:00+01:00"),
  fin: t("2027-03-14T00:00:00+01:00"),
};

describe("retenir un créneau", () => {
  let db: Db;
  beforeEach(async () => {
    db = await baseDeTest();
  });

  it("[reservation/retenir-le-creneau-le-temps-de-payer] retient le jeudi 11 mars à 14 h 30 jusqu'à 13 h 22, et ne le propose plus", async () => {
    const issue = await retenir(db, demande(JEUDI), A_13H07);
    expect(issue.statut).toBe("retenue");
    if (issue.statut !== "retenue") return;
    expect(ecrireHeureDe(issue.jusqua)).toBe("13 h 22");
    const pris = await creneauxPris(
      db,
      semaine.debut,
      semaine.fin,
      t("2027-03-09T13:21:59+01:00"),
    );
    expect(pris.has(JEUDI.getTime())).toBe(true);
    const autre = await retenir(
      db,
      demande(JEUDI, client(1)),
      t("2027-03-09T13:10:00+01:00"),
    );
    expect(autre.statut).toBe("creneau-pris");
  });

  it("[reservation/liberer-un-creneau-qui-n-est-pas-paye] à 13 h 22, le créneau est de nouveau proposé et un autre client peut le retenir", async () => {
    await retenir(db, demande(JEUDI), A_13H07);
    const a13h22 = t("2027-03-09T13:22:00+01:00");
    const pris = await creneauxPris(db, semaine.debut, semaine.fin, a13h22);
    expect(pris.has(JEUDI.getTime())).toBe(false);

    const autre = await retenir(db, demande(JEUDI, client(1)), a13h22);
    expect(autre.statut).toBe("retenue");
    const etats = await db
      .select({ etat: reservations.etat })
      .from(reservations)
      .orderBy(reservations.creeLe);
    expect(etats.map((e) => e.etat)).toEqual(["expiree", "retenue"]);
  });

  it("refuse un créneau qui n'est pas proposé : à moins de 2 h, un jour férié, ou une heure qui n'est pas un créneau", async () => {
    const maintenant = t("2027-03-09T13:30:00+01:00");
    for (const creneau of [
      t("2027-03-09T14:30:00+01:00"),
      t("2027-05-06T10:30:00+02:00"),
      t("2027-03-11T14:45:00+01:00"),
      t("2027-04-09T09:30:00+02:00"),
    ]) {
      const issue = await retenir(db, demande(creneau), maintenant);
      expect(issue.statut).toBe("creneau-indisponible");
    }
    expect(await db.select().from(reservations)).toHaveLength(0);
  });

  it("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] ne retient un créneau à moins de 24 h qu'avec l'accord du client, et le garde", async () => {
    const maintenant = t("2027-03-09T13:05:00+01:00");
    const aujourdhui = t("2027-03-09T16:30:00+01:00");
    expect((await retenir(db, demande(aujourdhui), maintenant)).statut).toBe(
      "accord-requis",
    );
    expect(await db.select().from(reservations)).toHaveLength(0);
    const issue = await retenir(
      db,
      demande(aujourdhui, CAMILLE, { accordMoinsDe24h: true }),
      maintenant,
    );
    expect(issue.statut).toBe("retenue");
    const [ligne] = await db.select().from(reservations);
    expect(ligne.accordMoinsDe24h).toBe(true);
  });

  it("[reservation/lire-le-recapitulatif-et-les-conditions-d-annulation] garde la version des conditions acceptées et l'heure de l'acceptation", async () => {
    await retenir(db, demande(JEUDI), A_13H07);
    const [ligne] = await db.select().from(reservations);
    expect(ligne.conditionsVersion).toBe("2026-12-04");
    expect(ligne.conditionsAccepteesLe).toEqual(A_13H07);
    expect(ligne.accordMoinsDe24h).toBe(false);
  });

  it("propose les créneaux libres les plus proches quand le créneau est pris", async () => {
    await retenir(db, demande(SAMEDI_MIDI, client(1)), A_13H07);
    const issue = await retenir(db, demande(SAMEDI_MIDI, client(2)), A_13H07);
    expect(issue.statut).toBe("creneau-pris");
    if (issue.statut !== "creneau-pris") return;
    expect(issue.proches.map(ecrireHeureDe)).toEqual(["11 h", "13 h", "10 h"]);
  });
});

describe("limiter les retenues d'une même personne", () => {
  let db: Db;
  beforeEach(async () => {
    db = await baseDeTest();
  });
  const creneaux = [
    t("2027-03-12T09:30:00+01:00"),
    t("2027-03-12T10:30:00+01:00"),
    t("2027-03-12T11:30:00+01:00"),
    t("2027-03-12T12:30:00+01:00"),
  ];

  it("[reservation/limiter-les-retenues-d-une-meme-personne] refuse une troisième retenue avec le même téléphone, même avec un autre e-mail", async () => {
    await retenir(db, demande(creneaux[0]), A_13H07);
    await retenir(
      db,
      demande(creneaux[1], { ...CAMILLE, email: "autre@example.com" }),
      A_13H07,
    );
    const troisieme = await retenir(
      db,
      demande(creneaux[2], { ...CAMILLE, email: "encore@example.com" }),
      A_13H07,
    );
    expect(troisieme.statut).toBe("limite-atteinte");
  });

  it("refuse une troisième retenue avec le même e-mail, même avec un autre téléphone", async () => {
    await retenir(db, demande(creneaux[0]), A_13H07);
    await retenir(
      db,
      demande(creneaux[1], { ...CAMILLE, telephone: "+33600000001" }),
      A_13H07,
    );
    const troisieme = await retenir(
      db,
      demande(creneaux[2], { ...CAMILLE, telephone: "+33600000002" }),
      A_13H07,
    );
    expect(troisieme.statut).toBe("limite-atteinte");
  });

  it("compte les réservations confirmées à venir : trois au plus, retenues comprises", async () => {
    for (const [i, creneau] of creneaux.slice(0, 2).entries()) {
      await db.insert(reservations).values({
        creneau,
        etat: "confirmee",
        etatDepuis: A_13H07,
        retenueJusqua: t("2027-03-09T13:22:00+01:00"),
        ...CAMILLE,
        conditionsVersion: "2026-12-04",
        conditionsAccepteesLe: A_13H07,
        creeLe: A_13H07,
        sessionPaiement: `cs_test_${i}`,
        paiement: `pi_test_${i}`,
        acompteCentimes: 2000,
        acompteDevise: "eur",
        acomptePayeLe: A_13H07,
      });
    }
    expect((await retenir(db, demande(creneaux[2]), A_13H07)).statut).toBe(
      "retenue",
    );
    expect((await retenir(db, demande(creneaux[3]), A_13H07)).statut).toBe(
      "limite-atteinte",
    );
  });

  it("ne compte plus une retenue échue", async () => {
    await retenir(db, demande(creneaux[0]), A_13H07);
    await retenir(db, demande(creneaux[1]), A_13H07);
    const plusTard = t("2027-03-09T13:30:00+01:00");
    expect((await retenir(db, demande(creneaux[2]), plusTard)).statut).toBe(
      "retenue",
    );
  });
});

// Des demandes lancées toutes ensemble. PGlite les fait passer une transaction à la fois, dans un ordre
// quelconque ; la base et ses contraintes décident de l'issue. Le même essai est joué en E2E contre
// PostgreSQL, avec de vraies transactions simultanées.
describe("des demandes simultanées", () => {
  const reseau = { db: undefined as unknown as Db };
  beforeEach(async () => {
    reseau.db = await baseDeTest();
  });

  it("[reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] vingt retenues simultanées du même créneau : une seule réussit", async () => {
    const issues = await Promise.all(
      Array.from({ length: 20 }, (_, n) =>
        retenir(reseau.db, demande(SAMEDI_MIDI, client(n)), A_13H07),
      ),
    );
    const retenues = issues.filter((i) => i.statut === "retenue");
    const prises = issues.filter((i) => i.statut === "creneau-pris");
    expect(retenues).toHaveLength(1);
    expect(prises).toHaveLength(19);
    for (const p of prises) {
      if (p.statut === "creneau-pris")
        expect(p.proches.map(ecrireHeureDe)).toContain("13 h");
    }
    const actives = (await reseau.db.execute(
      sql`select count(*)::int as n from reservations where creneau = ${SAMEDI_MIDI.toISOString()} and etat in ('retenue', 'confirmee')`,
    )) as unknown as { rows: unknown[] };
    expect(actives.rows[0]).toEqual({ n: 1 });
  });

  it("[reservation/limiter-les-retenues-d-une-meme-personne] six demandes simultanées avec le même téléphone : deux retenues, pas plus", async () => {
    const creneaux = ["09:30", "10:30", "11:30", "12:30", "13:30", "14:30"].map(
      (h) => t(`2027-03-12T${h}:00+01:00`),
    );
    const issues = await Promise.all(
      creneaux.map((c, n) =>
        retenir(
          reseau.db,
          demande(c, { ...CAMILLE, email: `camille${n}@example.com` }),
          A_13H07,
        ),
      ),
    );
    expect(issues.filter((i) => i.statut === "retenue")).toHaveLength(2);
    expect(issues.filter((i) => i.statut === "limite-atteinte")).toHaveLength(
      4,
    );
  });

  it("[reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] la base refuse d'elle-même une seconde réservation active du même créneau", async () => {
    const ligne = (n: number) => {
      const email = "direct" + n + "@example.com";
      const telephone = "+3361300000" + n;
      return sql`insert into reservations
      (creneau, etat, etat_depuis, retenue_jusqua, prenom, nom, email, telephone, conditions_version, conditions_acceptees_le, cree_le)
      values (${SAMEDI_MIDI.toISOString()}, 'retenue', now(), now() + interval '15 minutes', 'Client', 'Direct', ${email}, ${telephone}, '2026-12-04', now(), now())`;
    };
    await reseau.db.execute(ligne(1));
    await expect(reseau.db.execute(ligne(2))).rejects.toMatchObject({
      cause: expect.objectContaining({ code: "23505" }),
    });
  });
});

describe("le journal et les états", () => {
  let db: Db;
  beforeEach(async () => {
    db = await baseDeTest();
  });

  it("[reservation/tracer-une-retenue-et-son-expiration] une retenue puis son expiration à 13 h 22 : deux lignes, sans coordonnée", async () => {
    const issue = await retenir(db, demande(JEUDI), A_13H07);
    expect(
      await expirerRetenuesEchues(db, t("2027-03-09T13:30:00+01:00")),
    ).toBe(1);
    const lignes = await db
      .select()
      .from(journalOperations)
      .orderBy(journalOperations.id);
    expect(lignes.map((l) => [l.type, l.instant.toISOString()])).toEqual([
      ["retenue", "2027-03-09T12:07:00.000Z"],
      ["expiration", "2027-03-09T12:22:00.000Z"],
    ]);
    expect(
      lignes.every(
        (l) => issue.statut === "retenue" && l.reservation === issue.reference,
      ),
    ).toBe(true);
    const texte = JSON.stringify(lignes);
    for (const donnee of ["Camille", "Roux", "camille.roux", "639981234"])
      expect(texte).not.toContain(donnee);
    expect(Object.keys(lignes[0]).sort()).toEqual(
      [
        "devise",
        "id",
        "instant",
        "montant",
        "motif",
        "referencesPrestataire",
        "reservation",
        "type",
      ].sort(),
    );
  });

  it("[reservation/tracer-une-retenue-et-son-expiration] aucune ligne du journal ne se modifie ni ne s'efface", async () => {
    await retenir(db, demande(JEUDI), A_13H07);
    for (const requete of [
      sql`update journal_operations set motif = 'falsifié'`,
      sql`delete from journal_operations`,
      sql`truncate journal_operations`,
    ]) {
      await expect(db.execute(requete)).rejects.toThrow();
    }
    expect(await db.select().from(journalOperations)).toHaveLength(1);
  });

  it("refuse qu'une réservation revienne en arrière ou change de créneau", async () => {
    await retenir(db, demande(JEUDI), A_13H07);
    await expirerRetenuesEchues(db, t("2027-03-09T13:30:00+01:00"));
    await expect(
      db.execute(sql`update reservations set etat = 'retenue'`),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`update reservations set creneau = creneau + interval '1 hour'`,
      ),
    ).rejects.toThrow();
    expect(
      await expirerRetenuesEchues(db, t("2027-03-09T13:40:00+01:00")),
    ).toBe(0);
  });

  it("[reservation/effacer-les-coordonnees-d-une-retenue-jamais-payee] efface les coordonnées 24 h après l'expiration, pas avant", async () => {
    await retenir(db, demande(JEUDI), A_13H07);
    const expiration = t("2027-03-09T13:22:00+01:00");
    await expirerRetenuesEchues(db, expiration);
    expect(
      await effacerCoordonneesEchues(
        db,
        new Date(unJourPlusTard(expiration).getTime() - 1),
      ),
    ).toBe(0);
    expect(await effacerCoordonneesEchues(db, unJourPlusTard(expiration))).toBe(
      1,
    );
    const [ligne] = await db.select().from(reservations);
    expect([
      ligne.prenom,
      ligne.nom,
      ligne.email,
      ligne.telephone,
      ligne.cookieHache,
    ]).toEqual([null, null, null, null, null]);
    expect(ligne.coordonneesEffaceesLe).toEqual(unJourPlusTard(expiration));
    expect(await effacerCoordonneesEchues(db, unJourPlusTard(expiration))).toBe(
      0,
    );
  });

  it("n'efface pas les coordonnées d'une retenue en cours", async () => {
    await retenir(db, demande(JEUDI), A_13H07);
    expect(
      await effacerCoordonneesEchues(
        db,
        unJourPlusTard(unJourPlusTard(A_13H07)),
      ),
    ).toBe(0);
  });
});

describe("les retenues vues par le navigateur qui les a faites", () => {
  let db: Db;
  beforeEach(async () => {
    db = await baseDeTest();
  });

  it("[reservation/ouvrir-la-page-de-la-retenue-depuis-un-autre-navigateur] ne montre la retenue qu'au cookie qui l'a faite", async () => {
    await retenir(
      db,
      demande(JEUDI, CAMILLE, { cookieHache: "empreinte-de-camille" }),
      A_13H07,
    );
    const vues = await retenuesDuNavigateur(
      db,
      "empreinte-de-camille",
      t("2027-03-09T13:10:00+01:00"),
    );
    expect(vues).toEqual([
      {
        prenom: "Camille",
        creneau: JEUDI,
        jusqua: t("2027-03-09T13:22:00+01:00"),
        enCours: true,
        confirmee: false,
      },
    ]);
    expect(
      await retenuesDuNavigateur(db, "une-autre-empreinte", A_13H07),
    ).toEqual([]);
    const plusTard = await retenuesDuNavigateur(
      db,
      "empreinte-de-camille",
      t("2027-03-09T13:22:00+01:00"),
    );
    expect(plusTard[0].enCours).toBe(false);
  });

  it("garde ensemble les retenues d'un même navigateur, la plus récente d'abord, et le dernier créneau", async () => {
    await retenir(
      db,
      demande(SAMEDI_MIDI, CAMILLE, { cookieHache: "empreinte-de-camille" }),
      A_13H07,
    );
    await retenir(
      db,
      demande(JEUDI, CAMILLE, { cookieHache: "empreinte-de-camille" }),
      t("2027-03-09T13:09:00+01:00"),
    );
    const vues = await retenuesDuNavigateur(
      db,
      "empreinte-de-camille",
      t("2027-03-09T13:10:00+01:00"),
    );
    expect(vues.map((v) => v.creneau)).toEqual([JEUDI, SAMEDI_MIDI]);
    expect(
      await dernierCreneauDuNavigateur(db, "empreinte-de-camille"),
    ).toEqual(SAMEDI_MIDI);
    expect(await dernierCreneauDuNavigateur(db, "inconnue")).toBeNull();
  });

  it("ne montre plus rien une fois les coordonnées effacées", async () => {
    await retenir(
      db,
      demande(JEUDI, CAMILLE, { cookieHache: "empreinte-de-camille" }),
      A_13H07,
    );
    const lendemain = unJourPlusTard(t("2027-03-09T13:22:00+01:00"));
    await expirerRetenuesEchues(db, lendemain);
    await effacerCoordonneesEchues(db, lendemain);
    expect(
      await retenuesDuNavigateur(db, "empreinte-de-camille", lendemain),
    ).toEqual([]);
  });
});

describe("rejouer une transaction en conflit", () => {
  const conflit = (code: string) =>
    Object.assign(new Error("conflit"), { code });

  it("rejoue un interblocage, puis rend le résultat", async () => {
    let essais = 0;
    const r = await avecReprise(async () => {
      essais += 1;
      if (essais < 3) throw new Error("enveloppe", { cause: conflit("40P01") });
      return "ok";
    });
    expect([r, essais]).toEqual(["ok", 3]);
  });

  it("abandonne après trois essais, et ne rejoue jamais une autre erreur", async () => {
    let essais = 0;
    await expect(
      avecReprise(async () => {
        essais += 1;
        throw conflit("40001");
      }),
    ).rejects.toThrow("conflit");
    expect(essais).toBe(3);
    essais = 0;
    await expect(
      avecReprise(async () => {
        essais += 1;
        throw conflit("23505");
      }),
    ).rejects.toThrow("conflit");
    expect(essais).toBe(1);
  });
});
