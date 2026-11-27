const DEFAULT_START = '18:00';
const DEFAULT_MINUTES = 60;
const MIN_MINUTES = 15;
const MAX_MINUTES = 180;

function clampMinutes(minutes) {
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(minutes)));
}

export function parseDurationMinutes(value) {
  const text = String(value || '').trim();
  if (!text) return DEFAULT_MINUTES;
  const minutes = text.match(/(\d{1,3})\s*(分钟|分|min\b)/i);
  if (minutes) return clampMinutes(Number(minutes[1]));
  const hours = text.match(/(\d{1,2}(?:\.\d+)?)\s*(小时|h\b)/i);
  if (hours) return clampMinutes(Number(hours[1]) * 60);
  const plain = Number(text);
  return Number.isFinite(plain) ? clampMinutes(plain) : DEFAULT_MINUTES;
}

function addMinutes(time, minutes) {
  const [hour, minute] = String(time).split(':').map(Number);
  const total = Math.min(23 * 60 + 59, hour * 60 + minute + minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function buildCourseFromSession(session, weekNumber) {
  const duration = parseDurationMinutes(session?.duration);
  const week = Math.min(30, Math.max(1, Math.round(Number(weekNumber) || 1)));
  const content = String(session?.content || '').trim() || '训练';
  const day = String(session?.day || '').trim() || '周一';
  return {
    name: content.slice(0, 40),
    day_of_week: day,
    start_time: DEFAULT_START,
    end_time: addMinutes(DEFAULT_START, duration),
    week_start: week,
    week_end: week,
    week_type: 'all',
    location: '训练',
    note: session?.duration ? `AI 训练建议（${String(session.duration).trim()}）` : 'AI 训练建议'
  };
}