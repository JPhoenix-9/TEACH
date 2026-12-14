-- Intentionally empty until operating costs and quantities have been approved.
create table private.activity_rates(
 singleton boolean primary key default true check(singleton),
 included integer not null check(included>0),
 materials integer not null check(materials>=0), ideas integer not null check(ideas>=0),
 substitute integer not null check(substitute>=0), plan integer not null check(plan>=0),
 revise integer not null check(revise>=0), trips integer not null check(trips>=0)
);
create table private.activity_months(
 owner_id uuid references auth.users(id) not null,
 month_start date not null, spent integer not null default 0 check(spent>=0),
 primary key(owner_id,month_start)
);
revoke all on private.activity_months,private.activity_rates from public,anon,authenticated;
create function public.activity_balance(p_action text default null,p_quote integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); period_start date:=date_trunc('month',now() at time zone 'UTC')::date;
 rates private.activity_rates%rowtype; costs jsonb; remaining integer; extra bigint;
 price integer; monthly_used integer; needed integer; pack record; take_count integer;
begin
 if uid is null or not exists(select from public.product_access where user_id=uid and product_key='activity-generator'
  and revoked_at is null and (paid_until is null or paid_until>now())) then raise exception 'subscription_required'; end if;
 select * into rates from private.activity_rates where singleton;
 if not found then return null; end if;
 costs:=to_jsonb(rates)-'singleton'-'included';
 perform pg_advisory_xact_lock(hashtextextended(uid::text||'activity_credit',0));
 select greatest(0,rates.included-coalesce((select spent from private.activity_months where owner_id=uid and month_start=period_start),0)) into remaining;
 select coalesce(sum(credits-used),0) into extra from public.activity_pack_orders where user_id=uid and paid_at is not null;
 if p_action is not null then
  price:=(costs->>p_action)::integer;
  if price is null or p_quote is distinct from price then raise exception 'invalid_quote'; end if;
  if price>remaining+extra then raise exception 'insufficient_credits'; end if;
  monthly_used:=least(price,remaining);
  insert into private.activity_months as m(owner_id,month_start,spent) values(uid,period_start,monthly_used)
   on conflict(owner_id,month_start) do update set spent=m.spent+excluded.spent;
  remaining:=remaining-monthly_used;
  needed:=price-monthly_used;
  extra:=extra-needed;
  if needed>0 then
   for pack in select id,credits-used as available from public.activity_pack_orders
    where user_id=uid and paid_at is not null and credits>used order by paid_at,id for update loop
    take_count:=least(pack.available,needed);
    update public.activity_pack_orders set used=used+take_count where id=pack.id;
    needed:=needed-take_count;
    exit when needed=0;
   end loop;
   if needed<>0 then raise exception 'insufficient_credits'; end if;
  end if;
 end if;
 return jsonb_build_object('included',remaining,'extra',extra,'costs',costs);
end;$$;
revoke all on function public.activity_balance(text,integer) from public,anon;
grant execute on function public.activity_balance(text,integer) to authenticated;
