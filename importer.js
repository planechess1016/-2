import { api } from './api.js';
import { closeDialog, escapeHtml, openDialog, toast } from './ui.js';

const MAX_BYTES = 10 * 1024 * 1024;
const DAYS = [[1, '周一'], [2, '周二'], [3, '周三'], [4, '周四'], [5, '周五'], [6, '周六'], [7, '周日']];
const WEEK_TYPES = { all: '每周', odd: '单周', even: '双周' };
const EXCEL_EXTS = ['xlsx', 'xls'];

function isExcelFile(file) {
  const ext = String(file?.name || '').split('.').pop().toLowerCase();
  return EXCEL_EXTS.includes(ext);
}

let state = { courses: [], warnings: [], model: '', source: null, onDone: null };

function uploadView() {
  return `
    <h2>导入课表</h2>
    <p class="hint">仅支持上传 <strong>Excel</strong> 课表文件（.xlsx / .xls）。AI 识别课程、时间、地点后，可编辑再导入。</p>
    <div class="import-drop">
      <input id="imp-file" type="file" accept=".xlsx,.xls,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
      <div id="imp-file-info" class="hint">未选择文件</div>
    </div>
    <div class="callout">
      <strong>识别方式</strong>
      <ul>
        <li>使用文本模型解析 Excel 内容（在设置页配置，如 deepseek-chat）</li>
        <li>建议表头包含课程名称、星期、开始/结束时间、地点等列</li>
        <li>单个文件不超过 10MB</li>
      </ul>
    </div>
    <div id="imp-error" class="import-error" hidden></div>
    <div class="dialog-actions">
      <button type="button" class="btn btn-ghost" data-action="cancel">取消</button>
      <button type="button" class="btn btn-primary" data-action="recognize" disabled>开始识别</button>
    </div>`;
}

function showError(dialog, message) {
  const node = dialog.querySelector('#imp-error');
  if (!node) return;
  node.hidden = !message;
  node.textContent = message || '';
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('文件读取失败，请重试'));
    reader.readAsDataURL(file);
  });
}

async function recognize(dialog, file, button) {
  if (!file) return;
  if (!isExcelFile(file)) {
    showError(dialog, '仅支持 Excel 文件（.xlsx / .xls）');
    return;
  }
  if (file.size > MAX_BYTES) {
    showError(dialog, '文件超过 10MB，请压缩后再上传');
    return;
  }
  button.disabled = true;
  button.textContent = 'AI 识别中…';
  showError(dialog, '');
  const info = dialog.querySelector('#imp-file-info');
  info.textContent = '正在上传并调用模型识别，通常需要 10–30 秒，请稍候…';

  try {
    const dataBase64 = await readFileAsBase64(file);
    const result = await api.previewImport({ filename: file.name, mime: file.type, dataBase64 });
    state.courses = result.courses.map((course) => ({ ...course, _checked: true }));
    state.warnings = result.warnings || [];
    state.model = result.model;
    state.source = result.source;
    renderPreview(dialog);
  } catch (error) {
    showError(dialog, error.message);
    button.disabled = false;
    button.textContent = '开始识别';
    info.textContent = `${file.name} · ${Math.round(file.size / 1024)} KB`;
  }
}

function rowHtml(course, index) {
  const dayOptions = DAYS.map(([value, label]) => `<option value="${value}" ${Number(course.day_of_week) === value ? 'selected' : ''}>${label}</option>`).join('');
  const typeOptions = Object.entries(WEEK_TYPES).map(([value, label]) => `<option value="${value}" ${course.week_type === value ? 'selected' : ''}>${label}</option>`).join('');
  return `<tr data-index="${index}">
    <td><input type="checkbox" data-field="_checked" ${course._checked ? 'checked' : ''}></td>
    <td><input data-field="name" value="${escapeHtml(course.name)}"></td>
    <td><select data-field="day_of_week">${dayOptions}</select></td>
    <td><input data-field="start_time" type="time" value="${escapeHtml(course.start_time)}"></td>
    <td><input data-field="end_time" type="time" value="${escapeHtml(course.end_time)}"></td>
    <td><input data-field="location" value="${escapeHtml(course.location || '')}" placeholder="-"></td>
    <td><input data-field="teacher" value="${escapeHtml(course.teacher || '')}" placeholder="-"></td>
    <td class="week-cell"><input data-field="week_start" type="number" min="1" max="30" value="${course.week_start}">–<input data-field="week_end" type="number" min="1" max="30" value="${course.week_end}"></td>
    <td><select data-field="week_type">${typeOptions}</select></td>
    <td>${course.conflicts?.length ? `<span class="import-conflict" title="与 ${escapeHtml(course.conflicts.join('、'))} 时间重叠">${course.conflicts.length}</span>` : ''}</td>
    <td><button type="button" class="icon-btn" data-action="remove" title="删除该行">×</button></td>
  </tr>`;
}

