/**
 * Cloudflare Pages Function: /api/seats
 * Server-side relay for live Indian theatrical movies & showtimes from seats.movie
 */
export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || '';
  const city = (url.searchParams.get('city') || 'vizag-visakhapatnam').trim();
  const eventCode = (url.searchParams.get('eventCode') || '').trim();
  const venueCode = (url.searchParams.get('venueCode') || '').trim();
  const date = (url.searchParams.get('date') || '').trim();

  let targetUrl = '';
  if (action === 'cities') {
    targetUrl = 'https://seats.movie/api/cities';
  } else if (action === 'movies') {
    targetUrl = `https://seats.movie/api/movies?city=${encodeURIComponent(city)}`;
  } else if (action === 'showtimes' && eventCode) {
    const dateParam = date ? `&date=${encodeURIComponent(date)}` : '';
    targetUrl = `https://seats.movie/api/movies/${encodeURIComponent(eventCode)}/showtimes?city=${encodeURIComponent(city)}${dateParam}`;
  } else if (action === 'venueShowtimes' && venueCode) {
    const dateParam = date ? `&date=${encodeURIComponent(date)}` : '';
    targetUrl = `https://seats.movie/api/venues/${encodeURIComponent(venueCode)}/showtimes?city=${encodeURIComponent(city)}${dateParam}`;
  } else {
    return new Response(JSON.stringify({ error: 'Invalid action or missing parameters' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'CinemaScope/1.0',
      },
    });

    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=120',
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err?.message || 'Upstream fetch failed' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
