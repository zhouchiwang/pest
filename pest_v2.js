'use strict';
/* ============================================================
   烟粉虱虫口密度分析 · pest.js  （纯静态 / 离线可用）
   演示逻辑：
     1) 点黄板卡片 → 显示预置图（假装刚上传）
     2) 点“开始分析” → 展示预置的虫口密度结果
     3) 历史模块：上一次 vs 当前，点按钮生成变化曲线
     4) 报告留空，后填
   —— 隐蔽预设：演示时按  Shift + D  唤出预设窗，可现场改数值 ——
   —— 你要改的默认值全在下面 CONFIG 里 ——
   ============================================================ */

// ============ 预置黄板照片 ============
const BOARD = {
  title: '黄板诱虫',
  icon: 'p-board',
  caption: '悬挂黄板粘附烟粉虱',
  hint: '点击上传按钮，选择黄板照片',
  dropHint: '或将照片拖入此处',
};

// 预置照片：上传后显示原图 2026034503.jfif，分析后自动换成带识别框的 2026034504.jfif
// 末尾 ?v= 为缓存版本号：替换照片后把版本号 +1，可避免浏览器显示旧缓存图
const BOARD_IMG = {
  raw: 'pest_samples/2026034503.jfif?v=20260920b',       // 上传后：原始黄板照片
  analyzed: 'pest_samples/2026034504.jfif?v=20260920b'  // 分析后：识别标注照片
};

// ============ 预置数据（可现场用 Shift+D 面板临时改） ============
const CONFIG = {
  level: 'mid',            // ok(轻微)/mid(中等)/high(偏重)/crit(严重)
  levelText: '中等发生',
  meter: 52,               // 0~100 密度条位置
  // 结果卡片
  cards: [
    { key: 'density', label: '黄板诱集量', icon: 'p-board', value: '128', unit: '头/板', sub: '单板日诱集', accent: true },
    { key: 'trend',   label: '较上一次',   icon: 'p-bolt',  value: '+18', unit: '%',     sub: '上升趋势' },
  ],
  // 历史序列（头/板）——最后一个视为“当前”，倒数第二个视为“上一次”，上升趋势
  history: {
    values: [0, 0, 0, 1, 4],
    labels: ['第1周', '第2周', '第3周', '上一次', '当前'],
    threshold: 3,            // 虫口密度预警阈值（头/板）
    prevTime: '上周',
    currTime: '今日',
  },

  // 病情指数 × 虫口密度 联动预警（双 Y 轴）——末点对齐当前值：病情指数 16.67 / 虫口密度 4
  dual: {
    labels: ['第1周', '第2周', '第3周', '第4周', '当前'],
    di: [3.5, 6.8, 10.2, 13.5, 16.67],   // 病情指数（左轴）
    pd: [0.8, 1.6, 2.4, 3.2, 4.0],        // 虫口密度 头/板·天（右轴）
    diThreshold: 12,                       // 病情指数预警阈值（左轴刻度）
    pdThreshold: 3,                        // 虫口密度预警阈值（右轴刻度）
  },
};

// ============================================================
const $ = (s, r = document) => r.querySelector(s);
const icon = (id, cls = 'ico') => `<svg class="${cls}"><use href="#${id}"/></svg>`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 时钟
function tick() { $('#clock').textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false }); }
tick(); setInterval(tick, 1000);

// ---------- 上传黄板 ----------
let boardUp = false;
function renderUpload() {
  $('#uploads').innerHTML = `
    <div class="upload-card" id="board-card">
      <div class="uc-head">${icon(BOARD.icon)}<span>${BOARD.title}</span>
        <span class="uc-badge">未上传</span></div>
      <div class="uc-view">
        <div class="uc-hint">${icon('p-upload', 'ico big')}<span>${BOARD.hint}</span>
          <span class="uc-drop">${BOARD.dropHint}</span></div>
      </div>
      <div class="uc-caption">${BOARD.caption}</div>
      <input type="file" id="board-file" accept="image/*" hidden>
    </div>`;
  const card = $('#board-card');
  const fileInput = $('#board-file');
  card.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    if (f) loadBoardFile(f);
  });
  // 支持拖拽照片进入卡片
  ['dragenter', 'dragover'].forEach(ev => card.addEventListener(ev, e => {
    e.preventDefault(); card.classList.add('drag');
  }));
  ['dragleave', 'drop'].forEach(ev => card.addEventListener(ev, e => {
    e.preventDefault(); card.classList.remove('drag');
  }));
  card.addEventListener('drop', e => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f && /^image\//.test(f.type)) loadBoardFile(f);
  });
}
// 演示用：无论文件框里选了哪张照片（或拖入照片），卡片都显示预置的 2026034503.jfif
function showBoardPhoto(which) {
  const card = $('#board-card');
  const view = card.querySelector('.uc-view');
  let img = view.querySelector('img');
  if (!img) {
    view.innerHTML = '';
    img = document.createElement('img');
    img.alt = BOARD.title;
    view.appendChild(img);
  }
  img.src = BOARD_IMG[which];
  card.classList.add('filled');
  card.querySelector('.uc-badge').textContent = '已上传';
  boardUp = true;
  $('#analyze-btn').disabled = false;
  $('#analyze-hint').textContent = '黄板就绪，可开始分析';
}
function loadBoardFile(/* file：演示忽略实际选择的文件，统一显示预置照片 */) {
  showBoardPhoto('raw');
}

