ALTER TABLE "reservations" ADD COLUMN "session_paiement" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "session_fermee_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "paiement" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "acompte_centimes" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "acompte_devise" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "acompte_paye_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "motif_expiration" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "jeton_annulation_hache" text;--> statement-breakpoint
CREATE UNIQUE INDEX "reservations_par_session" ON "reservations" USING btree ("session_paiement") WHERE session_paiement is not null;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "confirmee_payee" CHECK ("reservations"."etat" <> 'confirmee' or ("reservations"."session_paiement" is not null and "reservations"."paiement" is not null and "reservations"."acompte_centimes" = 2000 and "reservations"."acompte_devise" = 'eur' and "reservations"."acompte_paye_le" is not null));