-- تيميكا: دفعة إضافات المتجر
-- شغّل الملف ده بعد schema.sql

-- حقول المنتج اللي المتجر الحقيقي محتاجها
alter table public.products add column if not exists stock integer;
alter table public.products add column if not exists short_desc text;
alter table public.products add column if not exists long_desc text;
alter table public.products add column if not exists delivery_days integer not null default 3;

-- صور المنتجات: قراءة عامة، وكتابة للإدارة بس
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "product images are public" on storage.objects;
create policy "product images are public" on storage.objects
  for select to anon, authenticated using (bucket_id = 'product-images');

drop policy if exists "admin uploads product images" on storage.objects;
create policy "admin uploads product images" on storage.objects
  for insert to authenticated with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "admin updates product images" on storage.objects;
create policy "admin updates product images" on storage.objects
  for update to authenticated using (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "admin deletes product images" on storage.objects;
create policy "admin deletes product images" on storage.objects
  for delete to authenticated using (bucket_id = 'product-images' and public.is_admin());

-- منع طلب كمية أكبر من المخزون، على مستوى قاعدة البيانات
create or replace function public.check_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  it jsonb;
  pid uuid;
  qty int;
  avail int;
begin
  for it in select * from jsonb_array_elements(new.items) loop
    begin
      pid := (it->>'id')::uuid;
    exception when others then
      continue;
    end;
    qty := coalesce((it->>'qty')::int, 0);
    select p.stock into avail from public.products p where p.id = pid;
    if avail is not null and qty > avail then
      raise exception 'الكمية المطلوبة من "%" أكبر من المتاح (% فقط)', coalesce(it->>'name', ''), avail;
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists orders_check_stock on public.orders;
create trigger orders_check_stock
  before insert on public.orders
  for each row execute function public.check_stock();

-- تتبع الطلب برقم الطلب + آخر ٦ أرقام من الموبايل
create or replace function public.order_lookup(p_order_no text, p_phone text)
returns table(order_no text, status text, total numeric, created_at timestamptz)
language sql
security definer
set search_path = public
as $$
  select o.order_no, o.status, o.total, o.created_at
  from public.orders o
  where upper(trim(o.order_no)) = upper(trim(p_order_no))
    and right(regexp_replace(o.phone, '\D', '', 'g'), 6) = right(regexp_replace(p_phone, '\D', '', 'g'), 6)
  limit 1;
$$;

grant execute on function public.order_lookup(text, text) to anon, authenticated;
