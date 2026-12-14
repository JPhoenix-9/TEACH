-- Stripe subscription checkout reservations are private to the commerce service.
create table public.teach_recurring_orders (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.family_profiles(user_id),
 product text not null check(product in ('planner','activity-generator')),
 plan text not null,
 price_id text not null,
 created_at timestamptz not null default now(),
 session_id text unique,
 subscription_id text unique,
 customer_id text,
 paid_until timestamptz,
 closed_at timestamptz
);
create unique index teach_one_open_subscription on public.teach_recurring_orders(user_id,product) where closed_at is null;
alter table public.teach_recurring_orders enable row level security;
revoke all on public.teach_recurring_orders from public,anon,authenticated;
grant select,insert,update on public.teach_recurring_orders to service_role;

alter table public.product_access add column paid_until timestamptz;
create policy unexpired_product on public.product_access as restrictive for select to authenticated
 using (paid_until is null or paid_until > now());

create function public.reserve_recurring_order(p_user uuid,p_product text,p_plan text,p_price text)
returns public.teach_recurring_orders language plpgsql security invoker set search_path='' as $$
declare existing public.teach_recurring_orders;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if not exists(select from public.family_profiles where user_id=p_user and length(trim(parent_name))>0)
 then raise exception 'profile_required'; end if;
 select * into existing from public.teach_recurring_orders
 where user_id=p_user and product=p_product and closed_at is null for update;
 if found then return existing; end if;
 if (p_product='planner' and exists(select from public.planner_subscriptions where user_id=p_user and revoked_at is null and ends_at>now()))
 or exists(select from public.product_access where user_id=p_user and product_key=p_product and revoked_at is null and (paid_until is null or paid_until>now()))
 then raise exception 'already_owned'; end if;
 insert into public.teach_recurring_orders(user_id,product,plan,price_id)
 values(p_user,p_product,p_plan,p_price) returning * into existing;
 return existing;
end $$;

create function public.apply_recurring_term(p_order uuid,p_subscription text,p_customer text,p_price text,p_start timestamptz,p_end timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
declare item public.teach_recurring_orders;
begin
 select * into strict item from public.teach_recurring_orders where id=p_order for update;
 if item.price_id<>p_price or p_end<=p_start or p_start>now()+interval '5 minutes'
 or item.subscription_id<>p_subscription or item.customer_id<>p_customer then raise exception 'term_mismatch'; end if;
 if item.paid_until>=p_end or p_end<=now() then return; end if;
 update public.teach_recurring_orders set subscription_id=p_subscription,customer_id=p_customer,paid_until=p_end where id=p_order;
 if item.product='planner' then
  insert into public.planner_subscriptions as existing(user_id,starts_at,ends_at)
  values(item.user_id,p_start,p_end) on conflict(user_id) do update
  set starts_at=least(existing.starts_at,p_start),ends_at=p_end,revoked_at=null
  where existing.ends_at<p_end and (existing.revoked_at is null or existing.revoked_at<item.created_at);
 else
  insert into public.product_access as existing(user_id,product_key,paid_until)
  values(item.user_id,item.product,p_end) on conflict(user_id,product_key) do update
  set paid_until=p_end,revoked_at=null,granted_at=p_start
  where (existing.paid_until<p_end or existing.revoked_at is not null)
  and (existing.revoked_at is null or existing.revoked_at<item.created_at);
 end if;
end $$;
revoke all on function public.reserve_recurring_order(uuid,text,text,text),public.apply_recurring_term(uuid,text,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.reserve_recurring_order(uuid,text,text,text),public.apply_recurring_term(uuid,text,text,text,timestamptz,timestamptz) to service_role;

-- These two security-definer functions bypass the read policy. Preserve the
-- installed definitions and abort if either access predicate has changed.
do $$
declare target regprocedure; definition text; updated text;
begin
 foreach target in array array['private.porch_member()'::regprocedure,'public.reserve_activity_request()'::regprocedure] loop
  definition:=pg_get_functiondef(target);
  updated:=regexp_replace(definition,'(from public.product_access where [^;]*?revoked_at is null)',
   '\1 and (paid_until is null or paid_until>now())','i');
  if definition=updated then raise exception 'Review access predicate for %',target; end if;
  execute updated;
 end loop;
end $$;
