create extension if not exists "pgcrypto";

create table public.songs (
  id                       uuid primary key default gen_random_uuid(),
  title                    text not null,
  artist                   text not null,
  title_normalized         text not null,
  artist_normalized        text not null,
  title_aliases            text[] not null default '{}',
  artist_aliases           text[] not null default '{}',
  year                     int not null,
  youtube_video_id         text not null,
  youtube_duration_sec     int not null,
  most_replayed_start_sec  int,
  most_replayed_end_sec    int,
  extra_quizzes            jsonb not null default '[]'::jsonb,
  genre                    text,
  popularity_rank          int,
  ost_info                 jsonb,
  source_data              jsonb not null default '{}'::jsonb,
  disabled                 boolean not null default false,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create unique index songs_video_id_idx on public.songs (youtube_video_id);
create index songs_year_idx on public.songs (year);
create index songs_title_norm_idx on public.songs (title_normalized);
create index songs_artist_norm_idx on public.songs (artist_normalized);
create index songs_title_aliases_gin on public.songs using gin (title_aliases);
create index songs_artist_aliases_gin on public.songs using gin (artist_aliases);

alter table public.songs enable row level security;

create policy "songs are readable by anyone"
  on public.songs for select
  using (true);

-- Writes only via service_role (no policy = no client writes).
