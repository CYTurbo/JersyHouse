/* ==========================================================================
   Procedural kit artwork. Renders a stylised shirt from a jersey's colours
   and pattern, so every listing has a consistent, premium-looking visual
   without relying on third-party product photography.
   ========================================================================== */

let uid = 0;

const BODY = 'M112 24 C124 40 176 40 188 24 L238 40 L292 98 L258 134 L232 112 L232 284 Q150 298 68 284 L68 112 L42 134 L8 98 L62 40 Z';
const SLEEVE_L = 'M62 40 L8 98 L42 134 L68 112 L68 60 Z';
const SLEEVE_R = 'M238 40 L292 98 L258 134 L232 112 L232 60 Z';

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
    v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function patternLayer(pattern, { p, s, t }, id) {
  switch (pattern) {
    case 'stripes': {
      let out = '';
      for (let x = 84; x < 232; x += 36) out += `<rect x="${x}" y="0" width="18" height="300" fill="${s}"/>`;
      return out;
    }
    case 'hoops': {
      let out = '';
      for (let y = 52; y < 300; y += 40) out += `<rect x="0" y="${y}" width="300" height="20" fill="${s}"/>`;
      return out;
    }
    case 'pinstripe': {
      let out = '';
      for (let x = 74; x < 232; x += 12) out += `<rect x="${x}" y="0" width="1.6" height="300" fill="${s}" opacity=".55"/>`;
      return out;
    }
    case 'sash':
      return `<polygon points="70,40 116,40 236,250 236,300 196,300 70,86" fill="${s}"/><polygon points="108,40 116,40 236,250 236,262" fill="${t}" opacity=".9"/>`;
    case 'halves':
      return `<rect x="150" y="0" width="150" height="300" fill="${s}"/>`;
    case 'band':
      return `<rect x="122" y="0" width="56" height="300" fill="${s}"/><rect x="118" y="0" width="4" height="300" fill="${t}"/><rect x="178" y="0" width="4" height="300" fill="${t}"/>`;
    case 'gradient':
      return `<defs><linearGradient id="g${id}" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${p}"/><stop offset="1" stop-color="${s}"/></linearGradient></defs><rect width="300" height="300" fill="url(#g${id})"/>`;
    case 'chevron': {
      let out = '';
      for (let y = 70; y < 300; y += 34) out += `<path d="M60 ${y} L150 ${y + 30} L240 ${y}" stroke="${s}" stroke-width="9" fill="none" opacity=".85"/>`;
      return out;
    }
    case 'sleeves':
      return `<path d="${SLEEVE_L}" fill="${s}"/><path d="${SLEEVE_R}" fill="${s}"/>`;
    default:
      return '';
  }
}

/**
 * @param {object} jersey
 * @param {object} [opts]
 * @param {boolean} [opts.detail] larger render with fabric texture
 */
export function jerseySVG(jersey, opts = {}) {
  const id = `j${++uid}`;
  const c = jersey.colors;
  const trim = c.pattern === 'sleeves' ? c.p : c.t;
  const cuff = c.pattern === 'sleeves' ? c.p : c.s;
  const crestFill = luminance(c.p) > 0.5 ? '#111' : '#fff';
  const isRetro = jersey.retro;
  const collar = isRetro
    ? `<path d="M112 24 L150 62 L188 24" stroke="${trim}" stroke-width="7" fill="${c.p}" stroke-linejoin="round"/><path d="M118 26 L150 56 L182 26" fill="${c.s}" opacity=".9"/>`
    : `<path d="M112 24 C124 40 176 40 188 24" stroke="${trim}" stroke-width="7" fill="none" stroke-linecap="round"/>`;

  return `<svg class="jersey-svg" viewBox="0 0 300 300" role="img" aria-label="${jersey.title} kit illustration" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <clipPath id="c${id}"><path d="${BODY}"/></clipPath>
    <linearGradient id="sh${id}" x1="0" x2="1">
      <stop offset="0" stop-color="#000" stop-opacity=".38"/>
      <stop offset=".22" stop-color="#000" stop-opacity=".06"/>
      <stop offset=".5" stop-color="#fff" stop-opacity=".10"/>
      <stop offset=".78" stop-color="#000" stop-opacity=".06"/>
      <stop offset="1" stop-color="#000" stop-opacity=".38"/>
    </linearGradient>
    <linearGradient id="vs${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".10"/>
      <stop offset=".6" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".22"/>
    </linearGradient>
    ${opts.detail ? `<pattern id="tx${id}" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="#000" opacity=".12"/><circle cx="3" cy="3" r=".6" fill="#fff" opacity=".06"/></pattern>` : ''}
    <filter id="ds${id}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#000" flood-opacity=".45"/></filter>
  </defs>
  <g filter="url(#ds${id})">
    <path d="${BODY}" fill="${c.p}"/>
    <g clip-path="url(#c${id})">
      ${patternLayer(c.pattern, c, id)}
      <polygon points="8,98 42,134 50,126 16,90" fill="${cuff}"/>
      <polygon points="292,98 258,134 250,126 284,90" fill="${cuff}"/>
      <path d="M68 112 L68 284 M232 112 L232 284" stroke="#000" stroke-opacity=".18" stroke-width="2"/>
      <path d="M62 40 Q70 80 68 112 M238 40 Q230 80 232 112" stroke="#000" stroke-opacity=".16" stroke-width="2" fill="none"/>
      <rect width="300" height="300" fill="url(#sh${id})"/>
      <rect width="300" height="300" fill="url(#vs${id})"/>
      ${opts.detail ? `<rect width="300" height="300" fill="url(#tx${id})"/>` : ''}
    </g>
    ${collar}
    <g transform="translate(178 78)">
      <path d="M0 0 H24 V14 C24 24 12 30 12 30 C12 30 0 24 0 14 Z" fill="${c.t}" stroke="${crestFill}" stroke-opacity=".5" stroke-width="1"/>
      <text x="12" y="16" text-anchor="middle" font-family="Inter Tight, system-ui, sans-serif" font-size="${jersey.crest.length > 3 ? 5.2 : 6.6}" font-weight="800" fill="${luminance(c.t) > 0.5 ? '#111' : '#fff'}" letter-spacing=".2">${jersey.crest}</text>
    </g>
    <g transform="translate(104 84)" opacity=".9">
      <rect width="16" height="10" rx="2" fill="${crestFill}" opacity=".85"/>
    </g>
  </g>
</svg>`;
}

/** Small sparkline for price history. */
export function sparklineSVG(points, { w = 220, h = 56 } = {}) {
  const min = Math.min(...points), max = Math.max(...points);
  const span = max - min || 1;
  const step = w / (points.length - 1);
  const coords = points.map((v, i) => [i * step, h - 6 - ((v - min) / span) * (h - 12)]);
  const d = coords.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="spk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <path d="${d} L${w} ${h} L0 ${h} Z" fill="url(#spk)"/>
    <path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="3.4" fill="currentColor"/>
  </svg>`;
}
