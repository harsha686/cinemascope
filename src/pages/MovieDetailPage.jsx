import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Calendar, Clock, Play, MapPin, Monitor, Sliders, MessageSquare, ChevronRight, Globe, ShieldCheck, Tv, Film, Users, Layers, Share2, Copy, Check, ExternalLink, Send, MessageCircle, Ticket, Star } from 'lucide-react';
import { useApp, getEffectiveMovieStatus } from '../AppContext';
import RatingBreakdown from '../components/reviews/RatingBreakdown';
import ReviewCard from '../components/reviews/ReviewCard';
import ProfessionalReviewCard from '../components/reviews/ProfessionalReviewCard';
import ReviewTabs from '../components/reviews/ReviewTabs';
import ReviewComposer from '../components/reviews/ReviewComposer';
import MovieStatusBar from '../components/library/MovieStatusBar';
import OttStreamingInfo from '../components/movies/OttStreamingInfo';
import WeekendWinnerBadge from '../components/weekend/WeekendWinnerBadge';
import ShareButton from '../components/social/ShareButton';
import SocialMetaTags from '../components/social/SocialMetaTags';
import FavoritePosterPickerModal from '../components/movies/FavoritePosterPickerModal';
import { getUserFavoritePoster } from '../services/userPosterService';
import { SOCIAL_CONTENT_TYPES } from '../services/socialSharingService';
import { getMovieWinningHistory, isWeekendSeries } from '../services/weekendPickService';
import { fetchFullTmdbMovieDetails } from '../services/tmdbService';
import { supabaseService, isSupabaseConfigured } from '../services/supabase';
import ShowtimeChips from '../components/showtimes/ShowtimeChips';
import {
  getShowtimeDates,
  getTheatersForMovieInCity,
  getTheaterShowtimesForMovie,
  getBookingUrls,
} from '../services/showtimesService';
import { fetchLiveMovieShowtimes } from '../services/seatsMovieService';

// Helper to construct real BookMyShow ticket search URL
const getBookMyShowUrl = (movieTitle, cityId = 'visakhapatnam', theaterName = '') => {
  const cityMap = {
    visakhapatnam: 'vizag',
    hyderabad: 'hyderabad',
    vijayawada: 'vijayawada',
    bengaluru: 'bengaluru',
  };
  const bmsCity = cityMap[cityId] || 'vizag';
  const query = theaterName ? `${movieTitle} ${theaterName}` : (movieTitle || '');
  return `https://in.bookmyshow.com/explore/movies-${bmsCity}?search=${encodeURIComponent(query)}`;
};

