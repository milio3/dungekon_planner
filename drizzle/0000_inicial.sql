CREATE TABLE "builds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"clase" text NOT NULL,
	"nivel" integer DEFAULT 1 NOT NULL,
	"datos" json NOT NULL,
	"parche_id" integer,
	"token_hash" text NOT NULL,
	"creada" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalogo_editor" (
	"parche_id" integer NOT NULL,
	"clase" text NOT NULL,
	"idioma" text NOT NULL,
	"seccion" text NOT NULL,
	"datos" json NOT NULL,
	CONSTRAINT "catalogo_editor_parche_id_clase_idioma_seccion_pk" PRIMARY KEY("parche_id","clase","idioma","seccion")
);
--> statement-breakpoint
CREATE TABLE "catalogo_fuentes" (
	"parche_id" integer NOT NULL,
	"fuente" text NOT NULL,
	"clave" text NOT NULL,
	"datos" json NOT NULL,
	CONSTRAINT "catalogo_fuentes_parche_id_fuente_clave_pk" PRIMARY KEY("parche_id","fuente","clave")
);
--> statement-breakpoint
CREATE TABLE "parches" (
	"id" serial PRIMARY KEY NOT NULL,
	"build" text NOT NULL,
	"huella" text NOT NULL,
	"fecha_juego" text NOT NULL,
	"importado" timestamp with time zone DEFAULT now() NOT NULL,
	"activo" boolean DEFAULT false NOT NULL,
	"resumen" json DEFAULT '{}'::json NOT NULL,
	CONSTRAINT "parches_huella_unique" UNIQUE("huella")
);
--> statement-breakpoint
ALTER TABLE "builds" ADD CONSTRAINT "builds_parche_id_parches_id_fk" FOREIGN KEY ("parche_id") REFERENCES "public"."parches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalogo_editor" ADD CONSTRAINT "catalogo_editor_parche_id_parches_id_fk" FOREIGN KEY ("parche_id") REFERENCES "public"."parches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalogo_fuentes" ADD CONSTRAINT "catalogo_fuentes_parche_id_parches_id_fk" FOREIGN KEY ("parche_id") REFERENCES "public"."parches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_builds_actualizada" ON "builds" USING btree ("actualizada");