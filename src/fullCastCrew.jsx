/**
 * Title screen — Full cast & crew, and the artist sheet opened from a name.
 * The six-name sentence and the Director line stay on the title.
 */

import { Browser } from "@capacitor/browser";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

const CAST_PREVIEW = 6;
const WRITER_JOBS = new Set(["Writer", "Screenplay", "Story"]);
const WRITER_CAP = 4;
const HEAD_CAP = 2;
const BIO_PREVIEW = 320;
const KNOWN_FOR_CAP = 8;
const PERSON_CACHE_CAP = 40;

const CREW_GROUP_ORDER = [
  "Director",
  "Co-Director",
  "Writer",
  "Screenplay",
  "Story",
  "Novel",
  "Characters",
  "Producer",
  "Executive Producer",
  "Co-Producer",
  "Associate Producer",
  "Director of Photography",
  "Original Music Composer",
  "Editor",
  "Casting",
  "Production Design",
  "Art Direction",
  "Costume Design",
];

const personCache = new Map();

function cleanName(value) {
  return typeof value === "string" ? value.trim() : "";
}

function personId(row) {
  const id = Number(row?.id);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function profileUrl(path, size) {
  if (typeof path !== "string" || !path.trim()) return null;
  const file = path.startsWith("/") ? path : `/${path}`;
  return `https://image.tmdb.org/t/p/${size}${file}`;
}

function rowKey(person, index) {
  return `${person.id ?? person.name}|${person.role}|${index}`;
}

function castPeople(rows) {
  const sorted = [...(Array.isArray(rows) ? rows : [])].sort(
    (a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0),
  );
  const out = [];
  const seen = new Set();
  for (const row of sorted) {
    const name = cleanName(row?.name);
    if (!name) continue;
    const id = personId(row);
    const key = id != null ? `id:${id}` : `name:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      name,
      kind: "cast",
      role: cleanName(row?.character),
      photo: profileUrl(row?.profile_path, "w185"),
    });
  }
  return out;
}

function crewPeople(rows) {
  const out = [];
  const seen = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = cleanName(row?.name);
    const job = cleanName(row?.job);
    if (!name || !job) continue;
    const id = personId(row);
    const key = `${id ?? name}|${job}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      name,
      kind: "crew",
      job,
      role: job,
      photo: profileUrl(row?.profile_path, "w185"),
    });
  }
  return out;
}

