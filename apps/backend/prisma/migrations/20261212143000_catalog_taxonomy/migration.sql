ALTER TABLE "products"
  ADD COLUMN "category" VARCHAR(32) NOT NULL DEFAULT 'OTHER',
  ADD COLUMN "brand" VARCHAR(80),
  ADD COLUMN "tagline" VARCHAR(180),
  ADD COLUMN "specs" JSONB,
  ADD COLUMN "is_featured" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "products_category_is_active_idx" ON "products"("category", "is_active");
