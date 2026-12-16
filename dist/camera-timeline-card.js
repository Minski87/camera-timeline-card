/**
 * Camera Timeline Card for Home Assistant
 * Horizontal, zoomable event timeline for any number of cameras.
 * No dependencies, no build step.
 *
 * Copyright (C) 2026 Minski87
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version. It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/> for details.
 */
const VERSION = '1.0.0';

/* ---------- Event types ---------- */
// Order = priority: the first matching type decides the pill's icon and colour.
const TYPES = {
  ding: { color: '#ef5350', icon: 'mdi:doorbell' },
  person: { color: '#42a5f5', icon: 'mdi:account' },
  package: { color: '#fb8c00', icon: 'mdi:package-variant-closed' },
  vehicle: { color: '#ab47bc', icon: 'mdi:car' },
  animal: { color: '#7cb342', icon: 'mdi:paw' },
  motion: { color: '#26a69a', icon: 'mdi:run-fast' },
};
const PRIO = Object.keys(TYPES);

// Used to guess the type from an entity ID or translation key.
const token = (words) => new RegExp(`(^|[^a-z])(${words})([^a-z]|$)`);
const GUESS = [
  ['ding', token('ding|doorbell|visitor|klingel|besucher')],
  ['person', token('person|persons|people|human|face|mensch')],
  ['package', token('package|parcel|paket')],
  ['vehicle', token('vehicle|car|truck|fahrzeug|auto')],
  ['animal', token('animal|pet|dog|cat|tier|haustier|hund|katze')],
  ['motion', token('motion|bewegung|occupancy')],
];

/* ---------- Translations ---------- */
const I18N = {
  en: {
    title: 'Camera timeline', zoom_in: 'Zoom in', zoom_out: 'Zoom out', all: 'All', now: 'Now', live: 'Live',
    loading: 'Loading history …', error: 'Could not load history', hint: 'Tap an event for details, swipe to browse.',
    events: 'Events', events_n: '{n} events', ongoing: 'ongoing', camera: 'Camera', empty: 'No events in this period.',
    no_entities: 'No motion or detection sensors found for these cameras. Add them in the card configuration.',
    ding: 'Doorbell', person: 'Person', package: 'Package', vehicle: 'Vehicle', animal: 'Animal', motion: 'Motion',
    f_title: 'Title', f_icon: 'Icon', f_cameras: 'Cameras', f_camera: 'Camera', f_name: 'Name', f_color: 'Colour (e.g. #90caf9)',
    f_compact: 'Compact (timeline only)', f_glass: 'Glass look', f_days: 'Days to show', f_zoom: 'Initial zoom (0–5)',
    f_max_events: 'Maximum events in the list', f_more_path: 'Target of the “All” button',
    h_cameras: 'If a camera has no sensors selected, the card uses the sensors of the same device.',
  },
  de: {
    title: 'Kamera-Verlauf', zoom_in: 'Hineinzoomen', zoom_out: 'Herauszoomen', all: 'Alle', now: 'Jetzt', live: 'Live',
    loading: 'Lade Verlauf …', error: 'Verlauf konnte nicht geladen werden', hint: 'Ereignis antippen für Details, zum Blättern wischen.',
    events: 'Ereignisse', events_n: '{n} Ereignisse', ongoing: 'läuft noch', camera: 'Kamera', empty: 'Keine Ereignisse in diesem Zeitraum.',
    no_entities: 'Keine Bewegungs- oder Erkennungssensoren für diese Kameras gefunden. Bitte in der Kartenkonfiguration ergänzen.',
    ding: 'Klingel', person: 'Person', package: 'Paket', vehicle: 'Fahrzeug', animal: 'Tier', motion: 'Bewegung',
    f_title: 'Titel', f_icon: 'Symbol', f_cameras: 'Kameras', f_camera: 'Kamera', f_name: 'Name', f_color: 'Farbe (z. B. #90caf9)',
    f_compact: 'Kompakt (nur Zeitleiste)', f_glass: 'Glas-Optik', f_days: 'Angezeigte Tage', f_zoom: 'Start-Zoom (0–5)',
    f_max_events: 'Höchstzahl Ereignisse in der Liste', f_more_path: 'Ziel der Schaltfläche „Alle“',
    h_cameras: 'Ist bei einer Kamera kein Sensor gewählt, nutzt die Karte die Sensoren desselben Geräts.',
  },
};
const tr = (lang, key) => (I18N[String(lang || 'en').split('-')[0]] || I18N.en)[key] || I18N.en[key] || key;

