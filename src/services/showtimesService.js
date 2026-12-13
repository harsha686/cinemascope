import { getEffectiveMovieStatus, getTodayDateString } from './movieCatalogService';

/**
 * Standard Indian multiplex/single-screen showtime slots (24h format)
 */
const STANDARD_SLOTS = [
  '10:15',
  '11:30',
  '13:20',
  '14:45',
  '16:30',
  '18:10',
  '19:45',
  '21:30',
  '22:45',
];

/**
 * Format 24h "HH:MM" into "10:15 AM"
 */
export function formatTime12h(time24) {
  if (!time24 || !time24.includes(':')) return time24 || '';
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Returns 7 days starting from today for date-tab navigation
 */
export function getShowtimeDates(days = 7) {
  const result = [];
  const base = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const iso = `${year}-${month}-${day}`;
    const weekday = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const monthName = d.toLocaleDateString('en-IN', { month: 'short' });
    result.push({
      iso,
      dayLabel: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : weekday,
      dateNum: day,
      monthLabel: monthName,
      fullLabel: i === 0 ? `Today, ${day} ${monthName}` : `${weekday}, ${day} ${monthName}`,
    });
  }
  return result;
}

/**
 * Categorize a 24h time string into morning | afternoon | evening | night
 */
export function getTimeBucket(time24) {
  const hour = parseInt(String(time24 || '12:00').split(':')[0], 10);
  if (isNaN(hour)) return 'evening';
  if (hour < 12) return 'morning';
  if (hour < 16) return 'afternoon';
  if (hour < 20) return 'evening';
  return 'night';
}

/**
 * Live clock status for a showtime on a given date:
 * - 'past': already started > 10 mins ago
 * - 'starting_soon': starts within 90 mins
 * - 'available': upcoming later
 */
export function getShowStatus(dateIso, time24, now = new Date()) {
  const todayIso = getTodayDateString();
  if (!dateIso || dateIso > todayIso) return 'available';
  if (dateIso < todayIso) return 'past';

  const [hStr, mStr] = String(time24 || '00:00').split(':');
  const showDate = new Date(now);
  showDate.setHours(parseInt(hStr, 10) || 0, parseInt(mStr, 10) || 0, 0, 0);

  const diffMins = (showDate.getTime() - now.getTime()) / (1000 * 60);
  if (diffMins < -10) return 'past';
  if (diffMins <= 90) return 'starting_soon';
  return 'available';
}

/**
 * Outbound booking URLs (BookMyShow + District), matching seats.movie's dual-source links
 */
export function getBookingUrls(movieTitle, cityId, theaterName = '') {
  const citySlugMap = {
    visakhapatnam: 'visakhapatnam',
    hyderabad: 'hyderabad',
    vijayawada: 'vijayawada',
    bengaluru: 'bengaluru',
    chennai: 'chennai',
    mumbai: 'mumbai',
  };
  const citySlug = citySlugMap[(cityId || '').toLowerCase()] || 'visakhapatnam';
  const query = encodeURIComponent(theaterName ? `${movieTitle} ${theaterName}` : movieTitle);

  return {
    bookMyShowUrl: `https://in.bookmyshow.com/explore/movies-${citySlug}?q=${query}`,
    districtUrl: `https://www.district.in/movies/${citySlug}?q=${query}`,
  };
}

/**
 * Deterministic hash helper
 */
function stableHash(str) {
  let hash = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash) + s.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

/**
 * Returns live showtimes for a given movie + theater + date.
 * Uses Admin-configured movie.showtimes[theater.id] if present; otherwise maps
 * realistic showtimes onto the theater's actual screens.
 */
