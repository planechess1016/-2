import { api } from './api.js';
import { escapeHtml, toast } from './ui.js';

const els = {};
const $ = (id) => document.getElementById(id);

function setStatus(configured) {
  const badge = $('llm-status');
  const text = $('llm-status-text');
  badge.className = `badge ${configured ? 'badge-ok' : 'badge-warn'}`;
  badge.textContent = configured ? '模型已配置' : '未配置模型';
  if (text) text.textContent = configured ? '对话与 AI 建议可用' : '请在后端 .env 配置 LLM_API_KEY';
}

export function updateLlmBanner(data) {
  const banner = $('settings-llm-status');
  if (!banner) return;
  const text = banner.querySelector('.llm-banner-text');
  const detail = banner.querySelector('.llm-banner-detail');
  banner.classList.remove('is-ok', 'is-warn');
  if (data && data.configured) {
    banner.classList.add('is-ok');
    if (text) text.textContent = '大模型已就绪，对话 / AI 建议 / 课表导入均可用';
    if (detail) detail.textContent = [data.model, data.base_url].filter(Boolean).join(' @ ');
  } else {
    banner.classList.add('is-warn');
    if (text) text.textContent = '大模型未就绪，对话 / AI 建议 / 课表导入不可用';
    const reason = data && !data.has_key
      ? '缺少后端环境变量 LLM_API_KEY'
      : (!data || !data.base_url || !data.model ? '缺少 Base URL 或模型名' : '配置不完整');
    if (detail) detail.textContent = reason;
  }
}

export async function reloadSettings() {
  const data = await api.getSettings();
  els.form.base_url.value = data.base_url || '';
  els.form.model.value = data.model || '';
  els.form.vision_model.value = data.vision_model || '';
  els.form.vision_base_url.value = data.vision_base_url || '';

  els.semesterForm.semester_start_date.value = data.semester_start_date || '';
  els.semesterForm.total_weeks.value = data.total_weeks || 18;
  setStatus(data.configured);
  updateLlmBanner(data);
  return data;
}

async function onSave(event) {
  event.preventDefault();
  const payload = {
    base_url: els.form.base_url.value.trim(),
    model: els.form.model.value.trim(),
    vision_model: els.form.vision_model.value.trim(),
    vision_base_url: els.form.vision_base_url.value.trim()
  };
  try {
    await api.saveSettings(payload);
    await reloadSettings();
    toast('大模型配置已保存', 'ok');
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function onTest() {
  const button = $('settings-test');
  const badge = $('settings-status');
  button.disabled = true;
  button.textContent = '测试中…';
  badge.className = 'badge badge-warn';
  badge.textContent = '连接中';
  try {
    const result = await api.testConnection();
    badge.className = 'badge badge-ok';
    badge.textContent = `连接正常 · ${result.latency_ms}ms`;
    toast(`连接成功（${result.latency_ms}ms）`, 'ok');
    await reloadSettings();
  } catch (error) {
    badge.className = 'badge badge-bad';
    badge.textContent = '连接失败';
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = '测试连接';
  }
}

async function onSemesterSave(event) {
  event.preventDefault();
  try {
    await api.saveSettings({
      semester_start_date: els.semesterForm.semester_start_date.value,
      total_weeks: Number(els.semesterForm.total_weeks.value)
    });
    toast('学期设置已保存', 'ok');
    window.dispatchEvent(new CustomEvent('data-changed'));
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function onSeed() {
  if (!window.confirm('载入示例数据会覆盖当前档案、体测记录与课表，确定继续吗？')) return;
  try {
    const result = await api.seed();
    toast(`示例数据已载入：${result.records} 条体测、${result.courses} 门课程`, 'ok');
    window.dispatchEvent(new CustomEvent('data-changed'));
    await reloadSettings();
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function onReset() {
  if (!window.confirm('将清空全部体测记录与课表，且无法恢复，确定吗？')) return;
  try {
    await api.reset();
    toast('数据已清空', 'ok');
    window.dispatchEvent(new CustomEvent('data-changed'));
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function loadSchedule() {
  const node = $('schedule-editor');
  if (!node) return;
  try {
    const { periods } = await api.getSchedule();
    node.innerHTML = `<table class="schedule-table"><thead><tr><th>节次</th><th>开始</th><th>结束</th></tr></thead><tbody>${periods.map((period) => `
      <tr data-index="${period.index}">
        <td>${escapeHtml(period.label)}</td>
        <td><input type="time" data-field="start_time" value="${period.start_time}"></td>
        <td><input type="time" data-field="end_time" value="${period.end_time}"></td>
      </tr>`).join('')}</tbody></table>`;
  } catch (error) {
    node.innerHTML = `<p class="hint">作息表读取失败：${escapeHtml(error.message)}</p>`;
  }
}

async function onScheduleSave() {
  const rows = [...document.querySelectorAll('#schedule-editor tbody tr')];
  const periods = rows.map((row) => ({
    index: Number(row.dataset.index),
    label: row.children[0].textContent,
    start_time: row.querySelector('[data-field="start_time"]').value,
    end_time: row.querySelector('[data-field="end_time"]').value
  }));
  try {
    await api.saveSchedule(periods);
    toast('作息时间表已保存', 'ok');
    window.dispatchEvent(new CustomEvent('data-changed'));
  } catch (error) {
    toast(error.message, 'error');
  }
}

export async function initSettings() {
  els.form = $('settings-form');
  els.semesterForm = $('semester-form');

  els.form.addEventListener('submit', onSave);
  els.semesterForm.addEventListener('submit', onSemesterSave);
  $('settings-test').addEventListener('click', onTest);
  $('seed-btn').addEventListener('click', onSeed);
  $('reset-btn').addEventListener('click', onReset);
  $('schedule-save').addEventListener('click', onScheduleSave);

  window.addEventListener('data-changed', () => {
    reloadSettings().catch((error) => toast(error.message, 'error'));
  });

  await Promise.all([reloadSettings(), loadSchedule()]);
}