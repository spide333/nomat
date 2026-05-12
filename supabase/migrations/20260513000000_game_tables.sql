-- Phase 1 game tables.
-- All client writes are blocked by absence of policies; reads scoped by membership.

create table public.rooms (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  host_id             uuid,
  host_guest_session  text,
  type                text not null default 'private' check (type in ('private')),
  status              text not null default 'lobby' check (status in ('lobby','in_game','ended')),
  settings            jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  check (host_id is not null or host_guest_session is not null)
);
create index rooms_code_idx on public.rooms (code);
create index rooms_status_idx on public.rooms (status);

create table public.room_players (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid not null references public.rooms(id) on delete cascade,
  user_id           uuid,
  guest_session_id  text,
  display_name      text not null,
  is_ready          boolean not null default false,
  joined_at         timestamptz not null default now(),
  left_at           timestamptz,
  check (user_id is not null or guest_session_id is not null)
);
create index room_players_room_idx on public.room_players (room_id) where left_at is null;
create index room_players_guest_idx on public.room_players (guest_session_id) where guest_session_id is not null;

create table public.games (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.rooms(id) on delete cascade,
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  final_scores jsonb
);
create index games_room_idx on public.games (room_id);

create table public.rounds (
  id                       uuid primary key default gen_random_uuid(),
  game_id                  uuid not null references public.games(id) on delete cascade,
  round_index              int not null,
  song_id                  uuid not null references public.songs(id),
  snippet_start_sec        int not null,
  snippet_max_duration_sec int not null,
  started_at               timestamptz not null default now(),
  ended_at                 timestamptz,
  slot_winners             jsonb not null default '{"title":[],"artist":[]}'::jsonb,
  unique (game_id, round_index)
);
create index rounds_game_idx on public.rounds (game_id);

create table public.round_answers (
  id                  uuid primary key default gen_random_uuid(),
  round_id            uuid not null references public.rounds(id) on delete cascade,
  room_player_id      uuid not null references public.room_players(id) on delete cascade,
  slot                text not null check (slot in ('title','artist')),
  raw_input           text not null,
  matched             boolean not null,
  points_awarded      numeric(2,1) not null,
  server_received_at  timestamptz not null default now()
);
create index round_answers_round_idx on public.round_answers (round_id);
create index round_answers_player_idx on public.round_answers (room_player_id);

-- RLS
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.games enable row level security;
alter table public.rounds enable row level security;
alter table public.round_answers enable row level security;

-- For Phase 1 (guests, no auth), RLS for clients allows read of all rooms/games/rounds by code lookup.
-- All writes are server-side via service_role which bypasses RLS.
create policy "rooms readable by anyone" on public.rooms for select using (true);
create policy "room_players readable by anyone" on public.room_players for select using (true);
create policy "games readable by anyone" on public.games for select using (true);
create policy "rounds readable by anyone" on public.rounds for select using (true);
create policy "round_answers readable after round ends"
  on public.round_answers for select
  using (
    exists (select 1 from public.rounds r where r.id = round_answers.round_id and r.ended_at is not null)
  );