function renderPreview(dialog) {
  const rows = state.courses.map((course, index) => rowHtml(course, index)).join('');
  dialog.innerHTML = `
    <h2>确认识别结果</h2>
    <p class="hint">${escapeHtml(state.source?.filename || '')} · 模型 ${escapeHtml(state.model)} · 共 ${state.courses.length} 门课程，可修改后勾选导入。</p>
    ${state.warnings.length ? `<div class="import-warnings"><strong>需要注意：</strong><ul>${state.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul></div>` : ''}
    <div class="import-table-wrap">
      <table class="import-table">
        <thead><tr>
          <th><input type="checkbox" id="imp-all" checked></th>
          <th>课程</th><th>星期</th><th>开始</th><th>结束</th><th>地点</th><th>教师</th><th>周次</th><th>周类型</th><th>冲突</th><th></th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="dialog-actions">
      <button type="button" class="btn btn-ghost" data-action="back">重新上传</button>
      <button type="button" class="btn btn-primary" data-action="confirm">导入已选课程</button>
    </div>`;

  dialog.querySelector('[data-action="back"]').addEventListener('click', () => openImportDialog(state.onDone));
  dialog.querySelector('[data-action="confirm"]').addEventListener('click', (event) => confirmImport(dialog, event.currentTarget));
  dialog.querySelector('#imp-all').addEventListener('change', (event) => {
    state.courses.forEach((course) => { course._checked = event.target.checked; });
    dialog.querySelectorAll('tbody [data-field="_checked"]').forEach((box) => { box.checked = event.target.checked; });
  });
  dialog.querySelector('tbody').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="remove"]');
    if (!button) return;
    const row = button.closest('tr');
    const index = Number(row.dataset.index);
    state.courses.splice(index, 1);
    renderPreview(dialog);
  });
  dialog.querySelector('tbody').addEventListener('change', (event) => {
    const field = event.target.dataset.field;
    if (!field) return;
    const row = event.target.closest('tr');
    const index = Number(row.dataset.index);
    const course = state.courses[index];
    if (!course) return;
    if (field === '_checked') course._checked = event.target.checked;
    else if (['day_of_week', 'week_start', 'week_end'].includes(field)) course[field] = Number(event.target.value);
    else course[field] = event.target.value;
  });
}

async function confirmImport(dialog, button) {
  const chosen = state.courses
    .filter((course) => course._checked)
    .map(({ _checked, conflicts, ...rest }) => rest);
  if (!chosen.length) {
    toast('请至少勾选一门课程', 'error');
    return;
  }
  button.disabled = true;
  button.textContent = '导入中…';
  try {
    const result = await api.confirmImport(chosen);
    toast(`已导入 ${result.imported} 门课程${result.conflicts.length ? `，${result.conflicts.length} 门与现有课程时间重叠` : ''}`, 'ok');
    closeDialog();
    if (typeof state.onDone === 'function') state.onDone(result);
  } catch (error) {
    toast(error.message, 'error');
    button.disabled = false;
    button.textContent = '导入已选课程';
  }
}

export function openImportDialog(onDone) {
  state = { courses: [], warnings: [], model: '', source: null, onDone };
  const dialog = openDialog(uploadView());
  dialog.classList.add('wide');
  const fileInput = dialog.querySelector('#imp-file');
  const recognizeButton = dialog.querySelector('[data-action="recognize"]');

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (file && !isExcelFile(file)) {
      fileInput.value = '';
      dialog.querySelector('#imp-file-info').textContent = '未选择文件';
      recognizeButton.disabled = true;
      showError(dialog, '仅支持 Excel 文件（.xlsx / .xls）');
      return;
    }
    dialog.querySelector('#imp-file-info').textContent = file ? `${file.name} · ${Math.round(file.size / 1024)} KB` : '未选择文件';
    recognizeButton.disabled = !file;
    showError(dialog, '');
  });
  dialog.querySelector('[data-action="cancel"]').addEventListener('click', closeDialog);
  recognizeButton.addEventListener('click', () => recognize(dialog, fileInput.files[0], recognizeButton));
}