import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, ExternalLink, Monitor, Ticket, X } from 'lucide-react';
import { getBookingUrls } from '../../services/showtimesService';

/**
 * Interactive showtime chips grid + lightweight detail modal for a movie + theater
 */
export default function ShowtimeChips({
  showtimes = [],
  movie,
  theater,
  cityId,
  hidePast = false,
  compact = false,
}) {
  const navigate = useNavigate();
  const [selectedShow, setSelectedShow] = useState(null);

  const visibleShows = hidePast
    ? showtimes.filter(s => s.status !== 'past')
    : showtimes;

  if (visibleShows.length === 0) {
    return (
      <div style={{ fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic', padding: '6px 0' }}>
        No upcoming showtimes left for this filter.
      </div>
    );
  }

  const bookingUrls = getBookingUrls(movie?.title || '', cityId || theater?.cityId, theater?.name || '');

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: compact ? 8 : 10 }}>
        {visibleShows.map(show => {
          const isPast = show.status === 'past';
          const isSoldOut = show.status === 'sold_out';
          const isAlmostFull = show.status === 'almost_full';
          const isFillingFast = show.status === 'filling_fast' || show.status === 'starting_soon';
          const isDisabled = isPast || isSoldOut;

          const borderColor = isDisabled
            ? 'rgba(255,255,255,0.08)'
            : isAlmostFull
              ? 'rgba(248, 113, 113, 0.55)'
              : isFillingFast
                ? 'rgba(251, 191, 36, 0.55)'
                : 'rgba(74, 222, 128, 0.35)';

          const bgColor = isDisabled
            ? 'rgba(255,255,255,0.02)'
            : isAlmostFull
              ? 'rgba(248, 113, 113, 0.08)'
              : isFillingFast
                ? 'rgba(251, 191, 36, 0.08)'
                : 'rgba(74, 222, 128, 0.06)';

          const timeColor = isDisabled
            ? 'var(--text-muted)'
            : isAlmostFull
              ? '#f87171'
              : isFillingFast
                ? '#fbbf24'
                : '#4ade80';

          const subTag = show.screenAttributes
            ? show.screenAttributes
            : show.dolbyAtmos
              ? 'ATMOS'
              : show.isImax
                ? 'IMAX'
                : show.is4dx
                  ? '4DX'
                  : show.isLaser
                    ? 'LASER'
                    : show.screenName || show.aspectRatio;

          return (
            <button
              key={show.id}
              type="button"
              disabled={isDisabled}
              onClick={(e) => {
                e.stopPropagation();
                if (!isDisabled) setSelectedShow(show);
              }}
              title={isSoldOut ? 'Sold Out' : isPast ? 'Showtime has passed' : `${show.screenName} • ${show.formatName}${show.minPrice ? ` • ₹${show.minPrice}+` : ''}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: compact ? 88 : 98,
                padding: compact ? '6px 10px' : '8px 12px',
                borderRadius: 6,
                border: `1px solid ${borderColor}`,
                background: bgColor,
                cursor: isDisabled ? 'not-allowed' : 'pointer',
                opacity: isDisabled ? 0.42 : 1,
                transition: 'all 150ms ease',
                textAlign: 'center',
              }}
              onMouseEnter={e => {
                if (!isDisabled) {
                  e.currentTarget.style.transform = 'translateY(-1px)';
                  e.currentTarget.style.borderColor = 'var(--gold)';
                }
              }}
              onMouseLeave={e => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.borderColor = borderColor;
              }}
            >
              <span style={{
                fontFamily: 'var(--font-sans)',
                fontSize: compact ? 12 : 13,
                fontWeight: 600,
                color: timeColor,
                letterSpacing: '0.02em',
              }}>
                {show.time12}
              </span>
              <span style={{
                fontSize: 9,
                color: isAlmostFull ? '#fca5a5' : isFillingFast ? '#fcd34d' : 'var(--text-muted)',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                marginTop: 2,
              }}>
                {isSoldOut ? 'Sold Out' : show.status === 'starting_soon' ? 'Starting Soon' : subTag}
              </span>
            </button>
          );
        })}
      </div>

      {/* Showtime Detail & Booking Modal */}
      {selectedShow && (
        <div
          onClick={() => setSelectedShow(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            backdropFilter: 'blur(6px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 440,
              background: '#13110f',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 24,
              boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 10, color: 'var(--gold)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 4 }}>
                  {selectedShow.isVerified ? 'Verified Showtime' : 'Live Show Schedule'}
                </div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 20, color: 'var(--text-primary)', margin: 0 }}>
                  {movie?.title}
                </h3>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                  {theater?.name} {theater?.area ? `· ${theater.area}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedShow(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
              padding: 14,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 8,
              marginBottom: 18,
            }}>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Show Time</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: '#4ade80', display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                  <Clock size={14} /> {selectedShow.time12}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Screen & Format</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
                  {selectedShow.screenName}{selectedShow.minPrice ? ` · ₹${selectedShow.minPrice}${selectedShow.maxPrice && selectedShow.maxPrice !== selectedShow.minPrice ? `–₹${selectedShow.maxPrice}` : ''}` : ''}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Format & Audio</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {selectedShow.formatName}{selectedShow.dolbyAtmos && !String(selectedShow.formatName).toUpperCase().includes('ATMOS') ? ' · Dolby Atmos' : ''}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Language</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {selectedShow.language}
                </div>
              </div>
            </div>

            {selectedShow.categories && selectedShow.categories.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
                {selectedShow.categories.map((cat, idx) => (
                  <span
                    key={idx}
                    style={{
                      fontSize: 11,
                      padding: '4px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid var(--border-subtle)',
                      color: cat.availability === 'sold_out' ? 'var(--text-muted)' : 'var(--text-primary)',
                    }}
                  >
                    {cat.name}: <strong>₹{cat.price}</strong>
                  </span>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                <a
                  href={selectedShow.venueUrl || theater?.venueUrl || bookingUrls.bookMyShowUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    flex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: '10px 14px',
                    borderRadius: 6,
                    background: 'linear-gradient(135deg, #d32f2f, #b71c1c)',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  <Ticket size={14} /> Book on BookMyShow <ExternalLink size={12} />
                </a>
                <a
                  href={bookingUrls.districtUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    flex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: '10px 14px',
                    borderRadius: 6,
                    background: 'rgba(139, 92, 246, 0.22)',
                    border: '1px solid rgba(139, 92, 246, 0.5)',
                    color: '#e9d5ff',
                    fontSize: 12,
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  <Ticket size={14} /> District <ExternalLink size={12} />
                </a>
              </div>

              {theater?.id && selectedShow.screenId && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setSelectedShow(null);
                    navigate(`/theater/${theater.id}/screen/${selectedShow.screenId}`);
                  }}
                  style={{ width: '100%', justifyContent: 'center', gap: 6 }}
                >
                  <Monitor size={13} /> Inspect {selectedShow.screenName} Technical Specs
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
