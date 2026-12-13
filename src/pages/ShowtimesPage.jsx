import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MapPin, Film, Building2, Search, Clock, Calendar, ExternalLink, Ticket, Sparkles, ChevronRight,
} from 'lucide-react';
import { useApp } from '../AppContext';
import ShowtimeChips from '../components/showtimes/ShowtimeChips';
import {
  getShowtimeDates,
  getCityNowPlayingMovies,
  getTheatersForMovieInCity,
  getMoviesPlayingAtTheater,
  getTheaterShowtimesForMovie,
  getBookingUrls,
} from '../services/showtimesService';
import { fetchLiveMovieShowtimes, fetchLiveCityShowtimesBundle } from '../services/seatsMovieService';

const TIME_BUCKETS = [
  { id: 'all', label: 'All Times' },
  { id: 'starting_soon', label: 'Starting Soon' },
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'night', label: 'Night' },
];

const FORMAT_FILTERS = [
  { id: 'all', label: 'All Formats' },
  { id: 'atmos', label: 'Dolby Atmos' },
  { id: 'laser', label: '4K Laser' },
  { id: 'imax', label: 'IMAX' },
  { id: '4dx', label: '4DX' },
  { id: 'multiplex', label: 'Multiplex' },
  { id: 'single-screen', label: 'Single Screen' },
];