/* ---------- Helpers ---------- */
const ZOOM = [150, 300, 600, 1200, 2400, 4800]; // pixels per hour
const PALETTE = ['#ef9a9a', '#90caf9', '#ce93d8', '#c5e1a5', '#ffcc80', '#b0bec5', '#80cbc4'];
const HOUR = 36e5;
const DAY = 864e5;
const MIN_PILL = 36;
const EVENT_LENGTH = 10000; // event entities have no duration

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const cssColor = (c, fallback) => (typeof c === 'string' && /^[#a-z0-9(),.%\s-]+$/i.test(c) ? c : fallback);
const clamp = (n, lo, hi, def) => { const v = Number(n); return n == null || n === '' || Number.isNaN(v) ? def : Math.min(hi, Math.max(lo, v)); };
const list = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);
const midnight = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

const duration = (ms) => {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
};

// Merge overlapping [start, end, ongoing] intervals that are at most `gap` ms apart.
const union = (intervals, gap) => {
  const out = [];
  for (const x of intervals.map((i) => [...i]).sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1] + gap) { last[1] = Math.max(last[1], x[1]); last[2] = last[2] || x[2]; } else out.push(x);
  }
  return out;
};

const guessType = (hass, id) => {
  const reg = hass.entities && hass.entities[id];
  const text = `${id.split('.')[1] || ''} ${(reg && reg.translation_key) || ''}`.toLowerCase();
  const hit = GUESS.find(([, re]) => re.test(text));
  if (hit) return hit[0];
  const st = hass.states[id];
  const dc = st && st.attributes.device_class;
  if (dc === 'doorbell') return 'ding';
  return dc === 'motion' || dc === 'occupancy' ? 'motion' : null;
};

// All detection sensors that belong to the same device as the camera.
const deviceSensors = (hass, camera) => {
  const reg = hass.entities || {};
  const device = reg[camera] && reg[camera].device_id;
  if (!device) return [];
  return Object.keys(reg)
    .filter((id) => reg[id].device_id === device && /^(binary_sensor|event)\./.test(id) && !reg[id].entity_category && hass.states[id])
    .map((id) => ({ entity: id, type: guessType(hass, id) }))
    .filter((e) => e.type);
};

