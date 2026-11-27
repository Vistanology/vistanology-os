CREATE TYPE "public"."appointment_lifecycle" AS ENUM('pending', 'confirmed', 'cancelled', 'expired');--> statement-breakpoint
CREATE TABLE "public_booking_settings" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"minimum_notice_minutes" integer DEFAULT 120 NOT NULL,
	"self_service_cutoff_hours" integer DEFAULT 48 NOT NULL,
	CONSTRAINT "public_booking_limits" CHECK ("public_booking_settings"."minimum_notice_minutes" BETWEEN 0 AND 43200 AND "public_booking_settings"."self_service_cutoff_hours" BETWEEN 0 AND 720)
);
--> statement-breakpoint
ALTER TABLE "audit_event" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment_history" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "appointment" ALTER COLUMN "status" SET DATA TYPE "public"."appointment_lifecycle" USING "status"::text::"public"."appointment_lifecycle";--> statement-breakpoint
ALTER TABLE "appointment" ALTER COLUMN "status" SET DEFAULT 'confirmed';--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN "actor_kind" text DEFAULT 'account' NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment_history" ADD COLUMN "actor_kind" text DEFAULT 'account' NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "approval_deadline" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "manage_hash" text;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "manage_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "professional_service" ADD COLUMN "public_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "public_booking_settings" ADD CONSTRAINT "public_booking_settings_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_manage_hash_unique" UNIQUE("manage_hash");--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_actor_kind" CHECK (("audit_event"."actor_kind" = 'account' AND "audit_event"."actor_id" IS NOT NULL)
    OR ("audit_event"."actor_kind" IN ('public', 'system') AND "audit_event"."actor_id" IS NULL));--> statement-breakpoint
ALTER TABLE "appointment_history" ADD CONSTRAINT "appointment_history_actor" CHECK (("appointment_history"."actor_kind" = 'account' AND "appointment_history"."actor_id" IS NOT NULL)
    OR ("appointment_history"."actor_kind" IN ('public', 'system') AND "appointment_history"."actor_id" IS NULL));--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_management" CHECK (("appointment"."manage_hash" IS NULL) = ("appointment"."manage_expires_at" IS NULL)
    AND ("appointment"."status" <> 'pending' OR "appointment"."approval_deadline" IS NOT NULL));--> statement-breakpoint
DROP TYPE "public"."appointment_status";