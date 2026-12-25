'use strict';

// Pure astronomical solar position & window-sunlight engine (NOAA / Meeus).
// Zero external dependencies, zero network access, works offline and in Node tests.
(() => {
  const DEG = Math.PI / 180;
  const RAD = 180 / Math.PI;

  const CITY_PRESETS = Object.freeze({
    taipei: Object.freeze({ id: 'taipei', lat: 25.033, lng: 121.565, tz: 480 }),
    taichung: Object.freeze({ id: 'taichung', lat: 24.148, lng: 120.674, tz: 480 }),
    kaohsiung: Object.freeze({ id: 'kaohsiung', lat: 22.627, lng: 120.301, tz: 480 })
  });

  // Canonical reference dates for Vernal Equinox, Summer Solstice, Winter Solstice (UTC noon).
  const SEASONS = Object.freeze([
    Object.freeze({ id: 'summer', month: 6, day: 21, color: '#b84a2c' }),
    Object.freeze({ id: 'equinox', month: 3, day: 20, color: '#2f6e5e' }),
    Object.freeze({ id: 'winter', month: 12, day: 21, color: '#345778' })
  ]);

  function normalizeDeg(deg) {
    const n = Number(deg);
    if (!Number.isFinite(n)) return 0;
    return ((n % 360) + 360) % 360;
  }

  function clamp(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function angularDiff(a, b) {
    const d = Math.abs(normalizeDeg(a) - normalizeDeg(b));
    return d > 180 ? 360 - d : d;
  }

  function estimateTzOffset(lat, lng) {
    // Keep Taiwan cities/locations cleanly pinned to UTC+8.
    if (lat >= 21.5 && lat <= 26.5 && lng >= 118 && lng <= 123) return 480;
    return clamp(Math.round(lng / 15) * 60, -720, 840, 480);
  }

  // Julian Day at 00:00 UTC for a given Gregorian date (year, month 1-12, day 1-31).
  function julianDayUTC(year, month, day, utcMinutes = 0) {
    let y = year;
    let m = month;
    if (m <= 2) {
      y -= 1;
      m += 12;
    }
    const A = Math.floor(y / 100);
    const B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + B - 1524.5 + utcMinutes / 1440;
  }

  // Atmospheric refraction adjustment (NOAA approximation, degrees).
  function refractionCorrection(elevDeg) {
    if (elevDeg > 85) return 0;
    const te = Math.tan(elevDeg * DEG);
    if (elevDeg > 5) {
      return (58.1 / te - 0.07 / (te * te * te) + 0.000086 / Math.pow(te, 5)) / 3600;
    }
    if (elevDeg > -0.575) {
      return (1735 + elevDeg * (-518.2 + elevDeg * (103.4 + elevDeg * (-12.79 + elevDeg * 0.711)))) / 3600;
    }
    return (-20.774 / te) / 3600;
  }

  /**
   * Computes solar azimuth (clockwise from True North, 0..360) and elevation (deg, -90..90)
   * using NOAA / Meeus equations for a given civil date and local clock time.
   */
  function solarPosition({ year = 2026, month = 3, day = 20, localMinutes = 720, lat = 25.033, lng = 121.565, tzOffsetMinutes = 480 }) {
    const safeLat = clamp(lat, -66.4, 66.4, 25.033);
    const safeLng = clamp(lng, -180, 180, 121.565);
    const safeTz = clamp(tzOffsetMinutes, -720, 840, 480);
    const safeMin = clamp(localMinutes, 0, 1440, 720);

    const utcMinutes = safeMin - safeTz;
    const jd = julianDayUTC(year, month, day, utcMinutes);
    const T = (jd - 2451545.0) / 36525.0;

    const L0 = normalizeDeg(280.46646 + T * (36000.76983 + 0.0003032 * T));
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const Mrad = M * DEG;
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);

    const C = Math.sin(Mrad) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
      Math.sin(2 * Mrad) * (0.019993 - 0.000101 * T) +
      Math.sin(3 * Mrad) * 0.000289;
    const trueLon = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const lambda = trueLon - 0.00569 - 0.00478 * Math.sin(omega * DEG);

    const eps0 = 23 + (26 + ((21.448 - T * (46.815 + T * (0.00059 - T * 0.001813)))) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(omega * DEG);
    const declRad = Math.asin(Math.sin(eps * DEG) * Math.sin(lambda * DEG));

    const y = Math.tan((eps / 2) * DEG);
    const y2 = y * y;
    const L0rad = L0 * DEG;
    const eqTime = 4 * RAD * (
      y2 * Math.sin(2 * L0rad) -
      2 * e * Math.sin(Mrad) +
      4 * e * y2 * Math.sin(Mrad) * Math.cos(2 * L0rad) -
      0.5 * y2 * y2 * Math.sin(4 * L0rad) -
      1.25 * e * e * Math.sin(2 * Mrad)
    );

    const trueSolarTime = ((safeMin + eqTime + 4 * safeLng - safeTz) % 1440 + 1440) % 1440;
    const haDeg = trueSolarTime / 4 - 180;
    const haRad = haDeg * DEG;
    const latRad = safeLat * DEG;

    const cosZen = clamp(
      Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(haRad),
      -1, 1, 0
    );
    const rawElev = 90 - Math.acos(cosZen) * RAD;
    const elevation = rawElev > -1 ? rawElev + refractionCorrection(rawElev) : rawElev;

    // Unambiguous clockwise-from-North azimuth via atan2 (handles tropics zenith crossings like Kaohsiung).
    const sinAz = -Math.sin(haRad) * Math.cos(declRad);
    const cosAz = Math.sin(declRad) * Math.cos(latRad) - Math.cos(declRad) * Math.sin(latRad) * Math.cos(haRad);
    const azimuth = normalizeDeg(Math.atan2(sinAz, cosAz) * RAD);

    return {
      azimuth,
      elevation,
      declination: declRad * RAD,
      hourAngle: haDeg,
      eqTime
    };
  }

  function mergeIntervals(flags, stepMinutes) {
    const intervals = [];
    let start = null;
    for (let i = 0; i < flags.length; i++) {
      const active = flags[i];
      if (active && start === null) start = i * stepMinutes;
      else if (!active && start !== null) {
        intervals.push({ startMin: start, endMin: i * stepMinutes });
        start = null;
      }
    }
    if (start !== null) intervals.push({ startMin: start, endMin: flags.length * stepMinutes });
    return intervals;
  }

  /**
   * Computes full-day sky path, sunrise/sunset, window direct sunlight ranges, and west-sun exposure
   * for one season (month/day) at given lat/lng/tz and window heading.
   */
  function analyzeSeason({ year = 2026, month, day, lat, lng, tzOffsetMinutes, heading, windowSpread = 110, horizonAngle = 0, stepMinutes = 2 }) {
    const halfSpread = clamp(windowSpread, 20, 180, 110) / 2;
    const minElev = clamp(horizonAngle, 0, 60, 0);
    const count = Math.floor(1440 / stepMinutes);
    const points = [];
    const dayFlags = new Array(count).fill(false);
    const directFlags = new Array(count).fill(false);
    const westFlags = new Array(count).fill(false);
    let maxElev = -90;
    let maxElevMin = 720;

    for (let i = 0; i < count; i++) {
      const min = i * stepMinutes;
      const pos = solarPosition({ year, month, day, localMinutes: min, lat, lng, tzOffsetMinutes });
      if (pos.elevation > maxElev) {
        maxElev = pos.elevation;
        maxElevMin = min;
      }
      const aboveHorizon = pos.elevation >= 0;
      const clearsObstacle = pos.elevation >= minElev;
      const inWindow = clearsObstacle && angularDiff(pos.azimuth, heading) <= halfSpread;
      // Afternoon western sun glare: W/SW/NW azimuth (225°–315°) in afternoon (hourAngle >= 12°, ~12:48 solar time).
      const isWestSun = inWindow && pos.azimuth >= 225 && pos.azimuth <= 315 && pos.hourAngle >= 12;

      dayFlags[i] = aboveHorizon;
      directFlags[i] = inWindow;
      westFlags[i] = isWestSun;
      if (aboveHorizon || (i > 0 && dayFlags[i - 1])) {
        points.push({ min, azimuth: pos.azimuth, elevation: pos.elevation, inWindow, isWestSun });
      }
    }

    const dayIntervals = mergeIntervals(dayFlags, stepMinutes);
    const directIntervals = mergeIntervals(directFlags, stepMinutes);
    const westIntervals = mergeIntervals(westFlags, stepMinutes);
    const sumHours = list => list.reduce((acc, seg) => acc + (seg.endMin - seg.startMin) / 60, 0);

    return {
      sunriseMin: dayIntervals[0]?.startMin ?? null,
      sunsetMin: dayIntervals[dayIntervals.length - 1]?.endMin ?? null,
      noonElev: maxElev,
      noonMin: maxElevMin,
      dayHours: sumHours(dayIntervals),
      directIntervals,
      directHours: sumHours(directIntervals),
      westIntervals,
      westHours: sumHours(westIntervals),
      points
    };
  }

  function analyzeAllSeasons(params) {
    const year = params.year || 2026;
    const tz = params.tzOffsetMinutes ?? estimateTzOffset(params.lat, params.lng);
    const results = {};
    for (const season of SEASONS) {
      results[season.id] = {
        ...season,
        ...analyzeSeason({
          year,
          month: season.month,
          day: season.day,
          lat: params.lat,
          lng: params.lng,
          tzOffsetMinutes: tz,
          heading: params.heading,
          windowSpread: params.windowSpread,
          horizonAngle: params.horizonAngle,
          stepMinutes: params.stepMinutes || 2
        })
      };
    }
    return results;
  }

  function westSunLevel(summerWestHours, equinoxWestHours) {
    const worst = Math.max(summerWestHours || 0, equinoxWestHours || 0);
    if (worst < 0.5) return 'none';
    if (worst < 2.2) return 'mild';
    return 'strong';
  }

  function formatMinutes(min) {
    if (min === null || min === undefined || !Number.isFinite(min)) return '--:--';
    const total = Math.max(0, Math.min(1440, Math.round(min)));
    const h = Math.floor(total / 60) % 24;
    const m = total % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  function formatIntervals(intervals) {
    if (!intervals || !intervals.length) return null;
    return intervals.map(seg => formatMinutes(seg.startMin) + '–' + formatMinutes(seg.endMin)).join(' / ');
  }

  // Returns index 0..7 corresponding to N, NE, E, SE, S, SW, W, NW.
  function octantIndex(heading) {
    return Math.round(normalizeDeg(heading) / 45) % 8;
  }

  // Maps solar (azimuth, elevation) onto azimuthal equidistant polar sky coordinates inside radius R.
  // Rotated by -heading so the window-facing heading always aligns to 12 o'clock (top lubber line).
  function projectSkyPoint(azimuth, elevation, heading, radius, cx, cy) {
    const clampedEl = Math.max(0, Math.min(90, elevation));
    const r = radius * (1 - clampedEl / 90);
    const relRad = (normalizeDeg(azimuth - heading)) * DEG;
    return {
      x: cx + r * Math.sin(relRad),
      y: cy - r * Math.cos(relRad),
      r
    };
  }

  const api = {
    CITY_PRESETS,
    SEASONS,
    normalizeDeg,
    clamp,
    angularDiff,
    estimateTzOffset,
    solarPosition,
    analyzeSeason,
    analyzeAllSeasons,
    westSunLevel,
    formatMinutes,
    formatIntervals,
    octantIndex,
    projectSkyPoint
  };

  if (typeof window !== 'undefined') window.SunSolar = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
