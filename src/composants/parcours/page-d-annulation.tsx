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

  useEffect(() => {
    const jeton = jetonDuFragment(window.location.hash);
    designation.current = jeton ? { jeton } : {};
    void demanderAnnulation("voir", designation.current).then(setVue);
  }, []);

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
    <div aria-live="polite">
      <AffichageDAnnulation vue={vue} annuler={annuler} envoi={envoi} />
    </div>
  );
}
