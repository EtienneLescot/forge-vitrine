import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ReservationNonConfirmee } from "@/paiement/vues";
import { decrireCreneau } from "@/reservation/description";
import { ReservationNonConfirmeeAffichee } from "./non-confirmee";

const A_13H24 = new Date("2027-03-09T13:24:00+01:00");
const SAMEDI = decrireCreneau(new Date("2027-03-13T12:00:00+01:00"), A_13H24);
const lire = (r: ReservationNonConfirmee) =>
  renderToStaticMarkup(<ReservationNonConfirmeeAffichee reservation={r} />)
    .split("<")
    .map((morceau) => morceau.slice(morceau.indexOf(">") + 1))
    .join(" ")
    .replaceAll("&#x27;", "'")
    .split(/\s/)
    .filter(Boolean)
    .join(" ");

const tardif = (
  remboursement: "demande" | "effectue" | "echec",
): ReservationNonConfirmee => ({
  type: "paiement-tardif",
  remboursement,
  prenom: "Camille",
  creneau: SAMEDI,
  finDeRetenue: "13 h 22",
  payeLe: "le 9 mars 2027 à 13 h 24",
});

describe("« Ma réservation » d'une réservation payée qui n'est pas confirmée", () => {
  it("[paiement/un-paiement-arrive-apres-la-reprise-du-creneau] explique le créneau repris et l'acompte rendu, demandé puis effectué, ou l'échec", () => {
    const demande = lire(tardif("demande"));
    expect(demande).toContain(
      "Le créneau a été repris, votre acompte vous est rendu",
    );
    expect(demande).toContain(
      "Paiement de 20 € reçu le 9 mars 2027 à 13 h 24, après la fin de votre retenue à 13 h 22",
    );
    expect(demande).toContain(
      "Créneau du samedi 13 mars 2027 à 12 h réservé entre-temps par un autre client",
    );
    expect(demande).toContain(
      "Remboursement de 20 € demandé à notre prestataire",
    );
    expect(demande).toContain(
      "Crédit sur votre relevé sous 5 à 10 jours ouvrés",
    );
    expect(lire(tardif("effectue"))).toContain(
      "Remboursement de 20 € effectué par notre prestataire",
    );
    const echec = lire(tardif("echec"));
    expect(echec).toContain(
      "Le remboursement automatique n'a pas abouti : l'atelier vous rembourse par un autre moyen",
    );
    expect(echec).not.toContain("Crédit sur votre relevé");
  });

  it("[paiement/un-remboursement-que-le-site-n-a-pas-demande] une réservation remboursée hors du site ou contestée est « en cours de vérification »", () => {
    expect(
      lire({ type: "en-verification", prenom: "Camille", creneau: SAMEDI }),
    ).toContain("Votre réservation est en cours de vérification");
  });
});
