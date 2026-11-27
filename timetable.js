import { api } from './api.js';
import { closeDialog, escapeHtml, openDialog, toast } from './ui.js';

const DAY_LABELS = { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 7: '周日' };
const HOUR_HEIGHT = 52;

const state = { week: null, keyword: '', data: null, periods: [] };
const els = {};

const $ = (id) => document.getElementById(id);
const toMinutes = (time) => {
  const [hour, minute] = String(time || '00:00').split(':').map((part) => Number(part) || 0);
  return hour * 60 + minute;
};

function weekRangeLabel(startDate, weekNumber) {
  const start = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return '';
  const monday = new Date(start);
  monday.setDate(start.getDate() + (weekNumber - 1) * 7);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return `${monday.getMonth() + 1}/${monday.getDate()} – ${sunday.getMonth() + 1}/${sunday.getDate()}`;
}

function renderToday() {
  const data = state.data;
  if (!data) return;
  const { week } = data;
  if (state.week !== week.today) {
    els.today.innerHTML = `
      <div class="today-card">
        <h3>当前查看</h3>
        <div class="big">第 ${state.week} 周</div>
        <p>${weekRangeLabel(week.start_date, state.week)} · 共 ${data.courses.length} 门课</p>
      </div>
      <div class="today-card next">
        <h3>本学期进度</h3>
        <div class="big">第 ${week.today} 周进行中</div>
        <p>点击「本周」回到当前周</p>
      </div>`;
    return;
  }
  const today = data.today;
  const list = today.courses.length
    ? `<ul class="today-list">${today.courses.map((course) => `<li><span>${escapeHtml(course.start_time)}–${escapeHtml(course.end_time)}</span> <strong>${escapeHtml(course.name)}</strong>${course.location ? ` · ${escapeHtml(course.location)}` : ''}</li>`).join('')}</ul>`
    : '<div class="big">今天没有课</div><p>适合安排一次跑步或力量训练。</p>';
  const next = today.next
    ? `<div class="big">${escapeHtml(today.next.name)}</div><p>${escapeHtml(today.next.start_time)}–${escapeHtml(today.next.end_time)}${today.next.location ? ` · ${escapeHtml(today.next.location)}` : ''}${today.next.teacher ? ` · ${escapeHtml(today.next.teacher)}` : ''}</p>`
    : '<div class="big">今天没有后续课程</div><p>注意补水与拉伸。</p>';
  els.today.innerHTML = `
    <div class="today-card">
      <h3>今天 · ${today.day_label}</h3>
      ${list}
    </div>
    <div class="today-card next">
      <h3>下一节课</h3>
      ${next}
    </div>`;
}

export function computeTimeAxis(periods, courses = []) {
  const sorted = [...(periods || [])].sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));
  const courseTimes = courses.flatMap((course) => [toMinutes(course.start_time), toMinutes(course.end_time)]);
  const firstStart = sorted.length ? toMinutes(sorted[0].start_time) : 8 * 60;
  const lastEnd = sorted.length ? toMinutes(sorted[sorted.length - 1].end_time) : 22 * 60;
  const startMin = Math.min(firstStart, ...courseTimes);
  const endMin = Math.max(lastEnd, ...courseTimes);
  return { periods: sorted, startMin, endMin, height: ((endMin - startMin) / 60) * HOUR_HEIGHT };
}

function renderGrid() {
  const data = state.data;
  if (!data) return;
  const axis = computeTimeAxis(state.periods, data.courses || []);
  const { startMin, endMin } = axis;
  const now = new Date();
  const todayNumber = now.getDay() === 0 ? 7 : now.getDay();
  const isCurrentWeek = state.week === data.week.today;
  const nowTop = ((now.getHours() * 60 + now.getMinutes() - startMin) / 60) * HOUR_HEIGHT;
  const gridHeight = Math.max(220, axis.height);

  let html = '<div class="tt-corner">节次</div>';
  for (let day = 1; day <= 7; day += 1) {
    html += `<div class="tt-day-head ${isCurrentWeek && day === todayNumber ? 'today' : ''}">${DAY_LABELS[day]}</div>`;
  }

  let cursor = startMin;
  let timeCol = '';
  for (const period of axis.periods) {
    const periodStart = toMinutes(period.start_time);
    const periodEnd = toMinutes(period.end_time);
    if (periodStart > cursor) {
      timeCol += `<div class="tt-gap" style="height:${((periodStart - cursor) / 60) * HOUR_HEIGHT}px"></div>`;
    }
    const height = ((periodEnd - periodStart) / 60) * HOUR_HEIGHT;
    timeCol += `<div class="tt-period" style="height:${height}px"><strong>${escapeHtml(period.label)}</strong><span>${period.start_time}–${period.end_time}</span></div>`;
    cursor = periodEnd;
  }
  if (cursor < endMin) {
    timeCol += `<div class="tt-gap" style="height:${((endMin - cursor) / 60) * HOUR_HEIGHT}px"></div>`;
  }
  html += `<div class="tt-time-col">${timeCol}</div>`;

  for (let day = 1; day <= 7; day += 1) {
    const courses = data.by_day?.[day] || [];
    html += `<div class="tt-day-col ${isCurrentWeek && day === todayNumber ? 'today' : ''}" data-day="${day}" style="min-height:${gridHeight}px">`;
    for (const course of courses) {
      const top = ((toMinutes(course.start_time) - startMin) / 60) * HOUR_HEIGHT;
      const height = Math.max(24, ((toMinutes(course.end_time) - toMinutes(course.start_time)) / 60) * HOUR_HEIGHT - 3);
      const title = `${course.name} ${course.start_time}-${course.end_time}${course.location ? ` @${course.location}` : ''}`;
      html += `<button class="course-block" style="top:${top}px;height:${height}px;background:${escapeHtml(course.color || '#4f7cff')}" data-id="${course.id}" title="${escapeHtml(title)}" type="button">
        <strong>${escapeHtml(course.name)}</strong>
        <span>${escapeHtml(course.start_time)}–${escapeHtml(course.end_time)}</span>
        ${course.location ? `<span>${escapeHtml(course.location)}</span>` : ''}
      </button>`;
    }
    if (isCurrentWeek && day === todayNumber && nowTop > 0 && nowTop < gridHeight) {
      html += `<div class="tt-nowline" style="top:${nowTop}px"></div>`;
    }
    html += '</div>';
  }
  els.grid.innerHTML = html;
}