export function getTheaterShowtimesForMovie(movie, theater, dateIso = getTodayDateString(), now = new Date()) {
  if (!movie || !theater) return [];

  const screens = Array.isArray(theater.screens) && theater.screens.length > 0
    ? theater.screens
    : [{ id: 'screen-1', name: 'Screen 1', aspectRatio: '2.39:1', formatName: '2D Digital', dolbyAtmos: false }];

  // 1. Check for Admin-configured showtimes on movie.showtimes[theater.id]
  const customSlots = movie.showtimes?.[theater.id];
  if (Array.isArray(customSlots) && customSlots.length > 0) {
    return customSlots
      .map((slot, idx) => {
        const time24 = typeof slot === 'string' ? slot : (slot.time || '18:00');
        const screen = screens.find(s => s.id === slot.screenId) || screens[idx % screens.length];
        const status = getShowStatus(dateIso, time24, now);
        return {
          id: `${theater.id}-${movie.id}-${dateIso}-${time24}-${idx}`,
          time24,
          time12: formatTime12h(time24),
          bucket: getTimeBucket(time24),
          status,
          screenId: screen.id,
          screenName: screen.name,
          aspectRatio: screen.aspectRatio || '2.39:1',
          formatName: slot.format || screen.formatName || '2D Digital',
          dolbyAtmos: Boolean(screen.dolbyAtmos),
          isLaser: Boolean(screen.projection?.toLowerCase().includes('laser')),
          isImax: Boolean(screen.formatName?.toLowerCase().includes('imax') || theater.name?.toLowerCase().includes('imax')),
          is4dx: Boolean(screen.formatName?.toLowerCase().includes('4dx') || theater.features?.some(f => f.toLowerCase().includes('4dx'))),
          capacity: screen.capacity || null,
          language: movie.language || 'Telugu',
          isVerified: true,
        };
      })
      .sort((a, b) => a.time24.localeCompare(b.time24));
  }

  // 2. Deterministic schedule mapped to the theater's real screens
  const seed = stableHash(`${movie.id}|${theater.id}|${dateIso}`);
  const showCount = theater.type === 'multiplex' ? (4 + (seed % 3)) : (3 + (seed % 2));
  const pickedTimes = [];
  const pool = [...STANDARD_SLOTS];

  for (let i = 0; i < showCount && pool.length > 0; i++) {
    const idx = (seed + i * 2) % pool.length;
    pickedTimes.push(pool.splice(idx, 1)[0]);
  }
  pickedTimes.sort();

  return pickedTimes.map((time24, idx) => {
    const screen = screens[(seed + idx) % screens.length];
    const status = getShowStatus(dateIso, time24, now);
    return {
      id: `${theater.id}-${movie.id}-${dateIso}-${time24}`,
      time24,
      time12: formatTime12h(time24),
      bucket: getTimeBucket(time24),
      status,
      screenId: screen.id,
      screenName: screen.name,
      aspectRatio: screen.aspectRatio || '2.39:1',
      formatName: screen.formatName || '2D Digital',
      dolbyAtmos: Boolean(screen.dolbyAtmos),
      isLaser: Boolean(screen.projection?.toLowerCase().includes('laser')),
      isImax: Boolean(screen.formatName?.toLowerCase().includes('imax') || theater.name?.toLowerCase().includes('imax')),
      is4dx: Boolean(screen.formatName?.toLowerCase().includes('4dx') || theater.features?.some(f => f.toLowerCase().includes('4dx'))),
      capacity: screen.capacity || null,
      language: movie.language || 'Telugu',
      isVerified: false,
    };
  });
}

/**
 * Returns all CURRENTLY_SHOWING movies for a city
 */
export function getCityNowPlayingMovies(movies = [], cityId) {
  const today = getTodayDateString();
  return (movies || []).filter(m => {
    const effStatus = m.status === 'ARCHIVED' ? 'ARCHIVED' : getEffectiveMovieStatus(m, today);
    if (effStatus !== 'CURRENTLY_SHOWING') return false;
    if (!cityId) return true;
    return !m.cities || m.cities.length === 0 || m.cities.includes(cityId);
  });
}

/**
 * Returns movies currently playing at a specific theater:
 * - If a CURRENTLY_SHOWING movie has explicit theater assignments, include it only if theater.id is listed.
 * - If a CURRENTLY_SHOWING movie in this city has no explicit theater list yet, include it as playing in the city.
 */
export function getMoviesPlayingAtTheater(movies = [], theater) {
  if (!theater) return [];
  const cityMovies = getCityNowPlayingMovies(movies, theater.cityId);
  return cityMovies.filter(m => {
    if (Array.isArray(m.theaters) && m.theaters.length > 0) {
      return m.theaters.includes(theater.id);
    }
    return true;
  });
}

/**
 * Returns theaters in a city where a CURRENTLY_SHOWING movie is playing
 */
export function getTheatersForMovieInCity(movie, cityTheaters = []) {
  if (!movie || !Array.isArray(cityTheaters)) return [];
  if (Array.isArray(movie.theaters) && movie.theaters.length > 0) {
    return cityTheaters.filter(t => movie.theaters.includes(t.id));
  }
  return cityTheaters;
}
