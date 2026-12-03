CREATE TABLE "book_file_parts" (
	"book_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"part" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_file_parts_book_id_part_pk" PRIMARY KEY("book_id","part"),
	CONSTRAINT "book_file_parts_part_check" CHECK (part between 0 and 12),
	CONSTRAINT "book_file_parts_data_check" CHECK (octet_length(data) between 1 and 4194304)
);
--> statement-breakpoint
ALTER TABLE "book_file_parts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "file_uploaded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "book_file_parts" ADD CONSTRAINT "book_file_parts_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_file_parts" ADD CONSTRAINT "book_file_parts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_file_parts_user_idx" ON "book_file_parts" USING btree ("user_id");--> statement-breakpoint
CREATE POLICY "book_file_parts_select_own" ON "book_file_parts" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("book_file_parts"."user_id" = (select auth.uid()));