// ---------- 分析 → 结果 ----------
function analyze() {
  const btn = $('#analyze-btn');
  btn.classList.add('loading');
  btn.querySelector('span').textContent = '分析中…';
  // 分析开始：先显示原始黄板照片（重新分析时也会从头播放识别效果）
  const boardImg = $('#board-card') && $('#board-card').querySelector('.uc-view img');
  if (boardImg) boardImg.src = BOARD_IMG.raw;
  setTimeout(() => {
    btn.classList.remove('loading');
    btn.querySelector('span').textContent = '重新分析';
    // 分析完成：照片自动换成带识别框的 2026034504.jfif
    if (boardImg) boardImg.src = BOARD_IMG.analyzed;
    showResult();
    fillHistory();
    $('#result-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 1000);
}

function showResult() {
  $('#result-panel').classList.remove('is-empty');
  $('#result-body').hidden = false;
  const lvClass = { ok: 'lv-ok', mid: 'lv-mid', high: 'lv-high', crit: 'lv-crit' }[CONFIG.level] || 'lv-mid';
  const badge = $('#result-level-big');
  badge.className = 'rlb-value ' + lvClass;
  badge.textContent = CONFIG.levelText;
  $('#result-level-box').className = 'result-level-box ' + lvClass;

  $('#result-cards').innerHTML = CONFIG.cards.map((c, i) => `
    <div class="res-card ${c.accent ? 'accent' : ''}" style="animation-delay:${i * 70}ms">
      <div class="rc-label">${icon(c.icon)}${c.label}</div>
      <div class="rc-value">${c.value}<small>${c.unit || ''}</small></div>
      ${c.sub ? `<div class="rc-sub">${c.sub}</div>` : ''}
    </div>`).join('');

  $('#rm-tag').textContent = CONFIG.levelText;
  requestAnimationFrame(() => { $('#rm-fill').style.left = clamp(CONFIG.meter, 0, 100) + '%'; });
}

// ---------- 历史数据 ----------
function fillHistory() {
  const h = CONFIG.history;
  const vals = h.values;
  const curr = vals[vals.length - 1];
  const prev = vals.length >= 2 ? vals[vals.length - 2] : curr;
  $('#hc-prev').innerHTML = `${prev}<small>头/板</small>`;
  $('#hc-curr').innerHTML = `${curr}<small>头/板</small>`;
  $('#hc-prev-time').textContent = h.prevTime || '上一次';
  $('#hc-curr-time').textContent = h.currTime || '今日';

  const delta = prev ? Math.round((curr - prev) / prev * 100) : 0;
  const arrow = $('#hist-arrow');
  const up = curr >= prev;
  arrow.classList.toggle('down', !up);
  arrow.querySelector('use').setAttribute('href', up ? '#p-trend-up' : '#p-trend-down');
  $('#hist-delta').textContent = (delta >= 0 ? '+' : '') + delta + '%';
}

// ---------- canvas 曲线 ----------
function drawChart(animate = true) {
  const wrap = $('#chart-wrap');
  wrap.hidden = false;
  const cv = $('#chart-canvas');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const padL = 56, padR = 28, padT = 26, padB = 42;
  const h = CONFIG.history;
  const vals = h.values.slice();
  const labels = h.labels || vals.map((_, i) => 'T' + (i + 1));
  const n = vals.length;
  const maxV = Math.max(...vals) * 1.15;
  const minV = 0;

  const X = i => padL + (W - padL - padR) * (n === 1 ? 0.5 : i / (n - 1));
  const Y = v => padT + (H - padT - padB) * (1 - (v - minV) / (maxV - minV));

  function frame(p) {
    ctx.clearRect(0, 0, W, H);

    // 网格 + Y 轴刻度
    ctx.strokeStyle = 'rgba(31,120,70,0.12)';
    ctx.fillStyle = '#7c9184';
    ctx.font = '12px system-ui';
    ctx.lineWidth = 1;
    const steps = 4;
    for (let s = 0; s <= steps; s++) {
      const v = minV + (maxV - minV) * s / steps;
      const y = Y(v);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.fillText(Math.round(v), 10, y + 4);
    }
    // X 轴标签
    ctx.textAlign = 'center';
    labels.forEach((lb, i) => ctx.fillText(lb, X(i), H - padB + 22));
    ctx.textAlign = 'start';

    // 预警阈值线（虫口密度）
    if (h.threshold != null && h.threshold <= maxV) {
      const ty = Y(h.threshold);
      ctx.save();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(padL, ty); ctx.lineTo(W - padR, ty); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 12px system-ui';
      ctx.fillText('预警阈值 ' + h.threshold, padL + 6, ty - 6);
      ctx.restore();
    }

    // 可见点数（动画：逐段延伸）
    const total = n - 1;
    const grow = total * p;
    const full = Math.floor(grow);
    const frac = grow - full;

    // 面积填充
    const grad = ctx.createLinearGradient(0, padT, 0, H - padB);
    grad.addColorStop(0, 'rgba(31,157,85,0.28)');
    grad.addColorStop(1, 'rgba(31,157,85,0.02)');
    ctx.beginPath();
    ctx.moveTo(X(0), Y(vals[0]));
    for (let i = 1; i <= full; i++) ctx.lineTo(X(i), Y(vals[i]));
    if (full < total) {
      const xa = X(full), ya = Y(vals[full]);
      const xb = X(full + 1), yb = Y(vals[full + 1]);
      ctx.lineTo(xa + (xb - xa) * frac, ya + (yb - ya) * frac);
    }
    const lastX = full < total ? X(full) + (X(full + 1) - X(full)) * frac : X(total);
    ctx.lineTo(lastX, H - padB);
    ctx.lineTo(X(0), H - padB);
    ctx.closePath();
    ctx.fillStyle = grad; ctx.fill();

    // 折线
    ctx.beginPath();
    ctx.moveTo(X(0), Y(vals[0]));
    for (let i = 1; i <= full; i++) ctx.lineTo(X(i), Y(vals[i]));
    if (full < total) {
      const xa = X(full), ya = Y(vals[full]);
      const xb = X(full + 1), yb = Y(vals[full + 1]);
      ctx.lineTo(xa + (xb - xa) * frac, ya + (yb - ya) * frac);
    }
    ctx.strokeStyle = '#1f9d55'; ctx.lineWidth = 3;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(31,157,85,0.35)'; ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 数据点 + 数值
    for (let i = 0; i <= full; i++) {
      const x = X(i), y = Y(vals[i]);
      const isLast = i === n - 1;
      ctx.beginPath(); ctx.arc(x, y, isLast ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = isLast ? '#dc2626' : '#16904a';
      ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = isLast ? '#dc2626' : '#17301f';
      ctx.font = (isLast ? 'bold ' : '') + '13px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(vals[i], x, y - 12);
      ctx.textAlign = 'start';
    }

    if (p < 1) requestAnimationFrame(() => frame(Math.min(1, p + 0.045)));
  }
  frame(animate ? 0 : 1);
}

function onChartBtn() {
  $('#chart-hint').textContent = '虫口密度随时间上升，需加强防控';
  drawChart(true);
  $('#chart-wrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ---------- 双 Y 轴联动趋势图（病情指数 × 虫口密度） ----------
function drawDual(animate = true) {
  const cv = $('#dual-canvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const padL = 56, padR = 62, padT = 30, padB = 44;
  const d = CONFIG.dual;
  const n = d.di.length;
  const labels = d.labels || d.di.map((_, i) => 'T' + (i + 1));

  const diMax = Math.max(...d.di, d.diThreshold) * 1.18;
  const pdMax = Math.max(...d.pd, d.pdThreshold) * 1.18;

  const X = i => padL + (W - padL - padR) * (n === 1 ? 0.5 : i / (n - 1));
  const Ydi = v => padT + (H - padT - padB) * (1 - v / diMax);
  const Ypd = v => padT + (H - padT - padB) * (1 - v / pdMax);

  const C_DI = '#e2571a', C_PD = '#1f9d55', C_TH = '#dc2626', GRID = 'rgba(31,120,70,0.12)';

  function poly(YFN, arr, upto, frac, total) {
    ctx.beginPath();
    ctx.moveTo(X(0), YFN(arr[0]));
    for (let i = 1; i <= upto; i++) ctx.lineTo(X(i), YFN(arr[i]));
    if (upto < total) {
      const xa = X(upto), ya = YFN(arr[upto]);
      const xb = X(upto + 1), yb = YFN(arr[upto + 1]);
      ctx.lineTo(xa + (xb - xa) * frac, ya + (yb - ya) * frac);
    }
  }

  function frame(p) {
    ctx.clearRect(0, 0, W, H);

    // 网格 + 左右轴刻度
    ctx.font = '12px system-ui'; ctx.lineWidth = 1;
    const steps = 4;
    for (let s = 0; s <= steps; s++) {
      const y = padT + (H - padT - padB) * s / steps;
      ctx.strokeStyle = GRID;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      const dv = diMax * (1 - s / steps), pv = pdMax * (1 - s / steps);
      ctx.textAlign = 'right'; ctx.fillStyle = C_DI;
      ctx.fillText(dv.toFixed(0), padL - 8, y + 4);
      ctx.textAlign = 'left'; ctx.fillStyle = C_PD;
      ctx.fillText(pv.toFixed(1), W - padR + 8, y + 4);
    }
    // 轴标题
    ctx.fillStyle = C_DI; ctx.textAlign = 'left';
    ctx.fillText('病情指数', padL - 46, padT - 12);
    ctx.fillStyle = C_PD; ctx.textAlign = 'right';
    ctx.fillText('头/板·天', W - padR + 46, padT - 12);
    // X 标签
    ctx.fillStyle = '#7c9184'; ctx.textAlign = 'center';
    labels.forEach((lb, i) => ctx.fillText(lb, X(i), H - padB + 22));
    ctx.textAlign = 'start';

    // 预警阈值线（左轴病情指数阈值）
    const thY = Ydi(d.diThreshold);
    ctx.setLineDash([7, 5]); ctx.strokeStyle = C_TH; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(padL, thY); ctx.lineTo(W - padR, thY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C_TH; ctx.font = 'bold 11.5px system-ui'; ctx.textAlign = 'left';
    ctx.fillText('预警阈值 ' + d.diThreshold, padL + 6, thY - 6);
    ctx.textAlign = 'start'; ctx.font = '12px system-ui';

    const total = n - 1, grow = total * p, full = Math.floor(grow), frac = grow - full;

    // 虫口密度线（右轴，绿）
    poly(Ypd, d.pd, full, frac, total);
    ctx.strokeStyle = C_PD; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(31,157,85,.3)'; ctx.shadowBlur = 6; ctx.stroke(); ctx.shadowBlur = 0;
    // 病情指数线（左轴，橙）
    poly(Ydi, d.di, full, frac, total);
    ctx.strokeStyle = C_DI; ctx.lineWidth = 3; ctx.stroke();

    // 数据点 + 末点数值高亮
    for (let i = 0; i <= full; i++) {
      // 虫口密度
      let x = X(i), y = Ypd(d.pd[i]), last = i === n - 1;
      ctx.beginPath(); ctx.arc(x, y, last ? 6 : 4, 0, 7); ctx.fillStyle = C_PD; ctx.fill();
      ctx.lineWidth = 2.2; ctx.strokeStyle = '#fff'; ctx.stroke();
      // 病情指数
      y = Ydi(d.di[i]);
      ctx.beginPath(); ctx.arc(x, y, last ? 6 : 4, 0, 7); ctx.fillStyle = C_DI; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.stroke();
      if (last) {
        ctx.textAlign = 'center'; ctx.font = 'bold 13px system-ui';
        ctx.fillStyle = C_DI; ctx.fillText(d.di[i], x, Ydi(d.di[i]) - 12);
        ctx.fillStyle = C_PD; ctx.fillText(d.pd[i], x, Ypd(d.pd[i]) + 22);
        ctx.textAlign = 'start';
      }
    }
    if (p < 1) requestAnimationFrame(() => frame(Math.min(1, p + 0.04)));
  }
  frame(animate ? 0 : 1);
}

// ---------- 关联曲线（输入 病情指数 × 虫口密度 → 拟合 + 风险研判） ----------
function drawCorr() {
  const diIn = parseFloat($('#corr-di').value);
  const pdIn = parseFloat($('#corr-pd').value);
  const hint = $('#corr-hint');
  if (isNaN(diIn) || isNaN(pdIn) || diIn < 0 || pdIn < 0) {
    hint.textContent = '请输入有效的病情指数与虫口密度数值';
    hint.style.color = 'var(--err)';
    $('#corr-wrap').hidden = true;
    $('#corr-risk').hidden = true;
    return;
  }
  hint.style.color = '';
  hint.textContent = `已生成关联曲线：病情指数 ${diIn} · 虫口密度 ${pdIn} 头/板·天`;

  // 以 CONFIG.dual 历史序列为样本，线性回归 PD = a·DI + b
  const xs = CONFIG.dual.di.slice(), ys = CONFIG.dual.pd.slice();
  const n = Math.min(xs.length, ys.length);
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const a = den ? num / den : 0;        // 斜率
  const b = my - a * mx;                 // 截距
  const predPd = a * diIn + b;           // 由病情指数预测的虫口密度
  const deviate = pdIn - predPd;         // 实际值偏离回归线

  // 风险研判
  const diTh = CONFIG.dual.diThreshold, pdTh = CONFIG.dual.pdThreshold;
  const diOver = diIn >= diTh, pdOver = pdIn >= pdTh;
  let level, lvClass, color, msg;
  if (diOver && pdOver) {
    level = '高风险'; lvClass = 'lv-err'; color = '#dc2626';
    msg = `虫口密度 ${pdIn} 头/板·天与病情指数 ${diIn} 均超预警阈值（${pdTh}/${diTh}），二者呈显著正相关，建议立即启动综合防控：释放丽蚜小蜂 + 喷施苦参碱，并加密黄板监测。`;
  } else if (diOver || pdOver) {
    level = '中风险'; lvClass = 'lv-warn'; color = '#e08a00';
    msg = `${diOver ? '病情指数' : '虫口密度'}已超阈值，另一指标接近临界，虫害与病害存在联动迹象，建议加强田间巡查并预备生物防治物资。`;
  } else {
    level = '低风险'; lvClass = 'lv-ok'; color = '#16a34a';
    msg = `虫口密度 ${pdIn} 头/板·天与病情指数 ${diIn} 均处于安全区间，关联性弱，维持常规监测即可。`;
  }
  let devMsg = '';
  if (Math.abs(deviate) > 0.5) {
    devMsg = deviate > 0
      ? `实际虫口密度高于病情指数推算值（${predPd.toFixed(1)}），虫害压力相对突出。`
      : `实际虫口密度低于病情指数推算值（${predPd.toFixed(1)}），病害压力相对突出。`;
  }

  // 画关联曲线
  const wrap = $('#corr-wrap');
  wrap.hidden = false;
  const cv = $('#corr-canvas');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const padL = 60, padR = 30, padT = 26, padB = 46;
  const maxX = Math.max(...xs, diIn, diTh, 1) * 1.18;
  const maxY = Math.max(...ys, pdIn, predPd, pdTh, 1) * 1.25;
  const PX = v => padL + (W - padL - padR) * (v / maxX);
  const PY = v => padT + (H - padT - padB) * (1 - v / maxY);
  const C_DI = '#e2571a', C_PD = '#1f9d55', C_TH = '#dc2626', C_FIT = '#0ea5a3', GRID = 'rgba(31,120,70,0.12)';

  ctx.clearRect(0, 0, W, H);
  ctx.font = '12px system-ui'; ctx.lineWidth = 1;
  const steps = 4;
  for (let s = 0; s <= steps; s++) {
    const y = padT + (H - padT - padB) * s / steps;
    ctx.strokeStyle = GRID;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    const xv = maxX * (1 - s / steps), yv = maxY * (1 - s / steps);
    ctx.textAlign = 'right'; ctx.fillStyle = C_DI;
    ctx.fillText(xv.toFixed(0), padL - 8, y + 4);
    ctx.textAlign = 'left'; ctx.fillStyle = C_PD;
    ctx.fillText(yv.toFixed(1), W - padR + 8, y + 4);
  }
  ctx.fillStyle = C_DI; ctx.textAlign = 'left';
  ctx.fillText('病情指数', padL - 50, padT - 12);
  ctx.fillStyle = C_PD; ctx.textAlign = 'right';
  ctx.fillText('头/板·天', W - padR + 50, padT - 12);
  ctx.textAlign = 'start';

  // 阈值线（DI 竖线 + PD 横线）
  if (diTh <= maxX) {
    const tx = PX(diTh);
    ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(220,38,38,.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(tx, padT); ctx.lineTo(tx, H - padB); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C_TH; ctx.font = 'bold 11px system-ui';
    ctx.fillText('DI 阈值 ' + diTh, tx + 4, padT + 12);
  }
  if (pdTh <= maxY) {
    const ty = PY(pdTh);
    ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(220,38,38,.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(padL, ty); ctx.lineTo(W - padR, ty); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C_TH; ctx.font = 'bold 11px system-ui';
    ctx.fillText('PD 阈值 ' + pdTh, padL + 6, ty - 5);
  }

  // 回归线 PD = a·DI + b（虚线表示拟合趋势）
  ctx.strokeStyle = C_FIT; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.setLineDash([3, 5]);
  ctx.beginPath(); ctx.moveTo(PX(0), PY(b)); ctx.lineTo(PX(maxX), PY(a * maxX + b)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = C_FIT; ctx.font = '12px system-ui'; ctx.textAlign = 'right';
  ctx.fillText('关联趋势 y=' + a.toFixed(2) + 'x' + (b >= 0 ? '+' : '') + b.toFixed(2),
    W - padR - 6, PY(a * maxX + b) - 8);
  ctx.textAlign = 'start';

  // 样本散点
  for (let i = 0; i < n; i++) {
    ctx.beginPath(); ctx.arc(PX(xs[i]), PY(ys[i]), 4.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(31,157,85,.75)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
  }
  // 输入点（高亮）与回归预测点
  ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(220,38,38,.55)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(PX(diIn), PY(pdIn)); ctx.lineTo(PX(diIn), PY(predPd)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(PX(diIn), PY(predPd), 5, 0, Math.PI * 2);
  ctx.fillStyle = C_FIT; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.beginPath(); ctx.arc(PX(diIn), PY(pdIn), 8, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = color; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(`(${diIn}, ${pdIn})`, PX(diIn), PY(pdIn) - 14);
  ctx.textAlign = 'start';

  // 风险提示
  const risk = $('#corr-risk');
  risk.hidden = false;
  risk.className = 'corr-risk ' + lvClass;
  risk.innerHTML = `
    <div class="cr-head"><svg class="ico"><use href="#p-alert"/></svg>
      <span class="cr-level">${level}</span><span class="cr-title">关联风险提示</span></div>
    <p class="cr-text">${msg}</p>
    ${devMsg ? `<p class="cr-text">${devMsg}</p>` : ''}
    <p class="cr-meta">关联模型：虫口密度 ≈ ${a.toFixed(2)} × 病情指数 ${b >= 0 ? '+' : '-'} ${Math.abs(b).toFixed(2)}（基于 ${n} 期历史样本拟合）</p>`;

  wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ---------- 报告（已删除该版块，保留空函数避免外部报错） ----------
const REPORT = { html: '' };
function renderReport() {}

// ---------- 虫口密度连续上升警告弹窗（按 N 唤出） ----------
function toggleAlert(force) {
  const mask = $('#alert-mask');
  if (!mask) return;
  const show = force !== undefined ? force : mask.hidden;
  mask.hidden = !show;
}
function buildAlert() {
  const vals = CONFIG.history.values.slice();
  // 判断“连续三次上升”：取末四位，逐级递增
  let rising = false;
  if (vals.length >= 4) {
    const a = vals[vals.length - 4], b = vals[vals.length - 3],
      c = vals[vals.length - 2], d = vals[vals.length - 1];
    rising = (d > c) && (c > b) && (b > a);
  }
  const msg = '虫口密度已连续三次数值上升，应立即开展防控措施。';
  const detail = rising
    ? `近期密度序列：${vals.slice(-4).join(' → ')} 头/板，呈持续上升趋势，请释放丽蚜小蜂、加密黄板监测并喷施苦参碱。`
    : `当前密度 ${vals[vals.length - 1]} 头/板，请关注虫情发展并加强田间巡查。`;
  $('#alert-msg').textContent = msg;
  $('#alert-detail').textContent = detail;
  // 始终为红色警告；数据确实连续上升时强化高亮
  const box = $('#alert-box');
  box.classList.add('err');
  box.classList.toggle('warn', false);
}

// ---------- 隐蔽预设面板（Shift + D） ----------
function toggleCfg(force) {
  const mask = $('#cfg-mask');
  const show = force !== undefined ? force : mask.hidden;
  if (show) {
    $('#cfg-curr').value = CONFIG.history.values[CONFIG.history.values.length - 1];
    $('#cfg-prev').value = CONFIG.history.values[CONFIG.history.values.length - 2] ?? '';
    $('#cfg-series').value = CONFIG.history.values.join(',');
    $('#cfg-level').value = CONFIG.level;
    $('#cfg-di').value = CONFIG.dual.di[CONFIG.dual.di.length - 1];
    $('#cfg-pd').value = CONFIG.dual.pd[CONFIG.dual.pd.length - 1];
    $('#cfg-di-series').value = CONFIG.dual.di.join(',');
    $('#cfg-pd-series').value = CONFIG.dual.pd.join(',');
    mask.hidden = false;
    setTimeout(() => $('#cfg-curr').focus(), 30);
  } else {
    mask.hidden = true;
  }
}
function applyCfg() {
  const seriesRaw = $('#cfg-series').value.trim();
  const currIn = $('#cfg-curr').value.trim();
  const prevIn = $('#cfg-prev').value.trim();
  const old = CONFIG.history.values.slice();

  // 判断「当前/上一次」两个框是否被手动改过（与现序列末两位不同）
  const oldCurr = old[old.length - 1];
  const oldPrev = old[old.length - 2];
  const currChanged = currIn !== '' && Number(currIn) !== oldCurr;
  const prevChanged = prevIn !== '' && Number(prevIn) !== oldPrev;

  let vals;
  if (currChanged || prevChanged) {
    // —— 直接改「上一次 / 当前」：替换序列末两位，保留前面的历史点 ——
    vals = old.slice(0, Math.max(0, old.length - 2));   // 更早的历史
    const p = prevIn !== '' ? Number(prevIn) : oldPrev;
    const c = currIn !== '' ? Number(currIn) : oldCurr;
    if (!isNaN(p)) vals.push(p);
    if (!isNaN(c)) vals.push(c);
  } else if (seriesRaw) {
    // —— 只动了序列框：以整条序列为准 ——
    vals = seriesRaw.split(/[,，\s]+/).map(Number).filter(v => !isNaN(v));
  } else {
    vals = old;
  }
  if (vals.length) {
    CONFIG.history.values = vals;
    // 标签长度自适应
    const n = vals.length;
    const base = ['第1周', '第2周', '第3周', '第4周', '第5周', '第6周'];
    CONFIG.history.labels = vals.map((_, i) =>
      i === n - 1 ? '当前' : (i === n - 2 ? '上一次' : (base[i] || 'T' + (i + 1))));
    // 同步结果卡里的黄板诱集量与较上一次
    const curr = vals[n - 1], prev = vals[n - 2] ?? curr;
    const bd = CONFIG.cards.find(c => c.key === 'density'); if (bd) bd.value = String(curr);
    const tr = CONFIG.cards.find(c => c.key === 'trend');
    if (tr) { const d = prev ? Math.round((curr - prev) / prev * 100) : 0; tr.value = (d >= 0 ? '+' : '') + d; tr.sub = d >= 0 ? '上升趋势' : '下降趋势'; }
  }
  const lv = $('#cfg-level').value.trim();
  if (['ok', 'mid', 'high', 'crit'].includes(lv)) {
    CONFIG.level = lv;
    CONFIG.levelText = { ok: '轻微发生', mid: '中等发生', high: '偏重发生', crit: '严重发生' }[lv];
    CONFIG.meter = { ok: 20, mid: 52, high: 74, crit: 92 }[lv];
  }
  // 联动预警指标：病情指数 / 虫口密度
  //   · 「历史序列」框：整条曲线的历史数值（逗号分隔，末位=当前）
  //   · 「当前值」框：只改末位（优先级高于序列末位）
  const parseSeries = raw => raw.trim()
    ? raw.trim().split(/[,，\s]+/).map(Number).filter(v => !isNaN(v))
    : null;
  const diSeries = parseSeries($('#cfg-di-series').value);
  const pdSeries = parseSeries($('#cfg-pd-series').value);
  if (diSeries && diSeries.length) CONFIG.dual.di = diSeries;
  if (pdSeries && pdSeries.length) CONFIG.dual.pd = pdSeries;

  const diIn = $('#cfg-di').value.trim(), pdIn = $('#cfg-pd').value.trim();
  if (diIn !== '' && !isNaN(Number(diIn))) {
    CONFIG.dual.di[CONFIG.dual.di.length - 1] = Number(diIn);
  }
  if (pdIn !== '' && !isNaN(Number(pdIn))) {
    CONFIG.dual.pd[CONFIG.dual.pd.length - 1] = Number(pdIn);
  }

  // 两条曲线点数对齐（以较长者为准补齐末位，避免双轴错位）
  const dn = Math.max(CONFIG.dual.di.length, CONFIG.dual.pd.length);
  while (CONFIG.dual.di.length < dn) CONFIG.dual.di.push(CONFIG.dual.di[CONFIG.dual.di.length - 1] ?? 0);
  while (CONFIG.dual.pd.length < dn) CONFIG.dual.pd.push(CONFIG.dual.pd[CONFIG.dual.pd.length - 1] ?? 0);
  // X 轴标签随点数自适应（末位固定为“当前”）
  const dualBase = ['第1周', '第2周', '第3周', '第4周', '第5周', '第6周'];
  CONFIG.dual.labels = CONFIG.dual.di.map((_, i) =>
    i === dn - 1 ? '当前' : (dualBase[i] || 'T' + (i + 1)));

  // 顶部联动卡片同步为最新的“当前值”
  $('#lc-di').textContent = CONFIG.dual.di[dn - 1];
  $('#lc-pd').innerHTML = CONFIG.dual.pd[dn - 1] + '<small>头/板·天</small>';
  toggleCfg(false);
  // 历史对比区：无需上传黄板/无需点分析，改完立即刷新
  fillHistory();
  // 联动双轴图：改完立即重画
  drawDual(true);
  // 结果卡片：仅在已经点过“开始分析”后才同步（避免未分析就弹出结果）
  if (!$('#result-panel').classList.contains('is-empty')) showResult();
  if (!$('#chart-wrap').hidden) drawChart(true);
}

// ============================================================
// 6) SVG 历史趋势图（24h 虫口密度 / 病情指数）
// ============================================================
const SVG_CHART_DATA = {
  density: {
    label: '虫口密度', unit: '头/板·天', color: '#1f9d55',
    points: [
      {t:'00:00', v: 1.2}, {t:'02:00', v: 1.0}, {t:'04:00', v: 0.9},
      {t:'06:00', v: 1.5}, {t:'08:00', v: 2.8}, {t:'10:00', v: 3.5},
      {t:'12:00', v: 4.2}, {t:'14:00', v: 4.8}, {t:'16:00', v: 4.5},
      {t:'18:00', v: 3.8}, {t:'20:00', v: 3.2}, {t:'22:00', v: 2.5}
    ]
  },
  disease: {
    label: '病情指数', unit: 'DI', color: '#e2571a',
    points: [
      {t:'00:00', v: 8.2}, {t:'02:00', v: 7.8}, {t:'04:00', v: 7.5},
      {t:'06:00', v: 9.0}, {t:'08:00', v: 11.5}, {t:'10:00', v: 13.2},
      {t:'12:00', v: 14.8}, {t:'14:00', v: 16.1}, {t:'16:00', v: 15.5},
      {t:'18:00', v: 14.0}, {t:'20:00', v: 12.5}, {t:'22:00', v: 11.0}
    ]
  }
};

const svgChartState = { metric: 'density' };

function chartSvg(points, color, height) {
  if (!points || !points.length) return `<div class="chart-empty">暂无数据</div>`;
  const W = 900, H = height || 220, L = 48, R = 16, T = 18, B = 34;
  const vals = points.map(p => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1;
  lo -= pad; hi += pad;
  const x = i => L + i * (W - L - R) / Math.max(1, points.length - 1);
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const area = `${line}L${x(points.length - 1).toFixed(1)},${H - B}L${L},${H - B}Z`;
  let grid = '', labels = '';
  for (let k = 0; k <= 3; k++) {
    const v = hi - (hi - lo) * k / 3;
    const yy = y(v).toFixed(1);
    grid += `<line class="chart-grid" x1="${L}" y1="${yy}" x2="${W - R}" y2="${yy}"/>`;
    labels += `<text class="chart-txt" x="${L - 6}" y="${yy}" text-anchor="end" dominant-baseline="middle">${Math.round(v * 10) / 10}</text>`;
  }
  // X 轴标签（隔点显示）
  const step = Math.max(1, Math.floor(points.length / 6));
  points.forEach((p, i) => {
    if (i === 0 || i === points.length - 1 || i % step === 0) {
      labels += `<text class="chart-txt" x="${x(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${p.t}</text>`;
    }
  });
  const gid = 'chart-grad-' + color.replace('#','');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img">
  <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${color}" stop-opacity=".32"/>
    <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
  </linearGradient></defs>
  ${grid}<path class="chart-area" fill="url(#${gid})" d="${area}"/>
  <path class="chart-line ${color === '#e2571a' ? 'di' : 'pd'}" d="${line}"/>${labels}
</svg>`;
}

function renderSvgChart() {
  const data = SVG_CHART_DATA[svgChartState.metric];
  const box = $('#svg-chart');
  const tabs = $('#svg-tabs');
  const ids = Object.keys(SVG_CHART_DATA);
  tabs.innerHTML = ids.map(id => {
    const d = SVG_CHART_DATA[id];
    return `<button class="tab" role="tab" aria-selected="${id === svgChartState.metric}" data-metric="${id}">${d.label}</button>`;
  }).join('');
  box.innerHTML = chartSvg(data.points, data.color, 220);
}

// ============================================================
// 7) 自动防控记录（本地预置 + 可选后端智能体分析）
// ============================================================
const AUTO_NOTES = [
  {
    id: 7, ts: Date.now() / 1000 - 300,
    summary: '烟粉虱虫口密度达 4.8 头/板·天，超预警阈值 3',
    tag: 'err', tagText: '严重',
    analysis: '## 虫口密度超标分析\n\n**触发原因**：夜间白粉虱活动高峰期，24h 累计诱集量达 **4.8 头/板·天**，超过预警阈值 3。\n\n**建议措施**：\n- 立即启动 **防虫网** 隔离\n- 释放 **丽蚜小蜂** 进行生物防治\n- 喷施 **0.3% 苦参碱** 水剂\n\n> 预计 72 小时内可将虫口密度控制在安全水位。'
  },
  {
    id: 6, ts: Date.now() / 1000 - 1800,
    summary: '病情指数持续上升至 16.1，启动预防性防治',
    tag: 'warn', tagText: '预警',
    analysis: '## 病情指数预警分析\n\n**当前状态**：DI=16.1，处于偏重发生区间。\n\n**发展趋势**：\n- 近 6 小时 +2.3\n- 病斑扩展速率加快\n\n**自动响应**：已启动预防性 **喷施杀菌剂**。建议增加田间巡查频率，重点关注中下部叶片。'
  },
  {
    id: 5, ts: Date.now() / 1000 - 3600,
    summary: '昼夜温差大，启动环境调控：开启通风 + 保温',
    tag: 'info', tagText: '环境',
    analysis: '## 环境自动调控\n\n**触件**：夜间温度降至 12°C 以下，湿度 85%+。\n\n**自动动作**：\n- 开启 **顶窗通风** 30 分钟\n- 启动 **环流风扇** 持续运行\n- 关闭 **侧帘保温**\n\n**效果**：预计可将夜间湿度降至 75% 以下，降低病害扩散风险。'
  },
  {
    id: 4, ts: Date.now() / 1000 - 7200,
    summary: '检测到天敌昆虫活动，暂停化学防治',
    tag: 'ok', tagText: '生态',
    analysis: '## 生态友好防控\n\n**识别结果**：黄板上检测到 **丽蚜小蜂**（益虫）12 只。\n\n**决策**：\n- 自动暂停化学农药喷洒计划\n- 保护天敌昆虫繁殖环境\n- 加强生物防治力度\n\n**建议**：保持当前生态调控策略，预计 5-7 天后天敌种群可有效控制烟粉虱。'
  },
  {
    id: 3, ts: Date.now() / 1000 - 10800,
    summary: '虫口密度回落至安全阈值以下，解除警报',
    tag: 'ok', tagText: '恢复',
    analysis: '## 防控成效评估\n\n**当前状态**：\n- 虫口密度：**2.1 头/板·天**（↓ 56%）\n- 病情指数：**8.3**（↓ 24%）\n\n**评估**：综合防控方案有效，虫害得到有效控制。建议继续监测 48 小时，确认无反弹后可解除预警。'
  },
  {
    id: 2, ts: Date.now() / 1000 - 14400,
    summary: '预防性释放寄生蜂，加强生物防治',
    tag: 'info', tagText: '预防',
    analysis: '## 生物防治行动\n\n**执行动作**：释放 **丽蚜小蜂 5000 头/亩**\n\n**时机**：清晨 6:00，温度 18-22°C，湿度适宜\n\n**预期效果**：2-3 周内可将粉虱种群压低 60-70%，且无化学残留。'
  },
  {
    id: 1, ts: Date.now() / 1000 - 18000,
    summary: '首次检测到烟粉虱入侵，启动监测预警',
    tag: 'warn', tagText: '初始',
    analysis: '## 虫害首次发现\n\n**检测结果**：黄板首次诱集到 **烟粉虱** 成虫 3 头。\n\n**等级**：初级预警（虫口密度 < 1 头/板·天）\n\n**响应**：\n- 加密黄板监测点（由 5 块增至 10 块）\n- 每日巡查频率提高\n- 准备生物防治物资\n\n**风险评估**：尚处于虫害早期，积极干预可有效遏制扩散。'
  }
];

function renderNotes() {
  const ul = $('#notes');
  $('#notes-note').textContent = AUTO_NOTES.length ? `${AUTO_NOTES.length} 条记录` : '';
  ul.innerHTML = AUTO_NOTES.map(n => {
    const d = new Date(n.ts * 1000);
    const t = `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
    return `<li class="note" data-note="${n.id}">
  <div class="note-head">
    <span class="note-time">${t}</span>
    <span class="note-sum">${n.summary}</span>
    <span class="note-tag ${n.tag}">${n.tagText}</span>
  </div>
  <div class="note-body" hidden>${md(n.analysis)}</div>
</li>`;
  }).join('');
}

function onNoteClick(ev) {
  const li = ev.target.closest('.note');
  if (!li) return;
  const body = $('.note-body', li);
  body.hidden = !body.hidden;
}

// ============================================================
// Markdown 渲染（智能体输出 — 先转义再解析防 XSS）
// ============================================================
function md(src) {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  let para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inlineMd(para.join(' '))}</p>`); para = []; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^```/.test(line.trim())) { flushPara(); out.push(inCode ? '</code></pre>' : '<pre><code>'); inCode = !inCode; continue; }
    if (inCode) { out.push(escMd(raw) + '\n'); continue; }
    if (!line.trim()) { flushPara(); continue; }
    let m;
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { flushPara(); out.push(`<h3>${inlineMd(m[2])}</h3>`); }
    else if (/^([-*_])\1{2,}$/.test(line.trim())) { flushPara(); out.push('<hr>'); }
    else if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) { flushPara(); out.push(`<ul><li>${inlineMd(m[1])}</li></ul>`); }
    else if ((m = line.match(/^\s*>\s?(.*)$/))) { flushPara(); out.push(`<blockquote>${inlineMd(m[1])}</blockquote>`); }
    else { para.push(line.trim()); }
  }
  if (inCode) out.push('</code></pre>');
  flushPara();
  return out.join('');
}
function escMd(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function inlineMd(s) {
  return escMd(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
}

// ============================================================
// 顶栏徽章：模拟实时监测状态
// ============================================================
function renderTopBadges() {
  const modeBadge = $('#mode-badge');
  const modeText = $('#mode-text');
  modeBadge.className = 'badge badge-live';
  modeText.textContent = '实时监测中';
  const ageBadge = $('#age-badge');
  const ageText = $('#age-text');
  let age = 0;
  ageBadge.className = 'badge badge-live';
  const updateAge = () => {
    age++;
    ageText.textContent = `${age}s 前更新`;
  };
  updateAge();
  setInterval(updateAge, 5000);
}

// ---------- init ----------
renderUpload();
fillHistory();
drawDual(true);
renderSvgChart();
renderNotes();
renderTopBadges();

// 关联曲线默认值预填（取当前病情指数 / 虫口密度末位）
$('#corr-di').value = CONFIG.dual.di[CONFIG.dual.di.length - 1];
$('#corr-pd').value = CONFIG.dual.pd[CONFIG.dual.pd.length - 1];

$('#analyze-btn').addEventListener('click', analyze);
$('#chart-btn').addEventListener('click', onChartBtn);
$('#cfg-apply').addEventListener('click', applyCfg);
$('#corr-btn').addEventListener('click', drawCorr);
$('#svg-tabs').addEventListener('click', ev => {
  const t = ev.target.closest('.tab');
  if (!t) return;
  svgChartState.metric = t.dataset.metric;
  renderSvgChart();
});
$('#notes').addEventListener('click', onNoteClick);
$('#alert-close')?.addEventListener('click', () => toggleAlert(false));
window.addEventListener('keydown', e => {
  if (e.shiftKey && (e.key === 'D' || e.key === 'd')) { e.preventDefault(); toggleCfg(); }
  if (e.key === 'Escape') { toggleCfg(false); toggleAlert(false); }
  if (e.key === 'Enter' && !$('#cfg-mask').hidden) applyCfg();
  if (e.key === 'Enter' && $('#cfg-mask').hidden &&
      (document.activeElement === $('#corr-di') || document.activeElement === $('#corr-pd'))) {
    e.preventDefault(); drawCorr();
  }
  // 按 N 唤出虫口密度连续上升警告弹窗
  if (!e.shiftKey && !e.ctrlKey && !e.altKey && (e.key === 'n' || e.key === 'N')) {
    e.preventDefault();
    buildAlert();
    toggleAlert(true);
  }
});
