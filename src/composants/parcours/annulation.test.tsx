import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { horairesEnUneLigne, HORAIRES } from "@/contenu/atelier";
import type { ReservationAAnnuler } from "@/paiement/annulation";
import type { AnnulationAffichee, ReservationAffichee } from "@/paiement/vues";
import { decrireCreneau } from "@/reservation/description";
import { AffichageDAnnulation, type Affichage } from "./annulation";
import { CarteDuLien } from "./confirmation";
import { demanderAnnulation, jetonDuFragment } from "./demande-d-annulation";
import { ReservationNonConfirmeeAffichee } from "./non-confirmee";
import { PageDAnnulation } from "./page-d-annulation";

const JEUDI = new Date("2027-03-11T14:30:00+01:00");
const le10 = (heure: string) => new Date(`2027-03-10T${heure}:00+01:00`);
const texte = (html: string) =>
  html
    .split("<")
    .map((morceau) => morceau.slice(morceau.indexOf(">") + 1))
    .join(" ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .replaceAll(/\s+/g, " ");

const aAnnuler = (
  maintenant: Date,
  autres: Partial<ReservationAAnnuler> = {},
): ReservationAAnnuler => ({
  prenom: "Camille",
  creneau: decrireCreneau(JEUDI, maintenant),
  referenceCourte: "R-7Q4K-2M",
  ilEst: "mercredi 10 mars 2027, 10 h 15",
  jusqua: "aujourd'hui, 14 h 30",
  ...autres,
});

const rendre = (vue: Affichage, envoi = false) =>
  renderToStaticMarkup(
    <AffichageDAnnulation vue={vue} annuler={() => {}} envoi={envoi} />,
  );

const annulee = (
  remboursement: AnnulationAffichee["remboursement"],
): AnnulationAffichee => ({
  creneau: decrireCreneau(JEUDI, le10("10:15")),
  annuleeLe: "le mercredi 10 mars 2027 à 10 h 16",
  remboursement,
});

describe("la page d'annulation", () => {
  it("[annulation/annuler-la-veille-au-matin-et-etre-rembourse] la réservation à annuler : l'heure du serveur, le rendez-vous, le remboursement intégral sous 5 à 10 jours ouvrés, et le seul bouton qui annule", () => {
    const html = rendre({
      statut: "annulable",
      reservation: aAnnuler(le10("10:15")),
    });
    const page = texte(html);
    expect(page).toContain("Annuler ma réservation");
    expect(page).toContain("Il est mercredi 10 mars 2027, 10 h 15.");
    expect(page).toContain("Jeudi 11 mars, 14 h 30");
    expect(page).toContain("Révision complète, un vélo");
    expect(page).toContain("Camille");
    expect(page).toContain("Référence R-7Q4K-2M");
    expect(page).toContain("Annulation gratuite jusqu'à aujourd'hui, 14 h 30");
    expect(page).toContain(
      "Votre acompte de 20 € vous sera remboursé en totalité, sur la carte utilisée pour payer ; le crédit apparaît sous 5 à 10 jours ouvrés, selon votre banque.",
    );
    expect(page).toContain(
      "Ouvrir ce lien n'annule rien : l'annulation ne part qu'avec le bouton ci-dessus.",
    );
    expect(html).toMatch(
      /<button type="button" class="bouton bouton-principal">Annuler et être remboursé de 20/,
    );
    expect(html).toContain('href="/"');
  });

  it("[annulation/un-double-clic-ne-rembourse-qu-une-fois] pendant l'envoi, le bouton est désactivé ; par « Ma réservation », la page le dit et « Garder » y ramène", () => {
    const html = rendre(
      {
        statut: "annulable",
        reservation: aAnnuler(le10("10:15"), { reference: "ref-opaque" }),
      },
      true,
    );
    expect(html).toMatch(/<button[^>]*disabled=""/);
    expect(texte(html)).toContain("Annulation en cours d'envoi…");
    const parLaPage = texte(
      rendre({
        statut: "annulable",
        reservation: aAnnuler(le10("10:15"), { reference: "ref-opaque" }),
      }),
    );
    expect(parLaPage).toContain("Ouvrir cette page n'annule rien");
    expect(
      rendre({
        statut: "annulable",
        reservation: aAnnuler(le10("10:15"), { reference: "ref-opaque" }),
      }),
    ).toContain('href="/reserver/ma-reservation"');
  });

  it("[annulation/refuser-l-annulation-a-moins-de-24-h] à 16 h 40 la veille : « L'annulation en ligne n'est plus possible », pourquoi, le bouton qui appelle l'atelier, et aucun mot sur un acompte perdu", () => {
    const html = rendre({
      statut: "trop-tard",
      reservation: aAnnuler(le10("16:40"), {
        ilEst: "mercredi 10 mars 2027, 16 h 40",
      }),
    });
    const page = texte(html);
    expect(page).toContain("L'annulation en ligne n'est plus possible");
    expect(page).toContain(
      "Votre rendez-vous a lieu demain, jeudi 11 mars à 14 h 30 : il reste moins de 24 h.",
    );
    expect(page).toContain("Il est mercredi 10 mars 2027, 16 h 40.");
    expect(page).toContain("Pourquoi ?");
    expect(page).toContain(
      "est ouverte jusqu'à 24 h avant le rendez-vous, soit jusqu'à aujourd'hui, 14 h 30",
    );
    expect(page).toContain("Appeler l'atelier au 03 53 01 42 17");
    expect(html).toContain('href="tel:+33353014217"');
    expect(page).toContain(
      "Mardi au vendredi 9 h 30 – 18 h 30, samedi 9 h – 17 h.",
    );
    expect(page).not.toMatch(/perd|perte|conserv|gard|retenu|non rembours/i);
    expect(html).not.toContain("<button");
  });

  it("[annulation/un-lien-invente] un lien inventé, usé ou échu : une page générique, sans rien d'une réservation", () => {
    const page = texte(rendre({ statut: "inconnue" }));
    expect(page).toContain("Ce lien d'annulation n'est pas valable");
    expect(page).toContain("Ma réservation");
    expect(page).not.toMatch(/Camille|mars|R-|14 h 30|20 €/);
  });

  it("l'attente de la réponse et la panne du serveur", () => {
    expect(texte(rendre({ statut: "chargement" }))).toContain(
      "Lecture de votre réservation…",
    );
    expect(texte(rendre({ statut: "indisponible" }))).toContain(
      "L'annulation en ligne est momentanément indisponible",
    );
    // Rendue par le serveur, la page n'affiche que l'attente : rien n'est demandé sans script.
    expect(texte(renderToStaticMarkup(<PageDAnnulation />))).toContain(
      "Lecture de votre réservation…",
    );
  });
});

describe("la réservation annulée", () => {
  it("[annulation/annuler-depuis-ma-reservation] « Ma réservation » affiche l'annulation, son heure et le remboursement demandé", () => {
    const page = texte(
      renderToStaticMarkup(
        <ReservationNonConfirmeeAffichee
          reservation={{ type: "annulee", annulation: annulee("demande") }}
        />,
      ),
    );
    expect(page).toContain("Réservation annulée");
    expect(page).toContain(
      "Votre créneau du jeudi 11 mars à 14 h 30 est libéré, et votre acompte vous est remboursé.",
    );
    expect(page).toContain(
      "Annulation enregistrée le mercredi 10 mars 2027 à 10 h 16",
    );
    expect(page).toContain("Réserver un autre créneau");
  });

  it("[annulation/un-remboursement-en-attente-chez-le-prestataire] demandé et en cours, puis effectué ; le crédit sous 5 à 10 jours ouvrés", () => {
    const enCours = texte(
      rendre({ statut: "annulee", annulation: annulee("demande") }),
    );
    expect(enCours).toContain(
      "Remboursement de 20 € demandé à notre prestataire : en cours",
    );
    expect(enCours).toContain(
      "Crédit sur votre relevé sous 5 à 10 jours ouvrés, selon votre banque",
    );
    expect(
      texte(rendre({ statut: "annulee", annulation: annulee("effectue") })),
    ).toContain("Remboursement de 20 € effectué par notre prestataire");
  });

  it("[annulation/un-remboursement-qui-echoue] en échec : l'atelier rembourse par un autre moyen, et son téléphone", () => {
    const page = texte(
      rendre({ statut: "annulee", annulation: annulee("echec") }),
    );
    expect(page).toContain(
      "Le remboursement automatique n'a pas abouti : l'atelier vous rembourse par un autre moyen",
    );
    expect(page).toContain(
      "Votre créneau du jeudi 11 mars à 14 h 30 est libéré.",
    );
    expect(page).toContain("03 53 01 42 17");
    expect(page).not.toContain("Crédit sur votre relevé");
  });
});

describe("« Ma réservation » mène à l'annulation", () => {
  const reservation = (maintenant: Date): ReservationAffichee => ({
    prenom: "Camille",
    creneau: decrireCreneau(JEUDI, maintenant),
    referenceCourte: "R-7Q4K-2M",
    payeLe: "le 9 mars 2027 à 13 h 07",
  });

  it("[annulation/annuler-depuis-ma-reservation] à plus de 24 h, un bouton « Annuler ma réservation » ; à moins de 24 h, l'atelier à appeler", () => {
    const loin = renderToStaticMarkup(
      <CarteDuLien
        reservation={reservation(le10("10:15"))}
        lien={null}
        surMaReservation
      />,
    );
    expect(loin).toContain('href="/annuler"');
    expect(texte(loin)).toContain("Annuler ma réservation");
    const proche = renderToStaticMarkup(
      <CarteDuLien
        reservation={reservation(le10("16:40"))}
        lien={null}
        surMaReservation
      />,
    );
    expect(proche).not.toContain('href="/annuler"');
    expect(texte(proche)).toContain("En cas d'empêchement");
    // La page de confirmation, elle, ne montre que le lien.
    const confirmation = renderToStaticMarkup(
      <CarteDuLien reservation={reservation(le10("10:15"))} lien={null} />,
    );
    expect(confirmation).not.toContain('href="/annuler"');
  });
});

describe("la demande envoyée par le navigateur", () => {
  it("[annulation/ouvrir-le-lien-n-annule-rien] le jeton est lu dans le fragment, puis envoyé dans le corps d'un POST, jamais dans l'adresse", async () => {
    expect(jetonDuFragment("#abc_DEF-123")).toBe("abc_DEF-123");
    expect(jetonDuFragment("")).toBeNull();
    expect(jetonDuFragment("#")).toBeNull();
    const envoyer = vi.fn(async () =>
      Response.json({ statut: "inconnue" }, { status: 404 }),
    );
    expect(
      await demanderAnnulation(
        "voir",
        { jeton: "abc" },
        envoyer as typeof fetch,
      ),
    ).toEqual({ statut: "inconnue" });
    expect(envoyer).toHaveBeenCalledWith("/api/annulation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ geste: "voir", jeton: "abc" }),
      cache: "no-store",
      credentials: "same-origin",
    });
  });

  it("un refus, une limite ou une panne deviennent « indisponible »", async () => {
    const refus = (async () =>
      Response.json(
        { statut: "trop-de-demandes" },
        { status: 429 },
      )) as typeof fetch;
    expect(await demanderAnnulation("annuler", {}, refus)).toEqual({
      statut: "indisponible",
    });
    const panne = (async () => {
      throw new TypeError("réseau");
    }) as typeof fetch;
    expect(await demanderAnnulation("voir", {}, panne)).toEqual({
      statut: "indisponible",
    });
    // La réponse d'une annulation perdue en route : elle a pu partir, la page le dit.
    expect(
      await demanderAnnulation("annuler", { jeton: "abc" }, panne),
    ).toEqual({ statut: "incertaine" });
    expect(texte(rendre({ statut: "incertaine" }))).toContain(
      "Nous ne savons pas si votre annulation est partie",
    );
  });

  it("les horaires d'ouverture en une ligne", () => {
    expect(horairesEnUneLigne(HORAIRES).replaceAll(/\s/g, " ")).toBe(
      "Mardi au vendredi 9 h 30 – 18 h 30, samedi 9 h – 17 h",
    );
  });
});
