export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function inline(text) {
  let html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return html;
}

export function renderMarkdown(text) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  const output = [];
  let listType = null;
  let inCode = false;
  const codeLines = [];

  const closeList = () => {
    if (listType) {
      output.push(`</${listType}>`);
      listType = null;
    }
  };

  const splitRow = (row) => row.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => inline(cell.trim()));

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^```/.test(trimmed)) {
      if (inCode) {
        output.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeLines.length = 0;
        inCode = false;
      } else {
        closeList();
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    if (!trimmed) {
      closeList();
      continue;
    }

    const nextLine = (lines[i + 1] || '').trim();
    if (trimmed.startsWith('|') && /^\|?[\s:|-]*-[\s:|-]*$/.test(nextLine)) {
      closeList();
      const headCells = splitRow(trimmed);
      output.push('<table><thead><tr>');
      for (const cell of headCells) output.push(`<th>${cell}</th>`);
      output.push('</tr></thead><tbody>');
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = splitRow(lines[i].trim());
        output.push('<tr>');
        for (const cell of cells) output.push(`<td>${cell}</td>`);
        output.push('</tr>');
        i += 1;
      }
      i -= 1;
      output.push('</tbody></table>');
      continue;
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeList();
      const level = Math.min(4, heading[1].length + 1);
      output.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    const unordered = trimmed.match(/^[-*•]\s+(.*)$/);
    const ordered = trimmed.match(/^(\d+)[.、)]\s+(.*)$/);
    if (unordered || ordered) {
      const type = unordered ? 'ul' : 'ol';
      if (listType !== type) {
        closeList();
        output.push(`<${type}>`);
        listType = type;
      }
      output.push(`<li>${inline(unordered ? unordered[1] : ordered[2])}</li>`);
      continue;
    }

    closeList();
    output.push(`<p>${inline(trimmed)}</p>`);
  }

  closeList();
  if (inCode && codeLines.length) output.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  return output.join('');
}

let toastTimer = null;

export function toast(message, type = '') {
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message;
  node.className = `toast ${type}`;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.hidden = true;
  }, 3200);
}

export function scorePill(score) {
  if (score === null || score === undefined) return '<span class="score-pill none">未填</span>';
  const cls = score >= 80 ? 'good' : score >= 60 ? 'mid' : 'bad';
  return `<span class="score-pill ${cls}">${score}</span>`;
}

export function gradeBadgeClass(key) {
  return { excellent: 'badge-ok', good: 'badge-ok', pass: 'badge-warn', fail: 'badge-bad' }[key] || 'badge-warn';
}

export function openDialog(html) {
  const dialog = document.getElementById('dialog');
  dialog.innerHTML = html;
  dialog.showModal();
  return dialog;
}

export function closeDialog() {
  const dialog = document.getElementById('dialog');
  if (dialog.open) dialog.close();
  dialog.innerHTML = '';
}

export function formatSeconds(totalSeconds) {
  const value = Number(totalSeconds);
  if (!Number.isFinite(value)) return '-';
  const minutes = Math.floor(value / 60);
  const seconds = Math.round(value % 60);
  return seconds === 0 ? `${minutes}分` : `${minutes}分${String(seconds).padStart(2, '0')}秒`;
}

export function dateLabel(text) {
  if (!text) return '';
  const date = new Date(`${text}T00:00:00`);
  if (Number.isNaN(date.getTime())) return text;
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}