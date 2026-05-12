-- Add a year-partitioned percentile column for song-pool difficulty filtering.
-- 0.0 = best rank within year, 1.0 = worst. Recomputed via the populate UPDATE below.

alter table public.songs
  add column if not exists popularity_percentile numeric(5,4);

-- Populate from existing popularity_rank. Songs with NULL popularity_rank stay NULL
-- and are excluded from song-pool difficulty filters.
update public.songs s
set popularity_percentile = sub.pr
from (
  select id,
         percent_rank() over (partition by year order by popularity_rank asc) as pr
  from public.songs
  where popularity_rank is not null
) sub
where s.id = sub.id;

create index if not exists songs_year_percentile_idx
  on public.songs (year, popularity_percentile)
  where popularity_percentile is not null;
