import { getTimeBucket, getShowStatus, getBookingUrls } from './showtimesService';
import { getTodayDateString } from './movieCatalogService';

const CITY_SLUG_MAP = {
  visakhapatnam: 'vizag-visakhapatnam',
  vizag: 'vizag-visakhapatnam',
  hyderabad: 'hyderabad',
  vijayawada: 'vijayawada',
  bengaluru: 'bengaluru',
  bangalore: 'bengaluru',
  chennai: 'chennai',
  mumbai: 'mumbai',
  delhi: 'delhi-ncr',
  thirupati: 'tirupati',
  tirupati: 'tirupati',
};

export function getSeatsCitySlug(cityId) {
  const key = String(cityId || 'visakhapatnam').toLowerCase().trim();
  return CITY_SLUG_MAP[key] || key;
}

function normalizeTitle(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\(telugu\)|\(hindi\)|\(tamil\)|\(kannada\)|\(malayalam\)/gi, '')
    .replace(/[:\-–—]/g, ' ')
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const moviesCache = new Map();
const showtimesCache = new Map();
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes

/**
 * Fetch live movies playing in a city from /api/seats (seats.movie relay)
 */
export async function fetchSeatsMoviesByCity(cityId) {
  const citySlug = getSeatsCitySlug(cityId);
  const cached = moviesCache.get(citySlug);
  if (cached && (Date.now() - cached.ts) < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const res = await fetch(`/api/seats?action=movies&city=${encodeURIComponent(citySlug)}`);
    if (!res.ok) return [];
    const json = await res.json();
    const list = Array.isArray(json) ? json : (json.movies || json.data || []);
    moviesCache.set(citySlug, { ts: Date.now(), data: list });
    return list;
  } catch (err) {
    console.warn('fetchSeatsMoviesByCity failed:', err);
    return [];
  }
}

/**
 * Match a CinemaScope movie to a live seats.movie event_code in the given city
 */
export async function findSeatsEventForMovie(movie, cityId) {
  if (!movie) return null;
  const list = await fetchSeatsMoviesByCity(cityId);
  if (!list || list.length === 0) return null;

  const targetTitle = normalizeTitle(movie.title);
  const targetOrig = normalizeTitle(movie.originalTitle || '');
  const targetSlug = normalizeTitle(movie.id || '');

  // 1. Exact normalized match
  let match = list.find(item => {
    const t = normalizeTitle(item.title);
    const s = normalizeTitle(item.slug);
    return t === targetTitle || (targetOrig && t === targetOrig) || s === targetSlug;
  });

  // 2. Prefix / containment match (e.g. "Ramayana: Rise of a Legend" <-> "Ramayana", "Aakasamlo Oka Tara" <-> "AOT - Aakasamlo Oka Tara")
  if (!match) {
    match = list.find(item => {
      const t = normalizeTitle(item.title);
      if (!t || !targetTitle) return false;
      return (t.length >= 4 && targetTitle.includes(t)) || (targetTitle.length >= 4 && t.includes(targetTitle));
    });
  }

  return match || null;
}

/**
 * Convert seats.movie "2230" time_code or "10:30 PM" to "22:30"
 */
