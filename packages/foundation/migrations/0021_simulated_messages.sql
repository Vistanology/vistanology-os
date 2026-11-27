CREATE TABLE "appointment_presence" (
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointment_presence_organization_id_appointment_id_pk" PRIMARY KEY("organization_id","appointment_id")
);
--> statement-breakpoint
CREATE TABLE "appointment_reminder" (
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"expected_start" timestamp with time zone NOT NULL,
	CONSTRAINT "appointment_reminder_organization_id_event_id_pk" PRIMARY KEY("organization_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "simulated_delivery" (
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"type" text NOT NULL,
	"masked_recipient" text NOT NULL,
	"content" text NOT NULL,
	"delivered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "simulated_delivery_organization_id_event_id_pk" PRIMARY KEY("organization_id","event_id")
);
--> statement-breakpoint
ALTER TABLE "patient" ADD COLUMN "whatsapp_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "patient" ADD COLUMN "whatsapp_preference_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appointment_presence" ADD CONSTRAINT "appointment_presence_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_presence" ADD CONSTRAINT "appointment_presence_fk" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointment"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_reminder" ADD CONSTRAINT "appointment_reminder_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_reminder" ADD CONSTRAINT "appointment_reminder_event_fk" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."outbox_event"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulated_delivery" ADD CONSTRAINT "simulated_delivery_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulated_delivery" ADD CONSTRAINT "simulated_delivery_event_fk" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."outbox_event"("organization_id","id") ON DELETE no action ON UPDATE no action;