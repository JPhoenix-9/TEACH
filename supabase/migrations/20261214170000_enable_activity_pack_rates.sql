insert into private.activity_rates(included,materials,ideas,substitute,plan,revise,trips)
values (120,1,1,1,3,2,5) on conflict(singleton) do nothing;
