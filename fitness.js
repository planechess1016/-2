import { api } from './api.js';
import { radarChart, ringChart } from './charts.js';
import { dateLabel, escapeHtml, formatSeconds, gradeBadgeClass, renderMarkdown, scorePill, toast } from './ui.js';
import { buildCourseFromSession } from './training.js';

const state = { profile: null, summary: null, records: [], viewing: null, advice: null };
const els = {};

const $ = (id) => document.getElementById(id);

function todayISO() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function numberOrNull(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseDuration(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  const matched = text.match(/^(\d{1,2})\s*[:：分'′]\s*(\d{1,2})/);
  if (matched) return Number(matched[1]) * 60 + Number(matched[2]);
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function rawLabel(item) {
  if (item.raw === null || item.raw === undefined) return '—';
  if (item.key === 'endurance_run_seconds') return formatSeconds(item.raw);
  return `${item.raw}${item.unit || ''}`;
}

function updateStrengthLabel() {
  const gender = els.profileForm.gender.value === 'female' ? 'female' : 'male';
  $('strength-label').textContent = gender === 'male' ? '引体向上（次）' : '1 分钟仰卧起坐（次）';
  $('run-label').textContent = gender === 'male' ? '1000 米' : '800 米';
}

function renderProfile() {
  const profile = state.profile || {};
  els.profileForm.name.value = profile.name || '';
  els.profileForm.gender.value = profile.gender || 'male';
  els.profileForm.grade_level.value = String(profile.grade_level || 1);
  els.profileForm.height_cm.value = profile.height_cm ?? '';
  els.profileForm.weight_kg.value = profile.weight_kg ?? '';
  if (!els.recordForm.height_cm.value) els.recordForm.height_cm.value = profile.height_cm ?? '';
  if (!els.recordForm.weight_kg.value) els.recordForm.weight_kg.value = profile.weight_kg ?? '';
  updateStrengthLabel();
}

export function renderResult(payload) {
  const panel = $('result-panel');
  const dateNode = $('result-date');
  if (!payload?.record) {
    panel.className = 'empty';
    panel.textContent = '还没有体测记录，右侧填成绩试试';
    dateNode.textContent = '';
    return;
  }
  const { record, scored } = payload;
  dateNode.textContent = `${record.test_date}${record.semester ? ` · ${record.semester}` : ''}`;
  panel.className = '';
  const weakText = scored.weak.map((item) => `${item.name}（${item.score} 分）`).join('、') || '暂无明显短板';
  const missingText = scored.missing.length ? `，缺 ${scored.missing.join('、')}` : '';
  const lineText = scored.passGraduationLine === false ? ' · 低于 50 分毕业线' : '';
  const rows = scored.items.map((item) => `<tr>
      <td>${escapeHtml(item.name)}</td>
      <td class="num">${escapeHtml(rawLabel(item))}</td>
      <td class="num">${scorePill(item.score)}</td>
      <td class="num">${Math.round(item.weight * 100)}%</td>
      <td class="num">${item.weighted ?? '—'}</td>
    </tr>`).join('');

  panel.innerHTML = `
    <div class="score-wrap">
      <div class="score-ring">
        ${ringChart(scored.total, scored.grade.key)}
        <div class="score-ring-label"><strong>${scored.total ?? '—'}</strong><small>加权总分</small></div>
      </div>
      <div class="score-meta">
        <span class="badge ${gradeBadgeClass(scored.grade.key)}">${escapeHtml(scored.grade.label)}</span>
        <p>BMI ${scored.bmi ?? '—'} · 已填 ${scored.completeness.filled}/${scored.completeness.total} 项${missingText}</p>
        <p>短板：${escapeHtml(weakText)}${lineText}</p>
        <p class="hint">按《国家学生体质健康标准（2014 年修订）》大学组权重计算</p>
      </div>
    </div>
    <div class="radar-wrap">${radarChart(scored.items)}</div>
    <table class="item-table">
      <thead><tr><th>项目</th><th class="num">成绩</th><th class="num">单项分</th><th class="num">权重</th><th class="num">加权</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function renderRecords() {
  const list = $('record-list');
  if (!state.records.length) {
    list.innerHTML = '<div class="empty">还没有记录。填写左侧表单，保存后会出现在这里。</div>';
    return;
  }
  list.innerHTML = state.records.map(({ record, scored }) => `
    <div class="record-item" data-id="${record.id}">
      <div class="meta">
        <strong>${dateLabel(record.test_date)} · ${escapeHtml(record.semester || '未标注学期')}</strong>
        <small>BMI ${scored.bmi ?? '—'} · ${scored.completeness.filled}/${scored.completeness.total} 项 · ${escapeHtml(scored.grade.label)}</small>
      </div>
      <div class="score">${scored.total ?? '—'}<small>总分</small></div>
      <button class="btn btn-ghost btn-sm" data-action="delete" data-id="${record.id}">删除</button>
    </div>`).join('');
}

async function reload(showToast = false) {
  try {
    const [profileRes, summaryRes, recordsRes] = await Promise.all([
      api.getProfile(),
      api.getSummary(),
      api.getRecords()
    ]);
    state.profile = profileRes.profile;
    state.summary = summaryRes.record ? summaryRes : null;
    state.records = recordsRes.records || [];
    state.viewing = state.summary;
    renderProfile();
    renderResult(state.viewing);
    renderRecords();
    if (showToast) toast('数据已刷新', 'ok');
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function onProfileSubmit(event) {
  event.preventDefault();
  const form = els.profileForm;
  try {
    const { profile } = await api.saveProfile({
      name: form.name.value.trim() || '未命名同学',
      gender: form.gender.value,
      grade_level: Number(form.grade_level.value),
      height_cm: numberOrNull(form.height_cm.value),
      weight_kg: numberOrNull(form.weight_kg.value)
    });
    state.profile = profile;
    updateStrengthLabel();
    toast('档案已保存', 'ok');
    await reload();
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function onRecordSubmit(event) {
  event.preventDefault();
  const form = els.recordForm;
  const gender = state.profile?.gender || 'male';
  const payload = {
    test_date: form.test_date.value || todayISO(),
    semester: form.semester.value.trim() || null,
    height_cm: numberOrNull(form.height_cm.value),
    weight_kg: numberOrNull(form.weight_kg.value),
    vital_capacity: numberOrNull(form.vital_capacity.value),
    sprint_50: numberOrNull(form.sprint_50.value),
    sit_and_reach: numberOrNull(form.sit_and_reach.value),
    long_jump: numberOrNull(form.long_jump.value)
  };
  const strength = numberOrNull(form.strength.value);
  if (strength !== null) {
    if (gender === 'male') payload.pull_up = strength;
    else payload.sit_up = strength;
  }
  const endurance = parseDuration(form.endurance.value);
  if (endurance !== null) payload.endurance_run_seconds = endurance;

  const hasItem = ['height_cm', 'weight_kg', 'vital_capacity', 'sprint_50', 'sit_and_reach', 'long_jump', 'pull_up', 'sit_up', 'endurance_run_seconds']
    .some((key) => payload[key] !== null && payload[key] !== undefined);
  if (!hasItem) {
    toast('请至少填写一项体测成绩', 'error');
    return;
  }

  try {
    const created = await api.createRecord(payload);
    toast(`已保存，总分 ${created.scored.total ?? '—'} 分`, 'ok');
    ['vital_capacity', 'sprint_50', 'sit_and_reach', 'long_jump', 'strength', 'endurance', 'semester'].forEach((field) => {
      form[field].value = '';
    });
    form.test_date.value = todayISO();
    await reload();
    window.dispatchEvent(new CustomEvent('fitness-updated'));
  } catch (error) {
    toast(error.message, 'error');
  }
}

function renderAdvice(result) {
  const advice = result.advice || {};
  if (!result.structured) {
    return renderMarkdown(result.raw || advice.summary || '');
  }
  const parts = [];
  if (advice.summary) {
    parts.push(`<h3>总体评价</h3><p>${escapeHtml(advice.summary)}</p>`);
  }
  if (Array.isArray(advice.highlights) && advice.highlights.length) {
    parts.push(`<h3>优势项</h3><ul>${advice.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`);
  }
  if (Array.isArray(advice.weak_points) && advice.weak_points.length) {
    parts.push(`<h3>短板诊断</h3><div class="weak-list">${advice.weak_points.map((point) => `
      <div class="advice-box">
        <h4>${escapeHtml(point.item)} ${point.score !== undefined ? `· ${point.score} 分` : ''}</h4>
        <p>${escapeHtml(point.issue || '')}</p>
        <p><strong>改进：</strong>${escapeHtml(point.advice || '')}</p>
      </div>`).join('')}</div>`);
  }
  if (advice.plan?.weeks?.length) {
    const weeks = advice.plan.weeks.map((week, weekIndex) => `
      <div class="week-block">
        <h4>第 ${escapeHtml(String(week.week))} 周 · ${escapeHtml(week.focus || '')}</h4>
        <ul>${(week.sessions || []).map((session, sessionIndex) => `
          <li>
            <span>${escapeHtml(session.day || '')}：${escapeHtml(session.content || '')}${session.duration ? `（${escapeHtml(session.duration)}）` : ''}</span>
            <button class="btn btn-ghost btn-sm" data-add-session data-week-index="${weekIndex}" data-session-index="${sessionIndex}">加入课表</button>
          </li>`).join('')}</ul>
      </div>`).join('');
    parts.push(`<h3>${escapeHtml(advice.plan.goal || '四周训练计划')}</h3><div class="week-plan">${weeks}</div>`);
  }
  const extras = [];
  if (Array.isArray(advice.diet) && advice.diet.length) {
    extras.push(`<div class="advice-box"><h4>饮食建议</h4><ul>${advice.diet.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>`);
  }
  if (Array.isArray(advice.sleep) && advice.sleep.length) {
    extras.push(`<div class="advice-box"><h4>作息建议</h4><ul>${advice.sleep.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>`);
  }
  if (Array.isArray(advice.risks) && advice.risks.length) {
    extras.push(`<div class="advice-box"><h4>风险提示</h4><ul>${advice.risks.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>`);
  }
  if (extras.length) parts.push(`<div class="advice-grid">${extras.join('')}</div>`);
  return parts.join('');
}

async function generateAdvice() {
  if (!state.viewing?.record) {
    toast('请先录入一条体测记录', 'error');
    return;
  }
  const button = $('advice-btn');
  const content = $('advice-content');
  button.disabled = true;
  button.textContent = '生成中…';
  content.className = 'advice-content';
  content.innerHTML = '<p class="spinner-text">AI 正在分析你的体测数据，通常需要 10–30 秒，请稍候…</p>';
  try {
    const result = await api.getAdvice(state.viewing.record.id);
    state.advice = result;
    content.innerHTML = renderAdvice(result);
    $('advice-export').hidden = false;
    $('advice-print').hidden = false;
    toast('AI 建议已生成', 'ok');
  } catch (error) {
    content.innerHTML = `<p class="hint">生成失败：${escapeHtml(error.message)}</p>`;
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = '生成 AI 建议';
  }
}

async function addSessionToTimetable(button) {
  const weeks = state.advice?.advice?.plan?.weeks || [];
  const week = weeks[Number(button.dataset.weekIndex)];
  const session = week?.sessions?.[Number(button.dataset.sessionIndex)];
  if (!session) {
    toast('训练建议已失效，请重新生成', 'error');
    return;
  }
  button.disabled = true;
  button.textContent = '加入中…';
  try {
    const course = buildCourseFromSession(session, week.week);
    const result = await api.createCourse(course);
    button.textContent = '已加入课表';
    const conflicts = result?.conflicts || [];
    if (conflicts.length) {
      toast(`已加入课表，注意与「${conflicts[0].name}」时间冲突`, 'warn');
    } else {
      toast(`已加入课表：第 ${week.week} 周 ${session.day || ''}`, 'ok');
    }
    window.dispatchEvent(new CustomEvent('timetable-updated'));
  } catch (error) {
    button.disabled = false;
    button.textContent = '加入课表';
    toast(error.message, 'error');
  }
}

function exportMarkdown() {
  if (!state.advice?.markdown) return;
  const blob = new Blob([state.advice.markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `体测分析报告-${state.viewing?.record?.test_date || 'report'}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  toast('报告已导出', 'ok');
}

export async function initFitness() {
  els.profileForm = $('profile-form');
  els.recordForm = $('record-form');

  els.profileForm.addEventListener('submit', onProfileSubmit);
  els.profileForm.gender.addEventListener('change', updateStrengthLabel);
  els.recordForm.addEventListener('submit', onRecordSubmit);
  $('fitness-refresh').addEventListener('click', () => reload(true));
  $('advice-btn').addEventListener('click', generateAdvice);
  $('advice-export').addEventListener('click', exportMarkdown);
  $('advice-print').addEventListener('click', () => window.print());
  $('advice-content').addEventListener('click', (event) => {
    const button = event.target.closest('[data-add-session]');
    if (button && !button.disabled) addSessionToTimetable(button);
  });

  els.recordForm.test_date.value = todayISO();
  els.recordForm.semester.value = '';

  $('record-list').addEventListener('click', async (event) => {
    const deleteButton = event.target.closest('[data-action="delete"]');
    if (deleteButton) {
      event.stopPropagation();
      const id = deleteButton.dataset.id;
      if (!window.confirm('确定删除这条体测记录吗？')) return;
      try {
        await api.deleteRecord(id);
        toast('已删除', 'ok');
        await reload();
      } catch (error) {
        toast(error.message, 'error');
      }
      return;
    }
    const item = event.target.closest('.record-item');
    if (!item) return;
    const found = state.records.find((row) => String(row.record.id) === String(item.dataset.id));
    if (found) {
      state.viewing = found;
      renderResult(found);
      $('advice-content').className = 'advice-content empty';
      $('advice-content').textContent = '点击「生成 AI 建议」为这条记录生成分析';
      $('advice-export').hidden = true;
      $('advice-print').hidden = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  window.addEventListener('data-changed', () => reload());
  await reload();
}