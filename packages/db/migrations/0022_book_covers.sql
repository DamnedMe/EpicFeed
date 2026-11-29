CREATE TABLE "book_covers" (
	"book_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"data" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_covers_data_check" CHECK (octet_length(data) between 1 and 307200)
);
--> statement-breakpoint
ALTER TABLE "book_covers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "book_covers" ADD CONSTRAINT "book_covers_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_covers" ADD CONSTRAINT "book_covers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "book_covers_select_own" ON "book_covers" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("book_covers"."user_id" = (select auth.uid()));