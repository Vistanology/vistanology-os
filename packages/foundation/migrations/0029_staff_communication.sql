CREATE TABLE "staff_conversation_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence" integer GENERATED ALWAYS AS IDENTITY (sequence name "staff_conversation_message_sequence_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"organization_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"message" text NOT NULL,
	"creation_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_conversation_message_organization_id_conversation_id_creation_key_unique" UNIQUE("organization_id","conversation_id","creation_key"),
	CONSTRAINT "conversation_message_size" CHECK (length(btrim("staff_conversation_message"."message")) BETWEEN 1 AND 2000)
);
--> statement-breakpoint
CREATE TABLE "staff_conversation_participant" (
	"organization_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"seen_through" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "chat_participant_pk" PRIMARY KEY("organization_id","conversation_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "staff_conversation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"title" text,
	"direct_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_conversation_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "staff_conversation_organization_id_direct_key_unique" UNIQUE("organization_id","direct_key"),
	CONSTRAINT "conversation_variant" CHECK (("staff_conversation"."title" IS NULL) <> ("staff_conversation"."direct_key" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "monthly_report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"period" date NOT NULL,
	"revision" integer NOT NULL,
	"time_zone" text NOT NULL,
	"metrics" jsonb NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "monthly_report_organization_id_period_revision_unique" UNIQUE("organization_id","period","revision"),
	CONSTRAINT "report_month_and_revision" CHECK (extract(day from "monthly_report"."period") = 1 AND "monthly_report"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "staff_notice_preference" (
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"toast" boolean DEFAULT true NOT NULL,
	CONSTRAINT "staff_notice_preference_organization_id_user_id_category_pk" PRIMARY KEY("organization_id","user_id","category")
);
--> statement-breakpoint
CREATE TABLE "staff_notice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"event" text NOT NULL,
	"resource_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "staff_notice_organization_id_user_id_event_source_id_unique" UNIQUE("organization_id","user_id","event","source_id")
);
--> statement-breakpoint
ALTER TABLE "staff_conversation_message" ADD CONSTRAINT "staff_conversation_message_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_conversation_message" ADD CONSTRAINT "chat_message_participant_fk" FOREIGN KEY ("organization_id","conversation_id","sender_id") REFERENCES "public"."staff_conversation_participant"("organization_id","conversation_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_conversation_participant" ADD CONSTRAINT "staff_conversation_participant_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_conversation_participant" ADD CONSTRAINT "staff_conversation_participant_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_conversation_participant" ADD CONSTRAINT "chat_participant_thread_fk" FOREIGN KEY ("organization_id","conversation_id") REFERENCES "public"."staff_conversation"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_conversation_participant" ADD CONSTRAINT "chat_participant_membership_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."membership"("user_id","organization_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_conversation" ADD CONSTRAINT "staff_conversation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report" ADD CONSTRAINT "monthly_report_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report" ADD CONSTRAINT "monthly_report_created_by_auth_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notice_preference" ADD CONSTRAINT "staff_notice_preference_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notice_preference" ADD CONSTRAINT "staff_notice_preference_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notice" ADD CONSTRAINT "staff_notice_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notice" ADD CONSTRAINT "staff_notice_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_conversation_message_organization_id_conversation_id_sequence_index" ON "staff_conversation_message" USING btree ("organization_id","conversation_id","sequence");--> statement-breakpoint
CREATE INDEX "staff_conversation_participant_organization_id_user_id_index" ON "staff_conversation_participant" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "staff_notice_organization_id_user_id_created_at_index" ON "staff_notice" USING btree ("organization_id","user_id","created_at");