const S = (pct) => `color-mix(in srgb,var(--primary-text-color) ${pct}%,transparent)`;
const CSS = `
:host{display:block}
ha-card{position:relative;padding:16px;color:var(--primary-text-color);overflow:hidden}
ha-card.glass{border-radius:24px;background:color-mix(in srgb,var(--ha-card-background,var(--card-background-color)) 55%,transparent);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid rgba(100,100,100,.25);box-shadow:none}
button{font:inherit;color:inherit;cursor:pointer}
button:focus-visible,.pill:focus-visible,.row:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}
.hdr{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.ttl{display:flex;align-items:center;gap:10px;font-size:1.25rem;font-weight:500}
.ctl{display:flex;gap:6px;align-items:center}
.ctl button{border:1px solid ${S(18)};background:${S(6)};font-size:.85rem;height:36px;min-width:36px;padding:0 12px;border-radius:18px;display:flex;align-items:center;gap:6px}
.ctl ha-icon,.det button ha-icon{--mdc-icon-size:18px}
.ctl button.live{border-color:#ff7043}
.ctl button.live ha-icon{color:#ff7043}
.cams{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}
.cams button{border:1px solid ${S(15)};background:${S(5)};font-size:.8rem;padding:5px 12px;border-radius:999px;display:flex;align-items:center;gap:6px}
.cams i{width:8px;height:8px;border-radius:50%}
.cams button.off{opacity:.4}
.stage{position:relative;border-radius:18px;background:${S(7)};overflow:hidden}
.scroll{overflow-x:auto;overflow-y:hidden;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.scroll::-webkit-scrollbar{display:none}
@media (pointer:fine){.scroll{cursor:grab}.scroll.drag{cursor:grabbing;user-select:none}}
.track{position:relative}
.needle{position:absolute;top:0;bottom:0;left:50%;width:2px;margin-left:-1px;background:var(--primary-text-color);z-index:4;pointer-events:none}
.needle span{position:absolute;top:6px;left:50%;transform:translateX(-50%);background:rgba(20,20,20,.9);color:#fff;font-size:.75rem;padding:3px 9px;border-radius:999px;white-space:nowrap;font-variant-numeric:tabular-nums}
.pill{position:absolute;height:32px;border-radius:16px;display:flex;align-items:center;gap:6px;padding:0 12px 0 10px;box-sizing:border-box;background:var(--c);color:#fff;font-size:.82rem;font-weight:500;white-space:nowrap;overflow:hidden;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.25)}
.pill.sm{padding:0;justify-content:center}
.pill.sm .lb{display:none}
.pill ha-icon{--mdc-icon-size:18px;flex:none}
.pill .cd{width:9px;height:9px;border-radius:50%;background:var(--cam);flex:none;border:1.5px solid rgba(255,255,255,.85)}
.pill.sm .cd{position:absolute;top:3px;right:3px;width:7px;height:7px}
.pill .lb{overflow:hidden;text-overflow:ellipsis}
.pill.sel{outline:2px solid var(--primary-text-color);outline-offset:2px}
.pill.on{animation:pulse 1.6s ease-in-out infinite}
@keyframes pulse{50%{filter:brightness(1.3)}}
@media (prefers-reduced-motion:reduce){.pill.on{animation:none}}
.axis{position:absolute;left:0;right:0;bottom:0;height:28px;border-top:1px solid ${S(10)}}
.tick{position:absolute;bottom:0;height:8px;border-left:1px solid ${S(35)}}
.tick span{position:absolute;bottom:10px;left:0;transform:translateX(-50%);font-size:.72rem;color:var(--secondary-text-color);white-space:nowrap}
.tick.mn{height:4px;border-left-color:${S(18)}}
.day{position:absolute;top:0;bottom:0;border-left:1px solid ${S(25)}}
.day span{position:absolute;top:6px;left:6px;font-size:.72rem;font-weight:600;color:var(--secondary-text-color);white-space:nowrap}
.now{position:absolute;top:0;bottom:28px;border-left:2px dashed #ff7043}
.now span{position:absolute;top:30%;left:6px;font-size:.75rem;font-weight:600;white-space:nowrap}
.det{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-top:12px;padding:12px 14px;border-radius:16px;background:${S(5)};min-height:44px}
.det .cd{width:12px;height:12px;border-radius:50%;flex:none}
.det .tx{flex:1;min-width:150px;display:flex;flex-direction:column;gap:2px}
.det .tx span{font-size:.82rem;color:var(--secondary-text-color)}
.det button{border:0;background:var(--primary-color);color:var(--text-primary-color,#fff);font-size:.85rem;padding:8px 14px;border-radius:18px;display:flex;align-items:center;gap:6px}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chips em{font-style:normal;font-size:.75rem;padding:3px 9px;border-radius:999px;background:color-mix(in srgb,var(--c) 22%,transparent);border:1px solid color-mix(in srgb,var(--c) 45%,transparent);display:flex;align-items:center;gap:4px}
.chips em ha-icon{--mdc-icon-size:14px;color:var(--c)}
.msg{padding:28px;text-align:center;color:var(--secondary-text-color)}
.hint{color:var(--secondary-text-color);font-size:.85rem}
#list{max-height:380px;overflow-y:auto;margin-top:8px}
.lh{margin:12px 4px 6px;font-weight:500;color:var(--secondary-text-color);font-size:.9rem}
.row{display:flex;align-items:center;gap:12px;padding:9px 12px;border-radius:14px;cursor:pointer}
.row:focus-visible{outline-offset:-2px}
.row:hover,.row.sel{background:${S(7)}}
.row i{width:10px;height:10px;border-radius:50%;flex:none}
.rt{display:flex;flex-direction:column;min-width:120px}
.rt span{font-size:.8rem;color:var(--secondary-text-color)}
.row .chips{flex:1}
.du{font-variant-numeric:tabular-nums;color:var(--secondary-text-color);font-size:.85rem;white-space:nowrap}
ha-card.cp{padding:12px 14px}
ha-card.cp .ttl{font-size:1rem}
ha-card.cp .hdr{margin-bottom:10px}
ha-card.cp .ctl button{height:32px;font-size:.8rem}
ha-card.cp #det,ha-card.cp #list{display:none}
ha-card.cp .cams{margin:0 0 10px}`;

