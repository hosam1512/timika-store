-- تيميكا: سكيما سوبا بيز (متجر + موردين)
-- شغّل الملف كامل في Supabase → SQL Editor → New query → Run

create extension if not exists "pgcrypto";

-- ============ الجداول ============

-- المنتجات المعروضة في الواجهة
create table if not exists public.products (
  id             uuid primary key default gen_random_uuid(),
  name_ar        text        not null,
  description_ar text,
  price          numeric(10,2) not null check (price >= 0),
  image_url      text,
  supplier_id    uuid,
  active         boolean     not null default true,
  sort_order     integer     not null default 100,
  created_at     timestamptz not null default now()
);

-- طلبات العملاء
create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  order_no      text        not null unique,
  customer_name text        not null,
  phone         text        not null,
  city          text,
  address       text        not null,
  notes         text,
  items         jsonb       not null,
  total         numeric(10,2) not null check (total >= 0),
  status        text        not null default 'new',
  created_at    timestamptz not null default now()
);
create index if not exists orders_created_at_idx on public.orders (created_at desc);

-- الموردين اللي بيسجلوا من الموقع
create table if not exists public.suppliers (
  id          uuid primary key default gen_random_uuid(),
  store_name  text not null,
  owner_name  text not null,
  phone       text not null,
  email       text,
  city        text,
  category    text,
  description text,
  status      text not null default 'pending',
  created_at  timestamptz not null default now()
);

-- منتجات الموردين (بتظهر للإدارة لحد ما تتراجع)
create table if not exists public.supplier_products (
  id             uuid primary key default gen_random_uuid(),
  supplier_id    uuid references public.suppliers(id) on delete cascade,
  name_ar        text not null,
  description_ar text,
  price          numeric(10,2) not null check (price >= 0),
  image_url      text,
  status         text not null default 'pending',
  created_at     timestamptz not null default now()
);

-- مين يقدر يقرأ لوحة الإدارة
create table if not exists public.admins (
  email text primary key
);
insert into public.admins (email) values ('hosam.ghoniem@gmail.com')
on conflict do nothing;

-- security definer عشان الدالة تقرا جدول admins من غير ما تدخل في recursion مع الـ RLS
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins a
    where a.email = (auth.jwt() ->> 'email')
  );
$$;

-- ============ الحماية ============

alter table public.products          enable row level security;
alter table public.orders            enable row level security;
alter table public.suppliers         enable row level security;
alter table public.supplier_products enable row level security;
alter table public.admins            enable row level security;

-- المنتجات: الزائر يقرأ المعروض، والإدارة بس تعدّل
drop policy if exists "products are public" on public.products;
create policy "products are public" on public.products
  for select to anon, authenticated using (active = true);

drop policy if exists "admin manages products" on public.products;
create policy "admin manages products" on public.products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- الطلبات: الزائر يكتب طلب، ومحدش يقرأ غير الإدارة
drop policy if exists "anyone can place an order" on public.orders;
create policy "anyone can place an order" on public.orders
  for insert to anon, authenticated with check (true);

drop policy if exists "admin reads orders" on public.orders;
create policy "admin reads orders" on public.orders
  for select to authenticated using (public.is_admin());

drop policy if exists "admin updates orders" on public.orders;
create policy "admin updates orders" on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- الموردين: أي حد يسجل، والإدارة بس تقرأ
drop policy if exists "anyone can register as supplier" on public.suppliers;
create policy "anyone can register as supplier" on public.suppliers
  for insert to anon, authenticated with check (status = 'pending');

drop policy if exists "admin reads suppliers" on public.suppliers;
create policy "admin reads suppliers" on public.suppliers
  for select to authenticated using (public.is_admin());

drop policy if exists "admin updates suppliers" on public.suppliers;
create policy "admin updates suppliers" on public.suppliers
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- منتجات الموردين
drop policy if exists "anyone can submit a supplier product" on public.supplier_products;
create policy "anyone can submit a supplier product" on public.supplier_products
  for insert to anon, authenticated with check (status = 'pending');

drop policy if exists "admin reads supplier products" on public.supplier_products;
create policy "admin reads supplier products" on public.supplier_products
  for select to authenticated using (public.is_admin());

drop policy if exists "admin updates supplier products" on public.supplier_products;
create policy "admin updates supplier products" on public.supplier_products
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- جدول الإدارة: الإدارة بس تقرأه
drop policy if exists "admin reads admins" on public.admins;
create policy "admin reads admins" on public.admins
  for select to authenticated using (public.is_admin());

-- ============ منتجات تجريبية ============
insert into public.products (name_ar, description_ar, price, image_url, sort_order)
values
  ('ساعة كلاسيك بسوار جلد', 'ساعة بسيطة بسوار جلد طبيعي، مناسبة للشغل والخروج.', 1450, 'assets/watch.jpg', 1),
  ('سماعة بلوتوث لاسلكية',  'سماعة خفيفة بعلبة شحن، بطارية تكفي اليوم كله.',      890,  'assets/earbuds.jpg', 2),
  ('شنطة ظهر جلد',          'شنطة واسعة بجيوب للابتوب والأغراض اليومية.',        1250, 'assets/backpack.jpg', 3),
  ('كوب حراري ستانلس',      'بيحافظ على سخونة أو برودة المشروب لساعات.',          420,  'assets/tumbler.jpg', 4),
  ('مصباح مكتب LED',        'إضاءة هادية بثلاث درجات، مريحة للعين وقت المذاكرة.', 650,  'assets/lamp.jpg', 5)
on conflict do nothing;

-- ============ صلاحيات الجداول ============
-- سوبا بيز مش بتمنحها لوحدها للجداول اللي بتتعمل من SQL Editor،
-- والـ RLS فوقها هو اللي بيحدد مين يشوف إيه.

grant usage on schema public to anon, authenticated;

grant select on public.products to anon;
grant select, insert, update, delete on public.products to authenticated;

grant insert on public.orders to anon;
grant select, update on public.orders to authenticated;

grant insert on public.suppliers to anon;
grant select, update on public.suppliers to authenticated;

grant insert on public.supplier_products to anon;
grant select, update on public.supplier_products to authenticated;

grant select on public.admins to authenticated;

-- ============ إضافات: التكلفة، طرق الدفع، وإيصالات التحويل ============

-- سعر التكلفة عشان المكسب يبان
alter table public.products add column if not exists cost numeric(10,2) not null default 0;

-- طريقة الدفع وإيصال التحويل على الطلب
alter table public.orders add column if not exists method text;
alter table public.orders add column if not exists proof_path text;

-- بيانات الدفع اللي بتظهر للعميل (صف واحد بس)
create table if not exists public.settings (
  id        integer primary key default 1 check (id = 1),
  vodafone  text,
  instapay  text,
  bank      text
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

alter table public.settings enable row level security;

drop policy if exists "settings are public to read" on public.settings;
create policy "settings are public to read" on public.settings
  for select to anon, authenticated using (true);

drop policy if exists "admin updates settings" on public.settings;
create policy "admin updates settings" on public.settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.settings to anon;
grant select, update on public.settings to authenticated;

-- ============ إيصالات التحويل ============
-- البكت خاص: الزائر يقدر يرفع صورة، ومحدش يقدر يقراها غير الإدارة.
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

drop policy if exists "anon can upload a proof" on storage.objects;
create policy "anon can upload a proof" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'payment-proofs');

drop policy if exists "admin can read proofs" on storage.objects;
create policy "admin can read proofs" on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-proofs' and public.is_admin());
