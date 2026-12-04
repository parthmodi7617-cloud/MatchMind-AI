create table if not exists public.fan_scores(room text not null,name text not null,score integer not null check(score>=0),primary key(room,name));
alter table public.fan_scores enable row level security;
revoke all on public.fan_scores from anon, authenticated;
grant all on public.fan_scores to service_role;
