-- تيميكا: كتالوج 20 منتج بفئات وصور متعددة
-- شغّل الملف ده بعد 002-shop-features.sql

-- الفئة (واحدة من خمس فئات) والصور المتعددة وكود المنتج عند المورد
alter table public.products add column if not exists category text;
alter table public.products add column if not exists images jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists code text;

-- كود المورد لازم يكون فريد عشان الاستيراد يحدّث المنتج بدل ما يكرره
create unique index if not exists products_code_key on public.products (code);

-- الفئات المسموحة
alter table public.products drop constraint if exists products_category_check;
alter table public.products add constraint products_category_check
  check (category is null or category in ('home','electronics','beauty','kids','clothing'));

-- فهرس للفلترة بالفئة
create index if not exists products_category_idx on public.products (category);

-- التكلفة والهامش للإدارة بس: العميل ميقراش التكلفة من الـ API خالص
revoke select on public.products from anon;
grant select (id, name_ar, description_ar, short_desc, long_desc, price, image_url, images, category, stock, delivery_days, active, sort_order, created_at, code)
  on public.products to anon;
