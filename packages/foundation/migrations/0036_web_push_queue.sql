CREATE TABLE "staff_push_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notice_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_token" uuid,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "staff_push_job_subscription_id_notice_id_unique" UNIQUE("subscription_id","notice_id"),
	CONSTRAINT "push_attempts" CHECK ("staff_push_job"."attempts" BETWEEN 0 AND 4)
);
--> statement-breakpoint
CREATE TABLE "staff_push_subscription" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"endpoint" text NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"browser_key" text NOT NULL,
	"auth_secret" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_push_subscription_endpoint_unique" UNIQUE("endpoint"),
	CONSTRAINT "staff_push_subscription_organization_id_user_id_id_unique" UNIQUE("organization_id","user_id","id")
);
--> statement-breakpoint
ALTER TABLE "staff_push_job" ADD CONSTRAINT "staff_push_job_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_push_job" ADD CONSTRAINT "staff_push_job_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_push_job" ADD CONSTRAINT "job_push_target_fk" FOREIGN KEY ("organization_id","user_id","subscription_id") REFERENCES "public"."staff_push_subscription"("organization_id","user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_push_subscription" ADD CONSTRAINT "staff_push_subscription_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_push_subscription" ADD CONSTRAINT "staff_push_subscription_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_push_subscription" ADD CONSTRAINT "staff_push_subscription_session_id_auth_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."auth_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_push_job_available_at_index" ON "staff_push_job" USING btree ("available_at");--> statement-breakpoint
CREATE INDEX "staff_push_subscription_organization_id_user_id_index" ON "staff_push_subscription" USING btree ("organization_id","user_id");