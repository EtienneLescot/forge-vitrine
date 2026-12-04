CREATE TABLE "alertes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "alertes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"cle" text NOT NULL,
	"type" text NOT NULL,
	"destinataires" text[] NOT NULL,
	"geste" text NOT NULL,
	"instant" timestamp with time zone NOT NULL,
	"reservation" uuid,
	"references_prestataire" text[]
);
--> statement-breakpoint
CREATE TABLE "avis_traites" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"cree_le" timestamp with time zone NOT NULL,
	"traite_le" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"reservation" uuid,
	"effet" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reservations" DROP CONSTRAINT "etat_connu";--> statement-breakpoint
ALTER TABLE "baux" ADD COLUMN "repere" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "baux" ADD COLUMN "erreurs_de_suite" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "tient_le_creneau" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Seules les réservations retenues ou confirmées tiennent leur créneau, avant le nouvel index unique.
UPDATE "reservations" SET "tient_le_creneau" = ("etat" in ('retenue', 'confirmee'));--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "motif_remboursement" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "remboursement" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "remboursement_essai" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "remboursement_demande_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "remboursement_echec_motif" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "remboursement_non_demande" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "remboursement_non_demande_centimes" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "contestation" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "contestation_motif" text;--> statement-breakpoint
CREATE UNIQUE INDEX "alertes_par_cle" ON "alertes" USING btree ("cle");--> statement-breakpoint
CREATE INDEX "alertes_par_instant" ON "alertes" USING btree ("instant");--> statement-breakpoint
CREATE INDEX "avis_par_type_et_instant" ON "avis_traites" USING btree ("type","traite_le");--> statement-breakpoint
CREATE UNIQUE INDEX "reservations_un_creneau_tenu" ON "reservations" USING btree ("creneau") WHERE tient_le_creneau;--> statement-breakpoint
CREATE INDEX "reservations_par_paiement" ON "reservations" USING btree ("paiement") WHERE paiement is not null;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "encaissee_payee" CHECK ("reservations"."etat" not in ('remboursement_en_cours', 'remboursee', 'remboursement_echec', 'remboursement_non_demande', 'contestee') or ("reservations"."paiement" is not null and "reservations"."acompte_centimes" = 2000 and "reservations"."acompte_devise" = 'eur'));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "etat_connu" CHECK ("reservations"."etat" in ('retenue', 'confirmee', 'expiree', 'remboursement_en_cours', 'remboursee', 'remboursement_echec', 'remboursement_non_demande', 'contestee'));