export default function ShowtimesPage() {
  const navigate = useNavigate();
  const { state, dispatch, allCities, getCityTheaters } = useApp();

  const activeCity = state.selectedCity || allCities[0] || { id: 'visakhapatnam', name: 'Visakhapatnam' };
  const dates = useMemo(() => getShowtimeDates(7), []);

  const [selectedDate, setSelectedDate] = useState(dates[0]?.iso || '');
  const [viewMode, setViewMode] = useState('by-movie'); // 'by-movie' | 'by-theater'
  const [search, setSearch] = useState('');
  const [timeFilter, setTimeFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');
  const [hidePast, setHidePast] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [liveMovieVenues, setLiveMovieVenues] = useState({}); // { [key]: { loading, venues } }
  const [cityBundle, setCityBundle] = useState({ loading: false, movies: [], allEvents: [] });

  useEffect(() => {
    let cancelled = false;
    if (!activeCity?.id || !selectedDate) return;
    setCityBundle(prev => ({ ...prev, loading: true }));
    fetchLiveCityShowtimesBundle(activeCity.id, selectedDate, 12)
      .then(res => {
        if (!cancelled) {
          setCityBundle({
            loading: false,
            movies: res?.movies || [],
            allEvents: res?.allEvents || [],
          });
          // Seed liveMovieVenues map so individual movie cards & By Theater have instant data
          const seeded = {};
          (res?.movies || []).forEach(entry => {
            const key = `${entry.movie.id}|${activeCity.id}|${selectedDate}`;
            seeded[key] = { loading: false, venues: entry.venues || [], loaded: true };
          });
          setLiveMovieVenues(prev => ({ ...prev, ...seeded }));
        }
      })
      .catch(() => {
        if (!cancelled) setCityBundle({ loading: false, movies: [], allEvents: [] });
      });
    return () => { cancelled = true; };
  }, [activeCity?.id, selectedDate]);

  const handleLoadLiveMovieShowtimes = async (movie) => {
    const key = `${movie.id}|${activeCity?.id}|${selectedDate}`;
    setLiveMovieVenues(prev => ({ ...prev, [key]: { loading: true, venues: prev[key]?.venues || [] } }));
    const res = await fetchLiveMovieShowtimes(movie, activeCity?.id, selectedDate);
    setLiveMovieVenues(prev => ({ ...prev, [key]: { loading: false, venues: res?.venues || [], loaded: true } }));
  };

  // Refresh live clock every 60 seconds so "Starting Soon" / "Past" badges stay accurate
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const cityTheaters = useMemo(() => getCityTheaters(activeCity?.id), [getCityTheaters, activeCity?.id]);
  const cityMovies = useMemo(() => getCityNowPlayingMovies(state.movies, activeCity?.id), [state.movies, activeCity?.id]);

  const matchesFormat = (theater, show) => {
    if (formatFilter === 'all') return true;
    if (formatFilter === 'atmos') return show?.dolbyAtmos || theater?.features?.some(f => f.toLowerCase().includes('atmos'));
    if (formatFilter === 'laser') return show?.isLaser || theater?.features?.some(f => f.toLowerCase().includes('laser'));
    if (formatFilter === 'imax') return show?.isImax || theater?.name?.toLowerCase().includes('imax');
    if (formatFilter === '4dx') return show?.is4dx || theater?.features?.some(f => f.toLowerCase().includes('4dx'));
    if (formatFilter === 'multiplex') return theater?.type === 'multiplex';
    if (formatFilter === 'single-screen') return theater?.type === 'single-screen';
    return true;
  };

  const filterShowtimes = (shows, theater) => {
    return shows.filter(s => {
      if (hidePast && s.status === 'past') return false;
      if (timeFilter === 'starting_soon' && s.status !== 'starting_soon') return false;
      if (['morning', 'afternoon', 'evening', 'night'].includes(timeFilter) && s.bucket !== timeFilter) return false;
      if (!matchesFormat(theater, s)) return false;
      return true;
    });
  };

  const byMovieData = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Prefer live seats.movie city bundle when loaded; merge any local catalog movies not in live list
    const liveEntries = (cityBundle.movies || []).map(entry => {
      const m = entry.movie;
      const movieMatch = !q || m.title.toLowerCase().includes(q) || (m.language || '').toLowerCase().includes(q);
      const venuesFiltered = (entry.venues || [])
        .map(v => {
          const theaterMatch = !q || v.name.toLowerCase().includes(q);
          if (!movieMatch && !theaterMatch) return null;
          const shows = filterShowtimes(v.shows || [], null);
          if (shows.length === 0) return null;
          return {
            theater: { id: v.venueCode, name: v.name, area: v.companyCode || '', features: [], venueUrl: v.venueUrl, companyCode: v.companyCode, isFnbAvailable: v.isFnbAvailable },
            shows,
          };
        })
        .filter(Boolean);

      if (!movieMatch && venuesFiltered.length === 0) return null;
      return { movie: m, theaterEntries: venuesFiltered, isLive: true };
    }).filter(Boolean);

    if (liveEntries.length > 0) {
      return liveEntries;
    }

    return cityMovies
      .map(movie => {
        const movieMatch = !q || movie.title.toLowerCase().includes(q) || (movie.language || '').toLowerCase().includes(q);
        const theatersForMovie = getTheatersForMovieInCity(movie, cityTheaters)
          .map(theater => {
            const theaterMatch = !q || theater.name.toLowerCase().includes(q) || (theater.area || '').toLowerCase().includes(q);
            if (!movieMatch && !theaterMatch) return null;
            const rawShows = getTheaterShowtimesForMovie(movie, theater, selectedDate, now);
            const shows = filterShowtimes(rawShows, theater);
            return { theater, shows };
          })
          .filter(Boolean);

        if (!movieMatch && theatersForMovie.length === 0) return null;
        return { movie, theaterEntries: theatersForMovie };
      })
      .filter(Boolean);
  }, [cityBundle.movies, cityMovies, cityTheaters, selectedDate, now, search, timeFilter, formatFilter, hidePast]);

  const byTheaterData = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Aggregate live venues across all movies in cityBundle
    if (cityBundle.movies && cityBundle.movies.length > 0) {
      const venueMap = new Map();
      cityBundle.movies.forEach(entry => {
        const m = entry.movie;
        const movieMatch = !q || m.title.toLowerCase().includes(q) || (m.language || '').toLowerCase().includes(q);
        (entry.venues || []).forEach(v => {
          const theaterMatch = !q || v.name.toLowerCase().includes(q);
          if (!theaterMatch && !movieMatch) return;
          const shows = filterShowtimes(v.shows || [], null);
          if (shows.length === 0) return;
          if (!venueMap.has(v.venueCode)) {
            venueMap.set(v.venueCode, {
              theater: {
                id: v.venueCode,
                name: v.name,
                area: v.companyCode || activeCity?.name || '',
                type: v.companyCode || 'Cinema',
                screens: [],
                features: v.isFnbAvailable ? ['F&B Available'] : [],
                venueUrl: v.venueUrl,
              },
              movieEntries: [],
            });
          }
          venueMap.get(v.venueCode).movieEntries.push({ movie: m, shows });
        });
      });
      const aggregated = Array.from(venueMap.values());
      if (aggregated.length > 0) return aggregated;
    }

    return cityTheaters
      .map(theater => {
        const theaterMatch = !q || theater.name.toLowerCase().includes(q) || (theater.area || '').toLowerCase().includes(q);
        const moviesAtTheater = getMoviesPlayingAtTheater(state.movies, theater)
          .map(movie => {
            const movieMatch = !q || movie.title.toLowerCase().includes(q) || (movie.language || '').toLowerCase().includes(q);
            if (!theaterMatch && !movieMatch) return null;
            const rawShows = getTheaterShowtimesForMovie(movie, theater, selectedDate, now);
            const shows = filterShowtimes(rawShows, theater);
            if (shows.length === 0) return null;
            return { movie, shows };
          })
          .filter(Boolean);

        if (moviesAtTheater.length === 0) return null;
        return { theater, movieEntries: moviesAtTheater };
      })
      .filter(Boolean);
  }, [cityBundle.movies, cityTheaters, state.movies, activeCity?.name, selectedDate, now, search, timeFilter, formatFilter, hidePast]);

  const isToday = selectedDate === dates[0]?.iso;

  return (
    <div style={{ minHeight: '100vh', padding: '32px 24px 80px' }}>
      <div className="container">
        {/* Header */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: 'var(--gold)', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 6 }}>
            <Clock size={13} /> Live Showtimes & Theater Schedules
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(26px, 4vw, 38px)', margin: 0, color: 'var(--text-primary)' }}>
                Now Playing in {activeCity?.name}
              </h1>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>
                Browse real-time show timings, screen formats, and what is playing across {cityTheaters.length} theaters in {activeCity?.name}.
              </p>
            </div>

            {/* View Mode Toggle */}
            <div style={{ display: 'inline-flex', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 4, gap: 4 }}>
              <button
                type="button"
                onClick={() => setViewMode('by-movie')}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 6, border: 'none', cursor: 'pointer',
                  fontSize: 12, fontWeight: 600,
                  background: viewMode === 'by-movie' ? 'var(--gold)' : 'transparent',
                  color: viewMode === 'by-movie' ? '#0a0806' : 'var(--text-secondary)',
                }}
              >
                <Film size={14} /> By Movie ({byMovieData.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('by-theater')}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 6, border: 'none', cursor: 'pointer',
                  fontSize: 12, fontWeight: 600,
                  background: viewMode === 'by-theater' ? 'var(--gold)' : 'transparent',
                  color: viewMode === 'by-theater' ? '#0a0806' : 'var(--text-secondary)',
                }}
              >
                <Building2 size={14} /> By Theater ({byTheaterData.length})
              </button>
            </div>
          </div>
        </div>

        {/* City Selector Bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4, marginRight: 4 }}>
            <MapPin size={13} color="var(--gold)" /> City:
          </span>
          {allCities.map(city => {
            const active = city.id === activeCity?.id;
            return (
              <button
                key={city.id}
                type="button"
                onClick={() => dispatch({ type: 'SET_CITY', payload: city })}
                style={{
                  padding: '6px 14px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: active ? 600 : 400,
                  cursor: 'pointer',
                  border: `1px solid ${active ? 'var(--gold)' : 'var(--border-subtle)'}`,
                  background: active ? 'rgba(201,168,76,0.16)' : 'var(--bg-card)',
                  color: active ? 'var(--gold)' : 'var(--text-secondary)',
                }}
              >
                {city.name}
              </button>
            );
          })}
        </div>

        {/* 7-Day Date Strip */}
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 8, marginBottom: 18 }}>
          {dates.map(d => {
            const active = d.iso === selectedDate;
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => setSelectedDate(d.iso)}
                style={{
                  minWidth: 74,
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: `1px solid ${active ? 'var(--gold)' : 'var(--border-subtle)'}`,
                  background: active ? 'var(--gold)' : 'var(--bg-card)',
                  color: active ? '#0a0806' : 'var(--text-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  flexShrink: 0,
                }}
              >
                <span style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', opacity: active ? 0.85 : 0.65 }}>
                  {d.dayLabel}
                </span>
                <span style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>{d.dateNum}</span>
                <span style={{ fontSize: 10, opacity: active ? 0.85 : 0.65 }}>{d.monthLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters Bar */}
        <div style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 10,
          padding: 16,
          marginBottom: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 260px' }}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input"
                placeholder="Search movies, theaters, or localities..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ paddingLeft: 36, width: '100%' }}
              />
            </div>

            {isToday && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
                <input
                  type="checkbox"
                  checked={hidePast}
                  onChange={e => setHidePast(e.target.checked)}
                  style={{ accentColor: 'var(--gold)' }}
                />
                Hide past shows
              </label>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {TIME_BUCKETS.map(tb => {
              const active = timeFilter === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setTimeFilter(tb.id)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 999,
                    fontSize: 11,
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--gold)' : 'var(--border-subtle)'}`,
                    background: active ? 'rgba(201,168,76,0.14)' : 'transparent',
                    color: active ? 'var(--gold)' : 'var(--text-muted)',
                  }}
                >
                  {tb.label}
                </button>
              );
            })}
            <span style={{ color: 'var(--border)', margin: '0 2px' }}>|</span>
            {FORMAT_FILTERS.map(ff => {
              const active = formatFilter === ff.id;
              return (
                <button
                  key={ff.id}
                  type="button"
                  onClick={() => setFormatFilter(ff.id)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 999,
                    fontSize: 11,
                    cursor: 'pointer',
                    border: `1px solid ${active ? '#60a5fa' : 'var(--border-subtle)'}`,
                    background: active ? 'rgba(96,165,250,0.14)' : 'transparent',
                    color: active ? '#93c5fd' : 'var(--text-muted)',
                  }}
                >
                  {ff.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content: By Movie */}
        {viewMode === 'by-movie' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {cityBundle.loading && byMovieData.length === 0 ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 10 }}>
                <Clock size={28} color="var(--gold)" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 18, color: 'var(--text-primary)', marginBottom: 6 }}>
                  Loading live showtimes in {activeCity?.name}...
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Fetching real-time theaters, timings, and seat availability
                </div>
              </div>
            ) : byMovieData.length === 0 ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', background: 'var(--bg-card)', border: '1px dashed var(--border)', borderRadius: 10 }}>
                <Calendar size={32} color="var(--gold-dim)" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 18, color: 'var(--text-primary)', marginBottom: 6 }}>
                  No matching showtimes found
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Try turning off "Hide past shows", switching to Tomorrow, or clearing format filters.
                </div>
              </div>
            ) : (
              byMovieData.map(({ movie, theaterEntries }) => {
                const urls = getBookingUrls(movie.title, activeCity?.id);
                return (
                  <div
                    key={movie.id}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 10,
                      overflow: 'hidden',
                    }}
                  >
                    {/* Movie Header */}
                    <div
                      onClick={() => navigate(`/movie/${movie.id}`)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 14,
                        padding: '16px 20px',
                        borderBottom: '1px solid var(--border-subtle)',
                        background: 'rgba(255,255,255,0.02)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        {movie.posterUrl && (
                          <img
                            src={movie.posterUrl}
                            alt={movie.title}
                            style={{ width: 46, height: 68, objectFit: 'cover', borderRadius: 5, border: '1px solid var(--border-subtle)' }}
                          />
                        )}
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 20, margin: 0, color: 'var(--text-primary)' }}>
                              {movie.title}
                            </h2>
                            {movie.certificate && (
                              <span className="badge badge-dim" style={{ fontSize: 10 }}>{movie.certificate}</span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                            {movie.language} · {movie.runtime || '2h 30m'} · {(movie.genres || []).slice(0, 2).join(', ')} · Playing at {theaterEntries.length} theater{theaterEntries.length > 1 ? 's' : ''}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }} onClick={e => e.stopPropagation()}>
                        <a
                          href={urls.bookMyShowUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5,
                            padding: '6px 12px', borderRadius: 5,
                            background: 'rgba(211,47,47,0.9)', color: '#fff',
                            fontSize: 11, fontWeight: 600, textDecoration: 'none',
                          }}
                        >
                          <Ticket size={12} /> BookMyShow <ExternalLink size={11} />
                        </a>
                        <a
                          href={urls.districtUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5,
                            padding: '6px 12px', borderRadius: 5,
                            background: 'rgba(139,92,246,0.2)', border: '1px solid rgba(139,92,246,0.45)', color: '#e9d5ff',
                            fontSize: 11, fontWeight: 600, textDecoration: 'none',
                          }}
                        >
                          District <ExternalLink size={11} />
                        </a>
                      </div>
                    </div>

                    {/* Theater Rows */}
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {(() => {
                        const liveKey = `${movie.id}|${activeCity?.id}|${selectedDate}`;
                        const liveState = liveMovieVenues[liveKey];
                        if (liveState?.venues?.length > 0) {
                          return liveState.venues.map((v, idx) => {
                            const shows = filterShowtimes(v.shows || [], null);
                            if (shows.length === 0) return null;
                            return (
                              <div
                                key={v.id}
                                style={{
                                  padding: '16px 20px',
                                  borderTop: idx > 0 ? '1px solid var(--border-subtle)' : 'none',
                                  display: 'grid',
                                  gridTemplateColumns: 'minmax(220px, 280px) 1fr',
                                  gap: 16,
                                  alignItems: 'center',
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
                                    {v.name}
                                  </div>
                                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                    {v.companyCode || 'Cinema'}{v.isFnbAvailable ? ' · 🍿 F&B' : ''}
                                  </div>
                                </div>
                                <ShowtimeChips
                                  showtimes={shows}
                                  movie={movie}
                                  theater={{ id: v.venueCode, name: v.name, cityId: activeCity?.id, venueUrl: v.venueUrl }}
                                  cityId={activeCity?.id}
                                  hidePast={hidePast}
                                  compact
                                />
                              </div>
                            );
                          });
                        }

                        if (theaterEntries.length === 0) {
                          return (
                            <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                {liveState?.loaded
                                  ? `No live shows listed for ${movie.title} in ${activeCity?.name} on this date.`
                                  : `Click to fetch live theaters & showtimes in ${activeCity?.name}.`}
                              </span>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={liveState?.loading}
                                onClick={() => handleLoadLiveMovieShowtimes(movie)}
                                style={{ fontSize: 11 }}
                              >
                                {liveState?.loading ? 'Loading live showtimes...' : 'Load Live Showtimes'}
                              </button>
                            </div>
                          );
                        }

                        return theaterEntries.map(({ theater, shows }, idx) => (
                          <div
                            key={theater.id}
                            style={{
                              padding: '16px 20px',
                              borderTop: idx > 0 ? '1px solid var(--border-subtle)' : 'none',
                              display: 'grid',
                              gridTemplateColumns: 'minmax(220px, 280px) 1fr',
                              gap: 16,
                              alignItems: 'center',
                            }}
                          >
                            <div>
                              <div
                                onClick={() => navigate(`/theater/${theater.id}`)}
                                style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              >
                                {theater.name} <ChevronRight size={13} color="var(--gold)" />
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                {theater.area} · {(theater.features || []).slice(0, 2).join(' · ')}
                              </div>
                            </div>

                            {shows.length > 0 ? (
                              <ShowtimeChips
                                showtimes={shows}
                                movie={movie}
                                theater={theater}
                                cityId={activeCity?.id}
                                hidePast={hidePast}
                                compact
                              />
                            ) : (
                              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                Check BookMyShow / District for today&apos;s show timings at this theater.
                              </div>
                            )}
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Content: By Theater */}
        {viewMode === 'by-theater' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {byTheaterData.length === 0 ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', background: 'var(--bg-card)', border: '1px dashed var(--border)', borderRadius: 10 }}>
                <Building2 size={32} color="var(--gold-dim)" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 18, color: 'var(--text-primary)', marginBottom: 6 }}>
                  No theaters match your current filters
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Try adjusting the time-of-day or format filters above.
                </div>
              </div>
            ) : (
              byTheaterData.map(({ theater, movieEntries }) => (
                <div
                  key={theater.id}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 10,
                    overflow: 'hidden',
                  }}
                >
                  {/* Theater Header */}
                  <div
                    onClick={() => navigate(`/theater/${theater.id}`)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 12,
                      padding: '16px 20px',
                      borderBottom: '1px solid var(--border-subtle)',
                      background: 'rgba(255,255,255,0.02)',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 20, margin: 0, color: 'var(--text-primary)' }}>
                          {theater.name}
                        </h2>
                        <span className="badge badge-dim" style={{ fontSize: 10, textTransform: 'capitalize' }}>
                          {theater.type?.replace('-', ' ')}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        {theater.area} · {(theater.screens || []).length} screen{(theater.screens || []).length !== 1 ? 's' : ''} · {(theater.features || []).slice(0, 3).join(' · ')}
                      </div>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--gold)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      View Theater & Screens <ChevronRight size={14} />
                    </span>
                  </div>

                  {/* Movie Rows at this Theater */}
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {movieEntries.map(({ movie, shows }, idx) => (
                      <div
                        key={movie.id}
                        style={{
                          padding: '16px 20px',
                          borderTop: idx > 0 ? '1px solid var(--border-subtle)' : 'none',
                          display: 'grid',
                          gridTemplateColumns: 'minmax(220px, 280px) 1fr',
                          gap: 16,
                          alignItems: 'center',
                        }}
                      >
                        <div
                          onClick={() => navigate(`/movie/${movie.id}`)}
                          style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
                        >
                          {movie.posterUrl && (
                            <img
                              src={movie.posterUrl}
                              alt={movie.title}
                              style={{ width: 38, height: 56, objectFit: 'cover', borderRadius: 4 }}
                            />
                          )}
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
                              {movie.title}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                              {movie.language} · {movie.runtime || '2h 30m'}
                            </div>
                          </div>
                        </div>

                        <ShowtimeChips
                          showtimes={shows}
                          movie={movie}
                          theater={theater}
                          cityId={activeCity?.id}
                          hidePast={hidePast}
                          compact
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