function renderExtra(conflicts = []) {
  const data = state.data;
  const blocks = [];
  if (conflicts.length) {
    blocks.push(`<div class="conflict-bar">时间冲突：${conflicts.map((course) => `${escapeHtml(course.name)}（${escapeHtml(course.day_label || DAY_LABELS[course.day_of_week] || '')} ${escapeHtml(course.start_time)}–${escapeHtml(course.end_time)}）`).join('、')}</div>`);
  }
  if (data?.keyword) {
    blocks.push(`<div class="tt-hint">搜索「${escapeHtml(data.keyword)}」命中 ${data.courses.length} 门课程${data.courses.length ? '' : '，换个关键词试试'}</div>`);
  }
  if (!data?.courses?.length && !data?.keyword) {
    blocks.push('<div class="empty">这一周还没有课程。点右上角「添加课程」，或在对话里说「把周三上午的羽毛球课加到课表」。</div>');
  }
  els.extra.innerHTML = blocks.join('');
}

export async function reloadTimetable(week = state.week, keyword = state.keyword) {
  try {
    const [data, schedule] = await Promise.all([
      api.getTimetable({ week: week || undefined, keyword: keyword || undefined }),
      api.getSchedule().catch(() => ({ periods: [] }))
    ]);
    state.data = data;
    state.periods = schedule.periods || [];
    state.week = data.week.current;
    state.keyword = keyword || '';
    const range = weekRangeLabel(data.week.start_date, state.week);
    els.weekLabel.textContent = `第 ${state.week} 周 · 共 ${data.week.total} 周${range ? ` · ${range}` : ''}${data.keyword ? ` · 搜索中` : ''}`;
    renderToday();
    renderGrid();
    renderExtra();
    els.search.value = state.keyword;
  } catch (error) {
    toast(error.message, 'error');
  }
}

function buildCombos(periods) {
  const combos = [];
  for (let index = 0; index + 1 < periods.length; index += 2) {
    const first = periods[index];
    const second = periods[index + 1];
    combos.push({
      key: `${first.index}-${second.index}`,
      label: `${first.label}–${second.label}（${first.start_time}–${second.end_time}）`,
      start_time: first.start_time,
      end_time: second.end_time
    });
  }
  return combos;
}

function courseFormHtml(course, combos = []) {
  const value = course || {
    name: '', teacher: '', location: '', day_of_week: 1,
    start_time: '08:00', end_time: '09:40', week_start: 1, week_end: 18,
    week_type: 'all', color: '#4f7cff', note: ''
  };
  const dayOptions = [1, 2, 3, 4, 5, 6, 7].map((day) => `<option value="${day}" ${Number(value.day_of_week) === day ? 'selected' : ''}>${DAY_LABELS[day]}</option>`).join('');
  const weekOptions = ['all', 'odd', 'even'].map((type) => `<option value="${type}" ${value.week_type === type ? 'selected' : ''}>${{ all: '每周', odd: '单周', even: '双周' }[type]}</option>`).join('');
  return `
    <h2>${course ? '编辑课程' : '添加课程'}</h2>
    <form id="course-form" class="form-grid">
      <label class="span-2">课程名称<input name="name" required maxlength="40" value="${escapeHtml(value.name || '')}"></label>
      <label>星期<select name="day_of_week">${dayOptions}</select></label>
      <label>上课周<select name="week_type">${weekOptions}</select></label>
      <label class="span-2">按节次填充时间（可选）
        <select name="period_combo">
          <option value="">手动填写时间</option>
          ${combos.map((item) => `<option value="${item.key}">${item.label}</option>`).join('')}
        </select>
      </label>
      <label>开始时间<input name="start_time" type="time" value="${escapeHtml(value.start_time || '08:00')}"></label>
      <label>结束时间<input name="end_time" type="time" value="${escapeHtml(value.end_time || '09:40')}"></label>
      <label>起始周<input name="week_start" type="number" min="1" max="30" value="${Number(value.week_start) || 1}"></label>
      <label>结束周<input name="week_end" type="number" min="1" max="30" value="${Number(value.week_end) || 18}"></label>
      <label>地点<input name="location" maxlength="40" value="${escapeHtml(value.location || '')}"></label>
      <label>教师<input name="teacher" maxlength="20" value="${escapeHtml(value.teacher || '')}"></label>
      <label>颜色<input name="color" type="color" value="${escapeHtml(value.color || '#4f7cff')}"></label>
      <label>备注<input name="note" maxlength="60" value="${escapeHtml(value.note || '')}"></label>
      <div class="dialog-actions span-2">
        ${course ? '<button type="button" class="btn btn-danger" data-action="delete">删除课程</button>' : ''}
        <button type="button" class="btn btn-ghost" data-action="cancel">取消</button>
        <button type="submit" class="btn btn-primary">保存</button>
      </div>
    </form>`;
}

