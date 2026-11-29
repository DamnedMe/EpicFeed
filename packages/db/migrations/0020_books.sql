CREATE TABLE "book_chapters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"page_start" integer,
	"page_end" integer,
	"href" text,
	"included" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"feed" jsonb,
	"prompt_version" text,
	"generated_at" timestamp with time zone,
	"error" text,
	CONSTRAINT "book_chapters_book_position_key" UNIQUE("book_id","position"),
	CONSTRAINT "book_chapters_position_check" CHECK (position between 0 and 199),
	CONSTRAINT "book_chapters_title_check" CHECK (char_length(title) between 1 and 300),
	CONSTRAINT "book_chapters_location_check" CHECK ((href is null and page_start is not null and page_end is not null and page_start between 1 and page_end)
        or (href is not null and page_start is null and page_end is null and char_length(href) between 1 and 500)),
	CONSTRAINT "book_chapters_status_check" CHECK (status in ('pending', 'ready', 'error')),
	CONSTRAINT "book_chapters_feed_check" CHECK ((status = 'ready') = (feed is not null) and (feed is null or pg_column_size(feed) <= 1048576)),
	CONSTRAINT "book_chapters_prompt_version_check" CHECK (prompt_version is null or prompt_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[.][0-9]{1,3}$'),
	CONSTRAINT "book_chapters_error_check" CHECK (error is null or char_length(error) <= 1000)
);
--> statement-breakpoint
ALTER TABLE "book_chapters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "books" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"author" text,
	"format" text NOT NULL,
	"mode" text NOT NULL,
	"clip_length" text NOT NULL,
	"language" text NOT NULL,
	"page_count" integer,
	"file_bytes" integer NOT NULL,
	"fingerprint" text NOT NULL,
	"cover_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "books_user_fingerprint_key" UNIQUE("user_id","fingerprint"),
	CONSTRAINT "books_title_check" CHECK (char_length(title) between 1 and 200),
	CONSTRAINT "books_author_check" CHECK (author is null or char_length(author) between 1 and 200),
	CONSTRAINT "books_format_check" CHECK (format in ('pdf', 'epub')),
	CONSTRAINT "books_mode_check" CHECK (mode in ('study', 'read')),
	CONSTRAINT "books_clip_length_check" CHECK (clip_length in ('short', 'medium', 'long')),
	CONSTRAINT "books_language_check" CHECK (language ~ '^[a-z]{2}$'),
	CONSTRAINT "books_page_count_check" CHECK ((format = 'pdf') = (page_count is not null) and (page_count is null or page_count between 1 and 5000)),
	CONSTRAINT "books_file_bytes_check" CHECK (file_bytes between 1 and 209715200),
	CONSTRAINT "books_fingerprint_check" CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "books_cover_path_check" CHECK (cover_path is null or cover_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp)$')
);
--> statement-breakpoint
ALTER TABLE "books" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "book_chapters" ADD CONSTRAINT "book_chapters_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_chapters" ADD CONSTRAINT "book_chapters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_chapters_user_idx" ON "book_chapters" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "books_user_idx" ON "books" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE POLICY "book_chapters_select_own" ON "book_chapters" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("book_chapters"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "books_select_own" ON "books" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("books"."user_id" = (select auth.uid()));