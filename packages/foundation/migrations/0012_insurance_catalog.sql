CREATE TABLE "insurance_eligibility" (
	"organization_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"authorization_required" boolean NOT NULL,
	"expected_days" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "insurance_eligibility_organization_id_plan_id_professional_id_service_id_pk" PRIMARY KEY("organization_id","plan_id","professional_id","service_id"),
	CONSTRAINT "eligibility_values" CHECK ("insurance_eligibility"."amount_cents" >= 0 AND "insurance_eligibility"."expected_days" BETWEEN 0 AND 365)
);
--> statement-breakpoint
CREATE TABLE "insurance_plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"provider_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "insurance_plan_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "insurance_plan_organization_id_provider_id_key_unique" UNIQUE("organization_id","provider_id","key")
);
--> statement-breakpoint
CREATE TABLE "insurance_provider" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "insurance_provider_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "insurance_provider_organization_id_key_unique" UNIQUE("organization_id","key")
);
--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "insurance_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "insurance_amount_cents" integer;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "insurance_expected_days" integer;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "insurance_authorization_ref" text;--> statement-breakpoint
ALTER TABLE "insurance_eligibility" ADD CONSTRAINT "insurance_eligibility_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_eligibility" ADD CONSTRAINT "eligibility_plan_fk" FOREIGN KEY ("organization_id","plan_id") REFERENCES "public"."insurance_plan"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_eligibility" ADD CONSTRAINT "eligibility_professional_service_fk" FOREIGN KEY ("organization_id","professional_id","service_id") REFERENCES "public"."professional_service"("organization_id","professional_id","service_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_plan" ADD CONSTRAINT "insurance_plan_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_plan" ADD CONSTRAINT "insurance_plan_provider_fk" FOREIGN KEY ("organization_id","provider_id") REFERENCES "public"."insurance_provider"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_provider" ADD CONSTRAINT "insurance_provider_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_plan_fk" FOREIGN KEY ("organization_id","insurance_plan_id") REFERENCES "public"."insurance_plan"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_insurance_snapshot" CHECK (("appointment"."insurance_plan_id" IS NULL) = ("appointment"."insurance_amount_cents" IS NULL)
    AND ("appointment"."insurance_plan_id" IS NULL) = ("appointment"."insurance_expected_days" IS NULL));