function parseTime24(timeCode, time12) {
  if (timeCode && /^\d{4}$/.test(String(timeCode))) {
    return `${String(timeCode).slice(0, 2)}:${String(timeCode).slice(2, 4)}`;
  }
  const m = String(time12 || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (m) {
    let h = parseInt(m[1], 10);
    const min = m[2];
    const ampm = m[3].toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${min}`;
  }
  return '18:00';
}

/**
 * Fetch exact live venues & showtimes for a movie in a city on a specific date
 */
export async function fetchLiveMovieShowtimes(movie, cityId, dateIso = getTodayDateString()) {
  if (!movie || !cityId) return { event: null, venues: [], meta: null };
  const citySlug = getSeatsCitySlug(cityId);
  const event = await findSeatsEventForMovie(movie, cityId);
  if (!event?.event_code) {
    return { event: null, venues: [], meta: null };
  }

  const cacheKey = `${event.event_code}|${citySlug}|${dateIso}`;
  const cached = showtimesCache.get(cacheKey);
  if (cached && (Date.now() - cached.ts) < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const res = await fetch(
      `/api/seats?action=showtimes&eventCode=${encodeURIComponent(event.event_code)}&city=${encodeURIComponent(citySlug)}&date=${encodeURIComponent(dateIso)}`
    );
    if (!res.ok) return { event, venues: [], meta: null };
    const json = await res.json();
    const rawVenues = json?.data?.venues || [];
    const now = new Date();
    const fallbackUrls = getBookingUrls(movie.title, cityId);

    const venues = rawVenues.map(v => {
      const shows = (v.shows || []).map((s, idx) => {
        const time24 = parseTime24(s.time_code, s.time);
        const clockStatus = getShowStatus(dateIso, time24, now);
        const avail = String(s.availability || 'available').toLowerCase();
        const isSoldOut = avail === 'sold_out' || s.avail_status === 0;
        const status = clockStatus === 'past'
          ? 'past'
          : isSoldOut
            ? 'sold_out'
            : avail === 'filling_fast' || avail === 'almost_full'
              ? avail
              : clockStatus;

        const fmtUpper = `${s.format || ''} ${s.screen_attributes || ''}`.toUpperCase();
        return {
          id: `${v.venue_code}-${s.session_id || idx}-${time24}`,
          sessionId: s.session_id,
          time24,
          time12: s.time || time24,
          bucket: getTimeBucket(time24),
          status,
          availability: avail,
          screenName: s.screen_name || 'Screen',
          aspectRatio: '2.39:1',
          formatName: s.format || '2D',
          screenAttributes: s.screen_attributes || '',
          dolbyAtmos: fmtUpper.includes('ATMOS'),
          isLaser: fmtUpper.includes('LASER'),
          isImax: fmtUpper.includes('IMAX'),
          is4dx: fmtUpper.includes('4DX'),
          minPrice: s.min_price || null,
          maxPrice: s.max_price || null,
          categories: Array.isArray(s.categories) ? s.categories : [],
          language: movie.language || event.primary_language || 'Telugu',
          venueUrl: v.venue_url || fallbackUrls.bookMyShowUrl,
          isVerified: true,
        };
      }).sort((a, b) => a.time24.localeCompare(b.time24));

      return {
        id: v.venue_code,
        venueCode: v.venue_code,
        name: v.venue_name,
        companyCode: v.company_code,
        logoUrl: v.logo_url,
        venueUrl: v.venue_url || fallbackUrls.bookMyShowUrl,
        districtUrl: getBookingUrls(movie.title, cityId, v.venue_name).districtUrl,
        isFnbAvailable: Boolean(v.is_fnb_available),
        info: Array.isArray(v.info) ? v.info : [],
        shows,
      };
    });

    const rawNextDate = json?.data?.next_available_date || '';
    const nextAvailableDate = /^\d{8}$/.test(rawNextDate)
      ? `${rawNextDate.slice(0, 4)}-${rawNextDate.slice(4, 6)}-${rawNextDate.slice(6, 8)}`
      : ( /^\d{4}-\d{2}-\d{2}$/.test(rawNextDate) ? rawNextDate : null );

    const result = {
      event,
      venues,
      nextAvailableDate,
      meta: json?.meta || null,
      fetchedAt: json?.meta?.fetched_at || new Date().toISOString(),
    };
    showtimesCache.set(cacheKey, { ts: Date.now(), data: result });
    return result;
  } catch (err) {
    console.warn('fetchLiveMovieShowtimes failed:', err);
    return { event, venues: [], nextAvailableDate: null, meta: null };
  }
}

/**
 * Fetch live movies AND their real-time theater showtimes for a city + date in parallel.
 * Used by ShowtimesPage so every movie displays its own distinct live theaters & timings.
 */
export async function fetchLiveCityShowtimesBundle(cityId, dateIso = getTodayDateString(), maxMovies = 12) {
  const events = await fetchSeatsMoviesByCity(cityId);
  if (!events || events.length === 0) return { movies: [], fetchedAt: null };

  const targetEvents = events.slice(0, maxMovies);
  const results = await Promise.all(
    targetEvents.map(async (ev) => {
      const pseudoMovie = {
        id: ev.slug || ev.event_code,
        title: ev.title,
        language: ev.primary_language || (ev.languages?.[0]) || 'Telugu',
        posterUrl: ev.poster_url || '',
        backdropUrl: ev.landscape_url || '',
        certificate: ev.certificate || '',
        genres: ev.genres || [],
        runtime: ev.runtime_minutes ? `${Math.floor(ev.runtime_minutes / 60)}h ${ev.runtime_minutes % 60}m` : '',
        releaseDate: ev.release_date || '',
      };
      const showRes = await fetchLiveMovieShowtimes(pseudoMovie, cityId, dateIso);
      return {
        movie: pseudoMovie,
        event: ev,
        venues: showRes?.venues || [],
        nextAvailableDate: showRes?.nextAvailableDate || null,
      };
    })
  );

  return {
    movies: results,
    allEvents: events,
    fetchedAt: new Date().toISOString(),
  };
}
