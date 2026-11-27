CREATE TABLE "clinic_schedule_window" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid,
	"weekday" integer,
	"day" date,
	"type" text NOT NULL,
	"begins_at" time NOT NULL,
	"ends_at" time NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "schedule_window_interval" CHECK ("clinic_schedule_window"."begins_at" < "clinic_schedule_window"."ends_at"
    AND (("clinic_schedule_window"."day" IS NULL AND "clinic_schedule_window"."weekday" BETWEEN 1 AND 7) OR ("clinic_schedule_window"."day" IS NOT NULL AND "clinic_schedule_window"."weekday" IS NULL))
    AND ("clinic_schedule_window"."type" = 'block' OR ("clinic_schedule_window"."type" = 'hours' AND "clinic_schedule_window"."day" IS NOT NULL AND "clinic_schedule_window"."professional_id" IS NOT NULL)))
);
--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "buffer_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "accent_color" text;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "buffer_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "clinic_schedule_window" ADD CONSTRAINT "clinic_schedule_window_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_schedule_window" ADD CONSTRAINT "window_clinic_professional_fk" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."clinic_professional"("organization_id","membership_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clinic_schedule_window_organization_id_day_weekday_index" ON "clinic_schedule_window" USING btree ("organization_id","day","weekday");--> statement-breakpoint
CREATE UNIQUE INDEX "clinic_schedule_window_organization_id_professional_id_day_index" ON "clinic_schedule_window" USING btree ("organization_id","professional_id","day") WHERE "clinic_schedule_window"."type" = 'hours';--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD CONSTRAINT "clinic_buffer_range" CHECK ("clinic_settings"."buffer_minutes" BETWEEN 0 AND 120);--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD CONSTRAINT "clinic_accent_format" CHECK ("clinic_settings"."accent_color" IS NULL OR "clinic_settings"."accent_color" ~ '^#[0-9A-Fa-f]{6}$');--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_buffer_range" CHECK ("appointment"."buffer_minutes" BETWEEN 0 AND 120);