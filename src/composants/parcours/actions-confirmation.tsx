"use client";

import { useState } from "react";
import { Icone } from "../icones";

/** Le lien d'annulation, à copier : il n'est montré qu'une fois. */
export function LienDAnnulation({ lien }: { lien: string }) {
  const [annonce, setAnnonce] = useState("");
  async function copier() {
    try {
      await navigator.clipboard.writeText(lien);
      setAnnonce("Lien d'annulation copié.");
    } catch {
      setAnnonce("La copie n'a pas pu se faire : sélectionnez le lien.");
    }
  }
  return (
    <>
      <div className="lien-annulation">
        <input
          className="lien-champ"
          readOnly
          value={lien}
          aria-label="Votre lien d'annulation"
          onFocus={(e) => e.currentTarget.select()}
        />
        <button type="button" className="bouton bouton-vert" onClick={copier}>
          <Icone nom="copier" />
          Copier le lien
        </button>
      </div>
      <p className="visuellement-cache" aria-live="polite">
        {annonce}
      </p>
    </>
  );
}

export function BoutonImprimer() {
  return (
    <button
      type="button"
      className="bouton bouton-contour-vert bouton-compact"
      onClick={() => window.print()}
    >
      <Icone nom="imprimer" />
      Imprimer ou enregistrer le récapitulatif
    </button>
  );
}
