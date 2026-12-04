-- Les garanties de l'argent (#16), portées par la base quel que soit le code qui lui parle (ADR 0002).
-- Compatibles avec la version précédente de l'application : ses transitions restent permises, elle
-- n'écrit aucune des nouvelles colonnes, et son arbitre de retenue (l'index d'avant) existe toujours.

-- 1. Les états n'avancent que dans un sens. La base calcule aussi qui tient le créneau : retenue,
-- confirmée et remboursement non demandé le tiennent ; contestée garde ce qu'elle tenait ; les autres
-- le libèrent. Personne ne l'écrit à la main.
CREATE OR REPLACE FUNCTION reservations_transition_permise() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.creneau <> OLD.creneau THEN
    RAISE EXCEPTION 'réservation : la référence et le créneau ne changent pas' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.etat = OLD.etat THEN
    NEW.tient_le_creneau := OLD.tient_le_creneau;
    RETURN NEW;
  END IF;
  IF (OLD.etat, NEW.etat) IN (
    ('retenue', 'expiree'),
    ('retenue', 'confirmee'),
    ('expiree', 'confirmee'),
    ('expiree', 'remboursement_en_cours'),
    ('confirmee', 'remboursement_en_cours'),
    ('confirmee', 'remboursement_non_demande'),
    ('confirmee', 'contestee'),
    ('remboursement_en_cours', 'remboursee'),
    ('remboursement_en_cours', 'remboursement_echec'),
    ('remboursement_en_cours', 'contestee'),
    ('remboursee', 'remboursement_echec'),
    ('remboursee', 'contestee'),
    ('remboursement_echec', 'contestee'),
    ('remboursement_non_demande', 'contestee')
  ) THEN
    NEW.tient_le_creneau := CASE
      WHEN NEW.etat IN ('retenue', 'confirmee', 'remboursement_non_demande') THEN true
      WHEN NEW.etat = 'contestee' THEN OLD.tient_le_creneau
      ELSE false
    END;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'réservation : transition interdite de % vers %', OLD.etat, NEW.etat USING ERRCODE = 'check_violation';
END;
$$;
--> statement-breakpoint
-- 2. Le journal trace chaque paiement, demande de remboursement, remboursement, échec, remboursement
-- non demandé et contestation, avec des champs fermés : montant, devise, références du prestataire,
-- motif. Jamais une coordonnée, ni un corps d'avis.
CREATE OR REPLACE FUNCTION reservations_journaliser() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  l_type text;
  l_montant integer;
  l_devise text;
  l_references text[];
  l_motif text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.etat = OLD.etat THEN
    -- Le remboursement demandé par le site, enregistré sans changement d'état.
    IF OLD.remboursement IS NULL AND NEW.remboursement IS NOT NULL THEN
      INSERT INTO journal_operations (type, montant, devise, instant, reservation, references_prestataire, motif)
      VALUES ('demande de remboursement', NEW.acompte_centimes, NEW.acompte_devise,
        coalesce(NEW.remboursement_demande_le, NEW.etat_depuis), NEW.id,
        ARRAY[NEW.paiement, NEW.remboursement], NEW.motif_remboursement);
    END IF;
    RETURN NULL;
  END IF;
  CASE NEW.etat
    WHEN 'retenue' THEN
      l_type := 'retenue';
      l_motif := 'départ vers le paiement, créneau retenu 15 minutes';
    WHEN 'expiree' THEN
      l_type := 'expiration';
      l_motif := coalesce(NEW.motif_expiration, 'retenue échue sans paiement');
      IF NEW.session_paiement IS NOT NULL THEN l_references := ARRAY[NEW.session_paiement]; END IF;
    WHEN 'confirmee' THEN
      l_type := 'confirmation';
      l_montant := NEW.acompte_centimes;
      l_devise := NEW.acompte_devise;
      l_references := ARRAY[NEW.session_paiement, NEW.paiement];
    WHEN 'remboursement_en_cours' THEN
      IF OLD.etat = 'expiree' THEN
        l_type := 'paiement tardif';
        l_montant := NEW.acompte_centimes;
        l_devise := NEW.acompte_devise;
        l_references := ARRAY[NEW.session_paiement, NEW.paiement];
        l_motif := 'payé après la reprise du créneau, remboursement automatique';
      ELSE
        l_type := 'annulation';
        l_references := ARRAY[NEW.paiement];
        l_motif := NEW.motif_remboursement;
      END IF;
    WHEN 'remboursee' THEN
      l_type := 'remboursement';
      l_montant := NEW.acompte_centimes;
      l_devise := NEW.acompte_devise;
      l_references := ARRAY[NEW.paiement, NEW.remboursement];
      l_motif := NEW.motif_remboursement;
    WHEN 'remboursement_echec' THEN
      l_type := 'échec du remboursement';
      l_references := ARRAY[NEW.paiement, NEW.remboursement];
      l_motif := NEW.remboursement_echec_motif;
    WHEN 'remboursement_non_demande' THEN
      l_type := 'remboursement non demandé';
      l_montant := NEW.remboursement_non_demande_centimes;
      l_devise := CASE WHEN NEW.remboursement_non_demande_centimes IS NOT NULL THEN NEW.acompte_devise END;
      l_references := ARRAY[NEW.paiement, NEW.remboursement_non_demande];
      l_motif := 'remboursement fait hors du site';
    WHEN 'contestee' THEN
      l_type := 'contestation';
      l_montant := NEW.acompte_centimes;
      l_devise := NEW.acompte_devise;
      l_references := ARRAY[NEW.paiement, NEW.contestation];
      l_motif := NEW.contestation_motif;
  END CASE;
  INSERT INTO journal_operations (type, montant, devise, instant, reservation, references_prestataire, motif)
  VALUES (l_type, l_montant, l_devise, NEW.etat_depuis, NEW.id, l_references, l_motif);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
DROP TRIGGER reservations_journaliser ON reservations;
--> statement-breakpoint
CREATE TRIGGER reservations_journaliser
AFTER INSERT OR UPDATE OF etat, remboursement ON reservations
FOR EACH ROW EXECUTE FUNCTION reservations_journaliser();
--> statement-breakpoint
-- 3. Le registre des avis traités ne se modifie pas et ne s'efface pas : c'est la preuve qu'un avis
-- n'a eu qu'un effet, ou aucun.
CREATE FUNCTION registre_immuable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : % interdit, le registre ne se modifie pas', TG_TABLE_NAME, TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER avis_traites_immuables_lignes
BEFORE UPDATE OR DELETE ON avis_traites
FOR EACH ROW EXECUTE FUNCTION registre_immuable();
--> statement-breakpoint
CREATE TRIGGER avis_traites_immuables_table
BEFORE TRUNCATE ON avis_traites
FOR EACH STATEMENT EXECUTE FUNCTION registre_immuable();
