CREATE TABLE "patient" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"external_code" text,
	"creation_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "patient_organization_id_external_code_unique" UNIQUE("organization_id","external_code"),
	CONSTRAINT "patient_organization_id_creation_key_unique" UNIQUE("organization_id","creation_key")
);
--> statement-breakpoint
ALTER TABLE "patient" ADD CONSTRAINT "patient_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_organization_id_name_id_index" ON "patient" USING btree ("organization_id","name","id");