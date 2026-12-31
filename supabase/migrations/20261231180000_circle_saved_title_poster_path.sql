-- Saved circle title poster path (7.0.202).
--
-- Adds poster_path to circle_saved_titles. Opening a circle returns that path
-- so the poster can load without a TMDB title lookup. A missing path still
-- falls back to the current TMDB lookup.
--
-- Backfill of existing saved titles is only in this file. Do not run it here.
-- Do not supabase db push. Staging already has 20261231120000_circle_saved_titles.sql.

alter table public.circle_saved_titles
  add column if not exists poster_path text;

comment on column public.circle_saved_titles.poster_path is
  'TMDB poster path, such as /abc.jpg. Null until a publish or the backfill in this file stores one.';

alter table public.circle_saved_titles
  drop constraint if exists circle_saved_titles_poster_path_chk;
alter table public.circle_saved_titles
  add constraint circle_saved_titles_poster_path_chk
  check (
    poster_path is null
    or (
      poster_path like '/%'
      and char_length(poster_path) between 2 and 200
      and poster_path !~ '\s'
    )
  );

-- Keep activity times current without clearing a stored poster path.
-- A new row copies a path already saved for the same title in another circle.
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
  v_poster text;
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

  select s.poster_path
    into v_poster
  from public.circle_saved_titles s
  where s.media_type = v_media
    and s.tmdb_id = p_tmdb_id
    and s.poster_path is not null
  order by s.updated_at desc
  limit 1;

  insert into public.circle_saved_titles (
    circle_id, media_type, tmdb_id, last_activity_at, last_rated_at, poster_path, updated_at
  )
  values (
    p_circle_id, v_media, p_tmdb_id, v_activity, v_rated, v_poster, now()
  )
  on conflict (circle_id, media_type, tmdb_id) do update
    set last_activity_at = excluded.last_activity_at,
        last_rated_at = excluded.last_rated_at,
        poster_path = coalesce(public.circle_saved_titles.poster_path, excluded.poster_path),
        updated_at = now();
end;
$$;

comment on function public.refresh_circle_saved_title(uuid, text, integer) is
  'Insert, update, or remove one saved circle title. Keeps poster_path. Stores no rating.';

revoke all on function public.refresh_circle_saved_title(uuid, text, integer) from public;
revoke all on function public.refresh_circle_saved_title(uuid, text, integer) from anon;
revoke all on function public.refresh_circle_saved_title(uuid, text, integer) from authenticated;

-- Called when a title is published and the client already has the TMDB poster path.
create or replace function public.save_circle_saved_title_poster(
  p_media_type text,
  p_tmdb_id integer,
  p_poster_path text
)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_uid uuid := auth.uid();
  v_media text := case when p_media_type = 'tv' then 'tv' else 'movie' end;
  v_path text := nullif(btrim(coalesce(p_poster_path, '')), '');
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_tmdb_id is null or v_path is null then
    return;
  end if;
  if v_path !~ '^/' then
    v_path := '/' || v_path;
  end if;
  if v_path !~ '^/[^[:space:]]+$' or char_length(v_path) > 200 then
    raise exception 'invalid poster path';
  end if;

  update public.circle_saved_titles s
  set poster_path = v_path,
      updated_at = now()
  where s.media_type = v_media
    and s.tmdb_id = p_tmdb_id
    and (s.poster_path is null or s.poster_path = v_path)
    and exists (
      select 1
      from public.circle_members cm
      where cm.circle_id = s.circle_id
        and cm.user_id = v_uid
    );
end;
$$;

comment on function public.save_circle_saved_title_poster(text, integer, text) is
  'Store the TMDB poster path on saved circle titles the caller belongs to. Does not store a rating.';

revoke all on function public.save_circle_saved_title_poster(text, integer, text) from public;
revoke all on function public.save_circle_saved_title_poster(text, integer, text) from anon;
grant execute on function public.save_circle_saved_title_poster(text, integer, text) to authenticated;

-- Backfill existing saved titles from watchlist poster URLs, then copy a path
-- already stored for the same title in another circle. Titles with no known
-- path stay null and the app still looks them up on TMDB.
update public.circle_saved_titles s
set poster_path = src.path,
    updated_at = now()
from (
  select distinct on (w.media_type, w.tmdb_id)
    w.media_type::text as media_type,
    w.tmdb_id,
    case
      when w.poster ~ '^https://image\.tmdb\.org/t/p/[^/]+/.+'
        then regexp_replace(w.poster, '^https://image\.tmdb\.org/t/p/[^/]+', '')
      when w.poster like '/tmdb-images/t/p/%'
        then regexp_replace(w.poster, '^/tmdb-images/t/p/[^/]+', '')
      when w.poster like '/%' and w.poster not like '/tmdb-images%'
        then w.poster
      else null
    end as path
  from public.watchlist w
  where w.poster is not null
  order by w.media_type, w.tmdb_id
) src
where s.poster_path is null
  and s.media_type = src.media_type
  and s.tmdb_id = src.tmdb_id
  and src.path like '/%'
  and src.path !~ '\s'
  and char_length(src.path) between 2 and 200;

update public.circle_saved_titles s
set poster_path = src.poster_path,
    updated_at = now()
from (
  select distinct on (media_type, tmdb_id)
    media_type,
    tmdb_id,
    poster_path
  from public.circle_saved_titles
  where poster_path is not null
  order by media_type, tmdb_id, updated_at desc
) src
where s.poster_path is null
  and s.media_type = src.media_type
  and s.tmdb_id = src.tmdb_id;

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
              'viewer_score', pe.viewer_score,
              'poster_path', (
                select s.poster_path
                from public.circle_saved_titles s
                where s.circle_id = p_circle_id
                  and s.media_type = pe.media_type
                  and s.tmdb_id = pe.tmdb_id
              )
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
  'Circle strip: reads circle_saved_titles, returns poster_path, then calculates this circle''s ratings for the page.';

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
              'viewer_score', pe.viewer_score,
              'poster_path', (
                select s.poster_path
                from public.circle_saved_titles s
                where s.circle_id = p_circle_id
                  and s.media_type = pe.media_type
                  and s.tmdb_id = pe.tmdb_id
              )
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
  'Circle grid: reads circle_saved_titles, returns poster_path, then calculates this circle''s ratings for the page.';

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
              'viewer_score', pe.viewer_score,
              'poster_path', (
                select s.poster_path
                from public.circle_saved_titles s
                where s.circle_id = p_circle_id
                  and s.media_type = pe.media_type
                  and s.tmdb_id = pe.tmdb_id
              )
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
  'Circle grid: reads circle_saved_titles, returns poster_path, calculates this circle''s ratings, then keeps the top 25.';

alter function public.get_circle_rated_top_grid(uuid, int, int) set statement_timeout = '120s';

revoke all on function public.get_circle_rated_top_grid(uuid, int, int) from public;
revoke all on function public.get_circle_rated_top_grid(uuid, int, int) from anon;
grant execute on function public.get_circle_rated_top_grid(uuid, int, int) to authenticated;
