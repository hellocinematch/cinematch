-- Saved circle title list (7.0.201).
--
-- Each circle keeps one row per published title. Opening the circle reads that
-- list instead of gathering every share and rating to discover which titles
-- belong there. Circle scores, rater counts, the viewer score, and the
-- Cinemastro average are still calculated when the circle opens, because the
-- same title can have a different rating in another circle.
--
-- The saved row does not store a rating, a poster path, or a title name.
--
-- Do not supabase db push. Apply this file on its own. This change does not
-- apply it.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table if not exists public.circle_saved_titles (
  circle_id uuid not null references public.circles (id) on delete cascade,
  media_type text not null,
  tmdb_id integer not null,
  last_activity_at timestamptz,
  last_rated_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint circle_saved_titles_pkey primary key (circle_id, media_type, tmdb_id),
  constraint circle_saved_titles_media_type_chk check (media_type in ('movie', 'tv'))
);

comment on table public.circle_saved_titles is
  'Titles published to a circle. One row per circle and title. No ratings and no poster path. last_activity_at orders Recent. last_rated_at orders All.';

comment on column public.circle_saved_titles.last_activity_at is
  'max(greatest(ratings_effective.rated_at, rating_circle_shares.created_at)) for published scores in this circle.';

comment on column public.circle_saved_titles.last_rated_at is
  'max(ratings_effective.rated_at) for published scores in this circle.';

create index if not exists circle_saved_titles_activity_idx
  on public.circle_saved_titles (circle_id, last_activity_at desc nulls last);

create index if not exists circle_saved_titles_rated_idx
  on public.circle_saved_titles (circle_id, last_rated_at desc nulls last);

alter table public.circle_saved_titles enable row level security;

drop policy if exists "circle_saved_titles select member" on public.circle_saved_titles;
create policy "circle_saved_titles select member"
  on public.circle_saved_titles for select
  to authenticated
  using (public.is_circle_member(circle_id));

revoke all on table public.circle_saved_titles from public;
revoke all on table public.circle_saved_titles from anon;
grant select on table public.circle_saved_titles to authenticated;

-- ---------------------------------------------------------------------------
-- Keep one saved row current
-- ---------------------------------------------------------------------------

create or replace function public.refresh_circle_saved_title(
  p_circle_id uuid,
  p_media_type text,
  p_tmdb_id integer
)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_media text := case when p_media_type = 'tv' then 'tv' else 'movie' end;
  v_activity timestamptz;
  v_rated timestamptz;
  v_published boolean;
begin
  if p_circle_id is null or p_tmdb_id is null then
    return;
  end if;

  select
    count(*) > 0,
    max(greatest(r.rated_at, sh.created_at)),
    max(r.rated_at)
  into v_published, v_activity, v_rated
  from public.rating_circle_shares sh
  inner join public.circle_members cm
    on cm.circle_id = sh.circle_id
   and cm.user_id = sh.user_id
  inner join public.ratings_effective r
    on r.user_id = sh.user_id
   and r.media_type = sh.media_type
   and r.tmdb_id = sh.tmdb_id
  where sh.circle_id = p_circle_id
    and sh.media_type = v_media
    and sh.tmdb_id = p_tmdb_id;

  if not coalesce(v_published, false) then
    delete from public.circle_saved_titles
    where circle_id = p_circle_id
      and media_type = v_media
      and tmdb_id = p_tmdb_id;
    return;
  end if;

  insert into public.circle_saved_titles (
    circle_id, media_type, tmdb_id, last_activity_at, last_rated_at, updated_at
  )
  values (
    p_circle_id, v_media, p_tmdb_id, v_activity, v_rated, now()
  )
  on conflict (circle_id, media_type, tmdb_id) do update
    set last_activity_at = excluded.last_activity_at,
        last_rated_at = excluded.last_rated_at,
        updated_at = now();
end;
$$;