function createdByPeople(rows) {
  const out = [];
  const seen = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = cleanName(row?.name);
    if (!name) continue;
    const id = personId(row);
    const key = id != null ? `id:${id}` : `name:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      name,
      kind: "crew",
      job: "Created by",
      role: "Created by",
      photo: profileUrl(row?.profile_path, "w185"),
    });
  }
  return out;
}

function groupCrew(rows) {
  const map = new Map();
  for (const row of rows) {
    const job = row.job || "Crew";
    if (!map.has(job)) map.set(job, []);
    map.get(job).push(row);
  }
  const jobs = [...map.keys()].sort((a, b) => {
    const ia = CREW_GROUP_ORDER.indexOf(a);
    const ib = CREW_GROUP_ORDER.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
  return jobs.map((job) => ({ job, people: map.get(job) }));
}

function castCrewLists(credits, mediaType) {
  const cast = castPeople(credits?.cast);
  const crew = crewPeople(credits?.crew);
  const used = new Set();
  const crewTop = mediaType === "tv" ? createdByPeople(credits?.createdBy) : [];

  function pull(match, limit) {
    let n = 0;
    for (const row of crew) {
      const key = `${row.id ?? row.name}|${row.job}`;
      if (used.has(key) || !match(row)) continue;
      if (limit != null && n >= limit) break;
      used.add(key);
      crewTop.push(row);
      n += 1;
    }
  }

  if (mediaType !== "tv") pull((row) => row.job === "Director");
  pull((row) => WRITER_JOBS.has(row.job), WRITER_CAP);
  pull((row) => row.job === "Producer", HEAD_CAP);
  pull((row) => row.job === "Director of Photography", HEAD_CAP);
  pull((row) => row.job === "Original Music Composer", HEAD_CAP);

  const rest = crew.filter((row) => !used.has(`${row.id ?? row.name}|${row.job}`));
  return {
    cast,
    castPreview: cast.slice(0, CAST_PREVIEW),
    castMore: cast.slice(CAST_PREVIEW),
    crewTop,
    crewGroups: groupCrew(rest),
  };
}

function rememberPerson(id, value) {
  if (personCache.has(id)) personCache.delete(id);
  personCache.set(id, value);
  while (personCache.size > PERSON_CACHE_CAP) {
    const oldest = personCache.keys().next().value;
    personCache.delete(oldest);
  }
}

function knownForTitles(raw, currentTmdbId, mediaType) {
  const cast = Array.isArray(raw?.combined_credits?.cast) ? raw.combined_credits.cast : [];
  const crew = Array.isArray(raw?.combined_credits?.crew) ? raw.combined_credits.crew : [];
  const merged = [];
  const seen = new Set();
  for (const row of [...cast, ...crew]) {
    const type = row?.media_type === "tv" ? "tv" : row?.media_type === "movie" ? "movie" : null;
    const id = Number(row?.id);
    if (!type || !Number.isFinite(id) || id <= 0 || row?.adult) continue;
    const key = `${type}-${id}`;
    if (seen.has(key)) continue;
    if (Number(currentTmdbId) === id && mediaType === type) continue;
    const title = cleanName(type === "tv" ? row?.name : row?.title);
    if (!title) continue;
    seen.add(key);
    merged.push({ ...row, type, title, tmdbId: id });
  }
  merged.sort((a, b) => (Number(b.popularity) || 0) - (Number(a.popularity) || 0));
  const titles = merged.slice(0, KNOWN_FOR_CAP).map((row) => {
    const date = row.release_date || row.first_air_date || "";
    return {
      id: `${row.type}-${row.tmdbId}`,
      tmdbId: row.tmdbId,
      type: row.type,
      title: row.title,
      year: date.slice(0, 4),
      releaseDate: date.length >= 10 ? date.slice(0, 10) : null,
      genre: row.type === "movie" ? "Movie" : "TV Show",
      genreIds: Array.isArray(row.genre_ids) ? row.genre_ids : [],
      synopsis: cleanName(row.overview),
      poster: profileUrl(row.poster_path, "w342"),
      backdrop: profileUrl(row.backdrop_path, "w780"),
      tmdbRating: Number.isFinite(Number(row.vote_average))
        ? Math.round(Number(row.vote_average) * 10) / 10
        : null,
      popularity: row.popularity,
      language: row.original_language || "en",
      originCountries: [],
    };
  });
  return { titles, hasMore: merged.length > KNOWN_FOR_CAP };
}

async function openPersonOnTmdb(personId) {
  const url = `https://www.themoviedb.org/person/${personId}`;
  try {
    await Browser.open({ url });
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

function Face({ src, name, className }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className={`${className} cast-crew-face--empty`} aria-hidden="true">{name}</span>;
  }
  return (
    <img
      className={className}
      src={src}
      alt=""
      aria-hidden="true"
      onError={() => setFailed(true)}
    />
  );
}

function PersonButton({ person, onOpen }) {
  const role = person.kind === "cast" && person.role ? `as ${person.role}` : person.role;
  const body = (
    <>
      <Face src={person.photo} name={person.name} className="cast-crew-face" />
      <span className="cast-crew-copy">
        <span className="cast-crew-name">{person.name}</span>
        {role ? <span className="cast-crew-role">{role}</span> : null}
      </span>
    </>
  );
  if (person.id == null) {
    return <div className="cast-crew-row cast-crew-row--static">{body}</div>;
  }
  return (
    <button
      type="button"
      className="cast-crew-row"
      onClick={() => onOpen(person)}
    >
      {body}
    </button>
  );
}

function PeopleList({ people, onOpen }) {
  return people.map((person, index) => (
    <PersonButton key={rowKey(person, index)} person={person} onOpen={onOpen} />
  ));
}

function Sheet({ titleId, title, onClose, children, artist = false }) {
  return createPortal(
    <div
      className={`circles-modal-root cast-crew-root${artist ? " cast-crew-root--artist" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button type="button" className="circles-modal-backdrop" aria-label="Close" onClick={onClose} />
      <div className="cast-crew-window">
        <div className="cast-crew-window-head">
          <button type="button" className="circles-modal-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
          <h2 className="cast-crew-window-title" id={titleId}>{title}</h2>
        </div>
        <div className="cast-crew-window-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function ArtistSheet({ person, mediaType, currentTmdbId, fetchTmdb, onClose, onOpenTitle }) {
  const cached = person.id != null ? personCache.get(person.id) : null;
  const [loaded, setLoaded] = useState(cached || null);
  const [failed, setFailed] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);

  useEffect(() => {
    if (person.id == null || personCache.has(person.id)) return undefined;
    let cancelled = false;
    void (async () => {
      try {
        const raw = await fetchTmdb(`/person/${person.id}?language=en-US&append_to_response=combined_credits`);
        if (cancelled) return;
        if (!raw || raw.success === false) {
          setFailed(true);
          return;
        }
        const picked = knownForTitles(raw, currentTmdbId, mediaType);
        const next = {
          name: cleanName(raw.name) || person.name,
          photo: profileUrl(raw.profile_path, "w342") || person.photo,
          biography: cleanName(raw.biography),
          knownFor: picked.titles,
          hasMore: picked.hasMore,
        };
        rememberPerson(person.id, next);
        setLoaded(next);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [person.id, person.name, person.photo, fetchTmdb, currentTmdbId, mediaType]);

  const info = loaded;
  const name = info?.name || person.name;
  const photo = info?.photo || person.photo;
  const biography = info?.biography || "";
  const bioLong = biography.length > BIO_PREVIEW;
  let bioText = biography;
  if (bioLong && !bioOpen) {
    const slice = biography.slice(0, BIO_PREVIEW);
    const cut = slice.lastIndexOf(" ");
    bioText = `${(cut > 240 ? slice.slice(0, cut) : slice).trim()}…`;
  }
  const role = person.kind === "cast" && person.role ? `as ${person.role}` : person.role;

  return (
    <Sheet titleId="cast-crew-artist-title" title={name} onClose={onClose} artist>
      <div className="cast-crew-artist">
        <Face key={photo || name} src={photo} name={name} className="cast-crew-artist-face" />
        {role ? <p className="cast-crew-artist-role">{role}</p> : null}
        {failed ? <p className="cast-crew-status">This artist could not be loaded.</p> : null}
        {!failed && !info ? <p className="cast-crew-status">Loading…</p> : null}
        {bioText ? <p className="cast-crew-bio">{bioText}</p> : null}
        {bioLong && !bioOpen ? (
          <button type="button" className="cast-crew-more" onClick={() => setBioOpen(true)}>
            More
          </button>
        ) : null}
        {info?.knownFor?.length ? (
          <div className="cast-crew-known">
            <h3 className="cast-crew-known-heading">Known for</h3>
            <div className="cast-crew-known-row">
              {info.knownFor.map((movie) => (
                <button
                  key={movie.id}
                  type="button"
                  className="cast-crew-poster"
                  aria-label={movie.title}
                  onClick={() => onOpenTitle(movie)}
                >
                  {movie.poster ? (
                    <img src={movie.poster} alt="" />
                  ) : (
                    <span className="cast-crew-poster-fallback">{movie.title}</span>
                  )}
                </button>
              ))}
              {info.hasMore && person.id != null ? (
                <button
                  type="button"
                  className="cast-crew-poster cast-crew-tmdb-more"
                  onClick={() => openPersonOnTmdb(person.id)}
                >
                  More on TMDB
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

export function FullCastCrew({
  embedded = false,
  movieTitle,
  mediaType,
  currentTmdbId,
  credits,
  fetchTmdb,
  onOpenTitle,
}) {
  const lists = useMemo(() => castCrewLists(credits, mediaType), [credits, mediaType]);
  const [open, setOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  const [crewOpen, setCrewOpen] = useState(false);
  const [artist, setArtist] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(event) {
      if (event.key !== "Escape") return;
      if (artist) setArtist(null);
      else setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, artist]);

  const hasPeople = lists.cast.length > 0 || lists.crewTop.length > 0 || lists.crewGroups.length > 0;
  if (!credits || !hasPeople) return null;

  const castRows = castOpen ? lists.cast : lists.castPreview;
  const showCast = lists.cast.length > 0;
  const showCrew = lists.crewTop.length > 0 || lists.crewGroups.length > 0;
  const link = (
    <button type="button" className="full-cast-link" onClick={() => setOpen(true)}>
      Full cast & crew
    </button>
  );

  return (
    <>
      {embedded ? link : <div className="detail-people-panel">{link}</div>}
      {open ? (
        <Sheet
          titleId="cast-crew-window-title"
          title={movieTitle || "Cast & crew"}
          onClose={() => {
            setArtist(null);
            setOpen(false);
          }}
        >
          {showCast ? (
            <section className="cast-crew-panel" aria-label="Cast">
              <h3 className="d-overview-heading d-overview-heading--panel">Cast</h3>
              <PeopleList people={castRows} onOpen={setArtist} />
              {lists.castMore.length > 0 && !castOpen ? (
                <button type="button" className="cast-crew-more" onClick={() => setCastOpen(true)}>
                  More
                </button>
              ) : null}
            </section>
          ) : null}
          {showCrew ? (
            <section className="cast-crew-panel" aria-label="Crew">
              <h3 className="d-overview-heading d-overview-heading--panel">Crew</h3>
              <PeopleList people={lists.crewTop} onOpen={setArtist} />
              {crewOpen
                ? lists.crewGroups.map((group) => (
                  <div key={group.job} className="cast-crew-group">
                    <h4 className="cast-crew-job">{group.job}</h4>
                    <PeopleList people={group.people} onOpen={setArtist} />
                  </div>
                ))
                : null}
              {lists.crewGroups.length > 0 && !crewOpen ? (
                <button type="button" className="cast-crew-more" onClick={() => setCrewOpen(true)}>
                  More
                </button>
              ) : null}
            </section>
          ) : null}
        </Sheet>
      ) : null}
      {artist ? (
        <ArtistSheet
          key={artist.id ?? artist.name}
          person={artist}
          mediaType={mediaType}
          currentTmdbId={currentTmdbId}
          fetchTmdb={fetchTmdb}
          onClose={() => setArtist(null)}
          onOpenTitle={onOpenTitle}
        />
      ) : null}
    </>
  );
}
