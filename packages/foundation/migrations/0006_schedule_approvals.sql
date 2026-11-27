CREATE TYPE "public"."clinic_schedule_change_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "clinic_professional_hours" (
	"organization_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"opens_at" time NOT NULL,
	"closes_at" time NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "clinic_professional_hours_organization_id_membership_id_weekday_pk" PRIMARY KEY("organization_id","membership_id","weekday"),
	CONSTRAINT "professional_hours_interval" CHECK ("clinic_professional_hours"."weekday" BETWEEN 1 AND 7 AND "clinic_professional_hours"."opens_at" < "clinic_professional_hours"."closes_at" AND "clinic_professional_hours"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "clinic_schedule_change" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"previous_opens_at" time,
	"previous_closes_at" time,
	"previous_revision" integer DEFAULT 0 NOT NULL,
	"proposed_opens_at" time NOT NULL,
	"proposed_closes_at" time NOT NULL,
	"reason" text NOT NULL,
	"status" "clinic_schedule_change_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	CONSTRAINT "schedule_change_interval" CHECK ("clinic_schedule_change"."weekday" BETWEEN 1 AND 7 AND "clinic_schedule_change"."proposed_opens_at" < "clinic_schedule_change"."proposed_closes_at"),
	CONSTRAINT "schedule_change_decision" CHECK (
    ("clinic_schedule_change"."status" = 'pending' AND "clinic_schedule_change"."decided_by" IS NULL AND "clinic_schedule_change"."decided_at" IS NULL)
    OR ("clinic_schedule_change"."status" <> 'pending' AND "clinic_schedule_change"."decided_by" IS NOT NULL AND "clinic_schedule_change"."decided_at" IS NOT NULL)
  )
);
--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "schedule_changes" text DEFAULT 'review' NOT NULL;--> statement-breakpoint
ALTER TABLE "clinic_professional_hours" ADD CONSTRAINT "clinic_professional_hours_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_professional_hours" ADD CONSTRAINT "professional_hours_member_fk" FOREIGN KEY ("organization_id","membership_id") REFERENCES "public"."clinic_professional"("organization_id","membership_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_schedule_change" ADD CONSTRAINT "clinic_schedule_change_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_schedule_change" ADD CONSTRAINT "clinic_schedule_change_requested_by_auth_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_schedule_change" ADD CONSTRAINT "clinic_schedule_change_decided_by_auth_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_schedule_change" ADD CONSTRAINT "schedule_change_member_fk" FOREIGN KEY ("organization_id","membership_id") REFERENCES "public"."clinic_professional"("organization_id","membership_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clinic_schedule_change_organization_id_membership_id_weekday_index" ON "clinic_schedule_change" USING btree ("organization_id","membership_id","weekday") WHERE "clinic_schedule_change"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD CONSTRAINT "clinic_settings_schedule_changes" CHECK ("clinic_settings"."schedule_changes" IN ('review', 'immediate', 'blocked'));