'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const HISTORY_KEY = 'plant-insight-pest-density-v2';
const defaults = {
  catchCount: 128,
  previousCatch: 108,
  history: makeSampleHistory()
};

let settings = readSettings();
let imageUrl = '';
let isAnalyzed = false;

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || 'null');
    return {
      catchCount: validNumber(saved?.catchCount) ? saved.catchCount : defaults.catchCount,
      previousCatch: validNumber(saved?.previousCatch) ? saved.previousCatch : defaults.previousCatch,
      history: normalizeHistory(saved?.history)
    };
  } catch {
    return { ...defaults, history: [...defaults.history] };
  }
}

function validNumber(value) { return Number.isFinite(Number(value)) && Number(value) >= 0; }

function dateLabel(offsetDays) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}`;
}

function makeSampleHistory() {
  const values = [8.6, 8.1, 9.8, 9.2, 11.4, 10.8, 13.7, 15.4];
  return values.map((value, index) => ({ label: dateLabel(index - values.length), value }));
}

function normalizeHistory(history) {
  const clean = Array.isArray(history)
    ? history.filter(point => validNumber(point?.value) && typeof point?.label === 'string')
      .map(point => ({ label: point.label, value: Number(point.value) }))
    : [];
  const dated = clean.filter(point => !/^第\s*\d+\s*次$/.test(point.label.trim()));
  const merged = [];
  for (const point of dated) {
    const existingIndex = merged.findIndex(item => item.label === point.label);
    if (existingIndex < 0) merged.push(point);
    else merged[existingIndex] = point;
  }
  if (merged.length >= 5) return merged.slice(-8);
  const labels = new Set(merged.map(point => point.label));
  const sample = makeSampleHistory().filter(point => !labels.has(point.label));
  return [...sample.slice(-(5 - merged.length)), ...merged].slice(-8);
}

function saveSettings() {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(settings)); }
  catch { /* 浏览器限制存储时仍可完成当前分析。 */ }
}

function updateClock() {
  $('#clock').textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false });
}

function setPhoto(file) {
  if (!file || !file.type.startsWith('image/')) return;
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = URL.createObjectURL(file);
  const image = $('#board-preview');
  image.src = imageUrl;
  image.hidden = false;
  $('#drop-empty').hidden = true;
  $('#preview-label').hidden = false;
  $('#file-name').textContent = file.name || '黄板照片';
  $('#board-card').classList.add('has-photo');
  $('#upload-state').hidden = false;
  $('#upload-state').textContent = '照片已就绪';
  $('#analyze-btn').disabled = false;
  $('#analyze-hint').textContent = '参数确认后，开始分析虫口密度';
}

function clearPhoto() {
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = '';
  $('#file-input').value = '';
  $('#board-preview').removeAttribute('src');
  $('#board-preview').hidden = true;
  $('#drop-empty').hidden = false;
  $('#preview-label').hidden = true;
  $('#board-card').classList.remove('has-photo');
  $('#upload-state').hidden = true;
  $('#upload-state').textContent = '等待上传';
  $('#analyze-btn').disabled = true;
  $('#analyze-hint').textContent = '请先上传一张黄板照片';
}

function rounded(value, digits = 1) {
  const multiplier = 10 ** digits;
  return (Math.round(value * multiplier) / multiplier).toFixed(digits);
}

function densityFor(count, boards, days) {
  return count / Math.max(boards, 1) / Math.max(days, 1);
}

function formatChange(current, previous) {
  if (previous <= 0) return current > 0 ? '新记录' : '0%';
  const percent = Math.round((current - previous) / previous * 100);
  return `${percent > 0 ? '+' : ''}${percent}%`;
}

function analyze() {
  const boards = Math.floor(Number($('#board-count').value));
  const days = Math.floor(Number($('#board-days').value));
  if (!Number.isFinite(boards) || boards < 1 || !Number.isFinite(days) || days < 1) {
    $('#analyze-hint').textContent = '黄板数量和诱集时长都需为 1 或以上';
    return;
  }

  const button = $('#analyze-btn');
  const label = button.querySelector('span');
  button.disabled = true;
  button.classList.add('loading');
  label.textContent = '正在分析…';

  window.setTimeout(() => {
    const currentDensity = densityFor(settings.catchCount, boards, days);
    const previousDensity = densityFor(settings.previousCatch, boards, days);
    const delta = previousDensity > 0 ? (currentDensity - previousDensity) / previousDensity : 0;
    const trend = delta > .05 ? '较上次升高' : delta < -.05 ? '较上次降低' : '与上次接近';
    const now = new Date();
    const labelText = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
    const currentPoint = { label: labelText, value: Number(rounded(currentDensity)) };
    const sameDayIndex = settings.history.findIndex(point => point.label === labelText);
    if (sameDayIndex >= 0) settings.history[sameDayIndex] = currentPoint;
    else settings.history = [...settings.history, currentPoint].slice(-8);
    saveSettings();

    $('#density-value').textContent = rounded(currentDensity);
    $('#catch-count').textContent = settings.catchCount.toLocaleString('zh-CN');
    $('#density-time').textContent = `更新于 ${now.toLocaleTimeString('zh-CN', { hour12: false })}`;
    $('#previous-density').textContent = rounded(previousDensity);
    $('#density-change').textContent = formatChange(currentDensity, previousDensity);
    $('#level-value').textContent = trend;
    $('#level-summary').textContent = '根据本次与上次诱集计数计算，供趋势观察参考。';
    $('#result-status').classList.add('ready');
    $('#result-status').innerHTML = '<i></i>已更新';
    $('#density-progress-fill').style.width = `${Math.min(100, currentDensity / 30 * 100)}%`;
    $('#chart-summary').textContent = `本次 ${rounded(currentDensity)} 头 / 块 · 天，${trend}。`;
    $('#analyze-hint').textContent = '结果已更新';
    button.classList.remove('loading');
    button.disabled = false;
    label.textContent = '重新分析虫口密度';
    isAnalyzed = true;
    renderChart();
  }, 650);
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function renderChart() {
  const chart = $('#density-chart');
  const points = settings.history.slice(-5);
  const width = 900;
  const height = 260;
  const pad = { left: 48, right: 18, top: 20, bottom: 25 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const highest = Math.max(20, ...points.map(point => point.value));
  const maxValue = Math.ceil(highest / 5) * 5;
  const stepValue = Math.max(1, maxValue / 4);
  const x = index => pad.left + (points.length < 2 ? plotW / 2 : plotW * index / (points.length - 1));
  const y = value => pad.top + plotH * (1 - value / maxValue);

  let markup = '';
  for (let step = 0; step <= 4; step += 1) {
    const value = stepValue * step;
    const yy = y(value);
    markup += `<line x1="${pad.left}" y1="${yy}" x2="${width - pad.right}" y2="${yy}" stroke="rgba(65,128,145,.13)" stroke-width="1"/>`;
    markup += `<text x="${pad.left - 11}" y="${yy + 3}" text-anchor="end" fill="#859ca8" font-size="10" font-family="system-ui, sans-serif">${Number(value.toFixed(1))}</text>`;
  }
  if (points.length) {
    const coords = points.map((point, index) => [x(index), y(point.value)]);
    const path = coords.map(([cx, cy], index) => `${index ? 'L' : 'M'} ${cx} ${cy}`).join(' ');
    const area = `${path} L ${coords.at(-1)[0]} ${height - pad.bottom} L ${coords[0][0]} ${height - pad.bottom} Z`;
    markup += `<path d="${area}" fill="url(#chart-fill)"/>`;
    markup += `<path d="${path}" fill="none" stroke="#00a896" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    coords.forEach(([cx, cy], index) => {
      const isCurrent = index === coords.length - 1;
      markup += `<circle cx="${cx}" cy="${cy}" r="${isCurrent ? 5 : 4}" fill="${isCurrent ? '#02a38f' : '#70d0bd'}" stroke="#fff" stroke-width="2"/>`;
      markup += `<text x="${cx}" y="${cy - 11}" text-anchor="middle" fill="#376779" font-size="10" font-weight="600" font-family="system-ui, sans-serif">${escapeText(rounded(points[index].value))}</text>`;
    });
  }
  markup = `<defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#02c39a" stop-opacity=".23"/><stop offset="100%" stop-color="#02c39a" stop-opacity=".015"/></linearGradient></defs>${markup}`;
  chart.innerHTML = markup;
  $('#chart-labels').innerHTML = points.map(point => `<span>${escapeText(point.label)}</span>`).join('');
}

