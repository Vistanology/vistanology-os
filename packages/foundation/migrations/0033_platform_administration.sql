CREATE TABLE "commercial_limit" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"max_users" integer,
	"max_professionals" integer,
	CONSTRAINT "commercial_limit_range" CHECK (("commercial_limit"."max_users" IS NULL OR "commercial_limit"."max_users" >= 1)
  AND ("commercial_limit"."max_professionals" IS NULL OR "commercial_limit"."max_professionals" >= 1)
  AND ("commercial_limit"."max_users" IS NULL OR "commercial_limit"."max_professionals" IS NULL OR "commercial_limit"."max_professionals" <= "commercial_limit"."max_users"))
);
--> statement-breakpoint
CREATE TABLE "commercial_terms" (
	"organization_id" uuid NOT NULL,
	"product" text NOT NULL,
	"contract_id" uuid NOT NULL,
	"implementation_cents" integer NOT NULL,
	"monthly_cents" integer NOT NULL,
	"discount_cents" integer NOT NULL,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commercial_terms_organization_id_product_contract_id_pk" PRIMARY KEY("organization_id","product","contract_id"),
	CONSTRAINT "valid_contract_prices" CHECK ("commercial_terms"."implementation_cents" >= 0 AND "commercial_terms"."monthly_cents" >= 0 AND "commercial_terms"."discount_cents" BETWEEN 0 AND "commercial_terms"."monthly_cents")
);
--> statement-breakpoint
CREATE TABLE "commercial_feature" (
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean NOT NULL,
	CONSTRAINT "commercial_feature_organization_id_name_pk" PRIMARY KEY("organization_id","name"),
	CONSTRAINT "known_commercial_feature" CHECK ("commercial_feature"."name" IN ('public-booking','waiting-list','staff-chat'))
);
--> statement-breakpoint
CREATE TABLE "commercial_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"details" jsonb NOT NULL,
	"correlation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscription_payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"product" text NOT NULL,
	"contract_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"kind" text NOT NULL,
	"effective_date" date NOT NULL,
	"reference" text,
	"actor_id" uuid NOT NULL,
	"creation_key" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_payment_organization_id_creation_key_unique" UNIQUE("organization_id","creation_key"),
	CONSTRAINT "subscription_amount_and_type" CHECK ("subscription_payment"."amount_cents" > 0 AND "subscription_payment"."kind" IN ('setup','monthly','extra'))
);
--> statement-breakpoint
CREATE TABLE "commercial_support_ticket" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "support_ticket_status" CHECK (("commercial_support_ticket"."status" = 'open' AND "commercial_support_ticket"."resolved_at" IS NULL)
  OR ("commercial_support_ticket"."status" = 'resolved' AND "commercial_support_ticket"."resolved_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "commercial_limit" ADD CONSTRAINT "commercial_limit_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_terms" ADD CONSTRAINT "commercial_terms_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_terms" ADD CONSTRAINT "commercial_terms_product_product_code_fk" FOREIGN KEY ("product") REFERENCES "public"."product"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_terms" ADD CONSTRAINT "terms_contract_fk" FOREIGN KEY ("organization_id","product","contract_id") REFERENCES "public"."commercial_contract"("organization_id","product","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_feature" ADD CONSTRAINT "commercial_feature_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_audit" ADD CONSTRAINT "commercial_audit_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_audit" ADD CONSTRAINT "commercial_audit_actor_id_auth_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD CONSTRAINT "subscription_payment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD CONSTRAINT "subscription_payment_product_product_code_fk" FOREIGN KEY ("product") REFERENCES "public"."product"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD CONSTRAINT "subscription_payment_actor_id_auth_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD CONSTRAINT "subscription_contract_fk" FOREIGN KEY ("organization_id","product","contract_id") REFERENCES "public"."commercial_contract"("organization_id","product","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_support_ticket" ADD CONSTRAINT "commercial_support_ticket_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_support_ticket" ADD CONSTRAINT "commercial_support_ticket_created_by_auth_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;