create table public.teach_public_players(
 slot text primary key check(slot in ('blueprint','gap','5-shifts')),
 video_id uuid unique
);
insert into public.teach_public_players(slot) values ('blueprint'),('gap'),('5-shifts');
alter table public.teach_public_players enable row level security;
revoke all on public.teach_public_players from public,anon,authenticated;
grant select on public.teach_public_players to anon,authenticated;
grant update(video_id) on public.teach_public_players to authenticated;
create policy public_players on public.teach_public_players for select using(true);
create policy manage_players on public.teach_public_players for update to authenticated
using(exists(select from public.teach_administrators where user_id=(select auth.uid())))
with check(exists(select from public.teach_administrators where user_id=(select auth.uid())));
create function private.update_shifts_availability() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 update public.teach_webinars set ready=(new.video_id is not null) where slug='5-shifts';
 return new;
end;$$;
create trigger shifts_availability after update of video_id on public.teach_public_players
for each row when (new.slot='5-shifts') execute function private.update_shifts_availability();

create table public.activity_pack_orders(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 price_id text not null, credits integer not null check(credits>0),
 session_id text unique, created_at timestamptz not null default now(),
 paid_at timestamptz, expired_at timestamptz,
 used integer not null default 0 check(used>=0 and used<=credits)
);
create unique index activity_pack_pending on public.activity_pack_orders(user_id) where paid_at is null and expired_at is null;
alter table public.activity_pack_orders enable row level security;
revoke all on public.activity_pack_orders from public,anon,authenticated;
grant select,insert,update on public.activity_pack_orders to service_role;
grant select(credits,used,paid_at,user_id) on public.activity_pack_orders to authenticated;
create policy own_paid_packs on public.activity_pack_orders for select to authenticated using(user_id=(select auth.uid()) and paid_at is not null);