async function openCourseDialog(course = null) {
  let combos = [];
  try {
    const { periods } = await api.getSchedule();
    combos = buildCombos(periods);
  } catch {
    combos = [];
  }
  const dialog = openDialog(courseFormHtml(course, combos));
  const form = dialog.querySelector('#course-form');

  form.period_combo.addEventListener('change', () => {
    const selected = combos.find((item) => item.key === form.period_combo.value);
    if (selected) {
      form.start_time.value = selected.start_time;
      form.end_time.value = selected.end_time;
    }
  });

  dialog.querySelector('[data-action="cancel"]').addEventListener('click', closeDialog);
  const deleteButton = dialog.querySelector('[data-action="delete"]');
  if (deleteButton) {
    deleteButton.addEventListener('click', async () => {
      if (!window.confirm(`确定删除「${course.name}」吗？`)) return;
      try {
        await api.deleteCourse(course.id);
        closeDialog();
        toast('课程已删除', 'ok');
        await reloadTimetable();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = {
      name: form.name.value.trim(),
      day_of_week: Number(form.day_of_week.value),
      start_time: form.start_time.value,
      end_time: form.end_time.value,
      week_start: Number(form.week_start.value) || 1,
      week_end: Number(form.week_end.value) || 18,
      week_type: form.week_type.value,
      location: form.location.value.trim() || null,
      teacher: form.teacher.value.trim() || null,
      color: form.color.value,
      note: form.note.value.trim() || null
    };
    try {
      const response = course ? await api.updateCourse(course.id, payload) : await api.createCourse(payload);
      closeDialog();
      toast(course ? '课程已更新' : '课程已添加', 'ok');
      await reloadTimetable();
      renderExtra(response.conflicts || []);
      if (response.conflicts?.length) toast(`注意：与 ${response.conflicts.length} 门课时间冲突`, 'error');
    } catch (error) {
      const fields = error.fields?.map((field) => field.message).join('；');
      toast(fields || error.message, 'error');
    }
  });
}

export async function initTimetable() {
  els.weekLabel = $('tt-week-label');
  els.grid = $('tt-grid');
  els.today = $('tt-today');
  els.extra = $('tt-extra');
  els.search = $('tt-search');

  $('tt-prev').addEventListener('click', () => reloadTimetable(Math.max(1, (state.week || 1) - 1)));
  $('tt-next').addEventListener('click', () => reloadTimetable(Math.min(state.data?.week.total || 30, (state.week || 1) + 1)));
  $('tt-current').addEventListener('click', () => reloadTimetable(null, ''));
  $('tt-add').addEventListener('click', () => openCourseDialog());
  $('tt-import').addEventListener('click', async () => {
    const { openImportDialog } = await import('./importer.js');
    openImportDialog(() => reloadTimetable());
  });
  $('tt-clear').addEventListener('click', async () => {
    const total = Number(state.data?.all_count || 0);
    if (!total) {
      toast('课表已经是空的', 'ok');
      return;
    }
    if (!window.confirm(`确定清空全部 ${total} 门课程吗？清空后无法恢复。`)) return;
    try {
      const result = await api.clearCourses();
      toast(`已清空 ${result.removed ?? total} 门课程`, 'ok');
      els.search.value = '';
      await reloadTimetable(null, '');
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  $('tt-search-btn').addEventListener('click', () => reloadTimetable(state.week, els.search.value.trim()));
  $('tt-search-clear').addEventListener('click', () => {
    els.search.value = '';
    reloadTimetable(state.week, '');
  });
  els.search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      reloadTimetable(state.week, els.search.value.trim());
    }
  });

  els.grid.addEventListener('click', (event) => {
    const block = event.target.closest('.course-block');
    if (!block) return;
    const course = state.data?.courses.find((item) => String(item.id) === String(block.dataset.id));
    if (course) openCourseDialog(course);
  });

  window.addEventListener('data-changed', () => reloadTimetable());
  window.addEventListener('timetable-updated', () => reloadTimetable());
  await reloadTimetable();
}