comment on function public.refresh_circle_saved_title(uuid, text, integer) is
  'Insert, update, or remove one saved circle title from current published scores. Stores no rating.';

revoke all on function public.refresh_circle_saved_title(uuid, text, integer) from public;
revoke all on function public.refresh_circle_saved_title(uuid, text, integer) from anon;
revoke all on function public.refresh_circle_saved_title(uuid, text, integer) from authenticated;

create or replace function public.refresh_circle_saved_titles_for_user_title(
  p_user_id uuid,
  p_media_type text,
  p_tmdb_id integer
)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_circle uuid;
begin
  if p_user_id is null or p_tmdb_id is null then
    return;
  end if;

  for v_circle in
    select sh.circle_id
    from public.rating_circle_shares sh
    where sh.user_id = p_user_id
      and sh.media_type = case when p_media_type = 'tv' then 'tv' else 'movie' end
      and sh.tmdb_id = p_tmdb_id
  loop
    perform public.refresh_circle_saved_title(v_circle, p_media_type, p_tmdb_id);
  end loop;
end;
$$;

revoke all on function public.refresh_circle_saved_titles_for_user_title(uuid, text, integer) from public;
revoke all on function public.refresh_circle_saved_titles_for_user_title(uuid, text, integer) from anon;
revoke all on function public.refresh_circle_saved_titles_for_user_title(uuid, text, integer) from authenticated;

