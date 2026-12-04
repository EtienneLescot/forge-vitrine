-- Le journal du paiement (ADR 0002) : la ligne d'une confirmation porte le montant, la devise et les
-- références du prestataire (session, paiement) ; celle d'une expiration porte son motif. Compatible
-- avec la version précédente de l'application, qui n'écrit pas ces colonnes : les motifs par défaut
-- restent ceux de 0001.
CREATE OR REPLACE FUNCTION reservations_journaliser() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.etat = OLD.etat THEN
    RETURN NULL;
  END IF;
  INSERT INTO journal_operations (type, montant, devise, instant, reservation, references_prestataire, motif)
  VALUES (
    CASE NEW.etat
      WHEN 'retenue' THEN 'retenue'
      WHEN 'expiree' THEN 'expiration'
      WHEN 'confirmee' THEN 'confirmation'
    END,
    CASE WHEN NEW.etat = 'confirmee' THEN NEW.acompte_centimes END,
    CASE WHEN NEW.etat = 'confirmee' THEN NEW.acompte_devise END,
    NEW.etat_depuis,
    NEW.id,
    CASE
      WHEN NEW.etat = 'confirmee' THEN ARRAY[NEW.session_paiement, NEW.paiement]
      WHEN NEW.session_paiement IS NOT NULL THEN ARRAY[NEW.session_paiement]
    END,
    CASE NEW.etat
      WHEN 'retenue' THEN 'départ vers le paiement, créneau retenu 15 minutes'
      WHEN 'expiree' THEN coalesce(NEW.motif_expiration, 'retenue échue sans paiement')
      ELSE NULL
    END
  );
  RETURN NULL;
END;
$$;
