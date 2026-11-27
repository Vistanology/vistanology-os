CREATE TYPE "public"."appointment_status" AS ENUM('confirmed', 'cancelled');--> statement-breakpoint
CREATE TABLE "appointment_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"previous_start" timestamp with time zone,
	"next_start" timestamp with time zone,
	"reason" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"professional_user_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"service_label" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "appointment_status" DEFAULT 'confirmed' NOT NULL,
	"creation_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointment_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "appointment_organization_id_creation_key_unique" UNIQUE("organization_id","creation_key"),
	CONSTRAINT "appointment_interval" CHECK ("appointment"."ends_at" > "appointment"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "professional_service" (
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "professional_service_organization_id_professional_id_service_id_pk" PRIMARY KEY("organization_id","professional_id","service_id")
);
--> statement-breakpoint
CREATE TABLE "schedule_block" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid,
	"day" date NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "schedule_block_organization_id_professional_id_day_unique" UNIQUE NULLS NOT DISTINCT("organization_id","professional_id","day")
);
--> statement-breakpoint
ALTER TABLE "appointment_history" ADD CONSTRAINT "appointment_history_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_history" ADD CONSTRAINT "appointment_history_actor_id_auth_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_history" ADD CONSTRAINT "appointment_history_fk" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointment"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_patient_fk" FOREIGN KEY ("organization_id","patient_id") REFERENCES "public"."patient"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_organization_id_id_user_id_unique" UNIQUE("organization_id","id","user_id");--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_membership_fk" FOREIGN KEY ("organization_id","professional_id","professional_user_id") REFERENCES "public"."membership"("organization_id","id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_professional_service_fk" FOREIGN KEY ("organization_id","professional_id","service_id") REFERENCES "public"."professional_service"("organization_id","professional_id","service_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_service" ADD CONSTRAINT "professional_service_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_service" ADD CONSTRAINT "professional_service_professional_fk" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."clinic_professional"("organization_id","membership_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_service" ADD CONSTRAINT "professional_service_service_fk" FOREIGN KEY ("organization_id","service_id") REFERENCES "public"."clinic_service"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_block" ADD CONSTRAINT "schedule_block_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_block" ADD CONSTRAINT "schedule_block_professional_fk" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."clinic_professional"("organization_id","membership_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointment_history_organization_id_appointment_id_recorded_at_index" ON "appointment_history" USING btree ("organization_id","appointment_id","recorded_at");--> statement-breakpoint
CREATE INDEX "appointment_organization_id_starts_at_index" ON "appointment" USING btree ("organization_id","starts_at");--> statement-breakpoint