/* ---------- Card ---------- */
class CameraTimelineCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._hidden = new Set();
    this._toNow = true;
  }

  /* Home Assistant card API */
  static getStubConfig(hass) {
    const cams = Object.keys(hass.states).filter((id) => id.startsWith('camera.'));
    const useful = cams.filter((id) => deviceSensors(hass, id).length);
    return { cameras: (useful.length ? useful : cams).slice(0, 4).map((camera) => ({ camera })) };
  }

  static getConfigForm() {
    const root = document.querySelector('home-assistant');
    const lang = (root && root.hass && root.hass.locale && root.hass.locale.language) || document.documentElement.lang;
    const t = (k) => tr(lang, k);
    const sensors = { entity: { multiple: true, filter: [{ domain: ['binary_sensor', 'event'] }] } };
    const fields = {
      camera: { label: t('f_camera'), selector: { entity: { filter: [{ domain: 'camera' }] } } },
      name: { label: t('f_name'), selector: { text: {} } },
      color: { label: t('f_color'), selector: { text: {} } },
    };
    [...PRIO].reverse().forEach((k) => { fields[k] = { label: t(k), selector: sensors }; });
    return {
      schema: [
        { name: 'title', selector: { text: {} } },
        { name: 'icon', selector: { icon: {} } },
        { name: 'cameras', required: true, selector: { object: { multiple: true, label_field: 'camera', description_field: 'name', fields } } },
        { name: 'compact', selector: { boolean: {} } },
        { name: 'glass', selector: { boolean: {} } },
        { name: 'days', selector: { number: { min: 1, max: 7, mode: 'box' } } },
        { name: 'zoom', selector: { number: { min: 0, max: ZOOM.length - 1, mode: 'slider' } } },
        { name: 'max_events', selector: { number: { min: 1, max: 500, mode: 'box' } } },
        { name: 'more_path', selector: { navigation: {} } },
      ],
      computeLabel: (s) => t(`f_${s.name}`),
      computeHelper: (s) => (s.name === 'cameras' ? t('h_cameras') : undefined),
    };
  }

  setConfig(config) {
    if (!config || !Array.isArray(config.cameras)) throw new Error('"cameras" must be a list');
    this._c = config;
    this._days = clamp(config.days, 1, 7, 2);
    this._max = clamp(config.max_events, 1, 500, 60);
    const zoom = Math.round(clamp(config.zoom, 0, ZOOM.length - 1, 3));
    if (zoom !== this._cfgZoom) { this._cfgZoom = zoom; this._z = zoom; }
    this._types = {};
    PRIO.forEach((k) => {
      const o = (config.types && config.types[k]) || {};
      this._types[k] = { label: o.label, icon: o.icon || TYPES[k].icon, color: cssColor(o.color, TYPES[k].color) };
    });
    this._camsCache = null;
    this._sig = null;
    if (this._hass) { this._shell(); this.hass = this._hass; }
  }

  getCardSize() { return this._c && this._c.compact ? 4 : 8; }

  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    const lang = (hass.locale && hass.locale.language) || hass.language;
    const localeKey = JSON.stringify([lang, hass.locale && hass.locale.time_format]);
    if (!old || localeKey !== this._localeKey) { this._localeKey = localeKey; this._setLocale(lang); this._shell(); }
    if (!old || old.entities !== hass.entities) this._camsCache = null;
    const sig = this._ids().map((id) => { const s = hass.states[id]; return s ? s.state + s.last_changed : ''; }).join('|');
    if (sig === this._sig) return;
    const first = this._sig == null;
    this._sig = sig;
    clearTimeout(this._deb);
    this._deb = setTimeout(() => this._load(), first ? 0 : 1500);
  }

  connectedCallback() {
    this._toNow = true;
    if (this._data) requestAnimationFrame(() => this._draw(null));
    this._timer = this._timer || setInterval(() => { if (!document.hidden) this._load(); }, 60000);
    this._ro = this._ro || new ResizeObserver(() => {
      // Only the width matters; redrawing on height changes would stop a running smooth scroll.
      if (this.clientWidth === this._width) return;
      this._width = this.clientWidth;
      clearTimeout(this._rt);
      this._rt = setTimeout(() => { if (this._data) this._draw(this._toNow ? null : this._centerT()); }, 150);
    });
    this._ro.observe(this);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    this._timer = null;
    clearTimeout(this._deb);
    clearTimeout(this._rt);
    if (this._ro) this._ro.disconnect();
  }

  /* Language and time formats */
  _t(key) { return tr(this._lang, key); }

  _label(type) { return this._types[type].label || this._t(type); }

  _setLocale(lang) {
    this._lang = lang || 'en';
    const tf = this._hass.locale && this._hass.locale.time_format;
    const loc = tf === 'system' ? undefined : this._lang;
    const cycle = tf === '12' ? { hourCycle: 'h12' } : tf === '24' ? { hourCycle: 'h23' } : {};
    const make = (l, o) => { try { return new Intl.DateTimeFormat(l, o); } catch (e) { return new Intl.DateTimeFormat('en', o); } };
    const hour = make(loc, { hour: 'numeric', ...cycle }).resolvedOptions().hour12 ? 'numeric' : '2-digit';
    this._fHm = make(loc, { hour, minute: '2-digit', ...cycle });
    this._fHms = make(loc, { hour, minute: '2-digit', second: '2-digit', ...cycle });
    this._fDay = make(this._lang, { weekday: 'short', day: '2-digit', month: '2-digit' });
    try { this._fRel = new Intl.RelativeTimeFormat(this._lang, { numeric: 'auto' }); } catch (e) { this._fRel = new Intl.RelativeTimeFormat('en', { numeric: 'auto' }); }
  }

  _hm(t) { return this._fHm.format(t); }

  _hms(t) { return this._fHms.format(t); }

  _day(t) {
    const diff = Math.round((midnight(t) - midnight(Date.now())) / DAY);
    if (diff < -1 || diff > 0) return this._fDay.format(t);
    const s = this._fRel.format(diff, 'day');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /* Cameras and their sensors */
  _cams() {
    if (this._camsCache) return this._camsCache;
    const hass = this._hass;
    this._camsCache = this._c.cameras.filter(Boolean).map((raw, i) => {
      const c = typeof raw === 'string' ? { camera: raw } : raw;
      const st = hass.states[c.camera];
      let ents = list(c.entities).map((e) => {
        const o = typeof e === 'string' ? { entity: e } : e;
        return { entity: o.entity, type: TYPES[o.type] ? o.type : guessType(hass, o.entity) || 'motion' };
      });
      PRIO.forEach((type) => list(c[type]).forEach((entity) => ents.push({ entity, type })));
      if (!ents.length && c.camera) ents = deviceSensors(hass, c.camera);
      return {
        id: String(i), entity: c.camera, ents, color: cssColor(c.color, PALETTE[i % PALETTE.length]),
        name: c.name || (st && st.attributes.friendly_name) || c.camera || `${this._t('camera')} ${i + 1}`,
      };
    });
    return this._camsCache;
  }

  _ids() { return [...new Set(this._cams().flatMap((c) => c.ents.map((e) => e.entity)))]; }

  /* History */
  async _load() {
    if (!this._hass) return;
    const run = (this._run = (this._run || 0) + 1);
    const ids = this._ids();
    const end = Date.now();
    const start = end - this._days * DAY;
    let res = {};
    try {
      if (ids.length) {
        res = await this._hass.callWS({
          type: 'history/history_during_period', start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(),
          entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false,
        });
      }
    } catch (e) {
      if (run !== this._run) return;
      this._err = String((e && e.message) || e);
      this._draw();
      return;
    }
    if (run !== this._run) return;
    const keep = this._data && !this._toNow && !this._atEnd() ? this._centerT() : null;
    this._S = start;
    this._E = end;
    this._data = this._intervals(res || {}, start, end);
    this._err = null;
    this._draw(keep);
  }

  // History rows -> { entity_id: [[start, end, ongoing], …] }
  _intervals(res, start, end) {
    const out = {};
    for (const id of Object.keys(res)) {
      const iv = [];
      if (id.startsWith('event.')) {
        // The state of an event entity is the timestamp of its last event.
        const seen = new Set();
        for (const row of res[id]) {
          const t = Date.parse(row.s);
          if (t >= start && t <= end && !seen.has(t)) { seen.add(t); iv.push([t, Math.min(end, t + EVENT_LENGTH), false]); }
        }
      } else {
        let open = null;
        for (const row of res[id]) {
          const t = Math.max(start, ((row.lc !== undefined ? row.lc : row.lu) || 0) * 1000);
          if (row.s === 'on') { if (open === null) open = t; } else if (open !== null) { iv.push([open, Math.max(t, open), false]); open = null; }
        }
        if (open !== null) iv.push([open, end, true]);
      }
      out[id] = iv;
    }
    return out;
  }

  /* Scrolling */
  _$(id) { return this.shadowRoot.getElementById(id); }

  _centerT() {
    const sc = this._$('scroll');
    return sc && this._pph ? this._S + ((sc.scrollLeft + sc.clientWidth / 2 - this._pad) / this._pph) * HOUR : null;
  }

  _atEnd() { const sc = this._$('scroll'); return !sc || sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 8; }

  _goto(t) {
    const sc = this._$('scroll');
    if (sc && this._X) sc.scrollTo({ left: this._X(t) - sc.clientWidth / 2, behavior: 'smooth' });
  }

  _needle() {
    const t = this._centerT();
    if (t !== null && this._E) this._$('nt').textContent = t >= this._E - 30000 ? this._t('live') : `${this._day(t)} · ${this._hms(t)}`;
  }

  _moreInfo(entityId) {
    const e = new Event('hass-more-info', { bubbles: true, composed: true });
    e.detail = { entityId };
    this.dispatchEvent(e);
  }

  /* Static markup and listeners */
  _shell() {
    const c = this._c;
    if (!c || !this._hass) return;
    const t = (k) => esc(this._t(k));
    const btn = (a, icon, label, text) => `<button data-a="${a}" class="${a}" title="${label}" aria-label="${label}"><ha-icon icon="${icon}"></ha-icon>${text ? label : ''}</button>`;
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card class="${c.compact ? 'cp' : ''}${c.glass ? ' glass' : ''}">
      <div class="hdr"><div class="ttl"><ha-icon icon="${esc(c.icon || 'mdi:timeline-clock-outline')}"></ha-icon>${esc(c.title || this._t('title'))}</div>
      <div class="ctl">${btn('out', 'mdi:magnify-minus-outline', t('zoom_out'))}${btn('in', 'mdi:magnify-plus-outline', t('zoom_in'))}${c.more_path ? btn('more', 'mdi:history', t('all'), true) : ''}${btn('live', 'mdi:record-circle-outline', t('now'), true)}</div></div>
      <div class="cams" id="cams"></div>
      <div class="stage"><div class="needle"><span id="nt"></span></div><div class="scroll" id="scroll"><div class="track" id="track"><div class="msg">${t('loading')}</div></div></div></div>
      <div class="det" id="det"><span class="hint">${t('hint')}</span></div><div id="list"></div></ha-card>`;
    this._listen();
    this._toNow = true;
    if (this._data) this._draw(null);
  }

  _listen() {
    const r = this.shadowRoot;
    const sc = this._$('scroll');

    r.querySelector('.ctl').addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'more') {
        history.pushState(null, '', this._c.more_path);
        window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
      } else if (!this._data) {
        // nothing to zoom or scroll yet
      } else if (a === 'live') {
        this._goto(this._E);
      } else {
        const t = this._atEnd() ? null : this._centerT();
        this._z = Math.min(ZOOM.length - 1, Math.max(0, this._z + (a === 'in' ? 1 : -1)));
        this._draw(t);
      }
    });

    this._$('cams').addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      const { id } = b.dataset;
      if (!this._hidden.delete(id)) this._hidden.add(id);
      this._draw(this._atEnd() ? null : this._centerT());
    });

    sc.addEventListener('scroll', () => {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => { this._raf = null; this._needle(); });
    }, { passive: true });

    // Mouse wheel scrolls sideways; at either end the page scrolls as usual.
    sc.addEventListener('wheel', (ev) => {
      if (ev.ctrlKey) return;
      const d = (Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) * (ev.deltaMode === 1 ? 30 : 1);
      const before = sc.scrollLeft;
      sc.scrollLeft += d;
      if (sc.scrollLeft !== before) ev.preventDefault();
    }, { passive: false });

    // Drag with the mouse; touch uses native scrolling.
    let drag = null;
    sc.addEventListener('pointerdown', (ev) => { if (ev.pointerType === 'mouse' && ev.button === 0) drag = { x: ev.clientX, left: sc.scrollLeft, moved: false }; });
    sc.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      if (!(ev.buttons & 1)) { drag = null; sc.classList.remove('drag'); return; }
      const dx = ev.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 4) {
        drag.moved = true;
        try { sc.setPointerCapture(ev.pointerId); } catch (e) { /* pointer already gone */ }
        sc.classList.add('drag');
      }
      if (drag.moved) sc.scrollLeft = drag.left - dx;
    });
    const endDrag = () => {
      if (drag && drag.moved) { this._noclick = true; setTimeout(() => { this._noclick = false; }, 0); }
      drag = null;
      sc.classList.remove('drag');
    };
    sc.addEventListener('pointerup', endDrag);
    sc.addEventListener('pointercancel', endDrag);

    const open = (ev) => {
      if (this._noclick) return;
      const el = ev.target.closest('.pill,.row');
      if (!el) return;
      const item = (this._evs || []).find((e) => e.k === el.dataset.k);
      if (!item) return;
      if (this._c.compact) { if (item.cam.entity) this._moreInfo(item.cam.entity); return; }
      this._select(item);
      if (el.classList.contains('row')) r.querySelector('.stage').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    ['track', 'list'].forEach((id) => {
      this._$(id).addEventListener('click', open);
      this._$(id).addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(ev); } });
    });

    this._$('det').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) this._moreInfo(b.dataset.e); });
  }

  /* Details */
  _select(item) {
    this._sel = item.k;
    this.shadowRoot.querySelectorAll('.pill,.row').forEach((el) => el.classList.toggle('sel', el.dataset.k === item.k));
    this._detail(item);
    this._goto((item.a + item.b) / 2);
  }

  _chips(types) {
    return `<div class="chips">${types.map((k) => `<em style="--c:${this._types[k].color}"><ha-icon icon="${esc(this._types[k].icon)}"></ha-icon>${esc(this._label(k))}</em>`).join('')}</div>`;
  }

  _detail(ev) {
    const d = this._$('det');
    if (!ev) { d.innerHTML = `<span class="hint">${esc(this._t('hint'))}</span>`; return; }
    const count = ev.n > 1 ? ` · ${this._t('events_n').replace('{n}', ev.n)}` : '';
    const time = ev.on ? `${this._hms(ev.a)} · ${this._t('ongoing')}` : `${this._hms(ev.a)} – ${this._hms(ev.b)} · ${duration(ev.b - ev.a)}`;
    d.innerHTML = `<span class="cd" style="background:${ev.cam.color}"></span><div class="tx"><b>${esc(ev.cam.name + count)}</b><span>${esc(`${this._day(ev.a)} · ${time}`)}</span></div>${this._chips(ev.types)}${ev.cam.entity ? `<button data-e="${esc(ev.cam.entity)}"><ha-icon icon="mdi:cctv"></ha-icon>${esc(this._t('camera'))}</button>` : ''}`;
  }

  /* Drawing */
  _events(cams, X) {
    const evs = [];
    cams.filter((c) => !this._hidden.has(c.id)).forEach((c) => {
      const merged = [];
      // Join events whose pills would overlap at the current zoom.
      union(c.ents.flatMap((e) => this._data[e.entity] || []), 20000).forEach(([a, b, on]) => {
        const l = merged[merged.length - 1];
        if (l && X(a) <= X(l.a) + Math.max(MIN_PILL, X(l.b) - X(l.a)) + 6) { l.b = Math.max(l.b, b); l.on = l.on || on; l.n += 1; } else merged.push({ a, b, on, n: 1 });
      });
      merged.forEach((m) => {
        const types = PRIO.filter((t) => c.ents.some((e) => e.type === t && (this._data[e.entity] || []).some(([x, y]) => x <= m.b && y >= m.a)));
        evs.push({ ...m, k: `${c.id}|${m.a}`, cam: c, types });
      });
    });
    return evs.sort((p, q) => p.a - q.a);
  }

  _pills(evs, X) {
    const rows = [];
    const html = evs.map((e) => {
      const x = X(e.a);
      const w = Math.max(MIN_PILL, X(e.b) - x);
      let row = rows.findIndex((end) => end + 6 <= x);
      if (row < 0) row = rows.length;
      rows[row] = x + w;
      const main = this._types[e.types[0]];
      const special = e.types.filter((t) => t !== 'motion');
      const label = `${e.cam.name} · ${(special.length ? special : ['motion']).map((t) => this._label(t)).join(', ')}${e.n > 1 ? ` · ${e.n}×` : ''}`;
      const tip = `${label} · ${this._hms(e.a)} · ${e.on ? this._t('ongoing') : duration(e.b - e.a)}`;
      return `<div class="pill${w < 96 ? ' sm' : ''}${e.on ? ' on' : ''}${e.k === this._sel ? ' sel' : ''}" role="button" tabindex="0" data-k="${esc(e.k)}" title="${esc(tip)}" aria-label="${esc(tip)}" style="left:${x}px;width:${w}px;top:${34 + row * 40}px;--c:${main.color};--cam:${e.cam.color}"><span class="cd"></span><ha-icon icon="${esc(main.icon)}"></ha-icon><span class="lb">${esc(label)}</span></div>`;
    }).join('');
    return { html, rows: Math.max(1, rows.length) };
  }

  _axis(X, pph) {
    const step = [5, 10, 15, 30, 60, 120, 180, 360].find((s) => (s / 60) * pph >= 80) || 360;
    const minor = step >= 60 ? step / 4 : step / (step >= 15 ? 3 : 5);
    let ticks = '';
    let days = '';
    const first = new Date(this._S);
    first.setMinutes(0, 0, 0);
    for (let t = first.getTime(); t <= this._E; t += 60000 * Math.min(5, minor)) {
      if (t < this._S) continue;
      const d = new Date(t);
      const mod = d.getHours() * 60 + d.getMinutes();
      if (mod === 0) days += `<div class="day" style="left:${X(t)}px"><span>${esc(this._day(t))}</span></div>`;
      if (mod % step === 0) ticks += `<div class="tick" style="left:${X(t)}px"><span>${esc(this._hm(t))}</span></div>`;
      else if (mod % minor === 0) ticks += `<div class="tick mn" style="left:${X(t)}px"></div>`;
    }
    return { ticks, days };
  }

  // keepT: time to keep in the centre, or null/undefined to jump to "now".
  _draw(keepT) {
    const track = this._$('track');
    if (!track) return;
    const listEl = this._$('list');
    const sc = this._$('scroll');
    const cams = this._cams();
    this._$('cams').innerHTML = cams.map((c) => `<button data-id="${c.id}" aria-pressed="${!this._hidden.has(c.id)}" class="${this._hidden.has(c.id) ? 'off' : ''}"><i style="background:${c.color}"></i>${esc(c.name)}</button>`).join('');

    const problem = this._err ? `${this._t('error')}: ${this._err}` : !this._ids().length ? this._t('no_entities') : !this._data ? this._t('loading') : null;
    if (problem) {
      track.style.width = '';
      track.style.height = '';
      track.innerHTML = `<div class="msg">${esc(problem)}</div>`;
      listEl.innerHTML = '';
      return;
    }

    const width = sc.clientWidth || 800;
    const pph = ZOOM[this._z];
    const pad = width / 2;
    const X = (t) => Math.round((pad + ((t - this._S) / HOUR) * pph) * 10) / 10;
    Object.assign(this, { _X: X, _pph: pph, _pad: pad });

    const evs = this._events(cams, X);
    this._evs = evs;
    const pills = this._pills(evs, X);
    const axis = this._axis(X, pph);
    const total = Math.round(X(this._E) + pad);
    track.style.width = `${total}px`;
    track.style.height = `${34 + pills.rows * 40 + 36}px`;
    track.innerHTML = `${axis.days}${pills.html}<div class="now" style="left:${X(this._E)}px"><span>${esc(this._t('now'))}</span></div><div class="axis">${axis.ticks}</div>`;

    if (this._toNow || keepT == null) {
      sc.scrollLeft = total;
      if (sc.clientWidth) this._toNow = false;
    } else sc.scrollLeft = X(keepT) - width / 2;
    this._needle();
    this._detail(evs.find((e) => e.k === this._sel));

    const rows = evs.slice().reverse().slice(0, this._max);
    listEl.innerHTML = rows.length
      ? `<div class="lh">${esc(this._t('events'))} (${evs.length})</div>${rows.map((v) => `<div class="row${v.k === this._sel ? ' sel' : ''}" role="button" tabindex="0" data-k="${esc(v.k)}"><i style="background:${v.cam.color}"></i><div class="rt"><b>${esc(v.cam.name)}</b><span>${esc(`${this._day(v.a)} · ${this._hms(v.a)}`)}</span></div>${this._chips(v.types)}<div class="du">${esc(v.on ? this._t('ongoing') : duration(v.b - v.a))}</div></div>`).join('')}`
      : `<div class="msg">${esc(this._t('empty'))}</div>`;
  }
}

if (!customElements.get('camera-timeline-card')) {
  customElements.define('camera-timeline-card', CameraTimelineCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'camera-timeline-card', name: 'Camera Timeline Card', preview: true,
    description: 'Zoomable event timeline for several cameras: motion, person, vehicle, animal, package, doorbell.',
  });
  console.info(`%c CAMERA-TIMELINE-CARD %c ${VERSION} `, 'background:#26a69a;color:#fff', 'background:#333;color:#fff');
}
