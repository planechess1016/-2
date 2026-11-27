const jsonHeaders = { 'Content-Type': 'application/json' };

async function request(path, { method = 'GET', body, headers } = {}) {
  const response = await fetch(path, {
    method,
    headers: { ...jsonHeaders, ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    const error = new Error(data?.error?.message || `请求失败（${response.status}）`);
    error.code = data?.error?.code;
    error.fields = data?.error?.fields;
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  getProfile: () => request('/api/fitness/profile'),
  saveProfile: (payload) => request('/api/fitness/profile', { method: 'PUT', body: payload }),
  getSummary: () => request('/api/fitness/summary'),
  getRecords: () => request('/api/fitness/records'),
  getHistory: (limit = 10) => request(`/api/fitness/history?limit=${limit}`),
  createRecord: (payload) => request('/api/fitness/records', { method: 'POST', body: payload }),
  deleteRecord: (id) => request(`/api/fitness/records/${id}`, { method: 'DELETE' }),
  getAdvice: (recordId) => request('/api/fitness/advice', { method: 'POST', body: { record_id: recordId } }),
  getTimetable: (params = {}) => {
    const query = new URLSearchParams();
    if (params.week) query.set('week', params.week);
    if (params.keyword) query.set('keyword', params.keyword);
    if (params.day) query.set('day', params.day);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request(`/api/timetable${suffix}`);
  },
  createCourse: (payload) => request('/api/timetable', { method: 'POST', body: payload }),
  updateCourse: (id, payload) => request(`/api/timetable/${id}`, { method: 'PUT', body: payload }),
  deleteCourse: (id) => request(`/api/timetable/${id}`, { method: 'DELETE' }),
  clearCourses: () => request('/api/timetable', { method: 'DELETE' }),
  getSettings: () => request('/api/settings'),
  saveSettings: (payload) => request('/api/settings', { method: 'PUT', body: payload }),
  testConnection: () => request('/api/settings/test', { method: 'POST' }),
  seed: () => request('/api/demo/seed', { method: 'POST' }),
  reset: () => request('/api/demo/reset', { method: 'POST' }),
  previewImport: (payload) => request('/api/import/preview', { method: 'POST', body: payload }),
  confirmImport: (courses) => request('/api/import/confirm', { method: 'POST', body: { courses } }),
  getSchedule: () => request('/api/schedule'),
  saveSchedule: (periods) => request('/api/schedule', { method: 'PUT', body: { periods } })
};

export async function streamChat(messages, handlers = {}) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ messages })
  });
  if (!response.ok || !response.body) {
    let message = `对话请求失败（${response.status}）`;
    try {
      const data = await response.json();
      message = data?.error?.message || message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index = buffer.indexOf('\n\n');
    while (index !== -1) {
      const chunk = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      let event = 'message';
      let data = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (data) {
        try {
          const parsed = JSON.parse(data);
          if (typeof handlers[event] === 'function') handlers[event](parsed);
        } catch {
          // ignore malformed event
        }
      }
      index = buffer.indexOf('\n\n');
    }
  }
}