-- Publish or unpublish: the share row is the event that adds or removes a title.
create or replace function public.circle_saved_titles_on_share()
returns trigger
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_circle_saved_title(old.circle_id, old.media_type, old.tmdb_id);
    return old;
  end if;

  perform public.refresh_circle_saved_title(new.circle_id, new.media_type, new.tmdb_id);
  if tg_op = 'UPDATE'
     and (
       old.circle_id is distinct from new.circle_id
       or old.media_type is distinct from new.media_type
       or old.tmdb_id is distinct from new.tmdb_id
     ) then
    perform public.refresh_circle_saved_title(old.circle_id, old.media_type, old.tmdb_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_circle_saved_titles_on_share on public.rating_circle_shares;
create trigger trg_circle_saved_titles_on_share
  after insert or update or delete on public.rating_circle_shares
  for each row
  execute function public.circle_saved_titles_on_share();

-- A re-rate or a cleared score changes activity time, or removes the title
-- when no published score remains.
create or replace function public.circle_saved_titles_on_rating()
returns trigger
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_user uuid;
  v_media text;
  v_tmdb integer;
  v_circle uuid;
begin
  if tg_op = 'DELETE' then
    v_user := old.user_id;
    v_media := old.media_type;
    v_tmdb := old.tmdb_id;
    for v_circle in
      select s.circle_id
      from public.circle_saved_titles s
      where s.media_type = v_media
        and s.tmdb_id = v_tmdb
        and exists (
          select 1
          from public.circle_members cm
          where cm.circle_id = s.circle_id
            and cm.user_id = v_user
        )
    loop
      perform public.refresh_circle_saved_title(v_circle, v_media, v_tmdb);
    end loop;
    return old;
  end if;

  perform public.refresh_circle_saved_titles_for_user_title(new.user_id, new.media_type, new.tmdb_id);
  return new;
end;
$$;

drop trigger if exists trg_circle_saved_titles_on_rating on public.ratings;
create trigger trg_circle_saved_titles_on_rating
  after insert or update or delete on public.ratings
  for each row
  execute function public.circle_saved_titles_on_rating();

-- Season scores can change ratings_effective without rewriting a whole-show row.
create or replace function public.circle_saved_titles_on_season_rating()
returns trigger
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_user uuid;
  v_tmdb integer;
begin
  if tg_op = 'DELETE' then
    v_user := old.user_id;
    v_tmdb := old.tmdb_id;
    perform public.refresh_circle_saved_titles_for_user_title(v_user, 'tv', v_tmdb);
    perform public.circle_saved_titles_refresh_member_title(v_user, 'tv', v_tmdb);
    return old;
  end if;

  perform public.refresh_circle_saved_titles_for_user_title(new.user_id, 'tv', new.tmdb_id);
  return new;
end;
$$;

-- After a season score is removed, shares may already be gone. Refresh any
-- saved row for that show in circles this person still belongs to.
create or replace function public.circle_saved_titles_refresh_member_title(
  p_user_id uuid,
  p_media_type text,
  p_tmdb_id integer
)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_circle uuid;
  v_media text := case when p_media_type = 'tv' then 'tv' else 'movie' end;
begin
  for v_circle in
    select s.circle_id
    from public.circle_saved_titles s
    inner join public.circle_members cm
      on cm.circle_id = s.circle_id
     and cm.user_id = p_user_id
    where s.media_type = v_media
      and s.tmdb_id = p_tmdb_id
  loop
    perform public.refresh_circle_saved_title(v_circle, v_media, p_tmdb_id);
  end loop;
end;
$$;

revoke all on function public.circle_saved_titles_refresh_member_title(uuid, text, integer) from public;
revoke all on function public.circle_saved_titles_refresh_member_title(uuid, text, integer) from anon;
revoke all on function public.circle_saved_titles_refresh_member_title(uuid, text, integer) from authenticated;

drop trigger if exists trg_circle_saved_titles_on_season_rating on public.season_ratings;
create trigger trg_circle_saved_titles_on_season_rating
  after insert or update or delete on public.season_ratings
  for each row
  execute function public.circle_saved_titles_on_season_rating();

-- Leaving a circle deletes that person's shares. Refresh covers titles whose
-- share delete already ran, and any saved row left behind.
create or replace function public.circle_saved_titles_on_member_leave()
returns trigger
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_row record;
begin
  for v_row in
    select s.media_type, s.tmdb_id
    from public.circle_saved_titles s
    where s.circle_id = old.circle_id
  loop
    perform public.refresh_circle_saved_title(old.circle_id, v_row.media_type, v_row.tmdb_id);
  end loop;
  return old;
end;
$$;

drop trigger if exists trg_circle_saved_titles_on_member_leave on public.circle_members;
create trigger trg_circle_saved_titles_on_member_leave
  after delete on public.circle_members
  for each row
  execute function public.circle_saved_titles_on_member_leave();

-- ---------------------------------------------------------------------------
-- Backfill from titles already published
-- ---------------------------------------------------------------------------

insert into public.circle_saved_titles (
  circle_id, media_type, tmdb_id, last_activity_at, last_rated_at, updated_at
)
select
  sh.circle_id,
  r.media_type,
  r.tmdb_id,
  max(greatest(r.rated_at, sh.created_at)),
  max(r.rated_at),
  now()
from public.rating_circle_shares sh
inner join public.circle_members cm
  on cm.circle_id = sh.circle_id
 and cm.user_id = sh.user_id
inner join public.ratings_effective r
  on r.user_id = sh.user_id
 and r.media_type = sh.media_type
 and r.tmdb_id = sh.tmdb_id
group by sh.circle_id, r.media_type, r.tmdb_id
on conflict (circle_id, media_type, tmdb_id) do update
  set last_activity_at = excluded.last_activity_at,
      last_rated_at = excluded.last_rated_at,
      updated_at = now();

-- ---------------------------------------------------------------------------
-- Read helpers: saved titles, then scores for the titles being shown
-- ---------------------------------------------------------------------------

create or replace function public.circle_saved_titles_still_published(
  p_circle_id uuid,
  p_archived_at timestamptz
)
returns table (
  media_type text,
  tmdb_id integer,
  last_activity_at timestamptz,
  last_rated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.media_type,
    s.tmdb_id,
    s.last_activity_at,
    s.last_rated_at
  from public.circle_saved_titles s
  where s.circle_id = p_circle_id
    and exists (
      select 1
      from public.rating_circle_shares sh
      inner join public.circle_members cm
        on cm.circle_id = sh.circle_id
       and cm.user_id = sh.user_id
      inner join public.ratings_effective r
        on r.user_id = sh.user_id
       and r.media_type = sh.media_type
       and r.tmdb_id = sh.tmdb_id
      where sh.circle_id = s.circle_id
        and sh.media_type = s.media_type
        and sh.tmdb_id = s.tmdb_id
        and (
          p_archived_at is null
          or (r.rated_at is not null and r.rated_at < p_archived_at)
        )
    );
$$;

revoke all on function public.circle_saved_titles_still_published(uuid, timestamptz) from public;
revoke all on function public.circle_saved_titles_still_published(uuid, timestamptz) from anon;
revoke all on function public.circle_saved_titles_still_published(uuid, timestamptz) from authenticated;

create or replace function public.circle_scores_for_saved_titles(
  p_circle_id uuid,
  p_uid uuid,
  p_archived_at timestamptz,
  p_titles jsonb
)
returns table (
  media_type text,
  tmdb_id integer,
  distinct_circle_raters integer,
  group_rating numeric,
  last_rated_at timestamptz,
  last_activity_at timestamptz,
  viewer_score numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with wanted as (
    select
      case when x.media_type = 'tv' then 'tv' else 'movie' end as media_type,
      x.tmdb_id
    from jsonb_to_recordset(coalesce(p_titles, '[]'::jsonb)) as x(media_type text, tmdb_id integer)
    where x.tmdb_id is not null
  ),
  base as (
    select
      r.user_id,
      r.media_type,
      r.tmdb_id,
      r.score,
      r.rated_at,
      greatest(r.rated_at, sh.created_at) as activity_at
    from wanted w
    inner join public.rating_circle_shares sh
      on sh.circle_id = p_circle_id
     and sh.media_type = w.media_type
     and sh.tmdb_id = w.tmdb_id
    inner join public.circle_members cm
      on cm.circle_id = sh.circle_id
     and cm.user_id = sh.user_id
    inner join public.ratings_effective r
      on r.user_id = sh.user_id
     and r.media_type = sh.media_type
     and r.tmdb_id = sh.tmdb_id
    where (
      p_archived_at is null
      or (r.rated_at is not null and r.rated_at < p_archived_at)
    )
  )
  select
    b.media_type,
    b.tmdb_id,
    count(distinct b.user_id)::int as distinct_circle_raters,
    round(avg(b.score)::numeric, 1) as group_rating,
    max(b.rated_at) as last_rated_at,
    max(b.activity_at) as last_activity_at,
    (
      select r2.score
      from public.ratings_effective r2
      inner join public.rating_circle_shares vsh
        on vsh.user_id = r2.user_id
       and vsh.media_type = r2.media_type
       and vsh.tmdb_id = r2.tmdb_id
       and vsh.circle_id = p_circle_id
      where r2.user_id = p_uid
        and r2.media_type = b.media_type
        and r2.tmdb_id = b.tmdb_id
      limit 1
    ) as viewer_score
  from base b
  group by b.media_type, b.tmdb_id;
$$;

revoke all on function public.circle_scores_for_saved_titles(uuid, uuid, timestamptz, jsonb) from public;
revoke all on function public.circle_scores_for_saved_titles(uuid, uuid, timestamptz, jsonb) from anon;
revoke all on function public.circle_scores_for_saved_titles(uuid, uuid, timestamptz, jsonb) from authenticated;

-- ---------------------------------------------------------------------------
-- Recent: read the saved list, then score the page
-- ---------------------------------------------------------------------------

create or replace function public.get_circle_rated_strip(
  p_circle_id uuid,
  p_limit int default 10,
  p_offset int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_member_count int;
  v_archived_at timestamptz;
  v_titles jsonb;
  v_total int;
  v_off int;
  v_eff int;
  v_returned int;
  v_has_more boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select count(*)::int
    into v_member_count
  from public.circle_members
  where circle_id = p_circle_id;

  if not exists (
    select 1
    from public.circle_members cm
    where cm.circle_id = p_circle_id
      and cm.user_id = v_uid
  ) then
    raise exception 'not a member of this circle';
  end if;

  if v_member_count < 2 then
    return jsonb_build_object(
      'member_count', v_member_count,
      'gated', true,
      'titles', '[]'::jsonb,
      'total_eligible', 0,
      'has_more', false
    );
  end if;

  select c.archived_at into v_archived_at
  from public.circles c
  where c.id = p_circle_id;

  v_off := greatest(coalesce(p_offset, 0), 0);
  v_eff := case
    when v_off >= 20 then 0
    else least(greatest(coalesce(p_limit, 10), 1), 20 - v_off)
  end;

  with
  saved as (
    select
      s.media_type,
      s.tmdb_id,
      s.last_activity_at
    from public.circle_saved_titles_still_published(p_circle_id, v_archived_at) s
  ),
  numbered as (
    select
      sv.media_type,
      sv.tmdb_id,
      row_number() over (
        order by sv.last_activity_at desc nulls last, sv.tmdb_id desc
      ) as rn
    from saved sv
  ),
  counted as (
    select (select count(*)::int from numbered) as total_eligible
  ),
  page as (
    select n.*
    from numbered n
    where n.rn > v_off
      and n.rn <= v_off + v_eff
  ),
  page_titles as (
    select coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('tmdb_id', p.tmdb_id, 'media_type', p.media_type)
        )
        from page p
      ),
      '[]'::jsonb
    ) as j
  ),
  scored as (
    select sc.*
    from page_titles pt
    cross join lateral public.circle_scores_for_saved_titles(
      p_circle_id, v_uid, v_archived_at, pt.j
    ) sc
  ),
  page_scored as (
    select
      p.rn,
      sc.media_type,
      sc.tmdb_id,
      sc.distinct_circle_raters,
      case when sc.distinct_circle_raters >= 2 then 'together' else 'solo' end as section,
      sc.group_rating,
      sc.last_activity_at,
      sc.viewer_score
    from page p
    inner join scored sc
      on sc.media_type = p.media_type
     and sc.tmdb_id = p.tmdb_id
  ),
  page_payload_page as (
    select coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('tmdb_id', d.tmdb_id, 'media_type', d.media_type)
        )
        from (select distinct p.media_type, p.tmdb_id from page_scored p) d
      ),
      '[]'::jsonb
    ) as j
  ),
  site_avgs_page as (
    select
      ga.tmdb_id,
      ga.media_type::text as media_type,
      ga.avg_score
    from page_payload_page sp
    cross join lateral public.get_cinemastro_title_avgs(sp.j) ga
  ),
  page_enriched as (
    select
      p.media_type,
      p.tmdb_id,
      p.section,
      p.distinct_circle_raters,
      p.group_rating,
      case
        when sa.avg_score is not null
          then round(sa.avg_score::numeric, 1)
        else null
      end as site_rating,
      p.last_activity_at,
      p.viewer_score,
      p.rn
    from page_scored p
    left join site_avgs_page sa
      on sa.media_type = p.media_type
     and sa.tmdb_id = p.tmdb_id
  )
  select
    c.total_eligible,
    coalesce(
      (
        select jsonb_agg(row_obj order by ord)
        from (
          select
            jsonb_build_object(
              'media_type', pe.media_type,
              'tmdb_id', pe.tmdb_id,
              'section', pe.section,
              'distinct_circle_raters', pe.distinct_circle_raters,
              'group_rating', pe.group_rating,
              'site_rating', pe.site_rating,
              'last_activity_at', pe.last_activity_at,
              'viewer_score', pe.viewer_score
            ) as row_obj,
            pe.rn as ord
          from page_enriched pe
        ) ordered_rows
      ),
      '[]'::jsonb
    ),
    (select count(*)::int from page_enriched)
  into v_total, v_titles, v_returned
  from counted c;

  if v_total is null then
    v_total := 0;
  end if;

  v_has_more := (v_off + coalesce(v_returned, 0)) < least(coalesce(v_total, 0), 20);

  return jsonb_build_object(
    'member_count', v_member_count,
    'gated', false,
    'titles', coalesce(v_titles, '[]'::jsonb),
    'total_eligible', coalesce(v_total, 0),
    'has_more', v_has_more
  );
