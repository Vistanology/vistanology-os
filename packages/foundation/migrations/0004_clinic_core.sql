CREATE TABLE "clinic_settings" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"step" integer DEFAULT 1 NOT NULL,
	"contact_email" text,
	"contact_phone" text,
	"address" text,
	"owner_practices" boolean DEFAULT false NOT NULL,
	"care_mode" text DEFAULT 'particular' NOT NULL,
	"approval" text DEFAULT 'manual' NOT NULL,
	"opens_at" time DEFAULT '08:00' NOT NULL,
	"closes_at" time DEFAULT '17:00' NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "clinic_setup_step" CHECK ("clinic_settings"."step" between 1 and 7 AND (("clinic_settings"."step" = 7) = ("clinic_settings"."completed_at" IS NOT NULL))),
	CONSTRAINT "clinic_settings_care_mode" CHECK ("clinic_settings"."care_mode" IN ('particular', 'insurance', 'both')),
	CONSTRAINT "clinic_settings_approval" CHECK ("clinic_settings"."approval" IN ('manual', 'automatic')),
	CONSTRAINT "clinic_open_interval" CHECK ("clinic_settings"."opens_at" < "clinic_settings"."closes_at")
);
--> statement-breakpoint
CREATE TABLE "clinic_professional" (
	"organization_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "clinic_professional_organization_id_membership_id_pk" PRIMARY KEY("organization_id","membership_id")
);
--> statement-breakpoint
CREATE TABLE "clinic_service" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"specialty_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "clinic_service_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "clinic_service_organization_id_specialty_id_key_unique" UNIQUE("organization_id","specialty_id","key"),
	CONSTRAINT "service_duration" CHECK ("clinic_service"."duration_minutes" BETWEEN 5 AND 480)
);
--> statement-breakpoint
CREATE TABLE "clinic_specialty" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	CONSTRAINT "clinic_specialty_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "clinic_specialty_organization_id_key_unique" UNIQUE("organization_id","key")
);
--> statement-breakpoint
CREATE TABLE "clinic_team_plan" (
	"organization_id" uuid NOT NULL,
	"role" text NOT NULL,
	"positions" integer NOT NULL,
	CONSTRAINT "clinic_team_plan_organization_id_role_pk" PRIMARY KEY("organization_id","role"),
	CONSTRAINT "team_plan_role" CHECK ("clinic_team_plan"."role" IN ('reception', 'professional', 'manager', 'assistant')),
	CONSTRAINT "team_plan_positions" CHECK ("clinic_team_plan"."positions" BETWEEN 0 AND 100)
);
--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD CONSTRAINT "clinic_settings_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_professional" ADD CONSTRAINT "clinic_professional_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_professional" ADD CONSTRAINT "clinic_professional_member_fk" FOREIGN KEY ("organization_id","membership_id") REFERENCES "public"."membership"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_service" ADD CONSTRAINT "clinic_service_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_service" ADD CONSTRAINT "clinic_service_specialty_fk" FOREIGN KEY ("organization_id","specialty_id") REFERENCES "public"."clinic_specialty"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_specialty" ADD CONSTRAINT "clinic_specialty_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_team_plan" ADD CONSTRAINT "clinic_team_plan_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;