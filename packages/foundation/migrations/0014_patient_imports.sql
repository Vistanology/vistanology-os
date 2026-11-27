CREATE TABLE "patient_import" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"matrix" jsonb,
	"result" jsonb
);
--> statement-breakpoint
ALTER TABLE "patient_import" ADD CONSTRAINT "patient_import_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_import" ADD CONSTRAINT "patient_import_created_by_auth_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_import_expires_at_index" ON "patient_import" USING btree ("expires_at") WHERE "patient_import"."matrix" IS NOT NULL;