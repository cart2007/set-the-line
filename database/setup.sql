-- Leaderboard for Chalkhound (Supabase / Postgres).
-- The tables are closed to the public. Visitors can only call the two functions below.
create table if not exists public.players (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists players_name on public.players (lower(name));

create table if not exists public.scores (
  day date not null,
  player uuid not null references public.players on delete cascade,
  score int not null check (score between 0 and 1000),
  created_at timestamptz not null default now(),
  primary key (day, player)
);
create index if not exists scores_player on public.scores (player);

-- Words that can't appear in a name. Kept in the database, not in this public file.
create table if not exists public.blocked_words (word text primary key);

alter table public.players enable row level security;
alter table public.scores enable row level security;
alter table public.blocked_words enable row level security;

create or replace function public.submit_score(p_player uuid, p_name text, p_day date, p_score int)
returns json language plpgsql security definer set search_path = '' as $$
declare v_plain text; v_rank int; v_players int;
begin
  if p_player is null or p_name is null or p_name !~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,14}[A-Za-z0-9]$' then
    return json_build_object('ok', false, 'error', 'Use 3 to 16 letters or numbers, starting and ending with one.');
  end if;
  if p_score is null or p_score not between 0 and 1000 or p_day is null or p_day not between current_date - 3 and current_date + 1 then
    return json_build_object('ok', false, 'error', 'That score is too old to add.');
  end if;
  v_plain := translate(regexp_replace(lower(p_name), '[ _.-]', '', 'g'), '013457', 'oieast');
  if exists (select 1 from public.blocked_words w where position(w.word in v_plain) > 0) then
    return json_build_object('ok', false, 'error', 'That name isn''t allowed. Pick another.');
  end if;
  begin
    insert into public.players (id, name) values (p_player, p_name)
      on conflict (id) do update set name = excluded.name;
  exception when unique_violation then
    return json_build_object('ok', false, 'error', 'That name is taken. Pick another.');
  end;
  -- The first score of the day stands.
  insert into public.scores (day, player, score) values (p_day, p_player, p_score) on conflict do nothing;
  select count(*) into v_players from public.scores where day = p_day;
  select 1 + count(*) into v_rank from public.scores
    where day = p_day and score > (select score from public.scores where day = p_day and player = p_player);
  return json_build_object('ok', true, 'rank', v_rank, 'players', v_players);
end $$;

create or replace function public.leaderboard(p_board text, p_day date, p_player uuid)
returns json language sql stable security definer set search_path = '' as $$
  with sums as (
    select s.player, sum(s.score) as score, min(s.created_at) as at from public.scores s
    where p_board = 'all'
       or (p_board = 'week' and s.day between p_day - 6 and p_day)
       or (p_board = 'today' and s.day = p_day)
    group by s.player
  ), ranked as (
    select rank() over (order by score desc) as rank, p.name, score, at, coalesce(sums.player = p_player, false) as me
    from sums join public.players p on p.id = sums.player
  )
  select json_build_object(
    'rows', coalesce((select json_agg(json_build_object('rank', rank, 'name', name, 'score', score, 'me', me) order by rank, at)
                      from (select * from ranked order by rank, at limit 100) t), '[]'::json),
    'mine', (select json_build_object('rank', rank, 'name', name, 'score', score, 'me', true) from ranked where me limit 1))
$$;

revoke all on public.players, public.scores, public.blocked_words from anon, authenticated;
revoke execute on function public.submit_score(uuid, text, date, int), public.leaderboard(text, date, uuid) from public, authenticated;
grant execute on function public.submit_score(uuid, text, date, int), public.leaderboard(text, date, uuid) to anon;

-- Daily player counts. One anonymous row per browser per day, closed to the public.
create table if not exists public.visits (
  day date not null,
  visitor uuid not null,
  started_at timestamptz,
  finished_at timestamptz,
  first_seen timestamptz not null default now(),
  primary key (day, visitor)
);
create index if not exists visits_visitor on public.visits (visitor);
alter table public.visits enable row level security;
revoke all on public.visits from anon, authenticated;

create or replace function public.count_visit(p_visitor uuid, p_step text)
returns void language sql security definer set search_path = '' as $$
  insert into public.visits as v (day, visitor, started_at, finished_at)
  select (now() at time zone 'America/Chicago')::date, p_visitor,
         case when p_step in ('start','finish') then now() end,
         case when p_step = 'finish' then now() end
  where p_visitor is not null and p_step in ('visit','start','finish')
  on conflict (day, visitor) do update set
    started_at = coalesce(v.started_at, excluded.started_at),
    finished_at = coalesce(v.finished_at, excluded.finished_at);
$$;
revoke execute on function public.count_visit(uuid, text) from public, authenticated;
grant execute on function public.count_visit(uuid, text) to anon;
