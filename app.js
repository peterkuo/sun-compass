'use strict';

(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const CX = 180;
  const CY = 180;
  const R_SKY = 118;
  const R_TICK_OUT = 148;
  const R_LABEL = 129;
  const TIMELINE_START = 300; // 05:00
  const TIMELINE_END = 1140;  // 19:00
  const LANG_KEY = 'sun-compass.language';
  const STATE_KEY = 'sun-compass.state';
  const SCHEMA_VERSION = 1;
  const SHOW_BETA = true;

  const el = id => document.getElementById(id);
  const svgEl = (tag, attrs = {}) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  // Global error escape hatch (no dead white screens).
  function showErrorBar() {
    const bar = el('errorBar');
    if (bar) bar.hidden = false;
  }
  window.addEventListener('error', showErrorBar);
  window.addEventListener('unhandledrejection', showErrorBar);

  const solar = window.SunSolar;
  const DEFAULT_STATE = {
    schemaVersion: SCHEMA_VERSION,
    heading: 180,
    city: 'taipei',
    lat: 25.033,
    lng: 121.565,
    minutes: 540,
    spread: 110,
    horizon: 0,
    declination: -4.5
  };

  let state = { ...DEFAULT_STATE };
  let choice = null;
  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartAngle = 0;
  let dragStartHeading = 0;
  let pressedCardinalDeg = null;
  let sensorActive = false;
  let sensorListener = null;
  let sensorEventName = 'deviceorientation';
  let smoothedHeading = null;
  let sensorStatusKey = '';
  let toastTimer = null;
  let cachedSeasons = null;
  let lastCalcSignature = '';

  window.isDraggingCompass = () => dragging;

  function loadStoredState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (parsed.schemaVersion !== SCHEMA_VERSION && parsed.schemaVersion !== undefined) return;
      if (Number.isFinite(Number(parsed.heading))) state.heading = solar.normalizeDeg(Number(parsed.heading));
      if (['taipei', 'taichung', 'kaohsiung', 'custom'].includes(parsed.city)) state.city = parsed.city;
      if (Number.isFinite(Number(parsed.lat))) state.lat = solar.clamp(Number(parsed.lat), -66.4, 66.4, DEFAULT_STATE.lat);
      if (Number.isFinite(Number(parsed.lng))) state.lng = solar.clamp(Number(parsed.lng), -180, 180, DEFAULT_STATE.lng);
      if (Number.isFinite(Number(parsed.minutes))) state.minutes = solar.clamp(Number(parsed.minutes), TIMELINE_START, TIMELINE_END, DEFAULT_STATE.minutes);
      if ([60, 110, 150].includes(Number(parsed.spread))) state.spread = Number(parsed.spread);
      if ([0, 10, 20].includes(Number(parsed.horizon))) state.horizon = Number(parsed.horizon);
      if (Number.isFinite(Number(parsed.declination))) state.declination = solar.clamp(Number(parsed.declination), -30, 30, 0);
    } catch {
      // Ignore corrupt JSON or restricted storage modes.
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({ ...state, schemaVersion: SCHEMA_VERSION }));
    } catch {
      // Safari private mode / quota exceeded fallback.
    }
  }

  function clearShareHash() {
    if (location.protocol === 'file:' || !location.hash) return;
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch {
      // Ignore history API restrictions.
    }
  }

  function applyHashParams() {
    const raw = (location.hash || '').replace(/^#/, '');
    if (!raw) return;
    const params = new URLSearchParams(raw);
    const heading = params.get('heading');
    const city = params.get('city');
    const lat = params.get('lat');
    const lng = params.get('lng');
    const spread = params.get('spread');
    const horizon = params.get('horizon');
    const minutes = params.get('min');

    if (heading !== null && Number.isFinite(Number(heading))) {
      state.heading = solar.normalizeDeg(Number(heading));
    }
    if (city && Object.hasOwn(solar.CITY_PRESETS, city)) {
      const preset = solar.CITY_PRESETS[city];
      state.city = city;
      state.lat = preset.lat;
      state.lng = preset.lng;
    } else if (lat !== null && lng !== null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
      state.city = 'custom';
      state.lat = solar.clamp(Number(lat), -66.4, 66.4, DEFAULT_STATE.lat);
      state.lng = solar.clamp(Number(lng), -180, 180, DEFAULT_STATE.lng);
    }
    if (spread !== null && [60, 110, 150].includes(Number(spread))) state.spread = Number(spread);
    if (horizon !== null && [0, 10, 20].includes(Number(horizon))) state.horizon = Number(horizon);
    if (minutes !== null && Number.isFinite(Number(minutes))) {
      state.minutes = solar.clamp(Number(minutes), TIMELINE_START, TIMELINE_END, DEFAULT_STATE.minutes);
    }
  }

  function buildShareUrl() {
    const url = new URL(location.href);
    url.search = '';
    const params = new URLSearchParams();
    params.set('heading', String(Math.round(state.heading)));
    params.set('city', state.city);
    if (state.city === 'custom') {
      params.set('lat', state.lat.toFixed(3));
      params.set('lng', state.lng.toFixed(3));
    }
    params.set('spread', String(state.spread));
    if (state.horizon > 0) params.set('horizon', String(state.horizon));
    url.hash = params.toString();
    return url.href;
  }

  function activeLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function t() {
    const code = activeLang();
    return messages[code] || messages.en;
  }

  function showToast(text) {
    const node = el('toast');
    if (!node) return;
    node.textContent = text;
    try {
      if (typeof node.showPopover === 'function' && !node.matches(':popover-open')) {
        node.showPopover();
      }
    } catch {}
    node.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      node.classList.remove('show');
      try {
        if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) {
          node.hidePopover();
        }
      } catch {}
    }, 1800);
  }

  // Build static compass tick marks (every 5°, medium every 15°, major every 30°).
  function initDialTicks() {
    const ticks = el('tickMarks');
    ticks.replaceChildren();
    for (let deg = 0; deg < 360; deg += 5) {
      const major = deg % 30 === 0;
      const mid = !major && deg % 15 === 0;
      const len = major ? 9.5 : mid ? 6.5 : 3.8;
      const rad = (deg * Math.PI) / 180;
      const x1 = CX + R_TICK_OUT * Math.sin(rad);
      const y1 = CY - R_TICK_OUT * Math.cos(rad);
      const x2 = CX + (R_TICK_OUT - len) * Math.sin(rad);
      const y2 = CY - (R_TICK_OUT - len) * Math.cos(rad);
      ticks.append(svgEl('line', {
        x1: x1.toFixed(2),
        y1: y1.toFixed(2),
        x2: x2.toFixed(2),
        y2: y2.toFixed(2),
        stroke: deg === 0 ? '#b84a2c' : '#3a3328',
        'stroke-opacity': major ? '0.88' : mid ? '0.58' : '0.35',
        'stroke-width': major ? '1.6' : mid ? '1.15' : '0.8'
      }));
    }
  }

  // West sun azimuth arc wedge (225°..315° on sky disk).
  function initWestWedge() {
    const g = el('westWedge');
    g.replaceChildren();
    const a1 = (225 * Math.PI) / 180;
    const a2 = (315 * Math.PI) / 180;
    const x1 = CX + R_SKY * Math.sin(a1);
    const y1 = CY - R_SKY * Math.cos(a1);
    const x2 = CX + R_SKY * Math.sin(a2);
    const y2 = CY - R_SKY * Math.cos(a2);
    g.append(svgEl('path', {
      d: `M ${CX} ${CY} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R_SKY} ${R_SKY} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`,
      fill: '#b84a2c',
      'fill-opacity': '0.075'
    }));
    g.append(svgEl('path', {
      d: `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R_SKY} ${R_SKY} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
      fill: 'none',
      stroke: '#b84a2c',
      'stroke-opacity': '0.35',
      'stroke-width': '2',
      'stroke-dasharray': '4 3'
    }));
  }

  function renderCardinalLabels() {
    const g = el('cardinalLabels');
    g.replaceChildren();
    const dict = t();
    const labels = [
      { deg: 0, text: dict.dirNShort || 'N', main: true, north: true },
      { deg: 45, text: dict.dirNEShort || 'NE', main: false },
      { deg: 90, text: dict.dirEShort || 'E', main: true },
      { deg: 135, text: dict.dirSEShort || 'SE', main: false },
      { deg: 180, text: dict.dirSShort || 'S', main: true },
      { deg: 225, text: dict.dirSWShort || 'SW', main: false },
      { deg: 270, text: dict.dirWShort || 'W', main: true },
      { deg: 315, text: dict.dirNWShort || 'NW', main: false }
    ];
    for (const item of labels) {
      const rad = (item.deg * Math.PI) / 180;
      const x = CX + R_LABEL * Math.sin(rad);
      const y = CY - R_LABEL * Math.cos(rad);
      const hit = svgEl('g', {
        class: 'cardinal-hit',
        'data-deg': String(item.deg)
      });
      hit.append(svgEl('circle', {
        cx: x.toFixed(2),
        cy: y.toFixed(2),
        r: '14',
        fill: 'transparent'
      }));
      const node = svgEl('text', {
        x: x.toFixed(2),
        y: y.toFixed(2),
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': item.main ? '12.5' : '9',
        'font-weight': item.main ? '700' : '600',
        fill: item.north ? '#b84a2c' : item.main ? '#2e2922' : '#6c6252',
        transform: `rotate(${item.deg} ${x.toFixed(2)} ${y.toFixed(2)})`
      });
      node.textContent = item.text;
      hit.append(node);
      g.append(hit);
    }
  }

  function renderHorizonOverlay() {
    const g = el('horizonOverlay');
    if (!g) return;
    g.replaceChildren();
    if (state.horizon <= 0) return;
    const rCut = R_SKY * (1 - state.horizon / 90);
    const bandWidth = R_SKY - rCut;
    const rMid = rCut + bandWidth / 2;
    g.append(svgEl('circle', {
      cx: CX,
      cy: CY,
      r: rMid.toFixed(2),
      fill: 'none',
      stroke: '#8f321b',
      'stroke-opacity': '0.11',
      'stroke-width': bandWidth.toFixed(2)
    }));
    g.append(svgEl('circle', {
      cx: CX,
      cy: CY,
      r: rCut.toFixed(2),
      fill: 'none',
      stroke: '#8f321b',
      'stroke-opacity': '0.68',
      'stroke-dasharray': '5 3',
      'stroke-width': '1.4'
    }));
  }

  function renderWindowCone() {
    const half = state.spread / 2;
    const rad = (half * Math.PI) / 180;
    const r = R_SKY;
    const x1 = CX - r * Math.sin(rad);
    const y1 = CY - r * Math.cos(rad);
    const x2 = CX + r * Math.sin(rad);
    const y2 = CY - r * Math.cos(rad);
    const largeArc = state.spread > 180 ? 1 : 0;
    el('windowCone').setAttribute(
      'd',
      `M ${CX} ${CY} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`
    );
  }

  function currentTz() {
    if (Object.hasOwn(solar.CITY_PRESETS, state.city)) {
      return solar.CITY_PRESETS[state.city].tz;
    }
    return solar.estimateTzOffset(state.lat, state.lng);
  }

  function computeSeasonsIfNeeded() {
    const tz = currentTz();
    const sig = `${Math.round(state.heading)}|${state.lat.toFixed(3)}|${state.lng.toFixed(3)}|${tz}|${state.spread}|${state.horizon}`;
    if (sig === lastCalcSignature && cachedSeasons) return cachedSeasons;
    cachedSeasons = solar.analyzeAllSeasons({
      lat: state.lat,
      lng: state.lng,
      tzOffsetMinutes: tz,
      heading: Math.round(state.heading),
      windowSpread: state.spread,
      horizonAngle: state.horizon,
      stepMinutes: 2
    });
    lastCalcSignature = sig;
    return cachedSeasons;
  }

  function pathForPoints(points) {
    if (!points.length) return '';
    return points
      .map((p, idx) => {
        const pt = solar.projectSkyPoint(p.azimuth, p.elevation, 0, R_SKY, CX, CY);
        return (idx === 0 ? 'M ' : 'L ') + pt.x.toFixed(2) + ' ' + pt.y.toFixed(2);
      })
      .join(' ');
  }

  function renderSolarPaths(seasons) {
    const pathsGroup = el('solarPaths');
    pathsGroup.replaceChildren();
    const order = ['winter', 'equinox', 'summer'];
    for (const id of order) {
      const s = seasons[id];
      const dAll = pathForPoints(s.points);
      if (dAll) {
        pathsGroup.append(svgEl('path', {
          d: dAll,
          fill: 'none',
          stroke: s.color,
          'stroke-opacity': '0.32',
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'stroke-dasharray': id === 'winter' ? '3.5 3.5' : id === 'equinox' ? '6 3' : 'none'
        }));
      }
      // Highlight direct sunlight segments entering the window.
      let segPts = [];
      const flushSeg = () => {
        if (segPts.length > 1) {
          pathsGroup.append(svgEl('path', {
            d: pathForPoints(segPts),
            fill: 'none',
            stroke: s.color,
            'stroke-opacity': '0.96',
            'stroke-width': '4',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round'
          }));
        }
        segPts = [];
      };
      for (const p of s.points) {
        if (p.inWindow && p.elevation >= state.horizon) segPts.push(p);
        else flushSeg();
      }
      flushSeg();
    }
  }

  function renderSolarDots(seasons) {
    const dotsGroup = el('solarDots');
    dotsGroup.replaceChildren();
    const tz = currentTz();
    const dict = t();
    const seasonNames = {
      summer: dict.seasonSummer,
      equinox: dict.seasonEquinox,
      winter: dict.seasonWinter
    };
    const positions = {};

    for (const season of solar.SEASONS) {
      const pos = solar.solarPosition({
        year: 2026,
        month: season.month,
        day: season.day,
        localMinutes: state.minutes,
        lat: state.lat,
        lng: state.lng,
        tzOffsetMinutes: tz
      });
      const inWin = pos.elevation >= state.horizon &&
        solar.angularDiff(pos.azimuth, Math.round(state.heading)) <= state.spread / 2;
      positions[season.id] = { pos, inWin };
      if (pos.elevation < 0) continue;
      const pt = solar.projectSkyPoint(pos.azimuth, pos.elevation, 0, R_SKY, CX, CY);
      if (inWin) {
        dotsGroup.append(svgEl('circle', {
          cx: pt.x.toFixed(2),
          cy: pt.y.toFixed(2),
          r: '7.5',
          fill: '#e3a528',
          'fill-opacity': '0.35'
        }));
      }
      dotsGroup.append(svgEl('circle', {
        cx: pt.x.toFixed(2),
        cy: pt.y.toFixed(2),
        r: inWin ? '4.8' : '3.6',
        fill: season.color,
        stroke: '#fcfaf4',
        'stroke-width': '1.4'
      }));
    }

    // Show the most relevant season's live azimuth/elevation with explicit season label:
    // prioritize a season currently shining in-window, otherwise first above-horizon season.
    const inWinOrder = ['equinox', 'summer', 'winter'];
    let pickedId = inWinOrder.find(id => positions[id].pos.elevation >= 0 && positions[id].inWin);
    if (!pickedId) pickedId = inWinOrder.find(id => positions[id].pos.elevation >= 0);

    if (pickedId) {
      const { pos } = positions[pickedId];
      el('sunCoords').textContent = `${seasonNames[pickedId]} ${Math.round(pos.azimuth)}° / ${Math.round(pos.elevation)}°`;
    } else {
      el('sunCoords').textContent = dict.belowHorizon || '--';
    }
    el('timeReadout').textContent = solar.formatMinutes(state.minutes);
    void seasons;
  }

  function renderSchedule(seasons) {
    const dict = t();
    const container = el('seasonRows');
    container.replaceChildren();
    const span = TIMELINE_END - TIMELINE_START;
    const needlePct = solar.clamp(((state.minutes - TIMELINE_START) / span) * 100, 0, 100, 0);

    const list = [
      { id: 'summer', label: dict.seasonSummer, date: '06/21', data: seasons.summer },
      { id: 'equinox', label: dict.seasonEquinox, date: '03/20 · 09/22', data: seasons.equinox },
      { id: 'winter', label: dict.seasonWinter, date: '12/21', data: seasons.winter }
    ];

    for (const row of list) {
      const wrap = document.createElement('div');
      wrap.className = 'season-row';

      const meta = document.createElement('div');
      meta.className = 'season-meta';

      const left = document.createElement('span');
      left.className = 'season-name';
      const dot = document.createElement('i');
      dot.className = 'season-dot';
      dot.style.background = row.data.color;
      left.append(dot, document.createTextNode(`${row.label} `));
      const dateSpan = document.createElement('span');
      dateSpan.className = 'season-range';
      dateSpan.dir = 'ltr';
      dateSpan.textContent = row.date;
      left.append(dateSpan);

      const right = document.createElement('span');
      right.className = 'season-hours';
      right.dir = 'ltr';
      const rangeStr = solar.formatIntervals(row.data.directIntervals);
      right.textContent = rangeStr
        ? `${row.data.directHours.toFixed(1)}h · ${rangeStr}`
        : `${dict.noDirectSun} · 0.0h`;

      meta.append(left, right);

      const track = document.createElement('div');
      track.className = 'timeline-track';

      for (const seg of row.data.directIntervals) {
        const s = Math.max(TIMELINE_START, seg.startMin);
        const e = Math.min(TIMELINE_END, seg.endMin);
        if (e <= s) continue;
        const bar = document.createElement('div');
        bar.className = 'timeline-seg';
        bar.style.left = (((s - TIMELINE_START) / span) * 100).toFixed(2) + '%';
        bar.style.width = Math.max(1.2, ((e - s) / span) * 100).toFixed(2) + '%';
        bar.style.background = row.data.color;
        track.append(bar);
      }

      // Render west-sun warning hatching strictly over actual west-sun exposure intervals.
      for (const wseg of row.data.westIntervals) {
        const s = Math.max(TIMELINE_START, wseg.startMin);
        const e = Math.min(TIMELINE_END, wseg.endMin);
        if (e <= s) continue;
        const westBand = document.createElement('div');
        westBand.className = 'timeline-west-zone';
        westBand.style.left = (((s - TIMELINE_START) / span) * 100).toFixed(2) + '%';
        westBand.style.width = Math.max(1.2, ((e - s) / span) * 100).toFixed(2) + '%';
        track.append(westBand);
      }

      const needle = document.createElement('div');
      needle.className = 'timeline-needle';
      needle.style.left = needlePct.toFixed(2) + '%';
      track.append(needle);

      wrap.append(meta, track);
      container.append(wrap);
    }

    // West sun summary banner (worst-case between summer and equinox)
    const level = solar.westSunLevel(seasons.summer.westHours, seasons.equinox.westHours);
    const banner = el('westBanner');
    banner.dataset.level = level;
    const titleKey = level === 'strong' ? 'westStrong' : level === 'mild' ? 'westMild' : 'westNone';
    el('westTitle').textContent = dict[titleKey];
    const peak = seasons.summer.westHours >= seasons.equinox.westHours ? seasons.summer : seasons.equinox;
    const westStr = solar.formatIntervals(peak.westIntervals);
    el('westDetail').textContent = westStr
      ? `${dict.westPeakLabel}: ${westStr} (${peak.westHours.toFixed(1)}h)`
      : dict.westClearDetail;
  }

  function renderHeadingAndRotate() {
    const h = Math.round(solar.normalizeDeg(state.heading));
    const dict = t();
    const oct = solar.octantIndex(h);
    const fullDirs = [
      dict.dirN, dict.dirNE, dict.dirE, dict.dirSE,
      dict.dirS, dict.dirSW, dict.dirW, dict.dirNW
    ];
    el('headingVal').textContent = `${h}°`;
    el('headingDir').textContent = fullDirs[oct] || '';
    el('rotatingRose').setAttribute('transform', `rotate(${(-state.heading).toFixed(2)} ${CX} ${CY})`);
    const dial = el('compassDial');
    dial.setAttribute('aria-valuenow', String(h));
    dial.setAttribute('aria-valuetext', `${h}° ${fullDirs[oct] || ''}`);
  }

  function renderLocationUI() {
    for (const btn of document.querySelectorAll('.city-row .chip')) {
      btn.setAttribute('aria-pressed', btn.dataset.city === state.city ? 'true' : 'false');
    }
    const isCustom = state.city === 'custom';
    el('customCoords').hidden = !isCustom;
    el('latInput').value = state.lat.toFixed(3);
    el('lngInput').value = state.lng.toFixed(3);
    const coordNode = el('coordReadout');
    coordNode.hidden = !isCustom;
    if (isCustom) {
      const tzHours = currentTz() / 60;
      const tzLabel = `UTC${tzHours >= 0 ? '+' : ''}${tzHours}`;
      const latHem = state.lat >= 0 ? 'N' : 'S';
      const lngHem = state.lng >= 0 ? 'E' : 'W';
      coordNode.textContent = `${Math.abs(state.lat).toFixed(3)}°${latHem}, ${Math.abs(state.lng).toFixed(3)}°${lngHem} · ${tzLabel}`;
    }
  }

  function renderAll(forceRecalc = false) {
    if (forceRecalc) lastCalcSignature = '';
    const dict = t();
    const seasons = computeSeasonsIfNeeded();
    renderHeadingAndRotate();
    renderWindowCone();
    renderHorizonOverlay();
    renderSolarPaths(seasons);
    renderSolarDots(seasons);
    renderSchedule(seasons);
    renderLocationUI();
    el('spreadBadge').textContent = state.horizon > 0
      ? `${state.spread}° · ${dict.horizonShort || 'Cutoff'} ${state.horizon}°`
      : `${state.spread}°`;
    el('spreadSelect').value = String(state.spread);
    el('horizonSelect').value = String(state.horizon);
    el('declInput').value = String(state.declination);
    el('timeSlider').value = String(state.minutes);
    updateSensorUI();
  }

  function renderVersionHeader() {
    const ver = el('version');
    if (!ver) return;
    ver.replaceChildren();
    ver.append(document.createTextNode(RELEASE + (SHOW_BETA ? ' · Beta ' : ' ')));
    const author = document.createElement('span');
    author.style.opacity = '0.78';
    author.textContent = 'by TaiOne';
    ver.append(author);
  }

  function updateSensorUI() {
    const dict = t();
    const btn = el('sensorBtn');
    const lbl = el('sensorLabel');
    btn.setAttribute('aria-pressed', sensorActive ? 'true' : 'false');
    lbl.textContent = sensorActive ? dict.sensorStop : dict.sensorStart;
    const status = el('sensorStatus');
    if (sensorStatusKey && dict[sensorStatusKey]) {
      status.textContent = dict[sensorStatusKey];
      status.hidden = false;
    } else {
      status.hidden = true;
    }
  }

  function translate() {
    const code = activeLang();
    const dict = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = dict.appName;
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', dict.appName);

    const language = el('language');
    language.options[0].textContent = dict.auto;
    language.value = choice || 'auto';
    for (const id of ['language', 'help', 'close']) {
      el(id).setAttribute('aria-label', dict[id]);
    }
    el('compassDial').setAttribute('aria-label', dict.dialLabel);
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (dict[key]) node.textContent = dict[key];
    }
    const fb = el('feedback');
    if (fb) {
      const params = new URLSearchParams({ app: 'sun-compass', v: typeof RELEASE === 'string' ? RELEASE : '', lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
    renderCardinalLabels();
    renderAll(false);
  }

  function setHeading(deg, persist = true) {
    state.heading = solar.normalizeDeg(deg);
    renderAll(false);
    if (persist) {
      saveState();
      clearShareHash();
    }
  }

  // Smooth manual dial drag rotation & 8-way cardinal tap snap (pointer capture, zero layout jitter).
  function pointerAngle(event) {
    const rect = el('compassDial').getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(event.clientX - cx, -(event.clientY - cy)) * 180) / Math.PI;
  }

  const dial = el('compassDial');
  dial.addEventListener('pointerdown', event => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (sensorActive) stopSensor();
    const hitNode = event.target && typeof event.target.closest === 'function'
      ? event.target.closest('.cardinal-hit')
      : null;
    pressedCardinalDeg = hitNode ? Number(hitNode.dataset.deg) : null;
    dragging = true;
    dragMoved = false;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dial.classList.add('dragging');
    try { dial.setPointerCapture(event.pointerId); } catch {}
    dragStartAngle = pointerAngle(event);
    dragStartHeading = state.heading;
    event.preventDefault();
  });

  dial.addEventListener('pointermove', event => {
    if (!dragging) return;
    if (!dragMoved) {
      const dist = Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY);
      if (dist < 5) return;
      dragMoved = true;
    }
    const delta = pointerAngle(event) - dragStartAngle;
    // Turning the dial card clockwise decreases the heading under the top lubber line.
    setHeading(dragStartHeading - delta, false);
  });

  function endDrag(event) {
    if (!dragging) return;
    dragging = false;
    dial.classList.remove('dragging');
    try { dial.releasePointerCapture(event.pointerId); } catch {}
    if (!dragMoved && Number.isFinite(pressedCardinalDeg)) {
      setHeading(pressedCardinalDeg, true);
    } else if (dragMoved) {
      saveState();
      clearShareHash();
    }
    pressedCardinalDeg = null;
    dragMoved = false;
  }
  dial.addEventListener('pointerup', endDrag);
  dial.addEventListener('pointercancel', endDrag);

  dial.addEventListener('keydown', event => {
    const step = event.shiftKey ? 15 : 1;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (sensorActive) stopSensor();
      setHeading(state.heading - step);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (sensorActive) stopSensor();
      setHeading(state.heading + step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      if (sensorActive) stopSensor();
      setHeading(0);
    }
  });

  // Sensor integration with iOS permission flow & circular smoothing.
  function stopSensor(statusKey = '') {
    if (sensorListener) {
      window.removeEventListener(sensorEventName, sensorListener);
      sensorListener = null;
    }
    sensorActive = false;
    smoothedHeading = null;
    sensorStatusKey = statusKey;
    updateSensorUI();
  }

  function handleOrientation(event) {
    let raw = null;
    if (typeof event.webkitCompassHeading === 'number' && Number.isFinite(event.webkitCompassHeading)) {
      raw = event.webkitCompassHeading;
    } else if (event.absolute === true && typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
      raw = 360 - event.alpha;
    } else if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
      // Relative gyroscope only (not true north): stop rather than displaying a bogus heading.
      stopSensor('sensorRelativeUnsupported');
      return;
    }
    if (raw === null) return;
    const corrected = solar.normalizeDeg(raw + state.declination);
    if (smoothedHeading === null) {
      smoothedHeading = corrected;
    } else {
      let diff = corrected - smoothedHeading;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      smoothedHeading = solar.normalizeDeg(smoothedHeading + diff * 0.22);
    }
    state.heading = smoothedHeading;
    renderAll(false);
  }

  async function startSensor() {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      sensorStatusKey = 'sensorUnsupported';
      updateSensorUI();
      return;
    }
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          sensorStatusKey = 'sensorDenied';
          updateSensorUI();
          return;
        }
      } catch {
        sensorStatusKey = 'sensorDenied';
        updateSensorUI();
        return;
      }
    }
    sensorEventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    sensorListener = handleOrientation;
    window.addEventListener(sensorEventName, sensorListener);
    sensorActive = true;
    smoothedHeading = null;
    sensorStatusKey = 'sensorActiveHint';
    updateSensorUI();
  }

  // Controls wiring
  el('nudgeLeft').onclick = () => { if (sensorActive) stopSensor(); setHeading(state.heading - 5); };
  el('nudgeRight').onclick = () => { if (sensorActive) stopSensor(); setHeading(state.heading + 5); };

  el('timeSlider').oninput = event => {
    state.minutes = solar.clamp(Number(event.target.value), TIMELINE_START, TIMELINE_END, DEFAULT_STATE.minutes);
    const seasons = computeSeasonsIfNeeded();
    renderSolarDots(seasons);
    renderSchedule(seasons);
  };
  el('timeSlider').onchange = () => saveState();

  for (const btn of document.querySelectorAll('.city-row .chip')) {
    btn.onclick = () => {
      const id = btn.dataset.city;
      if (id === 'custom') {
        state.city = 'custom';
        renderLocationUI();
        saveState();
        clearShareHash();
        return;
      }
      const preset = solar.CITY_PRESETS[id];
      if (!preset) return;
      state.city = id;
      state.lat = preset.lat;
      state.lng = preset.lng;
      renderAll(true);
      saveState();
      clearShareHash();
    };
  }

  el('applyCoords').onclick = () => {
    const latVal = Number(el('latInput').value);
    const lngVal = Number(el('lngInput').value);
    if (!Number.isFinite(latVal) || !Number.isFinite(lngVal)) {
      showToast(t().invalidCoords);
      return;
    }
    state.city = 'custom';
    state.lat = solar.clamp(latVal, -66.4, 66.4, state.lat);
    state.lng = solar.clamp(lngVal, -180, 180, state.lng);
    renderAll(true);
    saveState();
    clearShareHash();
    showToast(t().coordsApplied);
  };

  el('sensorBtn').onclick = () => {
    if (sensorActive) stopSensor('');
    else startSensor();
  };

  el('shareBtn').onclick = async () => {
    const dict = t();
    const url = buildShareUrl();
    const seasons = computeSeasonsIfNeeded();
    const h = Math.round(solar.normalizeDeg(state.heading));
    const fullDirs = [
      dict.dirN, dict.dirNE, dict.dirE, dict.dirSE,
      dict.dirS, dict.dirSW, dict.dirW, dict.dirNW
    ];
    const dirName = fullDirs[solar.octantIndex(h)] || '';
    const cityMap = {
      taipei: dict.cityTaipei,
      taichung: dict.cityTaichung,
      kaohsiung: dict.cityKaohsiung
    };
    const placeLabel = cityMap[state.city] || `${state.lat.toFixed(2)}°, ${state.lng.toFixed(2)}°`;
    const level = solar.westSunLevel(seasons.summer.westHours, seasons.equinox.westHours);
    const levelLabel = level === 'strong' ? dict.westStrong : level === 'mild' ? dict.westMild : dict.westNone;
    const peak = seasons.summer.westHours >= seasons.equinox.westHours ? seasons.summer : seasons.equinox;
    const westStr = solar.formatIntervals(peak.westIntervals);
    const westPart = westStr ? `${levelLabel} (${westStr})` : levelLabel;
    const summary = `${dict.appName} | ${dirName} ${h}° (${placeLabel}) | ${dict.seasonSummer} ${seasons.summer.directHours.toFixed(1)}h · ${dict.seasonWinter} ${seasons.winter.directHours.toFixed(1)}h | ${westPart}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: dict.appName, text: summary, url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(`${summary}\n${url}`);
        showToast(dict.copiedLink);
        return;
      }
    } catch {
      // Fallback below.
    }
    showToast(dict.copyFallback);
  };

  el('spreadSelect').onchange = event => {
    const val = Number(event.target.value);
    if ([60, 110, 150].includes(val)) {
      state.spread = val;
      renderAll(true);
      saveState();
      clearShareHash();
    }
  };

  el('horizonSelect').onchange = event => {
    const val = Number(event.target.value);
    if ([0, 10, 20].includes(val)) {
      state.horizon = val;
      renderAll(true);
      saveState();
      clearShareHash();
    }
  };

  el('declInput').onchange = event => {
    state.declination = solar.clamp(Number(event.target.value), -30, 30, 0);
    event.target.value = String(state.declination);
    saveState();
  };

  el('errorReset').onclick = () => {
    try { localStorage.removeItem(STATE_KEY); } catch {}
    try { localStorage.removeItem(LANG_KEY); } catch {}
    state = { ...DEFAULT_STATE };
    choice = null;
    stopSensor('');
    const bar = el('errorBar');
    if (bar) bar.hidden = true;
    translate();
  };

  // Language menu & Help dialog
  choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}
  const language = el('language');
  language.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));
  language.onchange = () => {
    choice = matchLanguage(language.value);
    try {
      if (choice) localStorage.setItem(LANG_KEY, choice);
      else localStorage.removeItem(LANG_KEY);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!choice) translate(); });

  const dialog = document.querySelector('dialog');
  el('help').onclick = () => dialog.showModal();
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === '?') {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!dialog.open) {
        event.preventDefault();
        dialog.showModal();
      }
    }
  });

  window.addEventListener('hashchange', () => {
    applyHashParams();
    renderAll(true);
  });

  // Boot sequence
  loadStoredState();
  applyHashParams();
  renderVersionHeader();
  initDialTicks();
  initWestWedge();
  translate();
})();
