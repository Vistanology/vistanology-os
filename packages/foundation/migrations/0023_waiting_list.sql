CREATE TABLE "waitlist_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"desired_start" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_entry_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "waitlist_entry_status" CHECK ("waitlist_entry"."status" IN ('waiting', 'accepted', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "waitlist_offer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_offer_organization_id_opportunity_id_entry_id_unique" UNIQUE("organization_id","opportunity_id","entry_id"),
	CONSTRAINT "waitlist_offer_status" CHECK ("waitlist_offer"."status" IN ('pending', 'accepted', 'expired', 'closed') AND "waitlist_offer"."expires_at" > "waitlist_offer"."created_at")
);
--> statement-breakpoint
CREATE TABLE "waitlist_opportunity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"next_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	CONSTRAINT "waitlist_opportunity_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "waitlist_opportunity_status" CHECK ("waitlist_opportunity"."status" IN ('open', 'won', 'closed'))
);
--> statement-breakpoint
CREATE TABLE "waitlist_settings" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"strategy" text DEFAULT 'chronological' NOT NULL,
	"response_minutes" integer DEFAULT 30 NOT NULL,
	"minimum_notice_minutes" integer DEFAULT 120 NOT NULL,
	CONSTRAINT "waitlist_strategy" CHECK ("waitlist_settings"."strategy" IN ('chronological', 'simultaneous')),
	CONSTRAINT "waitlist_limits" CHECK ("waitlist_settings"."response_minutes" BETWEEN 5 AND 1440 AND "waitlist_settings"."minimum_notice_minutes" BETWEEN 1 AND 43200)
);
--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_appointment_fk" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointment"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_offer" ADD CONSTRAINT "waitlist_offer_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_offer" ADD CONSTRAINT "waitlist_offer_opportunity_fk" FOREIGN KEY ("organization_id","opportunity_id") REFERENCES "public"."waitlist_opportunity"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_offer" ADD CONSTRAINT "waitlist_offer_entry_fk" FOREIGN KEY ("organization_id","entry_id") REFERENCES "public"."waitlist_entry"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_opportunity" ADD CONSTRAINT "waitlist_opportunity_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_opportunity" ADD CONSTRAINT "waitlist_opportunity_professional_fk" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."clinic_professional"("organization_id","membership_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_settings" ADD CONSTRAINT "waitlist_settings_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_entry_organization_id_appointment_id_index" ON "waitlist_entry" USING btree ("organization_id","appointment_id") WHERE "waitlist_entry"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "waitlist_entry_organization_id_desired_start_created_at_index" ON "waitlist_entry" USING btree ("organization_id","desired_start","created_at") WHERE "waitlist_entry"."status" = 'waiting';--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_offer_organization_id_opportunity_id_index" ON "waitlist_offer" USING btree ("organization_id","opportunity_id") WHERE "waitlist_offer"."status" = 'accepted';--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_opportunity_organization_id_professional_id_starts_at_index" ON "waitlist_opportunity" USING btree ("organization_id","professional_id","starts_at") WHERE "waitlist_opportunity"."status" = 'open';--> statement-breakpoint
CREATE INDEX "waitlist_opportunity_next_run_at_id_index" ON "waitlist_opportunity" USING btree ("next_run_at","id") WHERE "waitlist_opportunity"."status" = 'open';