function setChartSummary(text) { $('#chart-summary').textContent = text; }

function showDensityAlert() {
  const points = settings.history.slice(-4);
  const rising = points.length === 4 && points.slice(1).every((point, index) => point.value > points[index].value);
  const current = points.at(-1)?.value ?? 0;
  const values = points.map(point => rounded(point.value)).join(' → ');
  $('#alert-msg').textContent = '虫口密度已连续三次数值上升，应立即开展防控措施。';
  $('#alert-detail').textContent = rising
    ? `近期密度序列：${values} 头/块·天，呈持续上升趋势，请释放丽蚜小蜂、加密黄板监测并喷施苦参碱。`
    : `当前密度 ${rounded(current)} 头/块·天，请关注虫情发展并加强田间巡查。`;
  $('#alert-mask').hidden = false;
}

function closeDensityAlert() { $('#alert-mask').hidden = true; }

function openSettings() {
  $('#demo-catch').value = settings.catchCount;
  $('#demo-prev').value = settings.previousCatch;
  $('#settings-mask').hidden = false;
  $('#demo-catch').focus();
}

function closeSettings() { $('#settings-mask').hidden = true; }

function saveDemoSettings() {
  const current = Number($('#demo-catch').value);
  const previous = Number($('#demo-prev').value);
  if (!validNumber(current) || !validNumber(previous)) {
    $('#demo-catch').focus();
    return;
  }
  settings.catchCount = Math.floor(current);
  settings.previousCatch = Math.floor(previous);
  saveSettings();
  closeSettings();
  if (isAnalyzed) {
    $('#analyze-hint').textContent = '参数已更新，请重新分析';
    $('#result-status').classList.remove('ready');
    $('#result-status').innerHTML = '<i></i>待重新分析';
  }
}

