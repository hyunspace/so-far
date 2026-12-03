CREATE TABLE "book_editions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"isbn" varchar(13),
	"title" text NOT NULL,
	"publisher" text,
	"language" varchar(8) NOT NULL,
	"format" varchar(8) NOT NULL,
	"total_pages" integer,
	"cover_image_url" text,
	"source_provider" text,
	"source_item_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_editions_book_id_id_uq" UNIQUE("book_id","id"),
	CONSTRAINT "book_editions_isbn_uq" UNIQUE("isbn"),
	CONSTRAINT "book_editions_source_uq" UNIQUE("source_provider","source_item_id"),
	CONSTRAINT "book_editions_isbn_check" CHECK ("book_editions"."isbn" ~ '^[0-9]{13}$'),
	CONSTRAINT "book_editions_format_check" CHECK ("book_editions"."format" in ('PAPER', 'EBOOK', 'OTHER')),
	CONSTRAINT "book_editions_total_pages_check" CHECK ("book_editions"."total_pages" is null or "book_editions"."total_pages" > 0),
	CONSTRAINT "book_editions_source_pair_check" CHECK (("book_editions"."source_provider" is null) = ("book_editions"."source_item_id" is null))
);
--> statement-breakpoint
CREATE TABLE "books" (
	"content_id" uuid PRIMARY KEY NOT NULL,
	"author" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comment_likes" (
	"comment_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comment_likes_comment_id_user_id_pk" PRIMARY KEY("comment_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_id" uuid NOT NULL,
	"edition_id" uuid NOT NULL,
	"parent_id" uuid,
	"user_id" uuid NOT NULL,
	"page" integer,
	"percent" smallint NOT NULL,
	"content" text,
	"language" varchar(8),
	"moderation_status" varchar(16) DEFAULT 'NORMAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "comments_id_content_id_uq" UNIQUE("id","content_id"),
	CONSTRAINT "comments_percent_check" CHECK ("comments"."percent" between 0 and 100),
	CONSTRAINT "comments_page_check" CHECK ("comments"."page" is null or "comments"."page" >= 0),
	CONSTRAINT "comments_moderation_check" CHECK ("comments"."moderation_status" in ('NORMAL', 'FLAGGED', 'UNDER_REVIEW', 'HIDDEN')),
	CONSTRAINT "comments_content_check" CHECK ("comments"."content" is null or length(btrim("comments"."content")) > 0)
);
--> statement-breakpoint
CREATE TABLE "contents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_type" varchar(16) NOT NULL,
	"title_ko" text,
	"title_en" text,
	"original_title" text,
	"cover_image_url" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contents_type_check" CHECK ("contents"."content_type" = 'BOOK'),
	CONSTRAINT "contents_title_check" CHECK (coalesce(length(btrim("contents"."title_ko")), 0) > 0
        or coalesce(length(btrim("contents"."title_en")), 0) > 0
        or coalesce(length(btrim("contents"."original_title")), 0) > 0)
);
--> statement-breakpoint
CREATE TABLE "user_contents" (
	"user_id" uuid NOT NULL,
	"content_id" uuid NOT NULL,
	"edition_id" uuid NOT NULL,
	"progress_type" varchar(8) NOT NULL,
	"current_page" integer,
	"current_percent" smallint NOT NULL,
	"status" varchar(16) DEFAULT 'READING' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_contents_user_id_content_id_pk" PRIMARY KEY("user_id","content_id"),
	CONSTRAINT "user_contents_progress_type_check" CHECK ("user_contents"."progress_type" in ('PAGE', 'PERCENT')),
	CONSTRAINT "user_contents_percent_check" CHECK ("user_contents"."current_percent" between 0 and 100),
	CONSTRAINT "user_contents_page_check" CHECK (("user_contents"."progress_type" = 'PAGE' and "user_contents"."current_page" is not null and "user_contents"."current_page" >= 0)
        or ("user_contents"."progress_type" = 'PERCENT' and "user_contents"."current_page" is null)),
	CONSTRAINT "user_contents_status_check" CHECK ("user_contents"."status" in ('READING', 'COMPLETED')),
	CONSTRAINT "user_contents_completed_at_check" CHECK (("user_contents"."status" = 'COMPLETED') = ("user_contents"."completed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "user_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"issuer" text NOT NULL,
	"subject" text NOT NULL,
	"provider" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_identities_issuer_subject_uq" UNIQUE("issuer","subject")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nickname" varchar(50) NOT NULL,
	"profile_image_url" text,
	"preferred_language" varchar(2) NOT NULL,
	"status" varchar(16) DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_language_check" CHECK ("users"."preferred_language" in ('ko', 'en')),
	CONSTRAINT "users_status_check" CHECK ("users"."status" in ('ACTIVE', 'SUSPENDED', 'WITHDRAWN')),
	CONSTRAINT "users_nickname_check" CHECK (length(btrim("users"."nickname")) > 0)
);
--> statement-breakpoint
ALTER TABLE "book_editions" ADD CONSTRAINT "book_editions_book_id_books_content_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("content_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_content_id_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."contents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_content_id_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."contents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_edition_fk" FOREIGN KEY ("content_id","edition_id") REFERENCES "public"."book_editions"("book_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_fk" FOREIGN KEY ("parent_id","content_id") REFERENCES "public"."comments"("id","content_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contents" ADD CONSTRAINT "contents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_contents" ADD CONSTRAINT "user_contents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_contents" ADD CONSTRAINT "user_contents_content_id_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."contents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_contents" ADD CONSTRAINT "user_contents_edition_fk" FOREIGN KEY ("content_id","edition_id") REFERENCES "public"."book_editions"("book_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_identities" ADD CONSTRAINT "user_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comments_root_feed_idx" ON "comments" USING btree ("content_id","percent","created_at","id") WHERE "comments"."parent_id" is null and "comments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "comments_replies_idx" ON "comments" USING btree ("parent_id","created_at","id");--> statement-breakpoint
CREATE INDEX "comments_user_id_idx" ON "comments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "comments_moderation_status_idx" ON "comments" USING btree ("moderation_status");--> statement-breakpoint
CREATE INDEX "user_contents_user_updated_idx" ON "user_contents" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "user_identities_user_id_idx" ON "user_identities" USING btree ("user_id");