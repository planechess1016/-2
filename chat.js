import { streamChat } from './api.js';
import { dateLabel, escapeHtml, formatSeconds, renderMarkdown, toast } from './ui.js';

const STORAGE_KEY = 'fitness-agent-chat-v1';
const MAX_MESSAGES = 30;

const els = {};
let messages = loadHistory();
let sending = false;

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim());
  } catch {
    return [];
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_MESSAGES)));
  } catch {
    // storage may be full
  }
}

function scrollToBottom() {
  els.container.scrollTop = els.container.scrollHeight;
}

function createMessageNode(role) {
  const wrapper = document.createElement('div');
  wrapper.className = `msg ${role}`;
  wrapper.innerHTML = `<div class="msg-avatar">${role === 'user' ? '我' : 'AI'}</div><div class="msg-body"></div>`;
  const body = wrapper.querySelector('.msg-body');
  els.container.appendChild(wrapper);
  scrollToBottom();
  return { wrapper, body };
}

function addBubble(body, content, role) {
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = role === 'user' ? escapeHtml(content).replace(/\n/g, '<br>') : renderMarkdown(content);
  body.appendChild(bubble);
  scrollToBottom();
  return bubble;
}

async function typeInto(bubble, text) {
  const full = String(text || '');
  bubble.classList.add('typing');
  let index = 0;
  return new Promise((resolve) => {
    const step = () => {
      index = Math.min(full.length, index + 3);
      bubble.textContent = full.slice(0, index);
      scrollToBottom();
      if (index < full.length) {
        setTimeout(step, 12);
      } else {
        bubble.classList.remove('typing');
        bubble.innerHTML = renderMarkdown(full);
        scrollToBottom();
        resolve();
      }
    };
    if (!full.length) {
      bubble.classList.remove('typing');
      resolve();
    } else {
      step();
    }
  });
}

function itemRows(items) {
  return (items || []).map((item) => {
    const raw = item.raw === null || item.raw === undefined ? '—' : `${item.raw}${item.unit || ''}`;
    const cls = item.score === null || item.score === undefined ? 'none' : item.score >= 80 ? 'good' : item.score >= 60 ? 'mid' : 'bad';
    return `<tr><td>${escapeHtml(item.name)}</td><td class="num">${escapeHtml(raw)}</td><td class="num"><span class="score-pill ${cls}">${item.score ?? '—'}</span></td></tr>`;
  }).join('');
}

