import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EnTete } from "@/composants/en-tete";
import { Icone } from "@/composants/icones";
import { semaine } from "@/reservation/calendrier";
import { decrireCreneau } from "@/reservation/description";
import { Calendrier } from "./calendrier";
import { Coquille, Etapes } from "./coquille";
import {
  AlerteDeRefus,
  ConditionsDAnnulation,
  FormulaireRetenue,
  lienPourChanger,
} from "./formulaire-retenue";
import { Recapitulatif } from "./recapitulatif";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

const TEL = "03 53 01 42 17";
const A_13H = new Date("2027-03-09T13:00:00+01:00");
const JEUDI = new Date("2027-03-11T14:30:00+01:00");
const lundi = { annee: 2027, mois: 3, jour: 8 };
const texte = (html: string) =>
  html
    .split("<")
    .map((morceau) => morceau.slice(morceau.indexOf(">") + 1))
    .join(" ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ");

describe("le calendrier", () => {
  const rendre = (
    pris = new Set<number>(),
    choisi: number | null = null,
    maintenant = A_13H,
  ) =>
    renderToStaticMarkup(
      <Calendrier
        titre="Semaine du 9 au 13 mars 2027"
        jours={semaine(lundi, maintenant, pris)}
        choisi={choisi}
        navigation={{
          precedente: null,
          suivante: "/reserver?semaine=2027-03-15",
        }}
        lienDuCreneau={(d) => `/choisir/${d.toISOString()}`}
      />,
    );

  it("[reservation/voir-les-creneaux-libres-de-la-semaine] affiche les cinq jours du mardi au samedi, et un lien par créneau libre", () => {
    const html = rendre();
    for (const jour of [
      "Mardi 9 mars",
      "Mercredi 10 mars",
      "Jeudi 11 mars",
      "Vendredi 12 mars",
      "Samedi 13 mars",
    ]) {
      expect(html).toContain(`aria-label="${jour}"`);
    }
    expect(html).not.toMatch(/Dimanche|Lundi/);
    expect(texte(html)).toContain("Jeudi 11 mars à 14 h 30");
    expect(html).toContain(`href="/choisir/2027-03-11T13:30:00.000Z"`);
  });

  it("[reservation/ne-pas-reserver-a-moins-de-2-h] montre « — » pour un créneau trop proche, et barre un créneau pris", () => {
    const html = rendre(
      new Set([JEUDI.getTime()]),
      null,
      new Date("2027-03-09T13:30:00+01:00"),
    );
    expect(texte(html)).toContain("14 h 30, plus réservable");
    expect(texte(html)).toContain("14 h 30 , déjà réservé");
    expect(html).not.toContain(`href="/choisir/2027-03-11T13:30:00.000Z"`);
  });

  it("marque le créneau choisi, et désactive la semaine précédente", () => {
    const html = rendre(new Set(), JEUDI.getTime());
    expect(html).toContain('class="creneau creneau-choisi"');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain(
      'aria-disabled="true" aria-label="Semaine précédente"',
    );
    expect(html).toContain('href="/reserver?semaine=2027-03-15"');
  });

  it("[reservation/ferme-les-jours-feries] dit pourquoi un jour ne propose rien : férié, ou pas encore ouvert", () => {
    const mai = renderToStaticMarkup(
      <Calendrier
        titre="Semaine du 4 au 8 mai 2027"
        jours={semaine(
          { annee: 2027, mois: 5, jour: 3 },
          new Date("2027-04-27T10:00:00+02:00"),
          new Set(),
        )}
        choisi={null}
        navigation={{ precedente: "/a", suivante: null }}
        lienDuCreneau={() => "/x"}
      />,
    );
    expect(texte(mai)).toContain("Fermé Ascension, jour férié");
    expect(texte(mai)).toContain("Fermé Victoire 1945, jour férié");
    const avril = renderToStaticMarkup(
      <Calendrier
        titre="Semaine du 6 au 10 avril 2027"
        jours={semaine({ annee: 2027, mois: 4, jour: 5 }, A_13H, new Set())}
        choisi={null}
        navigation={{ precedente: "/a", suivante: null }}
        lienDuCreneau={() => "/x"}
      />,
    );
    expect(texte(avril)).toContain("Pas encore ouvert");
  });
});

describe("le récapitulatif et les conditions", () => {
  const jeudi = decrireCreneau(JEUDI, A_13H);
  const aujourdhui = decrireCreneau(
    new Date("2027-03-09T16:30:00+01:00"),
    new Date("2027-03-09T13:05:00+01:00"),
  );

  it("[reservation/lire-le-recapitulatif-et-les-conditions-d-annulation] affiche 59 €, 39 € et 20 €, et la limite d'annulation exacte", () => {
    const recap = texte(
      renderToStaticMarkup(<Recapitulatif creneau={jeudi} />),
    );
    expect(recap).toContain("Jeudi 11 mars 2027");
    expect(recap).toContain("14 h 30 – 15 h 30 · un vélo");
    expect(recap).toMatch(
      /Révision complète 59\s€ Reste à régler à l'atelier 39\s€ Acompte à payer en ligne 20\s€/,
    );
    expect(recap).toContain("Annulation gratuite jusqu'à 24 h avant");
    const conditions = texte(
      renderToStaticMarkup(
        <ConditionsDAnnulation creneau={jeudi} telephone={TEL} />,
      ),
    );
    expect(conditions).toContain("Jusqu'au mercredi 10 mars 2027 à 14 h 30");
    expect(conditions).toContain("appelez l'atelier au 03 53 01 42 17");
  });

  it("invite à choisir un créneau tant qu'aucun n'est choisi", () => {
    expect(renderToStaticMarkup(<Recapitulatif creneau={null} />)).toContain(
      "Choisissez un créneau dans le calendrier.",
    );
  });

  it("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] avertit pour un créneau à moins de 24 h, sans promettre d'annulation en ligne", () => {
    const conditions = texte(
      renderToStaticMarkup(
        <ConditionsDAnnulation creneau={aujourdhui} telephone={TEL} />,
      ),
    );
    expect(conditions).toContain("Ce rendez-vous a lieu dans moins de 24");
    expect(conditions).toContain(
      "Il est 13 h 05 et votre créneau commence aujourd'hui à 16 h 30",
    );
    expect(conditions).toContain("Pas d'annulation en ligne");
    expect(conditions).not.toContain("Jusqu'au");
    const recap = texte(
      renderToStaticMarkup(<Recapitulatif creneau={aujourdhui} />),
    );
    expect(recap).toContain("16 h 30 – 17 h 30 · aujourd'hui");
    expect(recap).not.toContain("Annulation gratuite");
  });
});

