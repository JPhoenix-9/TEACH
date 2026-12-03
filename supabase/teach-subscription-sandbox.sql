-- Apply only to a fresh local TEACH test database after the base Planner and Activity SQL.
create table public.teach_sandbox_subscriptions (
  user_id uuid not null references public.family_profiles(user_id),
  product text not null check (product in ('activity-generator', 'planner')),
  subscription_id text not null unique,
  ends_at timestamptz not null,
  active boolean not null,
  primary key (user_id, product)
);
alter table public.teach_sandbox_subscriptions enable row level security;
revoke all on public.teach_sandbox_subscriptions from public, anon, authenticated;
grant select, insert, update on public.teach_sandbox_subscriptions to service_role;
grant select on public.teach_sandbox_subscriptions to authenticated;
create policy sandbox_subscription_owner on public.teach_sandbox_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

create function public.sync_teach_sandbox_subscription(
  p_family uuid, p_product text, p_subscription text,
  p_starts timestamptz, p_ends timestamptz, p_active boolean
) returns void language plpgsql security invoker set search_path = '' as $$
declare current_grant public.teach_sandbox_subscriptions;
begin
  if p_family is null or p_product is null or p_product not in ('activity-generator', 'planner')
    or p_subscription is null or p_subscription !~ '^sub_[A-Za-z0-9]+$'
    or p_starts is null or p_ends is null or p_ends <= p_starts or p_active is null then
    raise exception 'invalid test subscription';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_family::text || p_product, 0));
  select * into current_grant from public.teach_sandbox_subscriptions
    where user_id = p_family and product = p_product;
  if found then
    if current_grant.subscription_id <> p_subscription then
      if not p_active or (current_grant.active and current_grant.ends_at > now()) then return; end if;
    elsif current_grant.ends_at > p_ends then
      return;
    end if;
  else
    if not p_active then return; end if;
    if (p_product = 'planner' and exists (select from public.planner_subscriptions where user_id = p_family))
      or (p_product = 'activity-generator' and exists (
        select from public.product_access where user_id = p_family and product_key = p_product
      )) then raise exception 'test family already has an unmanaged grant'; end if;
  end if;
  insert into public.teach_sandbox_subscriptions values (p_family, p_product, p_subscription, p_ends, p_active)
    on conflict (user_id, product) do update set
      subscription_id = excluded.subscription_id, ends_at = excluded.ends_at, active = excluded.active;
  if p_product = 'planner' then
    insert into public.planner_subscriptions (user_id, starts_at, ends_at, revoked_at)
      values (p_family, p_starts, p_ends, case when not p_active then now() end)
      on conflict (user_id) do update set
        starts_at = excluded.starts_at, ends_at = excluded.ends_at, revoked_at = excluded.revoked_at;
  else
    insert into public.product_access (user_id, product_key, granted_at, revoked_at)
      values (p_family, p_product, p_starts, case when not p_active then now() end)
      on conflict (user_id, product_key) do update set revoked_at = excluded.revoked_at;
  end if;
end;
$$;
revoke all on function public.sync_teach_sandbox_subscription(uuid,text,text,timestamptz,timestamptz,boolean)
  from public, anon, authenticated;
grant execute on function public.sync_teach_sandbox_subscription(uuid,text,text,timestamptz,timestamptz,boolean) to service_role;

create or replace function public.has_activity_access() returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (
    select from public.product_access a
    left join public.teach_sandbox_subscriptions s on s.user_id = a.user_id and s.product = a.product_key
    where a.user_id = (select auth.uid()) and a.product_key = 'activity-generator' and a.revoked_at is null
      and (s.user_id is null or (s.active and s.ends_at > now()))
  );
$$;
