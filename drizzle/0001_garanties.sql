-- Les garanties que la base porte elle-même, quel que soit le code qui lui parle (ADR 0002).
-- 1. Une réservation n'avance que dans un sens, et ne change ni de créneau ni de référence.
CREATE FUNCTION reservations_transition_permise() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.creneau <> OLD.creneau THEN
    RAISE EXCEPTION 'réservation : la référence et le créneau ne changent pas' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.etat = OLD.etat THEN
    RETURN NEW;
  END IF;
  IF (OLD.etat, NEW.etat) IN (('retenue', 'expiree'), ('retenue', 'confirmee'), ('expiree', 'confirmee')) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'réservation : transition interdite de % vers %', OLD.etat, NEW.etat USING ERRCODE = 'check_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reservations_transition_permise
BEFORE UPDATE ON reservations
FOR EACH ROW EXECUTE FUNCTION reservations_transition_permise();
--> statement-breakpoint
-- 2. Chaque retenue et chaque changement d'état ajoutent une ligne au journal, à l'instant porté par
-- la réservation (l'horloge du serveur de l'application). Aucune coordonnée n'y est copiée.
CREATE FUNCTION reservations_journaliser() RETURNS trigger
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
    NULL,
    NULL,
    NEW.etat_depuis,
    NEW.id,
    NULL,
    CASE NEW.etat
      WHEN 'retenue' THEN 'départ vers le paiement, créneau retenu 15 minutes'
      WHEN 'expiree' THEN 'retenue échue sans paiement'
      ELSE NULL
    END
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reservations_journaliser
AFTER INSERT OR UPDATE OF etat ON reservations
FOR EACH ROW EXECUTE FUNCTION reservations_journaliser();
--> statement-breakpoint
-- 3. Le journal ne se modifie pas et ne s'efface pas, ni ligne à ligne ni d'un coup.
CREATE FUNCTION journal_immuable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'journal des opérations : % interdit, le journal ne se modifie pas', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER journal_immuable_lignes
BEFORE UPDATE OR DELETE ON journal_operations
FOR EACH ROW EXECUTE FUNCTION journal_immuable();
--> statement-breakpoint
CREATE TRIGGER journal_immuable_table
BEFORE TRUNCATE ON journal_operations
FOR EACH STATEMENT EXECUTE FUNCTION journal_immuable();