describe("le formulaire des coordonnées", () => {
  const jeudi = decrireCreneau(JEUDI, A_13H);

  it("[reservation/corriger-des-coordonnees-refusees] demande les quatre coordonnées, libellées, avec la mention d'information", () => {
    const html = renderToStaticMarkup(
      <FormulaireRetenue
        creneau={jeudi}
        conditionsVersion="2026-12-04"
        telephone={TEL}
      />,
    );
    for (const [id, libelle] of [
      ["prenom", "Prénom"],
      ["nom", "Nom"],
      ["email", "E-mail"],
      ["telephone", "Téléphone"],
    ]) {
      expect(html).toContain(`<label for="${id}">${libelle}</label>`);
    }
    expect(html).toContain('type="email"');
    expect(html).toContain('type="tel"');
    expect(texte(html)).toContain("Stripe");
    expect(texte(html)).toContain("Un cookie strictement nécessaire");
    expect(html).toContain('href="/donnees-personnelles"');
    expect(html).toContain('id="conditions"');
    expect(html).not.toContain('id="accordMoinsDe24h"');
    expect(texte(html)).toContain("Payer l'acompte de 20");
  });

  it("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] ajoute la case d'accord pour un créneau à moins de 24 h", () => {
    const aujourdhui = decrireCreneau(
      new Date("2027-03-09T16:30:00+01:00"),
      new Date("2027-03-09T13:05:00+01:00"),
    );
    const html = renderToStaticMarkup(
      <FormulaireRetenue
        creneau={aujourdhui}
        conditionsVersion="v"
        telephone={TEL}
      />,
    );
    expect(html).toContain('id="accordMoinsDe24h"');
    expect(texte(html)).toContain(
      "J'ai compris que l'acompte de ce rendez-vous",
    );
  });

  it("[reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] annonce le créneau pris et propose les créneaux libres les plus proches", () => {
    const treize = decrireCreneau(new Date("2027-03-13T13:00:00+01:00"), A_13H);
    const html = renderToStaticMarkup(
      <AlerteDeRefus
        alerte={{
          type: "creneau-pris",
          titre: "Ce créneau vient d'être réservé.",
          proches: [treize],
        }}
        telephone={TEL}
        choisir={() => {}}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(texte(html)).toContain("Ce créneau vient d'être réservé.");
    expect(texte(html)).toContain("Samedi 13 mars à 13 h");
    const aucun = renderToStaticMarkup(
      <AlerteDeRefus
        alerte={{
          type: "creneau-pris",
          titre: "Ce créneau n'est plus proposé.",
          proches: [],
        }}
        telephone={TEL}
        choisir={() => {}}
      />,
    );
    expect(texte(aucun)).toContain("Aucun créneau n'est libre");
  });

  it("[reservation/limiter-les-retenues-d-une-meme-personne] affiche le message de la limite", () => {
    const html = renderToStaticMarkup(
      <AlerteDeRefus
        alerte={{
          type: "message",
          titre: "Trop de créneaux",
          texte:
            "Terminez les paiements en cours, ou appelez l'atelier au 03 53 01 42 17.",
        }}
        telephone={TEL}
        choisir={() => {}}
      />,
    );
    expect(texte(html)).toContain("Terminez les paiements en cours");
  });

  it("revient au calendrier sur la semaine et le créneau choisis", () => {
    expect(lienPourChanger(jeudi)).toBe(
      "/reserver?semaine=2027-03-08&creneau=2027-03-11T13%3A30%3A00.000Z",
    );
  });
});

describe("le cadre des pages", () => {
  it("[reservation/aller-a-la-reservation-depuis-l-accueil] l'en-tête mène à la réservation, marquée comme page courante", () => {
    const html = renderToStaticMarkup(
      <Coquille
        titre="Réservez votre révision complète"
        intro="Intro"
        etape={2}
      >
        <p>Contenu</p>
      </Coquille>,
    );
    expect(html).toContain(
      '<a href="/reserver" aria-current="page">Réserver une révision</a>',
    );
    expect(html).toContain('id="contenu"');
    expect(texte(html)).toContain("Site de démonstration");
    expect(html).toContain('href="/conditions-generales"');
  });

  it("marque les étapes faites et l'étape courante", () => {
    const html = renderToStaticMarkup(<Etapes courante={2} />);
    expect(html).toContain('class="etape etape-faite"');
    expect(html).toContain('aria-current="step"');
    expect(texte(html)).toContain("Créneau : fait");
  });

  it("dessine l'en-tête et les icônes sans ressource extérieure", () => {
    const html = renderToStaticMarkup(
      <>
        <EnTete liens={[{ href: "#a", libelle: "A" }]} />
        <Icone nom="cadenas" />
      </>,
    );
    expect(html).toContain('href="tel:+33353014217"');
    expect(html).not.toMatch(/https?:\/\//);
  });
});