export default function MovieDetailPage() {
  const { movieId } = useParams();
  const navigate = useNavigate();
  const {
    getMovie,
    getMovieRating,
    getUserReviewForMovie,
    getMovieReviews,
    getMovieUserReviews,
    getMovieProfessionalReviews,
    getProfessionalRating,
    isVerifiedPro,
    getCityTheaters,
    getCity,
    allCities = [],
    allTheaters = [],
    state,
    dispatch,
    refreshData,
  } = useApp();

  const isWeekendTv = isWeekendSeries(movieId);
  const isTmdbTv = movieId?.startsWith('tmdb-tv-') || movieId?.startsWith('tv-') || isWeekendTv;
  const isTmdbMovie = movieId?.startsWith('tmdb-') || movieId?.startsWith('tv-') || isWeekendTv;
  const tmdbId = isTmdbTv 
    ? (movieId.startsWith('tmdb-tv-') ? movieId.replace('tmdb-tv-', 'tv-') : (movieId.startsWith('tv-') ? movieId : `tv-${movieId.replace('tmdb-', '')}`))
    : (isTmdbMovie ? movieId.replace(/^tmdb-(ott-)?/, '') : null);

  const [tmdbMovie, setTmdbMovie] = useState(null);
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [tmdbError, setTmdbError] = useState(null);

  // Ensure page always starts at top on route / movie change
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    try {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch (e) {}
  }, [movieId]);

  // Ensure latest reviews are fetched immediately on mount with zero latency
  useEffect(() => {
    refreshData();
    if (isSupabaseConfigured()) {
      supabaseService.getReviews().then(remoteReviews => {
        if (remoteReviews && remoteReviews.length > 0) {
          dispatch({ type: 'SET_REVIEWS', payload: remoteReviews });
        }
      }).catch(console.warn);
    }
  }, [movieId, refreshData, dispatch]);

  // Fetch TMDB data when ID starts with "tmdb-" or "tv-"
  useEffect(() => {
    if (!isTmdbMovie || !tmdbId) return;
    setTmdbLoading(true);
    fetchFullTmdbMovieDetails(tmdbId)
      .then(m => {
        setTmdbMovie(m);
        setTmdbLoading(false);
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        try {
          document.documentElement.scrollTop = 0;
          document.body.scrollTop = 0;
        } catch (e) {}
      })
      .catch(err => { setTmdbError(err.message); setTmdbLoading(false); });
  }, [isTmdbMovie, tmdbId]);

  const adminMovie = getMovie(movieId);
  const movie = isTmdbMovie ? tmdbMovie : adminMovie;
  const effectiveStatus = movie ? (movie.status === 'ARCHIVED' ? 'ARCHIVED' : getEffectiveMovieStatus(movie)) : '';

  // isNowShowing must only be true when the movie is *genuinely* playing in theaters right now.
  // Admin-managed movies: trust the explicit CURRENTLY_SHOWING status set by the admin.
  // Pure TMDB movies (not in admin catalog): only flag as in-theaters if:
  //   - released within the last 90 days (still plausibly in cinemas)
  //   - no OTT digital release date has passed yet
  // This prevents old/catalog films from showing a "Watch In Theaters" section.
  const isNowShowing = (() => {
    if (effectiveStatus !== 'CURRENTLY_SHOWING') return false;
    // Admin-managed movie — trust the explicit status
    if (!isTmdbMovie || adminMovie) return true;
    // Pure TMDB movie — gate on recency and absence of OTT release
    const rawDate = (movie?.releaseDate || movie?.release_date || '').toString().trim();
    const dateMatch = rawDate.match(/^\d{4}-\d{2}-\d{2}/);
    if (!dateMatch) return false;
    const releaseDateStr = dateMatch[0];
    const todayStr = new Date().toISOString().slice(0, 10);
    const daysSinceRelease = (new Date(todayStr) - new Date(releaseDateStr)) / (1000 * 60 * 60 * 24);
    const hasOtt = !!(movie?.ottReleaseDate && movie.ottReleaseDate <= todayStr);
    return daysSinceRelease >= 0 && daysSinceRelease <= 90 && !hasOtt;
  })();
  const currentUser = state.currentUser;
  const currentCity = useMemo(() => {
    if (typeof state.selectedCity === 'object' && state.selectedCity?.id) {
      return state.selectedCity;
    }
    if (typeof state.selectedCity === 'string') {
      return getCity(state.selectedCity) || allCities[0] || { id: 'visakhapatnam', name: 'Visakhapatnam' };
    }
    return allCities[0] || getCity('visakhapatnam') || { id: 'visakhapatnam', name: 'Visakhapatnam' };
  }, [state.selectedCity, getCity, allCities]);
  const currentUserIsPro = currentUser ? isVerifiedPro(currentUser.id) : false;

  const [sortOption, setSortOption] = useState('newest');
  const [visibleReviews, setVisibleReviews] = useState(5);
  const REVIEWS_PER_PAGE = 5;
  const [showComposer, setShowComposer] = useState(false);
  const [editingReview, setEditingReview] = useState(null);
  const [reviewTab, setReviewTab] = useState('all'); // 'all' | 'audience' | 'professional'
  const [submitAsPro, setSubmitAsPro] = useState(currentUserIsPro);
  const [activeSectionTab, setActiveSectionTab] = useState('reviews'); // 'reviews' | 'streaming' | 'watch-in' | 'watch-now' | 'about' | 'cast' | 'all'
  const [sharingPoster, setSharingPoster] = useState(false);
  const [copiedDmText, setCopiedDmText] = useState(false);
  const [showPosterModal, setShowPosterModal] = useState(false);
  const [userFavPoster, setUserFavPoster] = useState(() => getUserFavoritePoster(movieId));

  useEffect(() => {
    setUserFavPoster(getUserFavoritePoster(movieId));
    const handleFavChange = (e) => {
      const cleanId = String(movieId).toLowerCase().trim();
      if (e.detail?.movieId === cleanId) {
        setUserFavPoster(e.detail.posterUrl || null);
      }
    };
    window.addEventListener('cinemascope_fav_poster_changed', handleFavChange);
    return () => window.removeEventListener('cinemascope_fav_poster_changed', handleFavChange);
  }, [movieId]);

  const handleCopyDmText = () => {
    if (!movie) return;
    const requestMsg = `Hi! Please send me the movie link for "${movie.title}" (${movie.releaseYear || ''})`;
    navigator.clipboard.writeText(requestMsg);
    setCopiedDmText(true);
    setTimeout(() => setCopiedDmText(false), 2500);
  };

  const handleSharePoster = async () => {
    const posterToShare = userFavPoster || movie?.posterUrl;
    if (!movie || !posterToShare) return;
    setSharingPoster(true);
    const title = movie.title;
    const url = `${window.location.origin}/#/movie/${movie.id || movie.tmdbId}`;
    const text = `🎬 *${title}* on CinemaScope\n${url}`;

    if (navigator.canShare) {
      try {
        const res = await fetch(posterToShare, { mode: 'cors' });
        if (res.ok) {
          const blob = await res.blob();
          const file = new File([blob], `${title.replace(/[^a-zA-Z0-9]/g, '_')}_poster.jpg`, { type: blob.type || 'image/jpeg' });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `${title} - CinemaScope`,
              text,
              files: [file],
            });
            setSharingPoster(false);
            return;
          }
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.warn('Direct poster share failed:', err);
        }
      }
    }

    // Fallback: Open WhatsApp with clean link
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    setSharingPoster(false);
  };

  useEffect(() => {
    if (currentUserIsPro) {
      setSubmitAsPro(true);
    }
  }, [currentUserIsPro]);

  const ratingInfo = useMemo(() => getMovieRating(movieId), [getMovieRating, movieId]);
  const proRatingInfo = useMemo(() => getProfessionalRating(movieId), [getProfessionalRating, movieId]);
  const userExistingReview = useMemo(() => currentUser ? getUserReviewForMovie(currentUser.id, movieId) : null, [getUserReviewForMovie, currentUser, movieId]);
  const allReviews = useMemo(() => getMovieReviews(movieId), [getMovieReviews, movieId]);
  const userReviewsList = useMemo(() => getMovieUserReviews(movieId), [getMovieUserReviews, movieId]);
  const proReviewsList = useMemo(() => getMovieProfessionalReviews(movieId), [getMovieProfessionalReviews, movieId]);
  const userRatingInfo = useMemo(() => {
    const effectiveList = userReviewsList.length > 0 ? userReviewsList : allReviews;
    if (!effectiveList || effectiveList.length === 0) return { average: 0, count: 0 };
    const sum = effectiveList.reduce((acc, r) => acc + (r.rating || 0), 0);
    return { average: Math.round((sum / effectiveList.length) * 10) / 10, count: effectiveList.length };
  }, [userReviewsList, allReviews]);

  // Unified movie display score (user average, TMDB normalized score, or admin rating)
  const movieDisplayScore = useMemo(() => {
    if (!movie) return 4.5;
    const hasUserReviews = (userRatingInfo.count || ratingInfo.count) > 0;
    const userAvg = userRatingInfo.average > 0 ? userRatingInfo.average : ratingInfo.average;

    const rawTmdbRating = movie.voteAverage || 0;
    const tmdbAvg5 = rawTmdbRating > 5 ? Math.round((rawTmdbRating / 2) * 10) / 10 : rawTmdbRating;

    return hasUserReviews ? userAvg : (tmdbAvg5 > 0 ? tmdbAvg5 : (movie.rating || 4.5));
  }, [movie, userRatingInfo, ratingInfo]);

  const winningHistory = useMemo(() => {
    const list = getMovieWinningHistory(movieId);
    if (list && list.length > 0) return list;
    if (movie?.title) return getMovieWinningHistory(movie.title);
    return [];
  }, [movieId, movie?.title]);

  // Check if this is an old / archive / catalog movie
  const isOldMovie = useMemo(() => {
    if (!movie) return false;
    if (movie.status === 'ARCHIVED') return true;

    const now = new Date();

    // Past digital / OTT release (e.g. Apr 28, 2022)
    const ottDateStr = movie.ottReleaseDate || (movie.ottRelease && movie.ottRelease.date);
    if (ottDateStr) {
      const ottDate = new Date(ottDateStr);
      if (!isNaN(ottDate.getTime()) && ottDate < now) {
        if (movie.status !== 'CURRENTLY_SHOWING' || !movie.theaters || movie.theaters.length === 0) {
          return true;
        }
      }
    }

    // Past theatrical release (older than 60 days)
    if (movie.releaseDate) {
      const relDate = new Date(movie.releaseDate);
      if (!isNaN(relDate.getTime())) {
        const daysSinceRelease = (now.getTime() - relDate.getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceRelease > 60 && (movie.status !== 'CURRENTLY_SHOWING' || !movie.theaters || movie.theaters.length === 0)) {
          return true;
        }
      }
    }

    // TMDB movies (global catalog / archive) without active local theater assignment
    if (isTmdbMovie) {
      return true;
    }

    return false;
  }, [movie, isTmdbMovie]);

  // Theaters showing this movie in the current city
  const showtimeDates = useMemo(() => getShowtimeDates(7), []);
  const [selectedShowDate, setSelectedShowDate] = useState(showtimeDates[0]?.iso || '');
  const [showTimeFilter, setShowTimeFilter] = useState('all');
  const [liveSeatsData, setLiveSeatsData] = useState({ loading: false, venues: [], fetchedAt: null });

  useEffect(() => {
    let cancelled = false;
    if (!isNowShowing || !movie?.title || !currentCity?.id) {
      setLiveSeatsData({ loading: false, venues: [], fetchedAt: null });
      return;
    }
    setLiveSeatsData(prev => ({ ...prev, loading: true }));
    fetchLiveMovieShowtimes(movie, currentCity.id, selectedShowDate)
      .then(res => {
        if (!cancelled) {
          const venues = res?.venues || [];
          const nextDate = res?.nextAvailableDate;
          if (venues.length === 0 && nextDate && nextDate !== selectedShowDate && selectedShowDate === showtimeDates[0]?.iso && showtimeDates.some(d => d.iso === nextDate)) {
            setSelectedShowDate(nextDate);
            return;
          }
          setLiveSeatsData({
            loading: false,
            venues,
            fetchedAt: res?.fetchedAt || null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLiveSeatsData({ loading: false, venues: [], fetchedAt: null });
        }
      });
    return () => { cancelled = true; };
  }, [isNowShowing, movie?.id, movie?.title, currentCity?.id, selectedShowDate]);

  const localTheaters = useMemo(() => {
    if (!currentCity || !movie || isTmdbMovie || isOldMovie) return [];
    if (effectiveStatus !== 'CURRENTLY_SHOWING') return [];
    const cityTheaters = getCityTheaters(currentCity.id);
    return getTheatersForMovieInCity(movie, cityTheaters);
  }, [getCityTheaters, currentCity, movie, isTmdbMovie, isOldMovie, effectiveStatus]);

  // Cities that have confirmed theater screenings for this movie
  const citiesWithScreenings = useMemo(() => {
    if (!movie || effectiveStatus !== 'CURRENTLY_SHOWING') return [];
    return allCities.map(city => {
      const cityTheaters = getCityTheaters(city.id);
      const showingTheaters = getTheatersForMovieInCity(movie, cityTheaters);
      return {
        ...city,
        theatersCount: showingTheaters.length,
        theaters: showingTheaters,
      };
    });
  }, [movie, effectiveStatus, allCities, getCityTheaters]);

  // Active review list based on tab
  const activeReviews = useMemo(() => {
    if (reviewTab === 'audience') return userReviewsList;
    if (reviewTab === 'professional') return proReviewsList;
    return allReviews;
  }, [reviewTab, allReviews, userReviewsList, proReviewsList]);

  // Sort reviews
  const sortedReviews = useMemo(() => {
    const list = [...activeReviews];
    if (sortOption === 'newest') list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    else if (sortOption === 'highest') list.sort((a, b) => b.rating - a.rating);
    else if (sortOption === 'lowest') list.sort((a, b) => a.rating - b.rating);
    else if (sortOption === 'helpful') list.sort((a, b) => (b.likesCount || 0) - (a.likesCount || 0));
    return list;
  }, [activeReviews, sortOption]);

  // Reset visible count when sort or tab changes
  useEffect(() => { setVisibleReviews(REVIEWS_PER_PAGE); }, [sortOption, reviewTab]);

  // Loading state for TMDB movies & TV series
  if (isTmdbMovie && tmdbLoading) {
    return (
      <div style={{ minHeight: '100vh', padding: '120px 24px', textAlign: 'center', background: 'var(--bg)' }}>
        <div style={{
          width: 44,
          height: 44,
          borderRadius: '50%',
          border: '3px solid rgba(220,182,91,0.2)',
          borderTopColor: 'var(--gold)',
          margin: '0 auto 20px',
          animation: 'spin 0.8s linear infinite',
        }} />
        <div style={{ fontFamily: 'var(--font-serif)', color: 'var(--gold)', fontSize: 18, marginBottom: 8, letterSpacing: '0.04em' }}>
          {isTmdbTv ? 'Loading series…' : 'Loading movie…'}
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, maxWidth: 360, margin: '0 auto' }}>
          {isTmdbTv ? 'Fetching from global TV & series archive' : 'Fetching from global movie archive'}
        </p>
      </div>
    );
  }

  if (!movie) {
    return (
      <div style={{ padding: '80px 24px', textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', color: 'var(--gold)' }}>
          {isTmdbTv ? 'Series Not Found' : 'Movie Not Found'}
        </h1>
        <p style={{ color: 'var(--text-secondary)', marginTop: 12 }}>
          {tmdbError ? `Error: ${tmdbError}` : `The requested ${isTmdbTv ? 'series' : 'movie'} could not be found.`}
        </p>
        <button onClick={() => navigate('/discover')} className="btn btn-outline" style={{ marginTop: 24 }}>
          ← Explore Discover
        </button>
      </div>
    );
  }

  const handleDeleteOwnReview = (reviewId) => {
    dispatch({ type: 'DELETE_REVIEW', payload: reviewId });
    setEditingReview(null);
  };

  const handleEditClick = (rev) => {
    setActiveSectionTab('reviews');
    setEditingReview(rev);
    setSubmitAsPro(rev.reviewType === 'PROFESSIONAL' || (currentUserIsPro && rev.reviewType !== 'USER'));
    setShowComposer(true);
    setTimeout(() => {
      const elem = document.getElementById('review-composer-form') || document.getElementById('reviews-section');
      if (elem) {
        elem.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const handleWriteClick = () => {
    if (!currentUser) {
      navigate('/login', { state: { from: `/movie/${movieId}` } });
      return;
    }
    setActiveSectionTab('reviews');
    if (userExistingReview) {
      setEditingReview(userExistingReview);
      setSubmitAsPro(userExistingReview.reviewType === 'PROFESSIONAL' || (currentUserIsPro && userExistingReview.reviewType !== 'USER'));
    } else {
      setEditingReview(null);
      setSubmitAsPro(currentUserIsPro);
    }
    setShowComposer(true);
    setTimeout(() => {
      const elem = document.getElementById('reviews-section');
      if (elem) {
        elem.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  // YouTube embed helper
  const getEmbedUrl = (url) => {
    if (!url) return null;
    if (url.includes('embed')) return url;
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
    return match ? `https://www.youtube.com/embed/${match[1]}` : null;
  };

  const embedTrailer = getEmbedUrl(movie.trailerUrl);

  return (
    <div className="page-enter" style={{ minHeight: '100vh', paddingBottom: 60 }}>
      {/* Dynamic Open Graph Meta Tags */}
      <SocialMetaTags
        contentType={SOCIAL_CONTENT_TYPES.MOVIE}
        data={movie}
      />
      {/* Backdrop Hero Header */}
      <div style={{
        position: 'relative',
        minHeight: 520,
        marginTop: 'calc(-1 * var(--nav-height))',
        background: `linear-gradient(to bottom, rgba(10,8,6,0.35) 0%, rgba(10,8,6,0.85) 70%, #0a0806 100%), url(${movie.backdropUrl || movie.posterUrl}) center/cover no-repeat`,
        padding: 'calc(var(--nav-height) + 32px) 24px 40px',
        display: 'flex',
        alignItems: 'flex-end',
      }}>
        <div className="container" style={{ position: 'relative', zIndex: 2, width: '100%' }}>
          {/* Breadcrumb */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
            <Link to="/" style={{ fontSize: 11, color: 'var(--text-muted)' }}>Home</Link>
            <span style={{ color: 'var(--border)', fontSize: 10 }}>/</span>
            {movie.isTv ? (
              <Link to="/discover?type=tv" style={{ fontSize: 11, color: 'var(--text-muted)' }}>TV Series</Link>
            ) : (
              <Link to="/movies" style={{ fontSize: 11, color: 'var(--text-muted)' }}>Movies</Link>
            )}
            <span style={{ color: 'var(--border)', fontSize: 10 }}>/</span>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{movie.title}</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 32, alignItems: 'end' }} className="hero-grid">
            {/* Real Official / User Favorite Poster */}
            <div
              style={{
                width: 220,
                aspectRatio: '2/3',
                borderRadius: 'var(--radius-sm)',
                overflow: 'hidden',
                boxShadow: userFavPoster ? 'var(--shadow-card), 0 0 35px rgba(220, 182, 91, 0.45)' : 'var(--shadow-card), 0 0 30px rgba(0,0,0,0.8)',
                border: userFavPoster ? '2px solid var(--gold)' : '1px solid var(--border)',
                flexShrink: 0,
                position: 'relative',
                cursor: 'pointer',
              }}
              onClick={() => setShowPosterModal(true)}
              title="Click to view or change poster"
            >
              <img
                src={userFavPoster || movie.posterUrl}
                alt={`${movie.title} poster`}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                onError={(e) => { e.target.src = '/demo-frame.jpg'; }}
              />
            </div>

            {/* Movie Info */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {winningHistory.length > 0 && (
                  <WeekendWinnerBadge
                    genreName={winningHistory[0].genreName}
                    roundName={winningHistory[0].roundName}
                    size="sm"
                  />
                )}
                {movie.isTv ? (
                  <span className="badge" style={{ background: 'linear-gradient(135deg, #9333ea, #6b21a8)', color: '#ffffff', fontWeight: 700 }}>
                    SERIES
                  </span>
                ) : (
                  (effectiveStatus === 'CURRENTLY_SHOWING' || effectiveStatus === 'COMING_SOON') && (
                    <span className={`badge ${effectiveStatus === 'CURRENTLY_SHOWING' ? 'badge-verified' : 'badge-estimated'}`}>
                      {effectiveStatus === 'CURRENTLY_SHOWING' ? 'Now Showing' : 'Coming Soon'}
                    </span>
                  )
                )}
                {movie.network && <span className="badge badge-dim">{movie.network}</span>}
                <span className="badge badge-gold">{movie.language}</span>
                {movie.certificate && <span className="badge badge-dim">{movie.certificate}</span>}
                {(movie.ottPlatform || movie.ottReleaseDate || (movie.ottPlatforms && movie.ottPlatforms.length > 0)) && (
                  <span
                    onClick={() => {
                      const el = document.getElementById('streaming-section');
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="badge"
                    style={{
                      background: 'rgba(16,185,129,0.12)',
                      color: '#10b981',
                      border: '1px solid rgba(16,185,129,0.3)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4
                    }}
                    title="Jump to Streaming details"
                  >
                    <Tv size={11} /> {movie.ottPlatform ? `Streaming on ${movie.ottPlatform}` : 'OTT Available'}
                  </span>
                )}
                {movie.aspectRatio && (
                  <span className="badge badge-dim" style={{ marginLeft: 'auto' }}>
                    Ratio: {movie.aspectRatio}
                  </span>
                )}
              </div>

              <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(28px, 4.5vw, 52px)', color: 'var(--text-primary)', lineHeight: 1.1 }}>
                {movie.title}
              </h1>

              {movie.originalTitle && movie.originalTitle !== movie.title && (
                <div style={{ fontFamily: 'var(--font-italic)', fontSize: 16, color: 'var(--text-secondary)' }}>
                  Original Title: {movie.originalTitle}
                </div>
              )}

              {/* Score & Counts */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginTop: 4 }}>
                {(() => {
                  const hasUserReviews = (userRatingInfo.count || ratingInfo.count) > 0;
                  const userAvg = userRatingInfo.average > 0 ? userRatingInfo.average : ratingInfo.average;

                  // Normalize TMDB archive rating to 5-star scale
                  const rawTmdbRating = movie.voteAverage || 0;
                  const tmdbAvg5 = rawTmdbRating > 5 ? Math.round((rawTmdbRating / 2) * 10) / 10 : rawTmdbRating;
                  const tmdbAvg10 = movie.voteAverage10 || (rawTmdbRating > 5 ? rawTmdbRating : Math.round(rawTmdbRating * 20) / 10);
                  const tmdbVoteCount = movie.voteCount || 0;

                  const displayScore = hasUserReviews ? userAvg : (tmdbAvg5 > 0 ? tmdbAvg5 : null);
                  const starCount = displayScore ? Math.round(displayScore) : 0;

                  return (
                    <>
                      {/* User / Audience Rating */}
                      <div
                        onClick={() => {
                          setActiveSectionTab('reviews');
                          setReviewTab('audience');
                          const elem = document.getElementById('reviews-section');
                          if (elem) elem.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}
                        title={hasUserReviews ? "Jump to audience reviews" : (tmdbAvg10 > 0 ? `TMDb Global Rating: ${tmdbAvg10.toFixed(1)}/10` : 'Reviews')}
                      >
                        <span style={{ fontSize: 28, fontWeight: 800, color: 'var(--gold)', lineHeight: 1 }}>
                          {displayScore !== null ? displayScore.toFixed(1) : 'N/A'}
                        </span>
                        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>/ 5</span>
                        <span style={{ fontSize: 18, color: 'var(--gold)', letterSpacing: -1 }}>
                          {'★'.repeat(starCount)}{'☆'.repeat(5 - starCount)}
                        </span>
                      </div>
                      <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
                      <span
                        onClick={() => {
                          setActiveSectionTab('reviews');
                          setReviewTab('audience');
                          const elem = document.getElementById('reviews-section');
                          if (elem) elem.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        style={{ fontSize: 13, color: 'var(--text-secondary)', cursor: 'pointer' }}
                        title="Jump to audience reviews"
                      >
                        {hasUserReviews ? (
                          <>
                            <strong style={{ color: 'var(--text-primary)' }}>{userRatingInfo.count || ratingInfo.count}</strong> user reviews
                          </>
                        ) : tmdbVoteCount > 0 ? (
                          <>
                            <strong style={{ color: 'var(--text-primary)' }}>{tmdbVoteCount.toLocaleString()}</strong> global ratings{' '}
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>(TMDb: {tmdbAvg10.toFixed(1)}/10)</span>
                          </>
                        ) : (
                          <span>No reviews yet</span>
                        )}
                      </span>

                      {/* If movie has both user reviews and global TMDb rating, show TMDb score badge */}
                      {hasUserReviews && tmdbAvg5 > 0 && (
                        <>
                          <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '3px 10px',
                              borderRadius: 4,
                              background: 'rgba(255,255,255,0.04)',
                              border: '1px solid var(--border-subtle)',
                              fontSize: 12,
                              color: 'var(--text-secondary)'
                            }}
                            title={`TMDb Global Rating: ${tmdbAvg10.toFixed(1)} / 10 based on ${tmdbVoteCount.toLocaleString()} votes`}
                          >
                            <span style={{ color: 'var(--gold)', fontWeight: 700 }}>★ {tmdbAvg5.toFixed(1)}/5</span>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>TMDb ({tmdbAvg10.toFixed(1)}/10)</span>
                          </div>
                        </>
                      )}
                    </>
                  );
                })()}

                {/* Professional Critic Rating */}
                <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
                <div
                  onClick={() => {
                    setActiveSectionTab('reviews');
                    setReviewTab('professional');
                    const elem = document.getElementById('reviews-section');
                    if (elem) elem.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    padding: '3px 10px',
                    borderRadius: 4,
                    background: 'linear-gradient(135deg, rgba(16,185,129,0.12), rgba(5,150,105,0.06))',
                    border: '1px solid rgba(16,185,129,0.3)',
                    transition: 'border-color 0.15s ease',
                  }}
                  title="Jump to professional critic reviews"
                  onMouseEnter={e => e.currentTarget.style.borderColor = 'rgba(16,185,129,0.6)'}
                  onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(16,185,129,0.3)'}
                >
                  <ShieldCheck size={16} color="#10b981" />
                  {proRatingInfo.count > 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 20, fontWeight: 800, color: '#10b981', lineHeight: 1 }}>
                        {proRatingInfo.average.toFixed(1)}
                      </span>
                      <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>/ 5</span>
                      <span style={{ fontSize: 14, color: '#10b981', letterSpacing: -1 }}>
                        {'★'.repeat(Math.round(proRatingInfo.average))}{'☆'.repeat(5 - Math.round(proRatingInfo.average))}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        · <strong style={{ color: '#10b981' }}>{proRatingInfo.count}</strong> critic{proRatingInfo.count !== 1 ? 's' : ''}
                      </span>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#10b981' }}>
                      <span style={{ fontWeight: 600 }}>Critics</span>
                      <span style={{ color: 'var(--text-muted)' }}>· No reviews yet</span>
                    </div>
                  )}
                </div>
                {movie.runtime && (
                  <>
                    <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={13} color="var(--gold)" /> {movie.runtime}
                    </span>
                  </>
                )}
                {movie.releaseDate && (
                  <>
                    <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Calendar size={13} color="var(--gold)" /> {movie.releaseDate}
                    </span>
                  </>
                )}
              </div>

              {/* Genres */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                {movie.genres?.map(g => (
                  <span key={g} style={{ padding: '3px 10px', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-subtle)', fontSize: 11, color: 'var(--text-secondary)', borderRadius: 2 }}>
                    {g}
                  </span>
                ))}
              </div>

              {/* Primary Action Button */}
              <div style={{ display: 'flex', gap: 12, marginTop: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={handleWriteClick}
                  className="btn btn-primary"
                  style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                >
                  <MessageSquare size={16} />
                  {userExistingReview ? 'Edit Your Review' : 'Write a Review'}
                </button>

                {/* Aesthetic Social Card Generator Button */}
                <ShareButton
                  contentType={SOCIAL_CONTENT_TYPES.MOVIE}
                  data={{
                    ...movie,
                    posterUrl: userFavPoster || movie.posterUrl,
                    selectedPosterUrl: userFavPoster || movie.posterUrl,
                    rating: movieDisplayScore,
                    displayScore: movieDisplayScore,
                    personalRating: userExistingReview?.rating || movie.personalRating || null,
                  }}
                  variant="outline"
                  size="md"
                  customLabel="Share"
                />

                {movie.trailerUrl && (
                  <a
                    href={movie.trailerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline"
                    style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                  >
                    <Play size={16} /> Watch Trailer
                  </a>
                )}
              </div>

              {/* Personal Movie Status Bar */}
              <div style={{ marginTop: 16 }}>
                <MovieStatusBar
                  tmdbId={isTmdbMovie ? tmdbId : movieId}
                  movieMeta={{ title: movie.title, posterUrl: movie.posterUrl }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="container" style={{ padding: '48px 24px 80px' }}>
        <div style={{ maxWidth: 1040, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 32 }} className="detail-layout">

            {/* Sub-Navigation Tabs */}
            <div id="main-content-tabs" style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              borderBottom: '1px solid var(--border-subtle)',
              padding: '10px 0 14px',
              flexWrap: 'wrap',
              position: 'sticky',
              top: 'var(--nav-height)',
              background: 'rgba(10, 8, 6, 0.95)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              zIndex: 15,
            }}>
              {[
                { id: 'reviews', label: 'What People Think', icon: <MessageSquare size={14} />, count: allReviews.length },
                { id: 'streaming', label: 'Streaming In', icon: <Tv size={14} /> },
                isNowShowing
                  ? { id: 'watch-in', label: 'Watch In', icon: <MapPin size={14} /> }
                  : { id: 'watch-now', label: 'Watch Now', icon: <Play size={14} /> },
                { id: 'about', label: movie.isTv ? 'About Series' : 'About Movie', icon: movie.isTv ? <Tv size={14} /> : <Film size={14} /> },
                { id: 'cast', label: movie.isTv ? 'Cast & Creators' : 'Cast & Filmmakers', icon: <Users size={14} />, count: (movie.cast?.length || 0) + (movie.director ? 1 : 0) },
                { id: 'all', label: 'All Info', icon: <Layers size={14} /> },
              ].map(tab => {
                const isActive = activeSectionTab === tab.id || (tab.id === 'watch-in' && activeSectionTab === 'watch-now') || (tab.id === 'watch-now' && activeSectionTab === 'watch-in');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveSectionTab(tab.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '8px 16px',
                      borderRadius: 20,
                      fontSize: 13,
                      fontFamily: 'var(--font-serif)',
                      fontWeight: 600,
                      cursor: 'pointer',
                      letterSpacing: '0.04em',
                      transition: 'all 0.15s ease',
                      background: isActive ? 'var(--gold-faint)' : 'rgba(255,255,255,0.02)',
                      color: isActive ? 'var(--gold)' : 'var(--text-muted)',
                      border: isActive ? '1px solid var(--gold-dim)' : '1px solid var(--border-subtle)',
                    }}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    {tab.count !== undefined && tab.count > 0 && (
                      <span style={{
                        fontSize: 11,
                        padding: '1px 7px',
                        borderRadius: 10,
                        background: isActive ? 'rgba(220,182,91,0.25)' : 'rgba(255,255,255,0.06)',
                        color: isActive ? 'var(--gold)' : 'var(--text-muted)',
                      }}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* STREAMING IN SECTION */}
            {(activeSectionTab === 'streaming' || activeSectionTab === 'all') && (
              <div id="streaming-in-section" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 20, color: 'var(--text-primary)', letterSpacing: '0.04em', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Tv size={20} color="var(--gold)" />
                      <span>Streaming In</span>
                    </h2>
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                      Official OTT platforms, digital release schedule &amp; streaming availability for {movie.title}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveSectionTab(isNowShowing ? 'watch-in' : 'watch-now')}
                    className="btn btn-outline btn-sm"
                    style={{
                      fontSize: 12,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      borderColor: 'rgba(212,175,55,0.4)',
                      color: 'var(--gold)',
                      background: 'rgba(212,175,55,0.06)',
                    }}
                  >
                    {isNowShowing ? <MapPin size={13} /> : <Play size={13} />}
                    <span>{isNowShowing ? 'Watch In (Theaters) →' : 'Watch Now (DM for link) →'}</span>
                  </button>
                </div>

                {/* OttStreamingInfo Component */}
                <OttStreamingInfo movie={movie} />
              </div>
            )}

            {/* WATCH IN SECTION (For Now Showing Theatrical Movies) */}
            {isNowShowing && (activeSectionTab === 'watch-in' || activeSectionTab === 'watch-now' || activeSectionTab === 'all') && (
              <div id="watch-in-section" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 20, color: 'var(--text-primary)', letterSpacing: '0.04em', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                      <MapPin size={20} color="var(--gold)" />
                      <span>Watch In Theaters</span>
                    </h2>
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, marginBottom: 0 }}>
                      Theaters &amp; technical cinema specs in <strong style={{ color: 'var(--gold)' }}>{currentCity?.name}</strong>
                    </p>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <a
                      href={getBookMyShowUrl(movie.title, currentCity?.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-sm"
                      style={{
                        fontSize: 12,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        background: 'linear-gradient(135deg, #d32f2f, #b71c1c)',
                        color: '#ffffff',
                        border: '1px solid rgba(255,255,255,0.2)',
                        fontWeight: 600,
                        textDecoration: 'none',
                        padding: '6px 14px',
                        borderRadius: 'var(--radius-sm)',
                        boxShadow: '0 2px 8px rgba(211,47,47,0.3)',
                      }}
                    >
                      <Ticket size={13} />
                      <span>Check Live Tickets on BookMyShow ↗</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => navigate('/compare')}
                      className="btn btn-outline btn-sm"
                      style={{
                        fontSize: 12,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Monitor size={13} />
                      <span>Compare Cinema Screens →</span>
                    </button>
                  </div>
                </div>

                {/* Location Filter & City Selector Bar */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 18px',
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  flexWrap: 'wrap',
                }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    <MapPin size={14} color="var(--gold)" /> Choose Location:
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {allCities.map(city => {
                      const isSelected = (currentCity?.id || 'visakhapatnam') === city.id;
                      const matchCityData = citiesWithScreenings.find(c => c.id === city.id);
                      const count = matchCityData ? matchCityData.theatersCount : 0;
                      return (
                        <button
                          key={city.id}
                          type="button"
                          onClick={() => dispatch({ type: 'SET_CITY', payload: city })}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '6px 14px',
                            borderRadius: 20,
                            fontSize: 12,
                            fontFamily: 'var(--font-sans)',
                            cursor: 'pointer',
                            background: isSelected ? 'var(--gold)' : 'rgba(255,255,255,0.05)',
                            color: isSelected ? '#000' : (count > 0 ? 'var(--text-primary)' : 'var(--text-secondary)'),
                            border: `1px solid ${isSelected ? 'var(--gold)' : 'rgba(255,255,255,0.1)'}`,
                            fontWeight: isSelected ? 700 : 500,
                            transition: 'all 150ms ease',
                          }}
                        >
                          <span>{city.name}</span>
                          <span style={{
                            fontSize: 10,
                            padding: '1px 6px',
                            borderRadius: 10,
                            background: isSelected ? 'rgba(0,0,0,0.25)' : (count > 0 ? 'rgba(220,182,91,0.18)' : 'rgba(255,255,255,0.06)'),
                            color: isSelected ? '#000' : (count > 0 ? 'var(--gold)' : 'var(--text-muted)'),
                            fontWeight: 700,
                          }}>
                            {count > 0 ? `${count} theater${count !== 1 ? 's' : ''}` : 'No shows'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Date & Time Filters for Live / Verified Showtimes */}
                {(liveSeatsData.venues.length > 0 || localTheaters.some(t => getTheaterShowtimesForMovie(movie, t, selectedShowDate).length > 0)) && (
                  <div style={{ marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                      {showtimeDates.map(d => {
                        const active = d.iso === selectedShowDate;
                        return (
                          <button
                            key={d.iso}
                            type="button"
                            onClick={() => setSelectedShowDate(d.iso)}
                            style={{
                              minWidth: 68, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', flexShrink: 0,
                              border: `1px solid ${active ? 'var(--gold)' : 'var(--border-subtle)'}`,
                              background: active ? 'var(--gold)' : 'var(--bg-card)',
                              color: active ? '#0a0806' : 'var(--text-primary)',
                              display: 'flex', flexDirection: 'column', alignItems: 'center',
                            }}
                          >
                            <span style={{ fontSize: 10, textTransform: 'uppercase', opacity: active ? 0.85 : 0.65 }}>{d.dayLabel}</span>
                            <span style={{ fontSize: 14, fontWeight: 700 }}>{d.dateNum}</span>
                            <span style={{ fontSize: 10, opacity: active ? 0.85 : 0.65 }}>{d.monthLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {[
                        { id: 'all', label: 'All Times' },
                        { id: 'starting_soon', label: 'Starting Soon' },
                        { id: 'morning', label: 'Morning' },
                        { id: 'afternoon', label: 'Afternoon' },
                        { id: 'evening', label: 'Evening' },
                        { id: 'night', label: 'Night' },
                      ].map(tb => {
                        const active = showTimeFilter === tb.id;
                        return (
                          <button
                            key={tb.id}
                            type="button"
                            onClick={() => setShowTimeFilter(tb.id)}
                            style={{
                              padding: '4px 11px', borderRadius: 999, fontSize: 11, cursor: 'pointer',
                              border: `1px solid ${active ? 'var(--gold)' : 'var(--border-subtle)'}`,
                              background: active ? 'rgba(201,168,76,0.14)' : 'transparent',
                              color: active ? 'var(--gold)' : 'var(--text-muted)',
                            }}
                          >
                            {tb.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Live seats.movie Venues List OR Confirmed Local Theaters List */}
                {liveSeatsData.loading && liveSeatsData.venues.length === 0 ? (
                  <div style={{ padding: '36px 24px', textAlign: 'center', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
                    <div style={{ fontSize: 14, color: 'var(--gold)', marginBottom: 6 }}>Fetching live theaters & showtimes in {currentCity?.name}...</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Syncing real-time schedules and seat availability</div>
                  </div>
                ) : liveSeatsData.venues.length > 0 ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 16 }}>
                    {liveSeatsData.venues.map(v => {
                      const filteredShows = (v.shows || []).filter(s => {
                        if (showTimeFilter === 'starting_soon') return s.status === 'starting_soon' || s.status === 'filling_fast';
                        if (['morning', 'afternoon', 'evening', 'night'].includes(showTimeFilter)) return s.bucket === showTimeFilter;
                        return true;
                      });
                      return (
                        <div
                          key={v.id}
                          style={{
                            background: 'linear-gradient(135deg, rgba(220,182,91,0.08) 0%, rgba(20,17,13,0.95) 100%)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 8,
                            padding: '20px 22px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                            <div>
                              <div style={{ fontSize: 11, fontFamily: 'var(--font-serif)', color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 2 }}>
                                {v.companyCode || 'Cinema'}
                              </div>
                              <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: 16, color: 'var(--text-primary)', margin: 0, fontWeight: 700 }}>
                                {v.name}
                              </h4>
                              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                                {v.isFnbAvailable ? '🍿 Food & Beverages' : ''}
                                {v.info?.length > 0 ? `${v.isFnbAvailable ? ' · ' : ''}${v.info.join(' · ')}` : ''}
                              </div>
                            </div>
                            <span className="badge badge-gold" style={{ fontSize: 10, flexShrink: 0 }}>
                              {v.shows.length} {v.shows.length === 1 ? 'Show' : 'Shows'}
                            </span>
                          </div>

                          <ShowtimeChips
                            showtimes={filteredShows}
                            movie={movie}
                            theater={{ id: v.venueCode, name: v.name, cityId: currentCity?.id, venueUrl: v.venueUrl }}
                            cityId={currentCity?.id}
                            hidePast={selectedShowDate === showtimeDates[0]?.iso}
                            compact
                          />

                          <div style={{
                            marginTop: 'auto',
                            paddingTop: 12,
                            borderTop: '1px solid rgba(255,255,255,0.06)',
                            display: 'flex',
                            gap: 8,
                            flexWrap: 'wrap',
                          }}>
                            <a
                              href={v.venueUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 5,
                                fontSize: 11, fontWeight: 600, color: '#ffffff',
                                background: 'rgba(220, 53, 69, 0.88)', padding: '5px 10px',
                                borderRadius: 4, textDecoration: 'none',
                              }}
                            >
                              <Ticket size={12} /> <span>BookMyShow ↗</span>
                            </a>
                            <a
                              href={v.districtUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 4,
                                fontSize: 11, fontWeight: 600, color: '#e9d5ff',
                                background: 'rgba(139, 92, 246, 0.22)', border: '1px solid rgba(139, 92, 246, 0.45)',
                                padding: '5px 10px', borderRadius: 4, textDecoration: 'none',
                              }}
                            >
                              <span>District ↗</span>
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : localTheaters.length > 0 ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 16 }}>
                    {localTheaters.map(t => {
                      const primaryScreen = (t.screens && t.screens.length > 0)
                        ? (t.screens.find(s => s.aspectRatio === movie.aspectRatio) || t.screens[0])
                        : null;
                      const bmsTheaterUrl = getBookMyShowUrl(movie.title, currentCity?.id, t.name);
                      const districtTheaterUrl = getBookingUrls(movie.title, currentCity?.id, t.name).districtUrl;
                      const rawShows = getTheaterShowtimesForMovie(movie, t, selectedShowDate);
                      const theaterShows = rawShows.filter(s => {
                        if (showTimeFilter === 'starting_soon') return s.status === 'starting_soon';
                        if (['morning', 'afternoon', 'evening', 'night'].includes(showTimeFilter)) return s.bucket === showTimeFilter;
                        return true;
                      });

                      return (
                        <div
                          key={t.id}
                          onClick={() => navigate(`/theater/${t.id}`)}
                          style={{
                            background: 'linear-gradient(135deg, rgba(220,182,91,0.08) 0%, rgba(20,17,13,0.95) 100%)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 8,
                            padding: '20px 22px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                            cursor: 'pointer',
                            transition: 'all 200ms ease',
                            position: 'relative',
                          }}
                          onMouseEnter={e => {
                            e.currentTarget.style.borderColor = 'var(--gold-dim)';
                            e.currentTarget.style.transform = 'translateY(-2px)';
                            e.currentTarget.style.boxShadow = '0 6px 20px rgba(0,0,0,0.4)';
                          }}
                          onMouseLeave={e => {
                            e.currentTarget.style.borderColor = 'var(--border-subtle)';
                            e.currentTarget.style.transform = 'translateY(0)';
                            e.currentTarget.style.boxShadow = 'none';
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                            <div>
                              <div style={{ fontSize: 11, fontFamily: 'var(--font-serif)', color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 2 }}>
                                {t.chain || 'Cinema'}
                              </div>
                              <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: 16, color: 'var(--text-primary)', margin: 0, fontWeight: 700 }}>
                                {t.name}
                              </h4>
                              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                                📍 {t.area}
                              </div>
                            </div>
                            <span className="badge badge-gold" style={{ fontSize: 10, flexShrink: 0 }}>
                              {t.totalScreens} {t.totalScreens === 1 ? 'Screen' : 'Screens'}
                            </span>
                          </div>

                          {/* Screen Specs & Aspect Ratio Match */}
                          {primaryScreen && (
                            <div style={{
                              padding: '10px 12px',
                              background: 'rgba(255,255,255,0.03)',
                              border: '1px solid rgba(255,255,255,0.06)',
                              borderRadius: 6,
                              fontSize: 11,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                  🖥️ {primaryScreen.name || 'Main Screen'}
                                </span>
                                <span style={{ color: 'var(--gold)', fontWeight: 600 }}>
                                  {primaryScreen.aspectRatio || movie.aspectRatio || '2.39:1 Scope'}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: 'var(--text-muted)', fontSize: 10 }}>
                                {primaryScreen.soundSystem && (
                                  <span>🔊 {primaryScreen.soundSystem}</span>
                                )}
                                {primaryScreen.projectorType && (
                                  <span>📽️ {primaryScreen.projectorType}</span>
                                )}
                              </div>
                            </div>
                          )}

                          {t.features && t.features.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {t.features.slice(0, 3).map((feat, i) => (
                                <span
                                  key={i}
                                  style={{
                                    fontSize: 10,
                                    padding: '2px 7px',
                                    borderRadius: 4,
                                    background: 'rgba(255,255,255,0.05)',
                                    color: 'var(--text-secondary)',
                                    border: '1px solid rgba(255,255,255,0.08)',
                                  }}
                                >
                                  {feat}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Verified Showtimes (only when configured) */}
                          {theaterShows.length > 0 && (
                            <div onClick={e => e.stopPropagation()} style={{ paddingTop: 4 }}>
                              <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
                                Showtimes
                              </div>
                              <ShowtimeChips
                                showtimes={theaterShows}
                                movie={movie}
                                theater={t}
                                cityId={currentCity?.id}
                                hidePast={selectedShowDate === showtimeDates[0]?.iso}
                                compact
                              />
                            </div>
                          )}

                          {/* Action Buttons: Book on BMS & District & View Specs */}
                          <div style={{
                            marginTop: 'auto',
                            paddingTop: 12,
                            borderTop: '1px solid rgba(255,255,255,0.06)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            flexWrap: 'wrap',
                          }}>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <a
                                href={bmsTheaterUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  color: '#ffffff',
                                  background: 'rgba(220, 53, 69, 0.88)',
                                  padding: '5px 10px',
                                  borderRadius: 4,
                                  textDecoration: 'none',
                                  transition: 'background 150ms ease',
                                }}
                                onMouseEnter={e => e.currentTarget.style.background = '#d32f2f'}
                                onMouseLeave={e => e.currentTarget.style.background = 'rgba(220, 53, 69, 0.88)'}
                              >
                                <Ticket size={12} />
                                <span>BookMyShow ↗</span>
                              </a>
                              <a
                                href={districtTheaterUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  color: '#e9d5ff',
                                  background: 'rgba(139, 92, 246, 0.22)',
                                  border: '1px solid rgba(139, 92, 246, 0.45)',
                                  padding: '5px 10px',
                                  borderRadius: 4,
                                  textDecoration: 'none',
                                }}
                              >
                                <span>District ↗</span>
                              </a>
                            </div>

                            <div style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 11,
                              color: 'var(--gold)',
                              fontWeight: 600,
                            }}>
                              <span>Screen Specs</span>
                              <ChevronRight size={13} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{
                    padding: '36px 24px',
                    textAlign: 'center',
                    background: 'var(--bg-card)',
                    border: '1px dashed var(--border)',
                    borderRadius: 8,
                  }}>
                    <MapPin size={32} color="var(--gold-dim)" style={{ margin: '0 auto 12px' }} />
                    <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 17, color: 'var(--text-primary)', margin: '0 0 6px' }}>
                      No local theater screenings currently assigned in {currentCity?.name || 'this city'}
                    </h3>
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 480, margin: '0 auto 18px', lineHeight: 1.5 }}>
                      Theater screenings can be configured in the Admin Dashboard. You can also check real-time live tickets and showtimes for <strong>"{movie.title}"</strong> directly on BookMyShow:
                    </p>

                    <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
                      <a
                        href={getBookMyShowUrl(movie.title, currentCity?.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: 'linear-gradient(135deg, #d32f2f, #b71c1c)',
                          color: '#ffffff',
                          fontWeight: 600,
                          textDecoration: 'none',
                          padding: '7px 16px',
                          borderRadius: 'var(--radius-sm)',
                        }}
                      >
                        <Ticket size={14} />
                        <span>Search "{movie.title}" on BookMyShow ({currentCity?.name}) ↗</span>
                      </a>

                      {/* Quick jump to cities where movie IS screening */}
                      {citiesWithScreenings.some(c => c.theatersCount > 0) && (
                        citiesWithScreenings.filter(c => c.theatersCount > 0).map(c => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => dispatch({ type: 'SET_CITY', payload: c })}
                            className="btn btn-outline btn-sm"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderColor: 'var(--gold-dim)', color: 'var(--gold)' }}
                          >
                            <MapPin size={13} />
                            <span>Switch to {c.name} ({c.theatersCount} {c.theatersCount === 1 ? 'theater' : 'theaters'}) →</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Screen Format Presentation Spec for this Movie */}
                {movie.aspectRatio && (
                  <div style={{
                    padding: '20px 24px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 16,
                  }}>
                    <div>
                      <div style={{ fontSize: 11, fontFamily: 'var(--font-serif)', color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 4 }}>
                        Screen Format Presentation
                      </div>
                      <div style={{ fontSize: 14, color: 'var(--text-primary)', fontWeight: 600 }}>
                        Target Native Aspect Ratio: <strong style={{ color: 'var(--gold)', fontFamily: 'var(--font-serif)', fontSize: 16 }}>{movie.aspectRatio}</strong>
                      </div>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0', maxWidth: 540 }}>
                        Look for screens matching {movie.aspectRatio} presentation (e.g. Scope 2.39:1 or Flat 1.85:1) for optimal uncropped viewing.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate('/compare')}
                      className="btn btn-outline btn-sm"
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      Compare Screens →
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* WATCH NOW SECTION (Only for Non-Theatrical / Catalog / Archive Movies) */}
            {!isNowShowing && (activeSectionTab === 'watch-now' || activeSectionTab === 'watch-in' || activeSectionTab === 'all') && (
              <div id="watch-now-section" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 20, color: 'var(--text-primary)', letterSpacing: '0.04em', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Play size={20} color="var(--gold)" />
                      <span>Watch Now</span>
                    </h2>
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                      Direct streaming &amp; download access for {movie.title}
                    </p>
                  </div>
                </div>

                {/* Primary Card with DM for movie link */}
                <div style={{
                  background: 'linear-gradient(135deg, rgba(220,182,91,0.12) 0%, rgba(18,15,11,0.95) 100%)',
                  border: '1px solid var(--gold)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '28px 24px',
                  boxShadow: '0 10px 30px rgba(0,0,0,0.5), inset 0 0 25px rgba(220,182,91,0.06)',
                  position: 'relative',
                  overflow: 'hidden',
                }}>
                  {/* Glowing accent circle */}
                  <div style={{
                    position: 'absolute',
                    top: -50,
                    right: -50,
                    width: 160,
                    height: 160,
                    borderRadius: '50%',
                    background: 'radial-gradient(circle, rgba(220,182,91,0.2) 0%, transparent 70%)',
                    pointerEvents: 'none',
                  }} />

                  {/* Badge: DM for movie link */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      fontSize: 13,
                      fontWeight: 700,
                      fontFamily: 'var(--font-serif)',
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      padding: '6px 14px',
                      borderRadius: 20,
                      background: 'var(--gold)',
                      color: '#000000',
                      boxShadow: '0 2px 12px rgba(220,182,91,0.35)',
                    }}>
                      <MessageSquare size={14} />
                      DM for movie link
                    </span>
                    <span style={{
                      fontSize: 11,
                      color: '#4ade80',
                      background: 'rgba(74, 222, 128, 0.12)',
                      border: '1px solid rgba(74, 222, 128, 0.3)',
                      padding: '4px 10px',
                      borderRadius: 20,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#4ade80', display: 'inline-block' }} />
                      Direct Links Available
                    </span>
                  </div>

                  <h3 style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: 22,
                    fontWeight: 700,
                    color: '#ffffff',
                    margin: '0 0 10px',
                  }}>
                    Looking to watch {movie.title}?
                  </h3>

                  <p style={{
                    fontSize: 14,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.6,
                    margin: '0 0 20px',
                    maxWidth: 620,
                  }}>
                    Send us a direct message on Instagram, WhatsApp, or Telegram with this movie name to get the high-speed streaming / download link directly in your inbox.
                  </p>

                  {/* Pre-filled Message Copy Box */}
                  <div style={{
                    background: 'rgba(0, 0, 0, 0.45)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 6,
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                    marginBottom: 20,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 220 }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pre-filled request:</span>
                      <span style={{ fontSize: 13, color: 'var(--gold)', fontWeight: 600, fontFamily: 'monospace' }}>
                        {`"Hi! Please send me the movie link for ${movie.title} (${movie.releaseYear || ''})"`}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyDmText}
                      className="btn btn-outline btn-sm"
                      style={{
                        fontSize: 11,
                        padding: '6px 14px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        borderColor: copiedDmText ? '#4ade80' : 'var(--gold-dim)',
                        color: copiedDmText ? '#4ade80' : 'var(--gold)',
                        background: copiedDmText ? 'rgba(74, 222, 128, 0.1)' : 'transparent',
                        transition: 'all 150ms ease',
                      }}
                    >
                      {copiedDmText ? (
                        <>
                          <Check size={13} />
                          <span>Copied to Clipboard!</span>
                        </>
                      ) : (
                        <>
                          <Copy size={13} />
                          <span>Copy Request Message</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Direct DM Buttons */}
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <a
                      href="https://www.instagram.com/direct/inbox/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary btn-sm"
                      style={{
                        padding: '10px 20px',
                        fontSize: 13,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        textDecoration: 'none',
                        boxShadow: '0 4px 14px rgba(220,182,91,0.25)',
                      }}
                    >
                      <MessageCircle size={16} />
                      <span>DM on Instagram</span>
                    </a>

                    <a
                      href={`https://wa.me/917702918921?text=${encodeURIComponent(`Hi! Please send me the movie link for "${movie.title}" (${movie.releaseYear || ''})`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-outline btn-sm"
                      style={{
                        padding: '10px 20px',
                        fontSize: 13,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        borderColor: '#25D366',
                        color: '#25D366',
                        textDecoration: 'none',
                        background: 'rgba(37, 211, 102, 0.08)',
                      }}
                    >
                      <Send size={15} />
                      <span>DM on WhatsApp</span>
                    </a>

                    <a
                      href={`https://t.me/harsha921?text=${encodeURIComponent(`Hi! Please send me the movie link for "${movie.title}" (${movie.releaseYear || ''})`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-outline btn-sm"
                      style={{
                        padding: '10px 20px',
                        fontSize: 13,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        borderColor: '#0088cc',
                        color: '#38bdf8',
                        textDecoration: 'none',
                        background: 'rgba(0, 136, 204, 0.08)',
                      }}
                    >
                      <ExternalLink size={15} />
                      <span>DM on Telegram</span>
                    </a>
                  </div>

                  {/* Official OTT fallback link if available */}
                  {(movie.ottWatchUrl || movie.ottUrl) && (
                    <div style={{
                      marginTop: 22,
                      paddingTop: 16,
                      borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Official OTT streaming is also available for this title:
                      </span>
                      <a
                        href={movie.ottWatchUrl || movie.ottUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: 12,
                          color: '#10b981',
                          textDecoration: 'none',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <span>Open Official Streaming Link</span>
                        <ExternalLink size={13} />
                      </a>
                    </div>
                  )}
                </div>

                {/* 3 Step Quick Guide */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: 14,
                }}>
                  <div style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 6,
                    padding: '16px 18px',
                  }}>
                    <div style={{ fontSize: 11, color: 'var(--gold)', fontFamily: 'var(--font-serif)', fontWeight: 700, marginBottom: 4 }}>
                      STEP 1
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600, marginBottom: 4 }}>
                      Click DM or Copy
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                      Choose Instagram, WhatsApp, or Telegram, or copy the pre-filled request text.
                    </div>
                  </div>

                  <div style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 6,
                    padding: '16px 18px',
                  }}>
                    <div style={{ fontSize: 11, color: 'var(--gold)', fontFamily: 'var(--font-serif)', fontWeight: 700, marginBottom: 4 }}>
                      STEP 2
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600, marginBottom: 4 }}>
                      Send Movie Title
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                      Send your request for {`"${movie.title}"`} in direct messages.
                    </div>
                  </div>

                  <div style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 6,
                    padding: '16px 18px',
                  }}>
                    <div style={{ fontSize: 11, color: 'var(--gold)', fontFamily: 'var(--font-serif)', fontWeight: 700, marginBottom: 4 }}>
                      STEP 3
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600, marginBottom: 4 }}>
                      Get Link &amp; Watch
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                      Receive the direct streaming or download link in your chat to start watching!
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ABOUT THE MOVIE */}
            {(activeSectionTab === 'about' || activeSectionTab === 'all') && (
              <div id="about-section" style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
                {winningHistory.length > 0 && (
                  <div style={{
                    padding: '20px 24px',
                    borderRadius: 10,
                    background: 'linear-gradient(135deg, rgba(220,182,91,0.12), rgba(220,182,91,0.02))',
                    border: '1px solid rgba(220,182,91,0.3)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 20 }}>🏆</span>
                        <span style={{ fontFamily: 'var(--font-serif)', fontSize: 16, fontWeight: 700, color: 'var(--gold)' }}>
                          Community Weekend Winner Honors
                        </span>
                      </div>
                      <Link to="/weekend-winners" style={{ fontSize: 12, color: 'var(--gold)', textDecoration: 'underline' }}>
                        View all winners archive →
                      </Link>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {winningHistory.map((win, idx) => (
                        <div key={idx} style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 10,
                          padding: '10px 14px',
                          background: 'rgba(0,0,0,0.35)',
                          borderRadius: 6,
                          border: '1px solid rgba(220,182,91,0.15)'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="badge badge-gold" style={{ fontSize: 11 }}>
                              {win.genreName} Winner
                            </span>
                            <span style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600 }}>
                              {win.roundName}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {win.votesCount?.toLocaleString()} votes ({win.voteShare || win.votePercentage || 0}%)
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 16, letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-primary)', marginBottom: 16 }}>
                    {movie.isTv ? 'About the Series' : 'About the Movie'}
                  </h2>
                  <p style={{ fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.85, whiteSpace: 'pre-line' }}>
                    {movie.overview || (movie.isTv ? 'No overview available for this series.' : 'No overview available for this movie.')}
                  </p>
                </div>

                {/* TRAILER EMBED */}
                {embedTrailer && (
                  <div id="trailer-section">
                    <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 16, letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-primary)', marginBottom: 16 }}>
                      Official Trailer
                    </h2>
                    <div style={{ position: 'relative', width: '100%', aspectRatio: '16/9', borderRadius: 'var(--radius-sm)', overflow: 'hidden', border: '1px solid var(--border-subtle)', background: '#000' }}>
                      <iframe
                        src={embedTrailer}
                        title={`${movie.title} Official Trailer`}
                        style={{ width: '100%', height: '100%', border: 'none' }}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* CAST & DIRECTOR */}
            {(activeSectionTab === 'cast' || activeSectionTab === 'all') && (
              <div id="cast-section">
                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 16, letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-primary)', marginBottom: 16 }}>
                  {movie.isTv ? 'Cast & Creators' : 'Cast & Filmmakers'}
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
                  {movie.director && (
                    <div style={{ padding: 14, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 4 }}>
                      <div style={{ fontSize: 10, fontFamily: 'var(--font-serif)', color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                        {movie.isTv ? 'Creator / Showrunner' : 'Director'}
                      </div>
                      <div style={{ fontSize: 14, color: 'var(--text-primary)', fontWeight: 500, marginTop: 2 }}>{movie.director}</div>
                    </div>
                  )}
                  {movie.cast?.map(actor => (
                    <div key={actor} style={{ padding: 14, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 4 }}>
                      <div style={{ fontSize: 10, fontFamily: 'var(--font-serif)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Cast</div>
                      <div style={{ fontSize: 14, color: 'var(--text-primary)', fontWeight: 500, marginTop: 2 }}>{actor}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* WHAT PEOPLE THINK (REVIEWS SECTION) */}
            {(activeSectionTab === 'reviews' || activeSectionTab === 'all') && (
              <div id="reviews-section">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 20, color: 'var(--text-primary)', letterSpacing: '0.04em' }}>
                    What People Think
                  </h2>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Real user reviews & visual presentation feedback
                  </p>
                </div>
              </div>

              {/* Dual Rating Summary Bar */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
                {/* Community Rating */}
                <div style={{
                  flex: 1, minWidth: 140, padding: '12px 16px',
                  background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-sm)',
                }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                    👥 Community Rating
                  </div>
                  {userRatingInfo.count > 0 ? (
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                      <span style={{ fontSize: 24, fontWeight: 700, color: 'var(--gold)', fontFamily: 'var(--font-serif)' }}>★ {userRatingInfo.average}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>/ 5 · {userRatingInfo.count} review{userRatingInfo.count !== 1 ? 's' : ''}</span>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No reviews yet</div>
                  )}
                </div>
                {/* Professional Rating */}
                <div style={{
                  flex: 1, minWidth: 140, padding: '12px 16px',
                  background: 'linear-gradient(135deg, rgba(16,185,129,0.06), rgba(5,150,105,0.02))',
                  border: '1px solid rgba(16,185,129,0.2)',
                  borderRadius: 'var(--radius-sm)',
                }}>
                  <div style={{ fontSize: 11, color: '#10b981', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <ShieldCheck size={11} /> Professional Rating
                  </div>
                  {proRatingInfo.count > 0 ? (
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                      <span style={{ fontSize: 24, fontWeight: 700, color: '#10b981', fontFamily: 'var(--font-serif)' }}>★ {proRatingInfo.average}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>/ 5 · {proRatingInfo.count} critic{proRatingInfo.count !== 1 ? 's' : ''}</span>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No critics yet</div>
                  )}
                </div>
              </div>

              {/* Review Composer */}
              {showComposer && (
                <div id="review-composer-form" style={{ marginBottom: 32 }}>
                  {/* Pro toggle for verified reviewers */}
                  {currentUserIsPro && (
                    <div style={{ marginBottom: 12, padding: '10px 14px', background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
                      <ShieldCheck size={14} color="#10b981" />
                      <span style={{ fontSize: 12, color: '#10b981', flex: 1 }}>Submit as Professional Review</span>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                        <input type="checkbox" checked={submitAsPro} onChange={e => setSubmitAsPro(e.target.checked)} />
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{submitAsPro ? 'Professional ✓' : 'User Review'}</span>
                      </label>
                    </div>
                  )}
                  <ReviewComposer
                    movie={movie || { id: movieId, title: adminMovie?.title || movieId }}
                    existingReview={editingReview}
                    reviewType={submitAsPro && currentUserIsPro ? 'PROFESSIONAL' : 'USER'}
                    onClose={() => { setShowComposer(false); }}
                    onSuccess={() => { setShowComposer(false); }}
                  />
                </div>
              )}

              {/* Rating Summary + Per-Parameter Breakdown */}
              <div style={{ marginBottom: 24 }}>
                <RatingBreakdown reviews={allReviews} />
              </div>

              {/* User's Own Review Display */}
              {userExistingReview && !showComposer && (
                <div style={{ marginBottom: 24, padding: 16, background: 'rgba(220,182,91,0.06)', border: '1px solid var(--gold-dim)', borderRadius: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 10, fontFamily: 'var(--font-serif)', textTransform: 'uppercase', color: 'var(--gold)', letterSpacing: '0.15em' }}>Your Published Review</span>
                    <button type="button" onClick={() => handleEditClick(userExistingReview)} className="btn btn-ghost btn-sm" style={{ padding: '2px 8px', fontSize: 10 }}>Edit</button>
                  </div>
                  {userExistingReview.reviewType === 'PROFESSIONAL' ? (
                    <ProfessionalReviewCard review={userExistingReview} onEdit={handleEditClick} onDelete={handleDeleteOwnReview} />
                  ) : (
                    <ReviewCard review={userExistingReview} onEdit={handleEditClick} onDelete={handleDeleteOwnReview} />
                  )}
                </div>
              )}

              {/* Review Tabs + Sort */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 12 }}>
                <ReviewTabs
                  activeTab={reviewTab}
                  onChange={setReviewTab}
                  userCount={userReviewsList.length}
                  proCount={proReviewsList.length}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sliders size={13} color="var(--text-muted)" />
                  <select
                    className="input"
                    style={{ width: 'auto', padding: '4px 12px', fontSize: 12, background: '#18140e', color: '#ffffff' }}
                    value={sortOption}
                    onChange={e => setSortOption(e.target.value)}
                  >
                    <option value="newest" style={{ background: '#18140e', color: '#ffffff' }}>Newest First</option>
                    <option value="highest" style={{ background: '#18140e', color: '#ffffff' }}>Highest Rated</option>
                    <option value="lowest" style={{ background: '#18140e', color: '#ffffff' }}>Lowest Rated</option>
                    <option value="helpful" style={{ background: '#18140e', color: '#ffffff' }}>Most Helpful</option>
                  </select>
                </div>
              </div>

              {/* Callout to apply for critics when on professional tab */}
              {reviewTab === 'professional' && !currentUserIsPro && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 16px',
                  background: 'rgba(16,185,129,0.06)',
                  border: '1px solid rgba(16,185,129,0.25)',
                  borderRadius: 4,
                  marginBottom: 16,
                  flexWrap: 'wrap',
                  gap: 10,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ShieldCheck size={16} color="#10b981" />
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Are you a film critic or cinema journalist? Share verified professional reviews with multi-parameter evaluations.
                    </span>
                  </div>
                  <Link
                    to="/apply-professional"
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: 11, borderColor: 'rgba(16,185,129,0.5)', color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <ShieldCheck size={12} /> Apply for Critics →
                  </Link>
                </div>
              )}

              {/* Reviews List */}
              {sortedReviews.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 0', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-subtle)' }}>
                  <MessageSquare size={32} color="var(--text-muted)" style={{ marginBottom: 12 }} />
                  <h4 style={{ fontFamily: 'var(--font-serif)', color: 'var(--text-secondary)', marginBottom: 6 }}>
                    {reviewTab === 'professional' ? 'No Professional Reviews Yet' : 'No Reviews Yet'}
                  </h4>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
                    {reviewTab === 'professional'
                      ? `No verified critics have reviewed this ${movie.isTv ? 'series' : 'film'} yet.`
                      : `Be the first to share your thoughts on this ${movie.isTv ? 'series' : 'movie'}!`}
                  </p>
                  {reviewTab === 'professional' ? (
                    <Link
                      to="/apply-professional"
                      className="btn btn-primary btn-sm"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      <ShieldCheck size={14} /> Apply as a Critic
                    </Link>
                  ) : (
                    <button type="button" onClick={handleWriteClick} className="btn btn-primary btn-sm">Write a Review</button>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {sortedReviews.slice(0, visibleReviews).map(rev =>
                    rev.reviewType === 'PROFESSIONAL' ? (
                      <ProfessionalReviewCard
                        key={rev.id}
                        review={rev}
                        onEdit={handleEditClick}
                        onDelete={handleDeleteOwnReview}
                      />
                    ) : (
                      <ReviewCard
                        key={rev.id}
                        review={rev}
                        onEdit={handleEditClick}
                        onDelete={handleDeleteOwnReview}
                      />
                    )
                  )}
                  {visibleReviews < sortedReviews.length && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ alignSelf: 'center', marginTop: 4, fontSize: 13 }}
                      onClick={() => setVisibleReviews(v => v + REVIEWS_PER_PAGE)}
                    >
                      Show more ({sortedReviews.length - visibleReviews} remaining)
                    </button>
                  )}
                </div>
              )}
            </div>
            )}

        </div>
      </div>

      {/* Mobile Quick Action Sticky Floating Bar */}
      <div className="mobile-detail-quick-bar" style={{
        display: 'none',
        position: 'fixed',
        bottom: '64px',
        left: '12px',
        right: '12px',
        zIndex: 90,
        backgroundColor: 'rgba(24, 20, 14, 0.95)',
        backdropFilter: 'blur(12px)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        padding: '8px 12px',
        boxShadow: '0 8px 30px rgba(0,0,0,0.85)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <button
            type="button"
            onClick={handleWriteClick}
            className="btn btn-primary btn-sm"
            style={{ flex: 1, justifyContent: 'center', fontSize: '11px', padding: '6px 8px' }}
          >
            <MessageSquare size={13} /> {userExistingReview ? 'Edit Review' : 'Rate & Review'}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSectionTab(isNowShowing ? 'watch-in' : 'watch-now');
              const el = document.getElementById('main-content-tabs') || document.getElementById(isNowShowing ? 'watch-in-section' : 'watch-now-section');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="btn btn-outline btn-sm"
            style={{ fontSize: '11px', padding: '6px 10px', color: 'var(--gold)', borderColor: 'var(--gold-dim)' }}
          >
            {isNowShowing ? <MapPin size={13} /> : <Play size={13} />} {isNowShowing ? 'Watch In' : 'Watch Now'}
          </button>
        </div>
      </div>

      {/* Modal to choose / upload favorite movie poster artwork */}
      <FavoritePosterPickerModal
        isOpen={showPosterModal}
        onClose={() => setShowPosterModal(false)}
        movie={movie}
        onPosterChanged={(newPoster) => setUserFavPoster(newPoster)}
      />

      <style>{`
        @media (max-width: 768px) {
          .hero-grid { grid-template-columns: 1fr !important; }
          .detail-layout { grid-template-columns: 1fr !important; }
          .rating-summary-grid { grid-template-columns: 1fr !important; }
          .mobile-detail-quick-bar { display: block !important; }
        }
      `}</style>
    </div>
  );
}
