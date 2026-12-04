import type { Metadata } from "next";
import { connection } from "next/server";
import { Coquille } from "@/composants/parcours/coquille";
import { FormulaireRetenue } from "@/composants/parcours/formulaire-retenue";
import { getDb } from "@/db/client";
import { maintenant } from "@/reservation/horloge";
import { CONDITIONS, TELEPHONE_ATELIER } from "@/reservation/offre";
import { vueDesCoordonnees } from "@/reservation/vues";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: `Vos coordonnées : ${SITE.nom}`,
};

export default async function Coordonnees({
  searchParams,
}: PageProps<"/reserver/coordonnees">) {
  await connection();
  const { creneau } = await searchParams;
  const vue = await vueDesCoordonnees(getDb(), creneau, maintenant());
  return (
    <Coquille
      titre="Vos coordonnées"
      intro="Pour que l'atelier sache qui attendre, et puisse vous joindre si le rendez-vous devait être déplacé."
      etape={2}
    >
      {vue ? (
        <FormulaireRetenue
          creneau={vue}
          conditionsVersion={CONDITIONS.version}
          telephone={TELEPHONE_ATELIER}
        />
      ) : (
        <div className="conteneur grille-centree">
          <section className="carte" aria-labelledby="titre-indisponible">
            <h2 id="titre-indisponible">Ce créneau n&apos;est plus proposé</h2>
            <p className="sous-titre">
              Il vient d&apos;être réservé, ou il commence dans moins de
              2&nbsp;h.
            </p>
            <a className="bouton bouton-principal" href="/reserver">
              Choisir un autre créneau
            </a>
          </section>
        </div>
      )}
    </Coquille>
  );
}
