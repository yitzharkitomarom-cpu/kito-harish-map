/* Harish map core – shared by both audiences. Audience-specific code lives in manager.js / field.js (MODE). */
'use strict';
const H = { map: null, data: null, sites: [], items: new Map(), markers: new Map(), sat: false, is3d: true,
  filters: { type: 'all', hood: null, flow: null, allergy: false, coord: '', nomar: false, unverified: false }, selected: null, local: false };
const HOODS = { 'אבני חן': '#8B5CF6', 'בצוותא': '#F97316', 'החורש': '#10B981', 'הפרחים': '#EC4899', 'מעוף': '#0EA5E9' };
const FLOWS = [
  ['ממלכתי', s => /ממלכתי/.test(s)], ['ממ"ד', s => /ממ"ד/.test(s)], ['חרדי/מוכש"ר', s => /חרדי|מוכש/.test(s)],
  ['מונטסורי', s => /מונטסורי/.test(s)], ['רבי חייא', s => /רבי חייא/.test(s)], ['חנ"מ', s => /חנ"מ|חנמ/.test(s)]];
const DAYS = ['א', 'ב', 'ג', 'ד', 'ה'];
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normQ = s => String(s || '').replace(/["'״׳”“`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/* ---------- encrypted data loading ---------- */
async function decryptData(pw) {
  pw = String(pw).trim().toUpperCase();
  const enc = await (await fetch('data.enc?' + Date.now())).json();
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(enc.salt), iterations: enc.iter, hash: 'SHA-256' }, km,
    { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv) }, key, b64(enc.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
function askPassword() {
  return new Promise(resolve => {
    const box = $('#login'); box.hidden = false;
    const inp = $('#login input'), err = $('#login .err');
    const saved = sessionStorage.getItem('hpw'); if (saved) inp.value = saved;
    const go = async () => {
      err.textContent = '';
      try { const d = await decryptData(inp.value); sessionStorage.setItem('hpw', inp.value.trim().toUpperCase()); box.hidden = true; resolve(d); }
      catch (e) { err.textContent = 'קוד שגוי, נסו שוב'; inp.select(); }
    };
    $('#login button').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
    inp.focus(); if (saved) go();
  });
}

/* ---------- map style ---------- */
const ROAD_W = z => ['interpolate', ['exponential', 1.25], ['zoom'], 12, z[0], 16, z[1], 19, z[2]];
const DAY_LABEL = { color: '#25304a', halo: 'rgba(255,255,255,0.96)' }, SAT_LABEL = { color: '#ffffff', halo: 'rgba(8,16,32,0.9)' };
async function buildStyle() {
  const st = await (await fetch('https://tiles.openfreemap.org/styles/liberty')).json();
  const heb = ['coalesce', ['get', 'name:he'], ['get', 'name']];
  const fillc = { background: '#f4efe4', park: '#b9e2a0', landcover_wood: '#9bd187', landcover_grass: '#c7e8ab', landcover_sand: '#f4e8bf', water: '#8fd0f2',
    landuse_school: '#f7e1cc', landuse_hospital: '#fbe3ea', landuse_cemetery: '#cfe6b8', landuse_pitch: '#bfe3a2', landuse_track: '#cbe6ae', landuse_residential: '#efe8d9' };
  const roadCol = { road_minor: ['#ffffff', '#ddd3bf'], road_service_track: ['#ffffff', '#e2d9c6'], road_secondary_tertiary: ['#fff0c2', '#e9c978'],
    road_link: ['#ffe39a', '#e9c978'], road_trunk_primary: ['#ffd36e', '#e2a93a'], road_motorway: ['#ffb74d', '#e08a1f'], road_motorway_link: ['#ffb74d', '#e08a1f'] };
  for (const l of st.layers) {
    if (l.type === 'symbol' && l.layout && l.layout['text-field']) {
      l.layout['text-field'] = heb; l.paint = l.paint || {};
      l.paint['text-halo-color'] = DAY_LABEL.halo; l.paint['text-halo-width'] = 1.8; l.paint['text-color'] = DAY_LABEL.color; l.paint['text-halo-blur'] = 0.4;
      if (/^poi_/.test(l.id)) l.minzoom = Math.max(l.minzoom || 0, 16.2);
      if (/^highway-name/.test(l.id)) { l.layout['text-size'] = ['interpolate', ['linear'], ['zoom'], 13, 10.5, 18, 15]; l.layout['text-font'] = ['Noto Sans Bold']; l.minzoom = 13.2; }
    }
    if (l.type === 'background') l.paint['background-color'] = fillc.background;
    if (l.type === 'fill' && fillc[l.id]) l.paint['fill-color'] = fillc[l.id];
    if (l.id === 'building') l.paint['fill-color'] = '#e9e0cd';
    const base = l.id.replace(/_casing$/, ''), rc = roadCol[base];
    if (rc && l.type === 'line') {
      l.paint['line-color'] = l.id.endsWith('_casing') ? rc[1] : rc[0];
      const w = { road_minor: [1.4, 6, 20], road_service_track: [0.8, 3, 11], road_secondary_tertiary: [2, 9, 26], road_link: [1.6, 6, 18], road_trunk_primary: [2.6, 11, 32], road_motorway: [3.2, 13, 36], road_motorway_link: [1.8, 7, 20] }[base];
      if (w) l.paint['line-width'] = ROAD_W(l.id.endsWith('_casing') ? w.map(x => x + 1.8) : w);
    }
    if (l.id === 'building-3d') {
      l.minzoom = 13;
      l.paint = { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#f1e9d8', 9, '#e8dcc2', 24, '#dccdab', 50, '#cdba92', 100, '#b9a37a'],
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.9, 'fill-extrusion-vertical-gradient': true };
    }
  }
  st.sources.esri = { type: 'raster', tileSize: 256, maxzoom: 17, attribution: 'Esri World Imagery',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] };
  st.sources.gsat = { type: 'raster', tileSize: 256, maxzoom: 20, attribution: 'Imagery © Google', tiles: ['https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}'] };
  st.sources.edu = { type: 'geojson', data: 'edu.geojson' };
  const first = st.layers.findIndex(l => l.type !== 'background');
  st.layers.splice(first, 0, { id: 'sat', type: 'raster', source: 'esri', layout: { visibility: 'none' } }, { id: 'sat2', type: 'raster', source: 'gsat', layout: { visibility: 'none' } });
  const i3 = st.layers.findIndex(l => l.id === 'building');
  st.layers.splice(i3, 0, { id: 'edu-fill', type: 'fill', source: 'edu', paint: { 'fill-color': '#ffc58f', 'fill-opacity': 0.55 } },
    { id: 'edu-line', type: 'line', source: 'edu', paint: { 'line-color': '#f08a3c', 'line-width': 1.4, 'line-opacity': 0.8 } });
  H.dayLabels = st.layers.filter(l => l.type === 'symbol').map(l => l.id);
  return st;
}
function setSatellite(on) {
  H.sat = on; const m = H.map, L = on ? SAT_LABEL : DAY_LABEL;
  m.setLayoutProperty('sat', 'visibility', on && !H.tune ? 'visible' : 'none'); m.setLayoutProperty('sat2', 'visibility', on && H.tune ? 'visible' : 'none');
  for (const l of m.getStyle().layers) {
    if (l.id === 'sat' || l.id === 'sat2' || l.id.startsWith('hood')) continue;
    if (l.type === 'fill' || l.type === 'background') m.setLayoutProperty(l.id, 'visibility', on && l.id !== 'edu-fill' ? 'none' : 'visible');
    if (l.type === 'fill-extrusion') m.setPaintProperty(l.id, 'fill-extrusion-opacity', on ? 0.5 : 0.9);
    if (l.type === 'line' && /road|bridge|tunnel/.test(l.id)) {
      H.origLine = H.origLine || {}; if (!(l.id in H.origLine)) H.origLine[l.id] = m.getPaintProperty(l.id, 'line-color');
      m.setPaintProperty(l.id, 'line-opacity', on ? (l.id.endsWith('casing') ? 0.15 : 0.62) : 1);
      m.setPaintProperty(l.id, 'line-color', on && !l.id.endsWith('casing') ? '#ffffff' : H.origLine[l.id]);
    }
    if (l.type === 'symbol') { m.setPaintProperty(l.id, 'text-color', L.color); m.setPaintProperty(l.id, 'text-halo-color', L.halo); m.setPaintProperty(l.id, 'text-halo-width', on ? 2 : 1.8); }
  }
  m.setPaintProperty('hood-label', 'text-halo-color', on ? 'rgba(8,16,32,.8)' : 'rgba(255,255,255,.9)');
  $('#btnSat').classList.toggle('on', on);
}
function atmosphere() {
  H.map.setLight({ anchor: 'map', position: [1.5, 215, 38], color: '#fff3dc', intensity: 0.42 });
  H.map.setSky({ 'sky-color': '#7ec4f5', 'sky-horizon-blend': 0.55, 'horizon-color': '#fff1dd', 'horizon-fog-blend': 0.65, 'fog-color': '#f5efe3', 'fog-ground-blend': 0.85 });
}

/* ---------- data prep ---------- */
function prepare(d) {
  H.data = d; H.items.clear(); H.sites = [];
  const byCluster = new Map(d.clusters.map(c => [c.id, c]));
  for (const g of d.gardens) { g.kind = 'garden'; H.items.set(g.id, g); }
  for (const s of d.schools) { s.kind = 'school'; H.items.set(s.id, s); }
  for (const c of d.clusters) {
    H.sites.push({ id: c.id, type: 'cluster', lat: c.lat, lon: c.lon, address: c.address, neighborhood: c.neighborhood,
      precision: c.geo_precision, members: c.garden_ids.map(i => H.items.get(i)).filter(Boolean) });
  }
  for (const s of d.schools) H.sites.push({ id: 's-' + s.id, type: 'school', lat: s.lat, lon: s.lon, address: s.address,
    neighborhood: s.neighborhood, precision: s.geo_precision, members: [s] });
  for (const st of H.sites) for (const m of st.members) m._site = st;
}

/* ---------- helpers used by cards ---------- */
const nav = {
  waze: it => `https://waze.com/ul?ll=${it._site.lat},${it._site.lon}&navigate=yes`,
  gmaps: it => `https://www.google.com/maps/dir/?api=1&destination=${it._site.lat},${it._site.lon}&travelmode=driving`,
};
function photoUrl(it) {
  if (H.photoMap) { const p = H.photoMap[it.id] || H.photoMap['cluster_' + String(it.address).replace(/ /g, '-')]; if (p) return '/assets/photos/' + p + '?' + (H.photoBust || ''); }
  return it.photo ? it.photo + '?' + (H.photoBust || '') : null;
}
function fallbackSVG(it) {
  const col = HOODS[it.neighborhood] || '#7c8aa0', school = it.kind === 'school';
  return `<svg viewBox="0 0 400 200" class="fb"><rect width="400" height="200" fill="${col}22"/><circle cx="330" cy="40" r="22" fill="#ffd34d"/>
  <rect x="0" y="150" width="400" height="50" fill="${col}55"/>${school
    ? `<rect x="110" y="70" width="180" height="80" rx="6" fill="${col}"/><rect x="190" y="30" width="20" height="44" fill="${col}"/><polygon points="190,30 210,30 200,12" fill="#fff"/>
       ${[130, 165, 215, 250].map(x => `<rect x="${x}" y="88" width="18" height="22" rx="3" fill="#fff"/>`).join('')}<rect x="188" y="112" width="24" height="38" rx="4" fill="#fff"/>`
    : `<polygon points="120,100 200,45 280,100" fill="${col}"/><rect x="135" y="100" width="130" height="50" fill="${col}cc"/><rect x="188" y="112" width="24" height="38" rx="4" fill="#fff"/>
       <rect x="150" y="112" width="24" height="22" rx="3" fill="#fff"/><rect x="226" y="112" width="24" height="22" rx="3" fill="#fff"/>
       <circle cx="88" cy="128" r="20" fill="#2aa05a"/><rect x="85" y="140" width="6" height="14" fill="#7a5230"/><circle cx="318" cy="128" r="16" fill="#3bb26a"/><rect x="315" y="138" width="6" height="12" fill="#7a5230"/>`}
  </svg>`;
}
const fmtTime = t => t || '';
function activitiesHTML(it, extra) {
  const days = {};
  for (const u of it.activities || []) {
    const dd = u.days || {};
    for (const d of Object.keys(dd)) for (const s of dd[d]) (days[d] = days[d] || []).push(s);
  }
  const fd = it.activity_days; // field format
  const src = fd || days;
  const keys = DAYS.filter(d => (src[d] || []).length);
  if (!keys.length) return '<div class="muted">אין חוגים מעודכנים לחודש זה</div>';
  return `<div class="acts">` + keys.map(d => `<div class="day"><b>יום ${d}׳</b>` + (src[d] || []).slice().sort((a, b) => (a.time || '') < (b.time || '') ? -1 : 1).map(s =>
    `<div class="act${s.unassigned ? ' open' : ''}"><span class="t">${esc(fmtTime(s.time))}</span> ${esc(s.subject)}${extra ? extra(s) : ''}</div>`).join('') + `</div>`).join('') + `</div>`;
}
function copyText(txt, el) { navigator.clipboard?.writeText(txt); if (el) { const o = el.textContent; el.textContent = 'הועתק ✓'; setTimeout(() => el.textContent = o, 1200); } }
window.copyText = copyText;

/* ---------- markers ---------- */
let _pid = 0;
const ICONS = {
  school: '<path d="M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3 1 9l11 6 9-4.91V17h2V9L12 3z"/>',
  garden: '<path d="M11 21v-9h2v9z"/><path d="M12 13C12 8 8.5 5.5 3.5 5.5c0 4.5 2.5 7.5 8.5 7.5zM12.5 11.5c0-4 3-6.500 8-6.500 0 4.500-2.500 7.500-8 6.500z"/>' };
function kidsOf(m) { return m.children ? (m.children.until_16 ? m.children.until_16.total : m.children.total_16) : m.children_total; }
function pinHTML(o) {
  const id = 'g' + (++_pid), c = o.color;
  return `<div class="pin ${o.kind}${o.unv ? ' unv' : ''}${o.camp ? ' camp' : ''}" style="--c:${c}">
  <svg viewBox="0 0 52 64" width="${o.kind === 'school' ? 50 : 46}" height="${o.kind === 'school' ? 62 : 57}" aria-hidden="true">
   <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".78"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${c}"/></linearGradient>
   <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
   <path d="M26 62C26 62 4 40.500 4 25a22 22 0 0 1 44 0C48 40.500 26 62 26 62z" fill="url(#${id})" stroke="#fff" stroke-width="3.500" stroke-linejoin="round"/>
   <path d="M26 62C26 62 4 40.500 4 25a22 22 0 0 1 44 0C48 40.500 26 62 26 62z" fill="url(#${id}s)"/>
   <circle cx="26" cy="25" r="14.500" fill="#fff"/><circle cx="26" cy="25" r="14.500" fill="none" stroke="${c}" stroke-opacity=".25" stroke-width="1.200"/>
   <g transform="translate(14 13)" fill="${c}">${ICONS[o.icon]}</g></svg>
  ${o.count > 1 ? `<i class="cnt">${o.count}</i>` : ''}${o.alert ? '<i class="alert"></i>' : ''}${o.allergy ? '<i class="alg">!</i>' : ''}${o.tag ? `<i class="tag">${o.tag}</i>` : ''}
  <span class="sh"></span><div class="lbl">${esc(o.label)}</div></div>`;
}
function buildMarkers() {
  for (const m of H.markers.values()) m.remove(); H.markers.clear();
  const tip = $('#tip'), hoverOK = matchMedia('(hover:hover)').matches;
  for (const st of H.sites) {
    if (st.lat == null) continue;
    const el = document.createElement('div'); el.className = 'pin-wrap'; el.innerHTML = MODE.pin(st);
    el.addEventListener('click', e => { e.stopPropagation(); tip.hidden = true;
      if (H.tune) { const r = H.map.getCanvas().getBoundingClientRect(); H.onPlace?.(H.map.unproject([e.clientX - r.left, e.clientY - r.top])); return; }
      openSite(st); });
    if (hoverOK) {
      el.addEventListener('mouseenter', () => {
        if (H.tune) return; const r = el.getBoundingClientRect(), mem = st.members.filter(m => m._visible !== false);
        tip.innerHTML = `<b>${esc(st.type === 'school' ? st.members[0].name : st.address)}</b><span>${esc(st.neighborhood || '')}</span>` +
          mem.map(m => `<div>${m.kind === 'school' ? '🎓' : '🌱'} ${esc(memberLabel(m))}${kidsOf(m) != null ? ` <em>· ${kidsOf(m)} ילדים</em>` : ''}</div>`).join('');
        tip.hidden = false; const w = tip.offsetWidth;
        tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px';
      });
      el.addEventListener('mouseleave', () => tip.hidden = true);
    }
    const mk = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([st.lon, st.lat]).addTo(H.map);
    st._el = el; H.markers.set(st.id, mk);
  }
}
function refreshPin(st) { if (st._el) st._el.innerHTML = MODE.pin(st); }

/* ---------- drawer ---------- */
function memberLabel(m) { return m.kind === 'school' ? m.name : m.display_name || m.name; }
function openSite(st, memberId) {
  H.selected = st; document.body.classList.add('drawer-open');
  for (const s of H.sites) s._el?.classList.toggle('sel', s === st);
  const vis = st.members.filter(m => m._visible !== false);
  const list = vis.length ? vis : st.members;
  const cur = list.find(m => m.id === memberId) || list[0];
  const d = $('#drawer'); d.hidden = false;
  const tabs = list.length > 1 ? `<div class="tabs">${list.map(m => `<button class="tab${m === cur ? ' on' : ''}" data-id="${m.id}">${esc(memberLabel(m))}</button>`).join('')}</div>` : '';
  const pu = photoUrl(cur);
  d.innerHTML = `<button class="close" aria-label="סגירה">✕</button>
   <div class="photo">${pu ? `<img src="${pu}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('div'),{innerHTML:fallbackSVG(H.items.get('${cur.id}'))}).firstChild)">` : fallbackSVG(cur)}
     ${MODE.photoButton ? MODE.photoButton(cur) : ''}</div>
   ${st.type === 'cluster' && list.length > 1 ? `<div class="cluster-note">אשכול של ${st.members.length} גנים · ${esc(st.address)}</div>` : ''}${tabs}
   <div class="card-body">${MODE.renderMember(cur, st)}</div>`;
  d.querySelector('.close').onclick = closeDrawer;
  d.querySelectorAll('.tab').forEach(b => b.onclick = () => openSite(st, b.dataset.id));
  d.scrollTop = 0; MODE.afterRender?.(cur, st);
}
function closeDrawer() { $('#drawer').hidden = true; document.body.classList.remove('drawer-open'); H.selected = null; for (const s of H.sites) s._el?.classList.remove('sel'); }
function flyToSite(st, memberId) {
  H.map.flyTo({ center: [st.lon, st.lat], zoom: 18, pitch: 62, bearing: H.map.getBearing(), speed: 1.1, essential: true });
  openSite(st, memberId);
}

/* ---------- search ---------- */
function searchIndex() {
  const rows = [];
  for (const st of H.sites) for (const m of st.members) {
    const names = m.kind === 'garden' ? [m.display_name, m.host, m.guest, m.guest_17] : [m.name];
    rows.push({ st, m, label: memberLabel(m), sub: `${m.kind === 'garden' ? 'גן' : 'בית ספר'} · ${m.address} · ${m.neighborhood || ''}`,
      key: normQ([...names, m.address, m.symbol || m.id].filter(Boolean).join(' ')) });
  }
  return rows;
}
function initSearch() {
  const rows = searchIndex(), inp = $('#q'), box = $('#sugg');
  const show = () => {
    const q = normQ(inp.value); if (!q) { box.hidden = true; return; }
    const parts = q.split(' ');
    const res = rows.filter(r => parts.every(p => r.key.includes(p)) && r.m._visible !== false).slice(0, 9);
    box.innerHTML = res.length ? res.map((r, i) => `<div class="sg" data-i="${i}"><b>${esc(r.label)}</b><span>${esc(r.sub)}</span></div>`).join('') : '<div class="sg none">לא נמצאו תוצאות</div>';
    box.hidden = false;
    box.querySelectorAll('.sg[data-i]').forEach(el => el.onclick = () => { const r = res[+el.dataset.i]; box.hidden = true; inp.value = r.label; flyToSite(r.st, r.m.id); });
  };
  inp.oninput = show; inp.onfocus = show;
  inp.onkeydown = e => { if (e.key === 'Enter') box.querySelector('.sg[data-i]')?.click(); };
  document.addEventListener('click', e => { if (!e.target.closest('.search')) box.hidden = true; });
}

/* ---------- filters ---------- */
function memberPasses(m) {
  const f = H.filters;
  if (f.type === 'gardens' && m.kind !== 'garden') return false;
  if (f.type === 'schools' && m.kind !== 'school') return false;
  if (f.type === 'active' && m.camp_only) return false;
  if (f.hood && m.neighborhood !== f.hood) return false;
  if (f.flow) { const t = FLOWS.find(x => x[0] === f.flow)[1]; if (!t([m.characteristic, m.ages, m.name, m.display_name, m.host].join(' '))) return false; }
  if (f.allergy && !(m.allergy && m.allergy.alert)) return false;
  return MODE.extraPass ? MODE.extraPass(m, f) : true;
}
function applyFilters() {
  let n = 0, g = 0, s = 0, sites = 0;
  for (const st of H.sites) {
    let any = false;
    for (const m of st.members) { m._visible = memberPasses(m); if (m._visible) { any = true; n++; m.kind === 'garden' ? g++ : s++; } }
    st._vis = any; sites += any ? 1 : 0;
    if (st._el) { st._el.style.display = any ? '' : 'none'; refreshPin(st); }
  }
  $('#count').innerHTML = `<b>${n}</b> מוסדות <span>(${g} גנים · ${s} בתי ספר) · ${sites} סיכות</span>`;
  if (H.selected && !H.selected._vis) closeDrawer();
}
function chip(label, active, on) { const b = document.createElement('button'); b.className = 'chip' + (active ? ' on' : ''); b.textContent = label; b.onclick = on; return b; }
function renderFilterBar() {
  const bar = $('#filters'); bar.innerHTML = '';
  const row = (title, cls) => { const r = document.createElement('div'); r.className = 'frow ' + (cls || ''); r.innerHTML = `<span class="ft">${title}</span>`; bar.appendChild(r); return r; };
  const f = H.filters;
  const r1 = row('סוג');
  [['all', 'הכל'], ['gardens', 'גנים'], ['schools', 'בתי ספר'], ['active', 'צהרונים פעילים']].forEach(([k, l]) => r1.appendChild(chip(l, f.type === k, () => { f.type = k; renderFilterBar(); applyFilters(); })));
  const r2 = row('שכונה');
  Object.keys(HOODS).forEach(h => { const c = chip(h, f.hood === h, () => { f.hood = f.hood === h ? null : h; renderFilterBar(); applyFilters(); }); c.style.setProperty('--c', HOODS[h]); r2.appendChild(c); });
  const r3 = row('זרם');
  FLOWS.forEach(([l]) => r3.appendChild(chip(l, f.flow === l, () => { f.flow = f.flow === l ? null : l; renderFilterBar(); applyFilters(); })));
  const r4 = row('עוד');
  r4.appendChild(chip('⚠ אלרגיה', f.allergy, () => { f.allergy = !f.allergy; renderFilterBar(); applyFilters(); }));
  MODE.extraFilters?.(r4, renderFilterBar, applyFilters);
}

/* ---------- map controls ---------- */
function controls() {
  const m = H.map;
  $('#btnNorth').onclick = () => m.easeTo({ bearing: 0, duration: 600 });
  $('#btnL').onclick = () => m.easeTo({ bearing: m.getBearing() - 30, duration: 500 });
  $('#btnR').onclick = () => m.easeTo({ bearing: m.getBearing() + 30, duration: 500 });
  $('#btn3d').onclick = () => { H.is3d = !H.is3d; m.easeTo({ pitch: H.is3d ? 58 : 0, duration: 700 }); $('#btn3d').textContent = H.is3d ? '2D' : '3D'; };
  $('#btnSat').onclick = () => setSatellite(!H.sat);
  $('#btnHome').onclick = () => m.flyTo({ center: H.home, zoom: 14.7, pitch: 58, bearing: -12 });
  m.on('pitchend', () => { H.is3d = m.getPitch() > 5; $('#btn3d').textContent = H.is3d ? '2D' : '3D'; });
}

/* ---------- boot ---------- */
async function boot() {
  maplibregl.setRTLTextPlugin('vendor/rtl-text.js', true);
  try { const r = await fetch('/api/ping'); H.local = r.ok; if (H.local) { H.photoMap = await (await fetch('/api/photos')).json(); } } catch (e) { H.local = false; }
  const data = await askPassword();
  prepare(data);
  const pts = H.sites.filter(s => s.lat != null);
  H.home = [pts.reduce((a, s) => a + s.lon, 0) / pts.length, pts.reduce((a, s) => a + s.lat, 0) / pts.length];
  const style = await buildStyle();
  H.map = new maplibregl.Map({ container: 'map', style, center: H.home, zoom: 14.7, pitch: 58, bearing: -12, maxPitch: 75, attributionControl: { compact: true },
    maxBounds: [[35.0, 32.42], [35.12, 32.52]] });
  H.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');
  H.map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'bottom-left');
  H.map.on('load', () => {
    const hoods = {}; for (const s of pts) { (hoods[s.neighborhood] = hoods[s.neighborhood] || []).push(s); }
    H.map.addSource('hoods', { type: 'geojson', data: { type: 'FeatureCollection', features: Object.entries(hoods).map(([n, a]) => ({ type: 'Feature', properties: { n, c: HOODS[n] || '#666' },
      geometry: { type: 'Point', coordinates: [a.reduce((x, s) => x + s.lon, 0) / a.length, a.reduce((x, s) => x + s.lat, 0) / a.length] } })) } });
    H.map.addLayer({ id: 'hood-label', type: 'symbol', source: 'hoods', minzoom: 12.5, maxzoom: 16.3,
      layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 28, 'text-letter-spacing': 0.1 },
      paint: { 'text-color': ['get', 'c'], 'text-halo-color': 'rgba(255,255,255,.9)', 'text-halo-width': 2.4, 'text-opacity': 0.62 } });
    atmosphere(); buildMarkers(); controls(); renderFilterBar(); if (innerWidth < 700) $('#filters').classList.add('collapsed'); initSearch(); applyFilters(); MODE.onReady?.();
    $('#loading').hidden = true;
  });
  H.map.on('click', () => { if (!H.tune) closeDrawer(); });
  H.map.on('zoom', () => document.body.classList.toggle('lbl-on', H.map.getZoom() >= 15.2));
  H.map.on('error', e => console.warn('map', e && e.error && e.error.message));
}
window.addEventListener('DOMContentLoaded', boot);

/* Manager / coordinator interface (full data, local tuning tools). */
'use strict';
const MAR_COL = { yes: '#10B981', no: '#EF4444', nodata: '#94A3B8', partial: '#F97316', camp: '#8B5CF6' };
const MAR_TXT = { yes: 'לכל המסגרות מע"ר בתוקף', no: 'יש מסגרת ללא מע"ר בתוקף', nodata: 'אין נתוני צוות', partial: 'חלק מהמסגרות ללא נתוני צוות', camp: 'קייטנות בלבד' };
function marState(st) {
  const ms = st.members.filter(m => !m.camp_only); if (!ms.length) return 'camp';
  const s = ms.map(m => m.mar.status);
  if (s.includes('no')) return 'no'; if (s.every(x => x === 'no_staff_data')) return 'nodata'; if (s.includes('no_staff_data')) return 'partial'; return 'yes';
}
const wa = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('0') ? '972' + d.slice(1) : d; };
const fdate = iso => iso ? iso.split('-').reverse().join('/') : '';
function marBadge(m) {
  const x = m.status;
  if (x === 'valid') return `<span class="badge ok" title="${esc(m.source || '')}">מע"ר בתוקף עד ${fdate(m.expiry)}</span>`;
  if (x === 'expired') return `<span class="badge bad">מע"ר פג ${fdate(m.expiry)}</span>`;
  if (x === 'unknown') return '<span class="badge warn">מע"ר לא ברור</span>';
  return '<span class="badge bad">ללא מע"ר</span>';
}

const MODE = {
  name: 'manager',
  pin(st) {
    const mar = marState(st), n = st.members.length, first = st.members[0];
    return pinHTML({ kind: st.type === 'school' ? 'school' : 'cluster', icon: st.type === 'school' ? 'school' : 'garden', color: MAR_COL[mar],
      count: st.type === 'school' ? 0 : n, alert: mar === 'no', allergy: st.members.some(x => x.allergy && x.allergy.alert),
      tag: st.type === 'school' && first.camp_only ? 'קייטנות' : '', camp: st.type === 'school' && first.camp_only, unv: H.tune && st.precision !== 'verified',
      label: st.type === 'school' ? first.name : st.address });
  },
  photoButton(it) {
    return H.local ? `<label class="upl">📷 העלה/החלף תמונת מבנה<input type="file" accept="image/*" hidden onchange="uploadPhoto('${it.id}',this)"></label>` : '';
  },
  renderMember(m, st) {
    const isG = m.kind === 'garden';
    const navs = `<div class="navs"><a class="btn waze" target="_blank" href="${nav.waze(m)}">🚗 Waze</a><a class="btn gm" target="_blank" href="${nav.gmaps(m)}">🗺 Google Maps</a></div>`;
    const marS = m.mar.status;
    const marBox = m.camp_only ? '' : `<div class="marbox ${marS}">${marS === 'yes' ? `✔ יש מגישת עזרה ראשונה בתוקף (${m.mar.valid_count} מתוך ${m.mar.staff_count} בצוות)` :
      marS === 'no' ? `✖ אין מגישת עזרה ראשונה בתוקף (${m.mar.staff_count} בצוות)` : '◌ אין נתוני צוות במערכת – לא ניתן לקבוע מע"ר'}</div>`;
    let h = `<h2>${esc(memberLabel(m))}</h2><div class="sub">${esc(m.neighborhood || '')} · ${esc(m.address)}, חריש</div>${navs}`;
    if (m.camp_only) h += `<div class="camp-tag">${esc(m.operational_tag)}</div>`;
    h += marBox;
    if (isG && m.allergy.alert) h += `<div class="allergy">⚠ התראת אלרגיה בגן: <b>${esc(m.allergy.items)}</b></div>`;
    h += `<div class="kv"><div><span>סמל מוסד</span><b>${esc(m.symbol)}</b></div><div><span>רכז/ת</span><b>${esc(m.coordinator || '—')}</b></div>
      <div><span>אפיון / זרם</span><b>${esc(m.characteristic || '—')}</b></div>${isG ? `<div><span>גילאים</span><b>${esc(m.ages || '—')}</b></div>` : ''}</div>`;
    if (isG) {
      h += m.gate_code ? `<button class="gate" onclick="copyText('${esc(m.gate_code)}',this.querySelector('b'))"><span>🔑 קוד שער (לחיצה להעתקה)</span><b dir="ltr">${esc(m.gate_code)}</b></button>` : '<div class="muted">אין קוד שער רשום</div>';
      const c = m.children, u = c.until_16, v = c.until_17;
      h += `<h3>ילדים רשומים</h3><table class="tbl"><tr><th></th><th>${esc(c.host_name)} (מארח)</th><th>${esc(c.guest_name_16 || c.guest_name_17 || 'מתארח')} (מתארח)</th><th>סה"כ</th></tr>
        <tr><td>עד 16:00</td><td>${u.host ?? '—'}</td><td>${u.guest ?? '—'}</td><td><b>${u.total ?? '—'}</b></td></tr>
        <tr><td>עד 17:00</td><td>${v.host ?? '—'}</td><td>${v.guest ?? '—'}${c.guest_name_17 && c.guest_name_17 !== c.guest_name_16 ? ` <small>(${esc(c.guest_name_17)})</small>` : ''}</td><td><b>${v.total ?? '—'}</b></td></tr></table>`;
    } else {
      const c = m.children;
      h += `<h3>ילדים רשומים</h3><table class="tbl"><tr><th></th><th>עד 16:00</th><th>עד 17:00</th></tr>
        <tr><td>כיתות א–ב</td><td>${c.ab_16 ?? '—'}</td><td>${c.ab_17 ?? '—'}</td></tr><tr><td>כיתה ג</td><td>${c.c_16 ?? '—'}</td><td>${c.c_17 ?? '—'}</td></tr>
        <tr><td><b>סה"כ</b></td><td><b>${c.total_16 ?? '—'}</b></td><td><b>${c.total_17 ?? '—'}</b></td></tr></table>
        <div class="muted">קבוצות/כיתות: ${c.classes_16 ?? '—'} עד 16:00 · ${c.classes_17 ?? '—'} עד 17:00 · קייטנת גשר: ${c.bridge_camp ?? '—'}</div>${m.notes ? `<div class="note">${esc(m.notes)}</div>` : ''}`;
    }
    h += `<h3>חוגים</h3>${activitiesHTML(m, s => s.instructor ? ` <span class="muted">· ${esc(s.instructor)}</span>` : '')}`;
    h += `<h3>צוות קבוע (${m.staff.length})</h3>` + (m.staff.length ? `<div class="staff">${m.staff.map(s => `
      <div class="st"><div class="who"><b>${esc(s.name)}</b><span class="muted">${esc(s.role || s.employer || '')}${s.unit && isG && s.unit !== m.host ? ' · ' + esc(s.unit) : ''}</span>
        <span class="muted" dir="ltr">ת"ז ${esc(s.id || '—')}</span></div>${marBadge(s.mar)}
        <div class="acts2">${s.phone ? `<a class="mini" href="tel:${esc(s.phone)}">📞 ${esc(s.phone)}</a><a class="mini wa" target="_blank" href="https://wa.me/${wa(s.phone)}">WhatsApp</a>` : '<span class="muted">אין טלפון</span>'}</div></div>`).join('')}</div>`
      : '<div class="muted">אין רשימת צוות במערכת עבור מסגרת זו</div>');
    if (m.address_conflicts && m.address_conflicts.length) h += `<div class="note">שימו לב: כתובת שונה בקובץ אחר – ${esc(m.address_conflicts.join('; '))}</div>`;
    h += `<div class="muted foot">דיוק מיקום: ${esc(st.precision || '—')}</div>`;
    return h;
  },
  extraFilters(row, rerender, apply) {
    const f = H.filters;
    row.appendChild(chip('🚫 ללא מע"ר בתוקף', f.nomar, () => { f.nomar = !f.nomar; rerender(); apply(); }));
    const r = document.createElement('div'); r.className = 'frow'; r.innerHTML = '<span class="ft">רכז/ת</span>';
    const sel = document.createElement('select'); sel.innerHTML = '<option value="">כל הרכזים/ות</option>';
    const names = new Set();
    H.items.forEach(m => String(m.coordinator || '').split(' / ').forEach(n => { if (n && !n.startsWith('ללא')) names.add(n); }));
    [...names].sort((a, b) => a.localeCompare(b, 'he')).forEach(n => sel.insertAdjacentHTML('beforeend', `<option${f.coord === n ? ' selected' : ''}>${esc(n)}</option>`));
    sel.onchange = () => { f.coord = sel.value; apply(); }; r.appendChild(sel); row.parentNode.appendChild(r);
  },
  extraPass(m, f) {
    if (f.coord && !String(m.coordinator || '').includes(f.coord)) return false;
    if (f.nomar && (m.camp_only || m.mar.status === 'yes')) return false;
    if (f.unverified && m._site.precision === 'verified') return false;
    return true;
  },
  onReady() { initTune(); },
};

/* ---------- photo upload (local only) ---------- */
async function uploadPhoto(id, input) {
  const file = input.files[0]; if (!file) return;
  const img = await createImageBitmap(file), sc = Math.min(1, 1600 / Math.max(img.width, img.height));
  const cv = document.createElement('canvas'); cv.width = img.width * sc; cv.height = img.height * sc; cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  const r = await fetch('/api/upload-photo', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harish-Manager': '1' },
    body: JSON.stringify({ name: id, dataUrl: cv.toDataURL('image/jpeg', 0.85) }) });
  if (!r.ok) { alert('שמירת התמונה נכשלה'); return; }
  const j = await r.json(); H.photoMap = H.photoMap || {}; H.photoMap[id] = j.file; H.photoBust = Date.now();
  openSite(H.selected, id);
}
window.uploadPhoto = uploadPhoto;

