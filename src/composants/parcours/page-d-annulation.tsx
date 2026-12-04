"use client";

import { useEffect, useRef, useState } from "react";
import { AffichageDAnnulation, type Affichage } from "./annulation";
import {
  demanderAnnulation,
  jetonDuFragment,
  type DesignationDuNavigateur,
} from "./demande-d-annulation";

/**
 * La page d'annulation : à l'ouverture, elle demande seulement quoi afficher ; l'annulation ne part
 * que sur le bouton, une seule fois, même sur un double clic.
 */
export function PageDAnnulation() {
  const [vue, setVue] = useState<Affichage>({ statut: "chargement" });
  const [envoi, setEnvoi] = useState(false);
  const designation = useRef<DesignationDuNavigateur>({});
  const envoyee = useRef(false);
  const zone = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const jeton = jetonDuFragment(window.location.hash);
    designation.current = jeton ? { jeton } : {};
    void demanderAnnulation("voir", designation.current).then(setVue);
  }, []);

  // Après le geste, le résultat remplace le bouton : le focus va à son titre, pas en haut de la page.
  useEffect(() => {
    if (!envoi || vue.statut === "annulable") return;
    const titre = zone.current?.querySelector("h1");
    titre?.setAttribute("tabindex", "-1");
    titre?.focus();
  }, [envoi, vue]);

  async function annuler() {
    if (envoyee.current || vue.statut !== "annulable") return;
    envoyee.current = true;
    setEnvoi(true);
    const { reference } = vue.reservation;
    setVue(
      await demanderAnnulation("annuler", {
        ...designation.current,
        ...(reference && { reference }),
      }),
    );
  }

  return (
    <div aria-live="polite" ref={zone}>
      <AffichageDAnnulation vue={vue} annuler={annuler} envoi={envoi} />
    </div>
  );
}
