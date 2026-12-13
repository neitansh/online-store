UPDATE "products"
SET "image_url" = regexp_replace("image_url", '\.jpe?g$', '.webp', 'i')
WHERE "image_url" ~* '^/products/.*\.jpe?g$';
