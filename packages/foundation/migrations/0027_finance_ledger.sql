CREATE TABLE "financial_adjustment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"obligation_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"previous_amount_cents" integer,
	"amount_cents" integer,
	"previous_stage" text,
	"stage" text,
	"reference" text,
	"reason" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "financial_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"obligation_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"type" text NOT NULL,
	"receipt_id" uuid,
	"amount_cents" integer NOT NULL,
	"method" text NOT NULL,
	"effective_date" date NOT NULL,
	"reason" text,
	"creation_key" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "financial_entry_organization_id_obligation_id_id_unique" UNIQUE("organization_id","obligation_id","id"),
	CONSTRAINT "financial_entry_organization_id_creation_key_unique" UNIQUE("organization_id","creation_key"),
	CONSTRAINT "financial_entry_kind" CHECK ("financial_entry"."amount_cents" BETWEEN 1 AND 10000000 AND (
    ("financial_entry"."type" = 'receipt' AND "financial_entry"."receipt_id" IS NULL) OR ("financial_entry"."type" = 'refund' AND "financial_entry"."receipt_id" IS NOT NULL AND "financial_entry"."reason" IS NOT NULL)
  ))
);
--> statement-breakpoint
CREATE TABLE "financial_policy" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"prepayment_allowed" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "financial_obligation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"payer" text NOT NULL,
	"expected_cents" integer,
	"amount_cents" integer,
	"due_date" date,
	"claim_stage" text,
	"claim_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "financial_obligation_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "financial_obligation_organization_id_appointment_id_unique" UNIQUE("organization_id","appointment_id"),
	CONSTRAINT "obligation_amounts" CHECK (("financial_obligation"."expected_cents" IS NULL OR "financial_obligation"."expected_cents" BETWEEN 0 AND 10000000)
    AND ("financial_obligation"."amount_cents" IS NULL OR "financial_obligation"."amount_cents" BETWEEN 0 AND 10000000)),
	CONSTRAINT "obligation_payer" CHECK (("financial_obligation"."payer" = 'direct' AND "financial_obligation"."claim_stage" IS NULL)
    OR ("financial_obligation"."payer" = 'insurance' AND "financial_obligation"."claim_stage" IN ('unbilled', 'sent', 'awaiting', 'denied', 'review', 'cancelled')))
);
--> statement-breakpoint
CREATE TABLE "payment_method" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "payment_method_organization_id_key_unique" UNIQUE("organization_id","key")
);
--> statement-breakpoint
ALTER TABLE "clinic_service" ADD COLUMN "price_cents" integer;--> statement-breakpoint
ALTER TABLE "financial_adjustment" ADD CONSTRAINT "financial_adjustment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_adjustment" ADD CONSTRAINT "financial_adjustment_actor_id_auth_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_adjustment" ADD CONSTRAINT "adjustment_obligation_fk" FOREIGN KEY ("organization_id","obligation_id") REFERENCES "public"."financial_obligation"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_actor_id_auth_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_entry" ADD CONSTRAINT "entry_obligation_fk" FOREIGN KEY ("organization_id","obligation_id") REFERENCES "public"."financial_obligation"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_entry" ADD CONSTRAINT "entry_source_receipt_fk" FOREIGN KEY ("organization_id","obligation_id","receipt_id") REFERENCES "public"."financial_entry"("organization_id","obligation_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_policy" ADD CONSTRAINT "financial_policy_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_obligation" ADD CONSTRAINT "financial_obligation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_obligation" ADD CONSTRAINT "obligation_appointment_fk" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointment"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_method" ADD CONSTRAINT "payment_method_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "financial_adjustment_organization_id_obligation_id_recorded_at_index" ON "financial_adjustment" USING btree ("organization_id","obligation_id","recorded_at");--> statement-breakpoint
CREATE INDEX "financial_entry_organization_id_effective_date_index" ON "financial_entry" USING btree ("organization_id","effective_date");--> statement-breakpoint
ALTER TABLE "clinic_service" ADD CONSTRAINT "service_price" CHECK ("clinic_service"."price_cents" IS NULL OR "clinic_service"."price_cents" BETWEEN 0 AND 10000000);