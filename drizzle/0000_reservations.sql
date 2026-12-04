CREATE TABLE "baux" (
	"nom" text PRIMARY KEY NOT NULL,
	"titulaire" text NOT NULL,
	"jusqua" timestamp with time zone NOT NULL,
	"dernier_passage" timestamp with time zone,
	"issue" text
);
--> statement-breakpoint
CREATE TABLE "journal_operations" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "journal_operations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"type" text NOT NULL,
	"montant" integer,
	"devise" text,
	"instant" timestamp with time zone NOT NULL,
	"reservation" uuid NOT NULL,
	"references_prestataire" text[],
	"motif" text,
	CONSTRAINT "montant_et_devise" CHECK (("journal_operations"."montant" is null) = ("journal_operations"."devise" is null))
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creneau" timestamp with time zone NOT NULL,
	"etat" text NOT NULL,
	"etat_depuis" timestamp with time zone NOT NULL,
	"retenue_jusqua" timestamp with time zone NOT NULL,
	"prenom" text,
	"nom" text,
	"email" text,
	"telephone" text,
	"cookie_hache" text,
	"conditions_version" text NOT NULL,
	"conditions_acceptees_le" timestamp with time zone NOT NULL,
	"accord_moins_de_24h" boolean DEFAULT false NOT NULL,
	"cree_le" timestamp with time zone NOT NULL,
	"coordonnees_effacees_le" timestamp with time zone,
	CONSTRAINT "etat_connu" CHECK ("reservations"."etat" in ('retenue', 'confirmee', 'expiree')),
	CONSTRAINT "coordonnees_toutes_ou_effacees" CHECK (("reservations"."prenom" is not null and "reservations"."nom" is not null and "reservations"."email" is not null and "reservations"."telephone" is not null and "reservations"."coordonnees_effacees_le" is null)
        or ("reservations"."prenom" is null and "reservations"."nom" is null and "reservations"."email" is null and "reservations"."telephone" is null and "reservations"."coordonnees_effacees_le" is not null)),
	CONSTRAINT "retenue_coherente" CHECK ("reservations"."retenue_jusqua" > "reservations"."cree_le")
);
--> statement-breakpoint
CREATE INDEX "journal_par_reservation" ON "journal_operations" USING btree ("reservation");--> statement-breakpoint
CREATE UNIQUE INDEX "reservations_un_creneau_actif" ON "reservations" USING btree ("creneau") WHERE etat in ('retenue', 'confirmee');--> statement-breakpoint
CREATE INDEX "reservations_retenues_par_echeance" ON "reservations" USING btree ("retenue_jusqua") WHERE etat = 'retenue';--> statement-breakpoint
CREATE INDEX "reservations_par_cookie" ON "reservations" USING btree ("cookie_hache");--> statement-breakpoint
CREATE INDEX "reservations_par_email" ON "reservations" USING btree ("email");--> statement-breakpoint
CREATE INDEX "reservations_par_telephone" ON "reservations" USING btree ("telephone");