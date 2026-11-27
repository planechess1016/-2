import { escapeHtml } from './ui.js';

const GRADE_COLORS = {
  excellent: '#16a34a',
  good: '#2563eb',
  pass: '#d97706',
  fail: '#dc2626',
  na: '#94a3b8'
};

export function ringChart(total, gradeKey = 'na') {
  const value = total === null || total === undefined ? 0 : Math.max(0, Math.min(100, Number(total)));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const dash = (circumference * value) / 100;
  const color = GRADE_COLORS[gradeKey] || GRADE_COLORS.na;
  return `<svg viewBox="0 0 132 132" role="img" aria-label="总分">
    <circle cx="66" cy="66" r="${radius}" fill="none" stroke="#eef3fa" stroke-width="10"/>
    <circle cx="66" cy="66" r="${radius}" fill="none" stroke="${color}" stroke-width="10"
      stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${circumference.toFixed(1)}"/>
  </svg>`;
}

export function radarChart(items, size = 340) {
  const count = items.length;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const radius = size * 0.31;
  const angleOf = (index) => -Math.PI / 2 + (2 * Math.PI * index) / count;
  const pointAt = (index, r) => [cx + Math.cos(angleOf(index)) * r, cy + Math.sin(angleOf(index)) * r];
  const round = (value) => value.toFixed(1);

  const grid = [];
  for (const ratio of [0.25, 0.5, 0.75, 1]) {
    const points = items.map((_, index) => pointAt(index, radius * ratio).map(round).join(',')).join(' ');
    grid.push(`<polygon points="${points}" fill="${ratio === 1 ? 'rgba(37,99,235,0.03)' : 'none'}" stroke="#e3eaf4" stroke-width="1"/>`);
  }
  for (let index = 0; index < count; index += 1) {
    const [x, y] = pointAt(index, radius);
    grid.push(`<line x1="${round(cx)}" y1="${round(cy)}" x2="${round(x)}" y2="${round(y)}" stroke="#e9f0fa" stroke-width="1"/>`);
  }

  const dataPoints = items.map((item, index) => {
    const score = item.score === null || item.score === undefined ? 0 : Math.max(0, Math.min(100, item.score));
    const [x, y] = pointAt(index, (radius * score) / 100);
    return `${round(x)},${round(y)}`;
  }).join(' ');

  const dots = items.map((item, index) => {
    if (item.score === null || item.score === undefined) return '';
    const score = Math.max(0, Math.min(100, item.score));
    const [x, y] = pointAt(index, (radius * score) / 100);
    return `<circle cx="${round(x)}" cy="${round(y)}" r="3.5" fill="#fff" stroke="#2563eb" stroke-width="2"/>`;
  }).join('');

  const labels = items.map((item, index) => {
    const [x, y] = pointAt(index, radius + 30);
    const cos = Math.cos(angleOf(index));
    const anchor = cos > 0.35 ? 'start' : cos < -0.35 ? 'end' : 'middle';
    const score = item.score === null || item.score === undefined ? '—' : item.score;
    return `<text x="${round(x)}" y="${round(y)}" text-anchor="${anchor}" font-size="11" fill="#5a6b87">
      <tspan x="${round(x)}" dy="0">${escapeHtml(item.name)}</tspan>
      <tspan x="${round(x)}" dy="13" font-weight="700" fill="#1e3f76">${score} 分</tspan>
    </text>`;
  }).join('');

  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="体测项目雷达图">
    <defs>
      <linearGradient id="radarFill" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#2563eb" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#06b6d4" stop-opacity="0.18"/>
      </linearGradient>
    </defs>
    ${grid.join('')}
    <polygon points="${dataPoints}" fill="url(#radarFill)" stroke="#2563eb" stroke-width="2" stroke-linejoin="round"/>
    ${dots}
    ${labels}
  </svg>`;
}