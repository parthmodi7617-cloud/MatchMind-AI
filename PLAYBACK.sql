create table if not exists public.fan_playback (
 room text primary key,
 host_hash text not null,
 cursor integer not null default 0 check(cursor between 0 and 2000),
 playing boolean not null default false,
 revision integer not null default 0
);
alter table public.fan_playback enable row level security;
revoke all on public.fan_playback from anon, authenticated;
grant select,insert,update on public.fan_playback to service_role;