end;
$$;

comment on function public.get_circle_rated_strip(uuid, int, int) is
  'Circle strip: reads circle_saved_titles, then calculates this circle''s ratings for the page.';

alter function public.get_circle_rated_strip(uuid, int, int) set statement_timeout = '120s';

revoke all on function public.get_circle_rated_strip(uuid, int, int) from public;
revoke all on function public.get_circle_rated_strip(uuid, int, int) from anon;
grant execute on function public.get_circle_rated_strip(uuid, int, int) to authenticated;

-- ---------------------------------------------------------------------------
-- All: read the saved list, then score the page
-- ---------------------------------------------------------------------------

create or replace function public.get_circle_rated_all_grid(
  p_circle_id uuid,
  p_limit int default 10,
  p_offset int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_member_count int;
  v_archived_at timestamptz;
  v_titles jsonb;
  v_total int;
  v_off int;
  v_eff int;
  v_returned int;
  v_has_more boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select count(*)::int
    into v_member_count
  from public.circle_members
  where circle_id = p_circle_id;

  if not exists (
    select 1
    from public.circle_members cm
    where cm.circle_id = p_circle_id
      and cm.user_id = v_uid
  ) then
    raise exception 'not a member of this circle';
  end if;

  if v_member_count < 2 then
    return jsonb_build_object(
      'member_count', v_member_count,
      'gated', true,
      'titles', '[]'::jsonb,
      'total_eligible', 0,
      'has_more', false
    );
  end if;

  select c.archived_at into v_archived_at
  from public.circles c
  where c.id = p_circle_id;

  v_off := greatest(coalesce(p_offset, 0), 0);
  v_eff := least(greatest(coalesce(p_limit, 10), 1), 50);

  with
  saved as (
    select
      s.media_type,
      s.tmdb_id,
      s.last_rated_at
    from public.circle_saved_titles_still_published(p_circle_id, v_archived_at) s
  ),
  numbered as (
    select
      sv.media_type,
      sv.tmdb_id,
      row_number() over (
        order by sv.last_rated_at desc nulls last, sv.tmdb_id desc
      ) as rn
    from saved sv
  ),
  counted as (
    select (select count(*)::int from numbered) as total_eligible
  ),
  page as (
    select n.*
    from numbered n
    where n.rn > v_off
      and n.rn <= v_off + v_eff
  ),
  page_titles as (
    select coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('tmdb_id', p.tmdb_id, 'media_type', p.media_type)
        )
        from page p
      ),
      '[]'::jsonb
    ) as j
  ),
  scored as (
    select sc.*
    from page_titles pt
    cross join lateral public.circle_scores_for_saved_titles(
      p_circle_id, v_uid, v_archived_at, pt.j
    ) sc
  ),
  page_scored as (
    select
      p.rn,
      sc.media_type,
      sc.tmdb_id,
      sc.distinct_circle_raters,
      case when sc.distinct_circle_raters >= 2 then 'together' else 'solo' end as section,
      sc.group_rating,
      sc.last_rated_at,
      sc.viewer_score
    from page p
    inner join scored sc
      on sc.media_type = p.media_type
     and sc.tmdb_id = p.tmdb_id
  ),
  page_payload_page as (
    select coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('tmdb_id', d.tmdb_id, 'media_type', d.media_type)
        )
        from (select distinct p.media_type, p.tmdb_id from page_scored p) d
      ),
      '[]'::jsonb
    ) as j
  ),
  site_avgs_page as (
    select
      ga.tmdb_id,
      ga.media_type::text as media_type,
      ga.avg_score
    from page_payload_page sp
    cross join lateral public.get_cinemastro_title_avgs(sp.j) ga
  ),
  page_enriched as (
    select
      p.media_type,
      p.tmdb_id,
      p.section,
      p.distinct_circle_raters,
      p.group_rating,
      case
        when sa.avg_score is not null
          then round(sa.avg_score::numeric, 1)
        else null
      end as site_rating,
      p.last_rated_at as last_at,
      p.viewer_score,
      p.rn
    from page_scored p
    left join site_avgs_page sa
      on sa.media_type = p.media_type
     and sa.tmdb_id = p.tmdb_id
  )
  select
    c.total_eligible,
    coalesce(
      (
        select jsonb_agg(row_obj order by ord)
        from (
          select
            jsonb_build_object(
              'media_type', pe.media_type,
              'tmdb_id', pe.tmdb_id,
              'section', pe.section,
              'distinct_circle_raters', pe.distinct_circle_raters,
              'group_rating', pe.group_rating,
              'site_rating', pe.site_rating,
              'last_activity_at', pe.last_at,
              'viewer_score', pe.viewer_score
            ) as row_obj,
            pe.rn as ord
          from page_enriched pe
        ) ordered_rows
      ),
      '[]'::jsonb
    ),
    (select count(*)::int from page_enriched)
  into v_total, v_titles, v_returned
  from counted c;

  if v_total is null then
    v_total := 0;
  end if;

  v_has_more := (v_off + coalesce(v_returned, 0)) < coalesce(v_total, 0);

  return jsonb_build_object(
    'member_count', v_member_count,
    'gated', false,
    'titles', coalesce(v_titles, '[]'::jsonb),
    'total_eligible', coalesce(v_total, 0),
    'has_more', v_has_more
  );
