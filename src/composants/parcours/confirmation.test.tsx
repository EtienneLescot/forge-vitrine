import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ReservationAffichee } from "@/paiement/vues";
import { decrireCreneau } from "@/reservation/description";
import { BoutonImprimer, LienDAnnulation } from "./actions-confirmation";
import { CarteDuLien, ReservationConfirmee } from "./confirmation";
import { Coquille } from "./coquille";

const A_13H07 = new Date("2027-03-09T13:07:00+01:00");
const JEUDI = new Date("2027-03-11T14:30:00+01:00");
const texte = (html: string) =>
  html
    .split("<")
    .map((morceau) => morceau.slice(morceau.indexOf(">") + 1))
    .join(" ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ");

const reservation = (creneau = JEUDI): ReservationAffichee => ({
  prenom: "Camille",
  creneau: decrireCreneau(creneau, A_13H07),
  referenceCourte: "R-7Q4K-2M",
  payeLe: "le 9 mars 2027 à 13 h 07",
});
const LIEN = "https://atelier.example/annuler#" + "k".repeat(43);

describe("la page de confirmation", () => {
  it("[paiement/payer-et-voir-sa-reservation-confirmee] affiche le rendez-vous, l'adresse, l'acompte payé, les 39 € à régler, la référence et le contact", () => {
    const page = texte(
      renderToStaticMarkup(
        <ReservationConfirmee reservation={reservation()} />,
      ),
    );
    expect(page).toContain("Votre révision est réservée");
    expect(page).toContain(
      "Merci Camille ! Nous vous attendons jeudi 11 mars 2027 à 14 h 30.",
    );
    expect(page).toContain("Jeudi 11 mars, 14 h 30");
    expect(page).toContain("8 rue des Rayons, 54000 Nancy");
    expect(page).toMatch(/20\s€, le 9 mars 2027 à 13 h 07/);
    expect(page).toMatch(/39\s€, pièces éventuelles en sus sur devis/);
    expect(page).toContain("R-7Q4K-2M");
  });

  it("[paiement/payer-et-voir-sa-reservation-confirmee] montre le lien d'annulation une fois, avec sa date limite, l'impression et « Ma réservation »", () => {
    const html = renderToStaticMarkup(
      <CarteDuLien reservation={reservation()} lien={LIEN} />,
    );
    const page = texte(html);
    expect(page).toContain("Gardez votre lien d'annulation");
    expect(page).toContain("jusqu'au mercredi 10 mars 2027 à 14 h 30");
    expect(html).toContain(`value="${LIEN}"`);
    expect(page).toContain("Imprimer ou enregistrer le récapitulatif");
    expect(html).toContain('href="/reserver/ma-reservation"');
  });

  it("[paiement/retrouver-sa-reservation-apres-avoir-ferme-l-onglet] dans « Ma réservation », ne réaffiche jamais le lien", () => {
    const html = renderToStaticMarkup(
      <CarteDuLien reservation={reservation()} lien={null} surMaReservation />,
    );
    const page = texte(html);
    expect(page).toContain("Annuler votre réservation");
    expect(page).toContain("montré une seule fois");
    expect(html).not.toContain("/annuler#");
    expect(html).not.toContain('href="/reserver/ma-reservation"');
  });

  it("à moins de 24 h du rendez-vous, invite à appeler l'atelier, sans lien", () => {
    const demain = new Date("2027-03-10T09:30:00+01:00");
    const page = texte(
      renderToStaticMarkup(
        <CarteDuLien reservation={reservation(demain)} lien={null} />,
      ),
    );
    expect(page).toContain("En cas d'empêchement");
    expect(page).toContain("appelez l'atelier au 03 53 01 42 17");
  });

  it("les boutons du lien et de l'impression sont des boutons au clavier, et la coquille sans titre ouvre sur les étapes", () => {
    const actions = renderToStaticMarkup(
      <>
        <LienDAnnulation lien={LIEN} />
        <BoutonImprimer />
      </>,
    );
    expect(actions).toContain('aria-label="Votre lien d&#x27;annulation"');
    expect(actions.match(/<button type="button"/g)).toHaveLength(2);
    const coquille = renderToStaticMarkup(
      <Coquille etape={4}>
        <p>contenu</p>
      </Coquille>,
    );
    expect(coquille).not.toContain('class="bandeau"');
    expect(coquille).toContain("etapes-seules");
    expect(coquille).toContain('href="/reserver/ma-reservation"');
  });
});