/* ---------- pin tuning tool (local only): checklist + click-to-place ---------- */
function tuneItems() {
  const by = new Map();
  for (const st of H.sites) {
    const it = by.get(st.address) || { address: st.address, hood: st.neighborhood, sites: [], names: [] };
    it.sites.push(st); it.names.push(...st.members.map(memberLabel)); by.set(st.address, it);
  }
  return [...by.values()].sort((a, b) => (a.hood || '').localeCompare(b.hood || '', 'he') || a.address.localeCompare(b.address, 'he'));
}
const isVer = it => it.sites.every(s => s.precision === 'verified');
function renderTuneList() {
  const items = H.tuneItems, done = items.filter(isVer).length;
  $('#tuneProg').innerHTML = `<b>${done}</b> / ${items.length} אומתו<div class="bar"><i style="width:${Math.round(100 * done / items.length)}%"></i></div>`;
  $('#tuneItems').innerHTML = items.map((it, i) => `<div class="ti${isVer(it) ? ' ok' : ''}${H.cur === it ? ' cur' : ''}" data-i="${i}">
    <span class="dot"></span><div><b>${esc(it.address)}</b><small>${esc(it.hood || '')} · ${esc([...new Set(it.names)].slice(0, 2).join(', '))}${it.names.length > 2 ? '…' : ''}</small>
    <small class="pr">${isVer(it) ? 'מאומת' : esc(it.sites[0].precision || '')}</small></div></div>`).join('');
  $('#tuneItems').querySelectorAll('.ti').forEach(el => el.onclick = () => gotoTune(H.tuneItems[+el.dataset.i]));
}
function gotoTune(it) {
  H.cur = it; const s = it.sites[0];
  for (const st of H.sites) st._el?.classList.toggle('cur', it.sites.includes(st));
  H.map.flyTo({ center: [s.lon, s.lat], zoom: 19, pitch: 0, bearing: 0, speed: 1.4, essential: true });
  $('#tuneMsg').innerHTML = `📍 <b>${esc(it.address)}</b> (${esc(it.hood || '')}) – לחצו על גג המבנה כדי למקם. ✔ אם המיקום נכון כבר – לחצו "המיקום נכון".`;
  $('#tuneAct').hidden = false; $('#tuneSave').hidden = true; $('#tuneOk').hidden = false; $('#tuneCancel').textContent = 'דלג ›';
  renderTuneList(); $('#tuneItems .cur')?.scrollIntoView({ block: 'nearest' });
}
function nextTune() {
  const items = H.tuneItems, i = items.indexOf(H.cur);
  const nxt = [...items.slice(i + 1), ...items.slice(0, i + 1)].find(x => !isVer(x));
  if (nxt) gotoTune(nxt); else { H.cur = null; $('#tuneMsg').textContent = '🎉 כל הכתובות אומתו!'; $('#tuneAct').hidden = true; renderTuneList(); }
}
async function saveTune(it, lat, lon) {
  const r = await fetch('/api/save-coords', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harish-Manager': '1' }, body: JSON.stringify({ address: it.address, lat, lon }) });
  if (!r.ok) { $('#tuneMsg').textContent = 'שמירה נכשלה: ' + (await r.text()); return false; }
  for (const s of it.sites) { s.lat = lat; s.lon = lon; s.precision = 'verified'; H.markers.get(s.id)?.setLngLat([lon, lat]); refreshPin(s); s._el?.classList.toggle('cur', H.cur === it); }
  return true;
}
function initTune() {
  if (!H.local) { $('#tuneBtn').hidden = true; return; }
  $('#tuneBtn').hidden = false; $('#tuneBtn').onclick = () => setTune(!H.tune);
  H.onPlace = async ll => {                 // click-to-place: one click saves and moves to the next address
    if (!H.tune || !H.cur) return;
    const it = H.cur; if (await saveTune(it, ll.lat, ll.lng)) { $('#tuneMsg').textContent = `✔ ${it.address} נשמר`; nextTune(); }
  };
  H.map.on('click', e => H.onPlace(e.lngLat));
  for (const st of H.sites) {
    const mk = H.markers.get(st.id); if (!mk) continue;
    mk.on('dragend', () => { const p = mk.getLngLat(), it = H.tuneItems.find(x => x.sites.includes(st)); H.cur = it; st._pending = { lat: p.lat, lon: p.lng };
      $('#tuneMsg').innerHTML = `הוזזה הסיכה: <b>${esc(st.address)}</b>`; $('#tuneAct').hidden = false; $('#tuneSave').hidden = false; $('#tuneOk').hidden = true; $('#tuneCancel').textContent = 'ביטול'; });
  }
  $('#tuneSave').onclick = async () => { const it = H.cur, p = it.sites.find(s => s._pending)._pending; if (await saveTune(it, p.lat, p.lon)) { it.sites.forEach(s => s._pending = null); nextTune(); } };
  $('#tuneOk').onclick = async () => { const it = H.cur, s = it.sites[0]; if (await saveTune(it, s.lat, s.lon)) nextTune(); };
  $('#tuneCancel').onclick = () => { const it = H.cur; if (!it) return; if ($('#tuneSave').hidden) { nextTune(); return; }
    for (const s of it.sites) { H.markers.get(s.id).setLngLat([s.lon, s.lat]); s._pending = null; } gotoTune(it); };
}
function setTune(on) {
  H.tune = on; document.body.classList.toggle('tune', on); $('#tuneBtn').classList.toggle('on', on);
  $('#tunebar').hidden = !on; $('#tunelist').hidden = !on; closeDrawer();
  if (on) { H.tuneItems = tuneItems(); renderTuneList(); }
  for (const st of H.sites) { const mk = H.markers.get(st.id); mk?.setDraggable(on); refreshPin(st); st._el?.classList.remove('cur'); }
  H.map.getCanvas().style.cursor = on ? 'crosshair' : '';
  setSatellite(on ? true : H.sat);                       // high-res satellite while tuning
  if (on) { H.map.easeTo({ pitch: 0, duration: 500 }); $('#tuneMsg').textContent = 'בחרו כתובת מהרשימה (או הדגשה כתומה) – ואז לחיצה אחת על גג הגן/בית הספר'; $('#tuneAct').hidden = true;
    const f = H.tuneItems.find(x => !isVer(x)); if (f) gotoTune(f); }
  else { H.cur = null; H.filters.unverified = false; applyFilters(); $('#tuneAct').hidden = true; }
}
window.addEventListener('DOMContentLoaded', () => { document.addEventListener('change', e => { if (e.target.id === 'onlyUnv') { H.filters.unverified = e.target.checked; applyFilters(); } }); });