function wireEvents() {
  const card = $('#board-card');
  const fileInput = $('#file-input');
  card.addEventListener('click', event => {
    if (event.target.closest('#remove-photo')) return;
    fileInput.click();
  });
  card.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target === card) {
      event.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', event => setPhoto(event.target.files?.[0]));
  ['dragenter', 'dragover'].forEach(name => card.addEventListener(name, event => {
    event.preventDefault();
    card.classList.add('dragging');
  }));
  ['dragleave', 'drop'].forEach(name => card.addEventListener(name, event => {
    event.preventDefault();
    card.classList.remove('dragging');
  }));
  card.addEventListener('drop', event => {
    const file = event.dataTransfer?.files?.[0];
    if (file) setPhoto(file);
  });
  $('#remove-photo').addEventListener('click', event => { event.stopPropagation(); clearPhoto(); });
  $('#analyze-btn').addEventListener('click', analyze);
  $('#demo-settings').addEventListener('click', openSettings);
  $('#close-settings').addEventListener('click', closeSettings);
  $('#cancel-settings').addEventListener('click', closeSettings);
  $('#save-settings').addEventListener('click', saveDemoSettings);
  $('#alert-close').addEventListener('click', closeDensityAlert);
  $('#alert-close-x').addEventListener('click', closeDensityAlert);
  $('#alert-mask').addEventListener('click', event => { if (event.target === $('#alert-mask')) closeDensityAlert(); });
  $('#settings-mask').addEventListener('click', event => { if (event.target === $('#settings-mask')) closeSettings(); });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') { closeSettings(); closeDensityAlert(); }
    if (!event.ctrlKey && !event.altKey && !event.metaKey && (event.key === 'n' || event.key === 'N')) {
      event.preventDefault();
      showDensityAlert();
    }
  });
  document.querySelectorAll('.nav-link').forEach(link => link.addEventListener('click', () => {
    document.querySelectorAll('.nav-link').forEach(item => item.classList.remove('active'));
    link.classList.add('active');
  }));
}

updateClock();
window.setInterval(updateClock, 1000);
wireEvents();
renderChart();
