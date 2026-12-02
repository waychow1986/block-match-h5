/* 每日挑战界面原型：数据写死、只在内存中，不连后端、不写浏览器存储。
 * 交换只是示意（不按真实规则消除），用来点出各画面与状态。 */
(function () {
  'use strict';

  // ---------- 写死的数据 ----------
  var COLOR_NAMES = ['红', '黄', '绿', '蓝', '紫', '橙'];
  var DAILY = { colors: 5, moves: 22, target: 2500 }; // 意图：固定相当于闯关第 5 关
  var GAINS = [60, 90, 120, 240, 60, 180, 90, 300]; // 示意交换的固定得分序列

  // 闯关：与现状相同的参数（第 L 关）
  function levelParams(L) {
    return {
      colors: L <= 5 ? 5 : 6,
      moves: Math.max(20, 32 - 2 * L),
      target: L <= 5 ? 1250 + 250 * L : 1850 + 150 * L,
    };
  }

  var TBD = {
    R1: '已定 R1：达到目标分数后本局立即结束（与闯关一致）',
    R2: '已定 R2：结束提示层内容与按钮',
    R3: '已定 R3：每日挑战信息栏与状态卡的内容',
    R4: '已定 R4：今天最好成绩每走一步立即更新',
    R5: '已定 R5：一局中途不提供“重新开始”',
    R6: '已定 R6：页签上的今日状态标记',
    R7: '已定 R7：跨过 0 点时页面何时换成新的一天',
    R8: '已定 R8：每日挑战模式下的说明文字',
    R9: '已定 R9：打开或刷新页面默认进入闯关',
  };
  function tbd(id) {
    return '<span class="tbd" title="' + TBD[id] + '（产品负责人第 2 轮确认）">已定 ' + id + '</span>';
  }

  // ---------- 日期 ----------
  var today = new Date(2026, 11, 2); // 模拟的设备本地日期
  function key(d) {
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function addDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }
  function label(d) {
    return d.getMonth() + 1 + '月' + d.getDate() + '日';
  }

  // ---------- 棋盘（同一日期得到同一棋盘） ----------
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var nextId = 0;
  function makeGrid(seed, colors) {
    var rnd = mulberry32(seed);
    var g = [];
    for (var r = 0; r < 8; r++) {
      g.push([]);
      for (var c = 0; c < 8; c++) {
        var col;
        do {
          col = Math.floor(rnd() * colors);
        } while (
          (c >= 2 && g[r][c - 1].color === col && g[r][c - 2].color === col) ||
          (r >= 2 && g[r - 1][c].color === col && g[r - 2][c].color === col)
        );
        g[r].push({ id: nextId++, kind: 'normal', color: col });
      }
    }
    return g;
  }

  // ---------- 状态 ----------
  var mode = 'level';
  var reachedLevel = 3; // 已到达关卡（写死）
  var highScore = 3120; // 历史最高分（写死）
  var level = null; // 闯关进行中的一局
  var daily = null; // 每日挑战进行中的一局
  var records = {}; // 每日成绩：dateKey -> { best, done }
  var streak = { lastDone: null, cur: 0, max: 0 };
  var scenario = 'A';
  var selected = null;
  var levelSeed = 777;

  function newLevelGame(L) {
    var p = levelParams(L);
    return { kind: 'level', level: L, score: 0, target: p.target, moves: p.moves, grid: makeGrid(levelSeed++ * 7919, p.colors), ended: null, step: 0 };
  }
  function newDailyGame() {
    return { kind: 'daily', date: today, score: 0, target: DAILY.target, moves: DAILY.moves, grid: makeGrid(hash('daily:' + key(today)), DAILY.colors), ended: null, step: 0, newBest: false };
  }
  function rec(d) {
    return records[key(d)] || { best: 0, done: false };
  }
  function shownStreak(d) {
    // 今天完成后才显示（意图假设）
    var r = rec(d);
    if (!r.done) return null;
    return { cur: streak.cur, max: streak.max };
  }

  // 预置场景：本机已记下的成绩
  var SCENARIOS = {
    A: { name: '首次（什么都没记）', apply: function () { records = {}; streak = { lastDone: null, cur: 0, max: 0 }; } },
    B: { name: '昨天完成、今天还没玩', apply: function () { records = {}; records[key(addDays(today, -1))] = { best: 2710, done: true }; streak = { lastDone: key(addDays(today, -1)), cur: 3, max: 5 }; } },
    C: { name: '今天玩过、未完成', apply: function () { SCENARIOS.B.apply(); records[key(today)] = { best: 1830, done: false }; } },
    D: { name: '今天已完成（连续 4 天）', apply: function () { SCENARIOS.B.apply(); records[key(today)] = { best: 2640, done: true }; streak = { lastDone: key(today), cur: 4, max: 5 }; } },
    E: { name: '中断后今天完成（1 天，最长 5）', apply: function () { records = {}; records[key(today)] = { best: 2580, done: true }; streak = { lastDone: key(today), cur: 1, max: 5 }; } },
    F: { name: '刷新最长纪录（6 天）', apply: function () { records = {}; records[key(today)] = { best: 3050, done: true }; streak = { lastDone: key(today), cur: 6, max: 6 }; } },
  };

  // ---------- 渲染 ----------
  var $ = function (id) { return document.getElementById(id); };
  var MUTE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var MUTED_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var muted = false;

  function game() { return mode === 'level' ? level : daily; }

  function stat(labelText, value) {
    return '<div class="stat"><span class="stat-label" aria-hidden="true">' + labelText + '</span>' +
      '<output class="stat-value" role="status" aria-label="' + labelText + '">' + value + '</output></div>';
  }

  function renderTabs() {
    $('tab-level').setAttribute('aria-selected', String(mode === 'level'));
    $('tab-daily').setAttribute('aria-selected', String(mode === 'daily'));
    var d = daily ? daily.date : today;
    var r = rec(d);
    $('tab-mark').innerHTML = r.done
      ? '<span class="tab-check" aria-label="今天已完成">✓</span>'
      : '<span class="tab-dot" aria-label="今天未完成"></span>';
    $('tab-mark').insertAdjacentHTML('beforeend', tbd('R6'));
    $('tab-note').innerHTML = mode === 'level' ? tbd('R9') : '';
  }

  function renderDailyCard() {
    var card = $('daily-card');
    card.hidden = mode !== 'daily';
    if (mode !== 'daily') return;
    var d = daily.date;
    var r = rec(d);
    $('daily-date').innerHTML = label(d) + ' 每日挑战' + tbd('R7');
    $('daily-best').textContent = r.best;
    $('daily-status').innerHTML = r.done
      ? '<span class="badge badge-done">✓ 今天已完成</span>'
      : '<span class="badge badge-todo">今天未完成</span>';
    var s = shownStreak(d);
    $('daily-streak').hidden = !s;
    if (s) {
      $('streak-cur').textContent = s.cur;
      $('streak-max').textContent = s.max;
    }
    if (!card.querySelector('.tbd')) card.insertAdjacentHTML('beforeend', tbd('R3') + tbd('R4'));
  }

  function renderHud() {
    var g = game();
    var html;
    if (mode === 'level') {
      // 与现状完全一致：当前关卡、本关得分、本关目标分数、剩余步数、历史最高分
      html = stat('当前关卡', g.level) + stat('本关得分', g.score) + stat('本关目标分数', g.target) +
        stat('剩余步数', g.moves) + stat('历史最高分', highScore);
    } else {
      html = stat('本局得分', g.score) + stat('目标分数', g.target) + stat('剩余步数', g.moves) + tbd('R5');
    }
    html += '<button type="button" class="mute" aria-label="静音" aria-pressed="' + muted + '">' + (muted ? MUTED_ICON : MUTE_ICON) + '</button>';
    $('hud').innerHTML = html;
    $('hud').querySelector('.mute').onclick = function () { muted = !muted; renderHud(); };
  }

  function renderBoard() {
    var g = game();
    var board = $('board');
    board.innerHTML = '';
    board.setAttribute('aria-busy', 'false');
    for (var r = 0; r < 8; r++) {
      for (var c = 0; c < 8; c++) {
        var t = g.grid[r][c];
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'tile color-' + t.color;
        b.dataset.kind = t.kind;
        b.dataset.color = t.color;
        b.dataset.r = r;
        b.dataset.c = c;
        b.style.setProperty('--r', r);
        b.style.setProperty('--c', c);
        b.setAttribute('aria-pressed', String(!!selected && selected.r === r && selected.c === c));
        b.setAttribute('aria-label', COLOR_NAMES[t.color] + '色方块，第' + (r + 1) + '行第' + (c + 1) + '列');
        b.onclick = onTile;
        board.append(b);
      }
    }
  }

  function renderOverlay() {
    var wrap = $('board-wrap');
    var old = wrap.querySelector('.overlay');
    if (old) old.remove();
    var g = game();
    if (!g.ended) return;
    var html, cls, title;
    if (g.kind === 'level') {
      // 与现状完全一致
      title = g.ended === 'cleared' ? '过关' : '本关失败';
      cls = g.ended === 'cleared' ? 'levelCleared' : 'levelFailed';
      html = '<h2 class="overlay-title">' + title + '</h2><p class="overlay-level">第 ' + g.level + ' 关</p>' +
        '<p class="overlay-score">本关得分 ' + g.score + '</p>' +
        '<button type="button" class="overlay-action" data-ov="' + (g.ended === 'cleared' ? 'next' : 'retry') + '">' +
        (g.ended === 'cleared' ? '下一关' : '重玩本关') + '</button>';
    } else {
      var r = rec(g.date);
      var s = shownStreak(g.date);
      var nb = g.newBest ? '<span class="new-best">新纪录</span>' : '';
      if (g.ended === 'cleared') {
        title = '今日挑战完成';
        cls = 'daily-cleared';
        html = '<h2 class="overlay-title">' + title + '</h2>' +
          '<p class="overlay-sub">' + label(g.date) + ' 每日挑战</p>' +
          '<p class="overlay-score">本次得分 ' + g.score + nb + '</p>' +
          '<p class="overlay-sub">今天最好成绩 ' + r.best + '</p>' +
          (s ? '<p class="overlay-level streak">连续完成 ' + s.cur + ' 天 · 最长 ' + s.max + ' 天</p>' : '') +
          '<div class="overlay-actions"><button type="button" class="overlay-action" data-ov="again">再玩一次</button>' +
          '<button type="button" class="overlay-action secondary" data-ov="tolevel">回到闯关</button></div><div class="tbd-row">' + tbd('R1') + tbd('R2') + '</div>';
      } else {
        title = '未完成';
        cls = 'daily-failed';
        html = '<h2 class="overlay-title">' + title + '</h2>' +
          '<p class="overlay-sub">' + label(g.date) + ' 每日挑战</p>' +
          '<p class="overlay-score">本次得分 ' + g.score + ' / 目标 ' + g.target + nb + '</p>' +
          '<p class="overlay-sub">今天最好成绩 ' + r.best + (r.done ? '　·　今天已完成' : '') + '</p>' +
          (s ? '<p class="overlay-sub streak">连续完成 ' + s.cur + ' 天 · 最长 ' + s.max + ' 天</p>' : '') +
          '<div class="overlay-actions"><button type="button" class="overlay-action" data-ov="again">再试一次</button>' +
          '<button type="button" class="overlay-action secondary" data-ov="tolevel">回到闯关</button></div><div class="tbd-row">' + tbd('R2') + '</div>';
      }
    }
    var dlg = document.createElement('div');
    dlg.className = 'overlay overlay-' + cls;
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-label', title);
    dlg.innerHTML = '<div class="overlay-card">' + html + '</div>';
    wrap.append(dlg);
    dlg.querySelectorAll('[data-ov]').forEach(function (btn) { btn.onclick = onOverlay; });
    var first = dlg.querySelector('[data-ov]');
    if (first) first.focus({ preventScroll: true });
  }

  var LEVEL_RULES = [
    '交换相邻的两个方块（拖动、滑动，或先后点选），让 3 个及以上同色方块连成一线即可消除；不能连成一线的交换会弹回，不扣步数。',
    '一次连成 4 个会生成带条纹的消除方块，消除时清空整行或整列；连成 5 个会生成带星的彩色消除方块，与相邻方块交换可消除棋盘上所有该颜色的方块。',
    '在步数用完前让本关得分达到本关目标分数即可过关；连锁消除得分更高。',
    '顶部的“静音”按钮可随时关闭或恢复音效。手机处于静音模式等系统原因时听不到声音。',
  ];
  var DAILY_RULES = [
    '每天一关：同一天所有玩家的初始棋盘、步数（22 步）和目标分数（2500 分）都一样，过了本地时间 0 点换成新的一关。',
    '在步数用完前让本局得分达到目标分数即为今天完成；当天可以反复挑战，次数不限，每次都从今天相同的棋盘开始。',
    '状态卡显示今天的最好成绩和是否完成；今天完成后显示连续完成天数和最长连续完成天数，中断一天就从 1 重新算。',
    '成绩只记在这个浏览器里，不会上传；每日挑战的得分不计入闯关的历史最高分。玩法与闯关相同（交换、特殊方块、连锁、静音）。',
  ];
  function renderIntro() {
    var items = mode === 'level' ? LEVEL_RULES : DAILY_RULES;
    var h = '<h2 id="intro-title">' + (mode === 'level' ? '怎么玩' : '每日挑战怎么玩' + tbd('R8')) + '</h2><ul>';
    items.forEach(function (t) { h += '<li>' + t + '</li>'; });
    h += '</ul>';
    $('intro').innerHTML = h;
  }

  function renderPanel() {
    $('p-date').textContent = key(today) + (daily && key(daily.date) !== key(today) ? '（本局仍是 ' + label(daily.date) + '）' : '');
    $('p-mode').textContent = '当前：' + (mode === 'level' ? '闯关' : '每日挑战');
    var h = '';
    Object.keys(SCENARIOS).forEach(function (k) {
      h += '<button data-sc="' + k + '" class="' + (k === scenario ? 'on' : '') + '">' + k + ' ' + SCENARIOS[k].name + '</button>';
    });
    $('p-scenarios').innerHTML = h;
    $('p-scenarios').querySelectorAll('[data-sc]').forEach(function (b) {
      b.onclick = function () {
        scenario = b.dataset.sc;
        SCENARIOS[scenario].apply();
        daily = newDailyGame();
        mode = 'daily';
        render();
      };
    });
  }

  function render() {
    renderTabs();
    renderDailyCard();
    renderHud();
    renderBoard();
    renderOverlay();
    renderIntro();
    renderPanel();
  }

  // ---------- 交互 ----------
  function applyGain(g, gain) {
    if (g.ended) return;
    g.score += gain;
    g.moves -= 1;
    g.step++;
    if (g.kind === 'level') {
      if (g.score > highScore) highScore = g.score; // 闯关：与现状相同，每步后更新历史最高分
    } else {
      // 每日挑战：每步后立即更新今天最好成绩（R4），不影响闯关的历史最高分
      var k = key(g.date);
      var r = rec(g.date);
      if (g.score > r.best) { r.best = g.score; g.newBest = true; }
      records[k] = r;
    }
    if (g.score >= g.target) finish(g, 'cleared');
    else if (g.moves <= 0) finish(g, 'failed');
  }

  function finish(g, how) {
    g.ended = how;
    if (g.kind === 'level') {
      if (how === 'cleared' && g.level + 1 > reachedLevel) reachedLevel = g.level + 1;
      return;
    }
    if (how === 'cleared') {
      var k = key(g.date);
      var r = rec(g.date);
      if (!r.done) {
        // 同一天只计 1 天；前一天完成则 +1，否则从 1 重新算
        var prev = key(addDays(g.date, -1));
        streak.cur = streak.lastDone === prev ? streak.cur + 1 : 1;
        streak.max = Math.max(streak.max, streak.cur);
        streak.lastDone = k;
        r.done = true;
      }
      records[k] = r;
    }
  }

  function onTile(e) {
    var g = game();
    if (g.ended) return;
    var r = +e.currentTarget.dataset.r;
    var c = +e.currentTarget.dataset.c;
    if (!selected) {
      selected = { r: r, c: c };
    } else if (selected.r === r && selected.c === c) {
      selected = null;
    } else if (Math.abs(selected.r - r) + Math.abs(selected.c - c) === 1) {
      var a = g.grid[selected.r][selected.c];
      g.grid[selected.r][selected.c] = g.grid[r][c];
      g.grid[r][c] = a;
      selected = null;
      applyGain(g, GAINS[g.step % GAINS.length]);
    } else {
      selected = { r: r, c: c };
    }
    render();
  }

  function onOverlay(e) {
    var act = e.currentTarget.dataset.ov;
    if (act === 'next') level = newLevelGame(level.level + 1);
    else if (act === 'retry') level = newLevelGame(level.level);
    else if (act === 'again') daily = newDailyGame(); // 用当前（可能已是新一天）的日期开始
    else if (act === 'tolevel') { daily = newDailyGame(); mode = 'level'; }
    selected = null;
    render();
  }

  function switchMode(m) {
    if (m === mode) return;
    mode = m; // 两种模式各自保留进行中的一局（意图 Q3）
    selected = null;
    if (m === 'daily' && !daily) daily = newDailyGame();
    render();
  }

  document.querySelectorAll('.mode-tab').forEach(function (b) {
    b.onclick = function () { switchMode(b.dataset.mode); };
  });

  document.querySelectorAll('.proto-panel [data-act]').forEach(function (b) {
    b.onclick = function () {
      var act = b.dataset.act;
      var g = game();
      if (act === 'win') {
        if (!g.ended) applyGain(g, Math.max(g.target - g.score, 0) + 140);
      } else if (act === 'lose') {
        if (!g.ended) {
          var add = Math.min(g.target - g.score - 1, 1830 - g.score > 0 ? 1830 - g.score : 0);
          g.moves = 1;
          applyGain(g, Math.max(add, 0));
        }
      } else if (act === 'step') {
        applyGain(g, GAINS[g.step % GAINS.length]);
      } else if (act === 'nextday' || act === 'skipday') {
        today = addDays(today, act === 'skipday' ? 2 : 1);
        // R7：进行中的一局不打断；这一局结束后再开始才用新一天的关卡
        // 还没走步的一局到 0 点后直接换成新一天的关卡
        if (daily && daily.step === 0 && !daily.ended) daily = newDailyGame();
      } else if (act === 'reload') {
        // 刷新：回到闯关（R9），闯关从已到达关卡重新开始本关；每日挑战重新开始一次挑战；成绩保留
        mode = 'level';
        level = newLevelGame(reachedLevel);
        daily = null;
      } else if (act === 'clear') {
        records = {};
        streak = { lastDone: null, cur: 0, max: 0 };
        highScore = 0;
        reachedLevel = 1;
        mode = 'level';
        level = newLevelGame(1);
        daily = null;
        scenario = 'A';
      } else if (act === 'tbd') {
        document.body.classList.toggle('hide-tbd');
        b.classList.toggle('on');
      }
      selected = null;
      render();
    };
  });

  // ---------- 启动 ----------
  SCENARIOS.B.apply();
  scenario = 'B';
  level = newLevelGame(reachedLevel);
  render();
})();
