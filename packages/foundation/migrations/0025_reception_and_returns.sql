CREATE TABLE "administrative_encounter" (
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"professional_user_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_by" uuid NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by" uuid,
	CONSTRAINT "administrative_encounter_organization_id_appointment_id_pk" PRIMARY KEY("organization_id","appointment_id"),
	CONSTRAINT "encounter_timestamps" CHECK (("administrative_encounter"."completed_at" IS NULL AND "administrative_encounter"."completed_by" IS NULL)
    OR ("administrative_encounter"."completed_at" >= "administrative_encounter"."started_at" AND "administrative_encounter"."completed_by" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "reception_no_show" (
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reception_no_show_organization_id_appointment_id_pk" PRIMARY KEY("organization_id","appointment_id")
);
--> statement-breakpoint
CREATE TABLE "reception_check_in" (
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"arrived_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reception_check_in_organization_id_appointment_id_pk" PRIMARY KEY("organization_id","appointment_id")
);
--> statement-breakpoint
CREATE TABLE "return_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"encounter_appointment_id" uuid NOT NULL,
	"booked_appointment_id" uuid,
	"target_date" date NOT NULL,
	"suggested_minutes" integer NOT NULL,
	"billing" text NOT NULL,
	"exam_review" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "return_duration_billing" CHECK ("return_request"."suggested_minutes" BETWEEN 5 AND 480 AND "return_request"."billing" IN ('free', 'charged', 'insurance', 'review'))
);
--> statement-breakpoint
CREATE TABLE "staff_notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"event" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "administrative_encounter" ADD CONSTRAINT "administrative_encounter_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "administrative_encounter" ADD CONSTRAINT "administrative_encounter_professional_user_id_auth_user_id_fk" FOREIGN KEY ("professional_user_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "administrative_encounter" ADD CONSTRAINT "administrative_encounter_started_by_auth_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "administrative_encounter" ADD CONSTRAINT "administrative_encounter_completed_by_auth_user_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "administrative_encounter" ADD CONSTRAINT "encounter_check_in_fk" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."reception_check_in"("organization_id","appointment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reception_no_show" ADD CONSTRAINT "reception_no_show_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reception_no_show" ADD CONSTRAINT "reception_no_show_actor_id_auth_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reception_no_show" ADD CONSTRAINT "no_show_appointment_fk" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointment"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reception_check_in" ADD CONSTRAINT "reception_check_in_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reception_check_in" ADD CONSTRAINT "reception_check_in_actor_id_auth_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reception_check_in" ADD CONSTRAINT "reception_check_in_appointment_fk" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointment"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_request" ADD CONSTRAINT "return_request_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_request" ADD CONSTRAINT "return_encounter_fk" FOREIGN KEY ("organization_id","encounter_appointment_id") REFERENCES "public"."administrative_encounter"("organization_id","appointment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_request" ADD CONSTRAINT "return_booking_fk" FOREIGN KEY ("organization_id","booked_appointment_id") REFERENCES "public"."appointment"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notification" ADD CONSTRAINT "staff_notification_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notification" ADD CONSTRAINT "staff_notification_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notification" ADD CONSTRAINT "staff_notification_appointment_fk" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointment"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "administrative_encounter_professional_user_id_index" ON "administrative_encounter" USING btree ("professional_user_id") WHERE "administrative_encounter"."completed_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "return_request_organization_id_encounter_appointment_id_index" ON "return_request" USING btree ("organization_id","encounter_appointment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "return_request_organization_id_booked_appointment_id_index" ON "return_request" USING btree ("organization_id","booked_appointment_id") WHERE "return_request"."booked_appointment_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "staff_notification_organization_id_user_id_created_at_id_index" ON "staff_notification" USING btree ("organization_id","user_id","created_at","id");