end;
$$;

comment on function public.get_circle_rated_all_grid(uuid, int, int) is
  'Circle grid: reads circle_saved_titles, then calculates this circle''s ratings for the page.';

alter function public.get_circle_rated_all_grid(uuid, int, int) set statement_timeout = '120s';

revoke all on function public.get_circle_rated_all_grid(uuid, int, int) from public;
revoke all on function public.get_circle_rated_all_grid(uuid, int, int) from anon;
grant execute on function public.get_circle_rated_all_grid(uuid, int, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Top: read the saved list, calculate ratings, then sort
-- ---------------------------------------------------------------------------

create or replace function public.get_circle_rated_top_grid(
  p_circle_id uuid,
  p_limit int default 10,
  p_offset int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_member_count int;
  v_archived_at timestamptz;
  v_titles jsonb;
  v_total int;
  v_off int;
  v_eff int;
  v_returned int;
  v_has_more boolean;
  v_cap int := 25;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select count(*)::int
    into v_member_count
  from public.circle_members
  where circle_id = p_circle_id;

  if not exists (
    select 1
    from public.circle_members cm
    where cm.circle_id = p_circle_id
      and cm.user_id = v_uid
  ) then
    raise exception 'not a member of this circle';
  end if;

  if v_member_count < 2 then
    return jsonb_build_object(
      'member_count', v_member_count,
      'gated', true,
      'titles', '[]'::jsonb,
      'total_eligible', 0,
      'has_more', false
    );
  end if;

  select c.archived_at into v_archived_at
  from public.circles c
  where c.id = p_circle_id;

  v_off := greatest(coalesce(p_offset, 0), 0);
  v_eff := case
    when v_off >= v_cap then 0
    else least(
      least(greatest(coalesce(p_limit, 10), 1), 50),
      v_cap - v_off
    )
  end;

  with
  saved as (
    select
      s.media_type,
      s.tmdb_id
    from public.circle_saved_titles_still_published(p_circle_id, v_archived_at) s
  ),
  saved_titles as (
    select coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('tmdb_id', s.tmdb_id, 'media_type', s.media_type)
        )
        from saved s
      ),
      '[]'::jsonb
    ) as j
  ),
  scored as (
    select sc.*
    from saved_titles st
    cross join lateral public.circle_scores_for_saved_titles(
      p_circle_id, v_uid, v_archived_at, st.j
    ) sc
  ),
  viewer as (
    select
      sc.media_type,
      sc.tmdb_id,
      case when sc.distinct_circle_raters >= 2 then 'together' else 'solo' end as section,
      sc.distinct_circle_raters as distinct_raters,
      sc.group_rating,
      sc.last_rated_at as last_at,
      sc.viewer_score
    from scored sc
  ),
  ranked as (
    select
      vw.*,
      row_number() over (
        order by
          vw.group_rating desc nulls last,
          vw.distinct_raters desc,
          vw.last_at desc nulls last
      ) as score_rn
    from viewer vw
  ),
  capped as (
    select * from ranked s where s.score_rn <= v_cap
  ),
  counted as (
    select (select count(*)::int from capped) as total_eligible
  ),
  numbered as (
    select
      c.*,
      row_number() over (order by c.score_rn) as rn
    from capped c
  ),
  page as (
    select n.*
    from numbered n
    where n.rn > v_off
      and n.rn <= v_off + v_eff
  ),
  page_payload_page as (
    select coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('tmdb_id', d.tmdb_id, 'media_type', d.media_type)
        )
        from (select distinct p.media_type, p.tmdb_id from page p) d
      ),
      '[]'::jsonb
    ) as j
  ),
  site_avgs_page as (
    select
      ga.tmdb_id,
      ga.media_type::text as media_type,
      ga.avg_score
    from page_payload_page sp
    cross join lateral public.get_cinemastro_title_avgs(sp.j) ga
  ),
  page_enriched as (
    select
      p.media_type,
      p.tmdb_id,
      p.section,
      p.distinct_raters,
      p.group_rating,
      case
        when sa.avg_score is not null
          then round(sa.avg_score::numeric, 1)
        else null
      end as site_rating,
      p.last_at,
      p.viewer_score,
      p.rn
    from page p
    left join site_avgs_page sa
      on sa.media_type = p.media_type
     and sa.tmdb_id = p.tmdb_id
  )
  select
    c.total_eligible,
    coalesce(
      (
        select jsonb_agg(row_obj order by ord)
        from (
          select
            jsonb_build_object(
              'media_type', pe.media_type,
              'tmdb_id', pe.tmdb_id,
              'section', pe.section,
              'distinct_circle_raters', pe.distinct_raters,
              'group_rating', pe.group_rating,
              'site_rating', pe.site_rating,
              'last_activity_at', pe.last_at,
              'viewer_score', pe.viewer_score
            ) as row_obj,
            pe.rn as ord
          from page_enriched pe
        ) ordered_rows
      ),
      '[]'::jsonb
    ),
    (select count(*)::int from page_enriched)
  into v_total, v_titles, v_returned
  from counted c;

  if v_total is null then
    v_total := 0;
  end if;

  v_has_more := (v_off + coalesce(v_returned, 0)) < least(coalesce(v_total, 0), v_cap);

  return jsonb_build_object(
    'member_count', v_member_count,
    'gated', false,
    'titles', coalesce(v_titles, '[]'::jsonb),
    'total_eligible', coalesce(v_total, 0),
    'has_more', v_has_more
  );
end;
$$;

comment on function public.get_circle_rated_top_grid(uuid, int, int) is
  'Circle grid: reads circle_saved_titles, calculates this circle''s ratings, then keeps the top 25.';

alter function public.get_circle_rated_top_grid(uuid, int, int) set statement_timeout = '120s';

revoke all on function public.get_circle_rated_top_grid(uuid, int, int) from public;
revoke all on function public.get_circle_rated_top_grid(uuid, int, int) from anon;
grant execute on function public.get_circle_rated_top_grid(uuid, int, int) to authenticated;
