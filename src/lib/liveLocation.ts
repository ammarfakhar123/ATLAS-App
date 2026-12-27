export interface LiveLocationWeather {
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
  temperature: number | null;
  weatherLabel: string;
  updatedAt: number;
}

const LIVE_LOC_CACHE_KEY = 'atlas-live-location-weather';

function weatherCodeToLabel(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Fair';
}

export function getCachedLiveLocation(): LiveLocationWeather | null {
  try {
    const raw = localStorage.getItem(LIVE_LOC_CACHE_KEY);
    return raw ? (JSON.parse(raw) as LiveLocationWeather) : null;
  } catch {
    return null;
  }
}

async function fetchOpenMeteoWeather(lat: number, lng: number): Promise<{ temp: number | null; label: string }> {
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code&timezone=auto`
    );
    if (!res.ok) return { temp: null, label: '' };
    const data = await res.json();
    const temp = typeof data?.current?.temperature_2m === 'number' ? Math.round(data.current.temperature_2m) : null;
    const code = typeof data?.current?.weather_code === 'number' ? data.current.weather_code : 0;
    return { temp, label: weatherCodeToLabel(code) };
  } catch {
    return { temp: null, label: '' };
  }
}

async function reverseGeocode(lat: number, lng: number): Promise<{ city: string; country: string }> {
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`
    );
    if (!res.ok) return { city: 'Current Location', country: '' };
    const data = await res.json();
    return {
      city: data.city || data.locality || data.principalSubdivision || 'Current Location',
      country: data.countryName || '',
    };
  } catch {
    return { city: 'Current Location', country: '' };
  }
}

async function fetchIpLocation(): Promise<{
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
} | null> {
  try {
    const res = await fetch('https://ipwho.is/');
    if (res.ok) {
      const d = await res.json();
      if (d.success && typeof d.latitude === 'number' && typeof d.longitude === 'number') {
        return {
          city: d.city || 'Lahore',
          country: d.country || 'Pakistan',
          latitude: Number(d.latitude.toFixed(4)),
          longitude: Number(d.longitude.toFixed(4)),
          timezone: d.timezone?.id || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Karachi',
        };
      }
    }
  } catch {
    // Fallback below
  }
  return null;
}

/**
 * Fetches live real-time location (GPS first if granted/available, then automatic IP geolocation)
 * and real-time Open-Meteo weather (free, no API key needed).
 */
export async function fetchRealTimeLocationAndWeather(preferGPS = false): Promise<LiveLocationWeather | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return getCachedLiveLocation();
  }

  let lat: number | null = null;
  let lng: number | null = null;
  let city = '';
  let country = '';
  let timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Karachi';

  if (preferGPS && typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 6000, maximumAge: 300000 })
      );
      lat = Number(pos.coords.latitude.toFixed(4));
      lng = Number(pos.coords.longitude.toFixed(4));
      const geo = await reverseGeocode(lat, lng);
      city = geo.city;
      country = geo.country;
    } catch {
      // Fall through to IP geolocation
    }
  }

  if (lat === null || lng === null) {
    const ipLoc = await fetchIpLocation();
    if (ipLoc) {
      lat = ipLoc.latitude;
      lng = ipLoc.longitude;
      city = ipLoc.city;
      country = ipLoc.country;
      timezone = ipLoc.timezone;
    }
  }

  if (lat === null || lng === null) {
    return getCachedLiveLocation();
  }

  const weather = await fetchOpenMeteoWeather(lat, lng);
  const result: LiveLocationWeather = {
    city,
    country,
    latitude: lat,
    longitude: lng,
    timezone,
    temperature: weather.temp,
    weatherLabel: weather.label,
    updatedAt: Date.now(),
  };

  try {
    localStorage.setItem(LIVE_LOC_CACHE_KEY, JSON.stringify(result));
  } catch {
    // Ignore
  }
  return result;
}
