CREATE TABLE "clinic_availability_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"payload" jsonb NOT NULL,
	"reason" text NOT NULL,
	"previous_minutes" integer,
	"status" "clinic_schedule_change_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	CONSTRAINT "availability_kind" CHECK ("clinic_availability_request"."kind" IN ('break','absence','duration')),
	CONSTRAINT "availability_consistent_decision" CHECK (("clinic_availability_request"."status" = 'pending' AND "clinic_availability_request"."decided_by" IS NULL AND "clinic_availability_request"."decided_at" IS NULL)
    OR ("clinic_availability_request"."status" <> 'pending' AND "clinic_availability_request"."decided_by" IS NOT NULL AND "clinic_availability_request"."decided_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "professional_service" ADD COLUMN "duration_minutes" integer;--> statement-breakpoint
ALTER TABLE "clinic_availability_request" ADD CONSTRAINT "clinic_availability_request_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_availability_request" ADD CONSTRAINT "clinic_availability_request_requested_by_auth_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_availability_request" ADD CONSTRAINT "clinic_availability_request_decided_by_auth_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_availability_request" ADD CONSTRAINT "availability_professional_fk" FOREIGN KEY ("organization_id","membership_id") REFERENCES "public"."clinic_professional"("organization_id","membership_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "availability_pending_subject" ON "clinic_availability_request" USING btree ("organization_id","membership_id","kind","subject") WHERE "clinic_availability_request"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "professional_service" ADD CONSTRAINT "professional_service_duration" CHECK ("professional_service"."duration_minutes" IS NULL OR "professional_service"."duration_minutes" BETWEEN 5 AND 480);