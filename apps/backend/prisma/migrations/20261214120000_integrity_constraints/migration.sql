-- Дополнительные инварианты, которые должны защищаться на уровне PostgreSQL.

ALTER TABLE "cart"
  ADD CONSTRAINT "cart_quantity_max_check" CHECK ("quantity" <= 99);

ALTER TABLE "products"
  ADD CONSTRAINT "products_category_check" CHECK (
    "category" IN (
      'PREBUILT', 'GPU', 'CPU', 'MOTHERBOARD', 'MEMORY', 'STORAGE',
      'CASE', 'COOLING', 'PSU', 'PERIPHERAL', 'OTHER'
    )
  );