export function renderToolCard(tool) {
  const card = document.createElement('div');
  card.className = 'tool-card';
  const payload = tool.payload || {};
  if (!tool.ok) {
    card.classList.add('error');
    const fields = tool.error?.fields?.map((field) => `<li>${escapeHtml(field.message || field.field)}</li>`).join('') || '';
    card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">!</span>${escapeHtml(tool.label || tool.name)}失败</div>
      <p>${escapeHtml(tool.error?.message || '操作失败')}</p>${fields ? `<ul>${fields}</ul>` : ''}`;
    return card;
  }

  const kind = payload.kind;
  if (kind === 'fitness_summary') {
    const { record, scored } = payload;
    const weak = scored.weak.map((item) => item.name).join('、') || '暂无明显短板';
    const badge = scored.grade.key === 'excellent' || scored.grade.key === 'good' ? 'badge-ok' : scored.grade.key === 'pass' ? 'badge-warn' : 'badge-bad';
    card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">体</span>${dateLabel(record.test_date)} 体测评分</div>
      <div class="tool-score-row">
        <div class="tool-score">${scored.total ?? '—'}</div>
        <div><span class="badge ${badge}">${escapeHtml(scored.grade.label)}</span><p class="muted">短板：${escapeHtml(weak)}</p></div>
      </div>
      <table class="item-table"><thead><tr><th>项目</th><th class="num">成绩</th><th class="num">单项分</th></tr></thead><tbody>${itemRows(scored.items)}</tbody></table>`;
    return card;
  }

  if (kind === 'fitness_history') {
    const rows = (payload.records || []).map((row) => `<tr><td>${escapeHtml(dateLabel(row.test_date))}</td><td class="num">${row.total ?? '—'}</td><td class="num">${escapeHtml(row.grade?.label || '')}</td></tr>`).join('');
    card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">历</span>体测历史</div>
      <table class="item-table"><thead><tr><th>日期</th><th class="num">总分</th><th class="num">等级</th></tr></thead><tbody>${rows}</tbody></table>`;
    return card;
  }

  if (kind === 'timetable') {
    const courses = payload.courses || [];
    const title = payload.keyword ? `搜索「${escapeHtml(payload.keyword)}」` : `第 ${payload.week} 周${payload.day ? escapeHtml(payload.day_label || '') : ''}课表`;
    if (!courses.length) {
      card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">课</span>${title}</div><p class="muted">这段时间没有课程。</p>`;
      return card;
    }
    const rows = courses.map((course) => `<li><strong>${escapeHtml(course.name)}</strong> · ${escapeHtml(course.day_label || '')} ${escapeHtml(course.start_time)}-${escapeHtml(course.end_time)}${course.location ? ` · ${escapeHtml(course.location)}` : ''}</li>`).join('');
    card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">课</span>${title}</div><ul class="tool-list">${rows}</ul>`;
    return card;
  }

  if (kind === 'course_saved') {
    const course = payload.course || {};
    const conflict = payload.conflicts?.length ? `<p class="tool-warn">与 ${payload.conflicts.map((item) => escapeHtml(item.name)).join('、')} 时间冲突，请确认。</p>` : '';
    card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">✓</span>已添加课程</div>
      <p><strong>${escapeHtml(course.name)}</strong> · ${escapeHtml(payload.day_label || '')} ${escapeHtml(course.start_time)}-${escapeHtml(course.end_time)}${course.location ? ` · ${escapeHtml(course.location)}` : ''}</p>${conflict}`;
    return card;
  }

  if (kind === 'record_saved') {
    const { record, scored } = payload;
    const badge = scored.grade.key === 'excellent' || scored.grade.key === 'good' ? 'badge-ok' : scored.grade.key === 'pass' ? 'badge-warn' : 'badge-bad';
    card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">✓</span>体测记录已保存</div>
      <div class="tool-score-row"><div class="tool-score">${scored.total ?? '—'}</div><div><span class="badge ${badge}">${escapeHtml(scored.grade.label)}</span><p class="muted">${escapeHtml(record.test_date)} · 有效项 ${scored.completeness.filled}/${scored.completeness.total}</p></div></div>`;
    return card;
  }

  if (kind === 'plan') {
    const weak = (payload.scored?.weak || []).map((item) => `<li>${escapeHtml(item.name)}：${item.score} 分，拖累约 ${item.loss} 分</li>`).join('');
    card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">训</span>训练计划依据</div>
      <p>总分 ${payload.scored?.total ?? '—'} 分（${escapeHtml(payload.scored?.grade?.label || '')}），计划 ${payload.weeks} 周${payload.goal ? `，目标：${escapeHtml(payload.goal)}` : ''}。</p>
      <ul class="tool-list">${weak}</ul>`;
    return card;
  }

  card.innerHTML = `<div class="tool-card-head"><span class="tool-icon">i</span>${escapeHtml(tool.label || tool.name)}</div><p>${escapeHtml(tool.summary || '已执行')}</p>`;
  return card;
}

function renderHistory() {
  const welcome = els.container.querySelector('.welcome-card');
  els.container.querySelectorAll('.msg').forEach((node) => node.remove());
  for (const message of messages) {
    const { body } = createMessageNode(message.role);
    for (const tool of message.tools || []) body.appendChild(renderToolCard(tool));
    if (message.content) addBubble(body, message.content, message.role);
  }
  if (welcome) welcome.hidden = messages.length > 0;
  scrollToBottom();
}

function autoGrow() {
  els.input.style.height = 'auto';
  els.input.style.height = `${Math.min(160, els.input.scrollHeight)}px`;
}

async function onSubmit(event) {
  event.preventDefault();
  if (sending) return;
  const text = els.input.value.trim();
  if (!text) return;
  els.input.value = '';
  autoGrow();
  const welcome = els.container.querySelector('.welcome-card');
  if (welcome) welcome.hidden = true;

  messages.push({ role: 'user', content: text });
  const userNode = createMessageNode('user');
  addBubble(userNode.body, text, 'user');
  persist();

  await ask();
}

async function ask() {
  sending = true;
  els.send.disabled = true;
  els.status.hidden = false;
  els.status.textContent = '正在思考…';

  const assistantNode = createMessageNode('assistant');
  const tools = [];
  let finalText = '';
  let donePayload = null;
  let errorPayload = null;

  try {
    await streamChat(
      messages.map((message) => ({ role: message.role, content: message.content })),
      {
        status: (payload) => {
          els.status.hidden = false;
          els.status.textContent = payload.text || '正在处理…';
        },
        tool: (payload) => {
          tools.push(payload);
          assistantNode.body.appendChild(renderToolCard(payload));
          scrollToBottom();
        },
        delta: (payload) => {
          finalText = payload.text || '';
        },
        done: (payload) => {
          donePayload = payload;
        },
        error: (payload) => {
          errorPayload = payload;
        }
      }
    );
  } catch (error) {
    errorPayload = { message: error.message };
  }

  const content = (donePayload?.message?.content || finalText || '').trim();
  const storedTools = tools.map((tool) => ({
    name: tool.name,
    label: tool.label,
    ok: tool.ok,
    summary: tool.summary,
    payload: tool.payload,
    error: tool.error
  }));

  if (content) {
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    assistantNode.body.appendChild(bubble);
    await typeInto(bubble, content);
    messages.push({ role: 'assistant', content, tools: storedTools });
    persist();
  } else if (errorPayload?.message) {
    const bubble = document.createElement('div');
    bubble.className = 'bubble error-bubble';
    bubble.textContent = errorPayload.message;
    assistantNode.body.appendChild(bubble);
    toast(errorPayload.message, 'error');
    if (errorPayload.code === 'LLM_NOT_CONFIGURED') {
      const link = document.createElement('button');
      link.className = 'chip';
      link.textContent = '去设置接口';
      link.addEventListener('click', () => {
        document.querySelector('.nav-item[data-view="settings"]')?.click();
      });
      assistantNode.body.appendChild(link);
    }
  } else if (storedTools.length) {
    messages.push({ role: 'assistant', content: '', tools: storedTools });
    persist();
  } else {
    assistantNode.wrapper.remove();
  }

  els.status.hidden = true;
  els.send.disabled = false;
  sending = false;
  els.input.focus();
}

export function initChat() {
  els.container = document.getElementById('chat-messages');
  els.form = document.getElementById('chat-form');
  els.input = document.getElementById('chat-input');
  els.send = document.getElementById('chat-send');
  els.status = document.getElementById('chat-status');

  renderHistory();

  els.form.addEventListener('submit', onSubmit);
  els.input.addEventListener('input', autoGrow);
  els.input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      els.form.requestSubmit();
    }
  });
  els.container.addEventListener('click', (event) => {
    const chip = event.target.closest('.chip[data-prompt]');
    if (!chip) return;
    els.input.value = chip.dataset.prompt;
    autoGrow();
    els.form.requestSubmit();
  });
}