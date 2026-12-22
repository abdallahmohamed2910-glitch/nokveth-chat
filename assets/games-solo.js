/* ==========================================================================
   Nokveth Chat - the eight games you play alone
   ========================================================================== */
(function () {
  'use strict';
  var I = window.NokvethGames._internal;
  var SOLO = I.SOLO, esc = I.esc, t = I.t, shell = I.shell;

  function board(cls, label) {
    return '<div class="' + cls + '" role="grid" aria-label="' + esc(label) + '"></div>';
  }
  function hint(text) { return '<p class="g-hint">' + esc(text) + '</p>'; }
  function again(fn, el) {
    var b = el.querySelector('#gAgain');
    if (b) b.addEventListener('click', fn);
  }

  /* ---------------- 2048 ---------------- */
  SOLO.g2048 = function (g) {
    var h = shell(t(g.name),
      '<div class="g-top"><span class="g-score" id="gScore">0</span>' +
      '<button type="button" class="g-btn" id="gAgain">' + esc(t('New game')) + '</button></div>' +
      board('g-2048', t('2048 board')) +
      hint(t('Arrow keys or the buttons below')) +
      '<div class="g-dpad">' +
        '<button type="button" data-dir="up" aria-label="' + esc(t('Up')) + '">^</button>' +
        '<div>' +
          '<button type="button" data-dir="left" aria-label="' + esc(t('Left')) + '">&lt;</button>' +
          '<button type="button" data-dir="down" aria-label="' + esc(t('Down')) + '">v</button>' +
          '<button type="button" data-dir="right" aria-label="' + esc(t('Right')) + '">&gt;</button>' +
        '</div>' +
      '</div>');
    var grid = h.querySelector('.g-2048'), scoreEl = h.querySelector('#gScore');
    var cells = [];
    for (var i = 0; i < 16; i++) {
      var c = document.createElement('div');
      c.className = 'g-cell';
      grid.appendChild(c);
      cells.push(c);
    }
    var b, score;
    function spawn() {
      var free = [];
      for (var k = 0; k < 16; k++) if (!b[k]) free.push(k);
      if (!free.length) return;
      b[free[Math.floor(Math.random() * free.length)]] = Math.random() < 0.9 ? 2 : 4;
    }
    function paint() {
      for (var k = 0; k < 16; k++) {
        var v = b[k];
        cells[k].textContent = v ? v : '';
        cells[k].setAttribute('data-v', v ? (v > 2048 ? '2048' : v) : '0');
      }
      scoreEl.textContent = score;
    }
    function reset() {
      b = new Array(16).fill(0);
      score = 0;
      spawn(); spawn(); paint();
    }
    function move(dir) {
      var moved = false;
      for (var line = 0; line < 4; line++) {
        var idx = [], r;
        for (var k = 0; k < 4; k++) {
          if (dir === 'left') r = line * 4 + k;
          else if (dir === 'right') r = line * 4 + (3 - k);
          else if (dir === 'up') r = k * 4 + line;
          else r = (3 - k) * 4 + line;
          idx.push(r);
        }
        var vals = idx.map(function (n) { return b[n]; }).filter(Boolean);
        var out = [];
        for (var j = 0; j < vals.length; j++) {
          if (vals[j] === vals[j + 1]) { out.push(vals[j] * 2); score += vals[j] * 2; j++; }
          else out.push(vals[j]);
        }
        while (out.length < 4) out.push(0);
        idx.forEach(function (n, pos) { if (b[n] !== out[pos]) moved = true; b[n] = out[pos]; });
      }
      if (moved) { spawn(); paint(); }
    }
    function onKey(ev) {
      var map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
      if (!map[ev.key]) return;
      ev.preventDefault();
      move(map[ev.key]);
    }
    document.addEventListener('keydown', onKey);
    h.querySelectorAll('[data-dir]').forEach(function (btn) {
      btn.addEventListener('click', function () { move(btn.getAttribute('data-dir')); });
    });
    var x = h.querySelector('#gClose');
    if (x) x.addEventListener('click', function () { document.removeEventListener('keydown', onKey); });
    again(reset, h);
    reset();
    return h;
  };

  /* ---------------- snake ---------------- */
  SOLO.snake = function (g) {
    var N = 15;
    var h = shell(t(g.name),
      '<div class="g-top"><span class="g-score" id="gScore">0</span>' +
      '<button type="button" class="g-btn" id="gAgain">' + esc(t('New game')) + '</button></div>' +
      board('g-snake', t('Snake board')) +
      hint(t('Arrow keys to steer')));
    var grid = h.querySelector('.g-snake'), scoreEl = h.querySelector('#gScore');
    var cells = [];
    for (var i = 0; i < N * N; i++) { var c = document.createElement('div'); grid.appendChild(c); cells.push(c); }
    var snake, dir, food, timer, dead;
    function paint() {
      cells.forEach(function (c) { c.className = 'g-cell'; });
      cells[food.y * N + food.x].className = 'g-cell food';
      snake.forEach(function (s, i) { cells[s.y * N + s.x].className = 'g-cell body' + (i === 0 ? ' head' : ''); });
      scoreEl.textContent = snake.length - 1;
    }
    function step() {
      if (dead) return;
      var head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
      var hit = head.x < 0 || head.y < 0 || head.x >= N || head.y >= N ||
        snake.some(function (s) { return s.x === head.x && s.y === head.y; });
      if (hit) {
        dead = true;
        clearInterval(timer);
        scoreEl.textContent = (snake.length - 1) + ' - ' + t('Game over');
        return;
      }
      snake.unshift(head);
      if (head.x === food.x && head.y === food.y) {
        do {
          food = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) };
        } while (snake.some(function (s) { return s.x === food.x && s.y === food.y; }));
      } else snake.pop();
      paint();
    }
    function reset() {
      snake = [{ x: 7, y: 7 }];
      dir = { x: 1, y: 0 };
      food = { x: 3, y: 3 };
      dead = false;
      paint();
      clearInterval(timer);
      timer = setInterval(step, 150);
    }
    function onKey(ev) {
      var map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      var m = map[ev.key];
      if (!m) return;
      ev.preventDefault();
      if (m[0] === -dir.x && m[1] === -dir.y) return;
      dir = { x: m[0], y: m[1] };
    }
    document.addEventListener('keydown', onKey);
    var x = h.querySelector('#gClose');
    if (x) x.addEventListener('click', function () {
      clearInterval(timer);
      document.removeEventListener('keydown', onKey);
    });
    again(reset, h);
    reset();
    return h;
  };

  /* ---------------- hangman ---------------- */
  var WORDS = [
    ['مفتاح', 'بتفتح بيه الباب'], ['شمس', 'بتطلع الصبح'], ['قهوة', 'مشروب الصبح'],
    ['كتاب', 'بتقرا فيه'], ['بحر', 'مياه كتير'], ['قمر', 'بيبان بالليل'],
    ['ساعة', 'بتقيس الوقت'], ['مدرسة', 'بتروحها'], ['صديق', 'حد بتحبه'],
    ['مطبخ', 'بتطبخ فيه'], ['سيارة', 'بتسوقها'], ['نافذة', 'بتطل منها']
  ];
  SOLO.hangman = function (g) {
    var pick = WORDS[Math.floor(Math.random() * WORDS.length)];
    var word = pick[0], wordHint = pick[1];
    var guessed = {}, wrong = 0, MAXW = 6;
    var letters = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');
    var h = shell(t(g.name),
      hint(t('Hint') + ': ' + wordHint) +
      '<div class="g-word" id="gWord" aria-live="polite"></div>' +
      '<div class="g-lives" id="gLives"></div>' +
      '<div class="g-keys" id="gKeys">' + letters.map(function (l) {
        return '<button type="button" class="g-key" data-l="' + l + '">' + l + '</button>';
      }).join('') + '</div>');
    var wordEl = h.querySelector('#gWord');
    var livesEl = h.querySelector('#gLives');
    var keysEl = h.querySelector('#gKeys');
    function paint() {
      wordEl.innerHTML = word.split('').map(function (ch) {
        return '<span class="g-letter">' + (guessed[ch] ? esc(ch) : '') + '</span>';
      }).join('');
      livesEl.innerHTML = new Array(MAXW).fill(0).map(function (_, i) {
        return '<span class="g-heart' + (i < MAXW - wrong ? ' on' : '') + '">♥</span>';
      }).join('');
      if (word.split('').every(function (ch) { return guessed[ch]; })) {
        wordEl.setAttribute('data-end', t('You won'));
      }
      if (wrong >= MAXW) wordEl.setAttribute('data-end', t('Out of tries') + ': ' + word);
      keysEl.querySelectorAll('.g-key').forEach(function (b) {
        b.disabled = !!guessed[b.getAttribute('data-l')];
      });
    }
    keysEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-key');
      if (!b) return;
      var l = b.getAttribute('data-l');
      if (guessed[l]) return;
      guessed[l] = true;
      if (word.indexOf(l) === -1) wrong++;
      paint();
    });
    paint();
    return h;
  };

  /* ---------------- guess the number ---------------- */
  SOLO.guess = function (g) {
    var secret = 1 + Math.floor(Math.random() * 100), tries = 0;
    var h = shell(t(g.name),
      hint(t('Pick a number from 1 to 100')) +
      '<div class="g-guess"><input type="number" id="gNum" min="1" max="100" inputmode="numeric" aria-label="' +
      esc(t('Your guess')) + '"><button type="button" class="g-btn primary" id="gGo">' + esc(t('Try')) + '</button></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var input = h.querySelector('#gNum'), say = h.querySelector('#gSay');
    function play() {
      var v = parseInt(input.value, 10);
      if (!v || v < 1 || v > 100) { say.textContent = t('A number from 1 to 100.'); return; }
      tries++;
      if (v === secret) say.textContent = t('Right') + ' - ' + tries + ' ' + t('tries');
      else say.textContent = (v < secret ? t('Higher') : t('Lower')) + ' - ' + tries;
      input.value = '';
      input.focus();
    }
    h.querySelector('#gGo').addEventListener('click', play);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); play(); }
    });
    return h;
  };

  /* ---------------- five-letter word ---------------- */
  var FIVE = ['كتاب', 'مكتب', 'مفتاح'.slice(0, 4), 'سلام', 'قمرى', 'شجرة', 'بابا', 'مدام',
    'سحاب', 'رمال', 'جبال', 'نخلة', 'فرحة', 'لعبة', 'حكمة', 'صبرا'];
  SOLO.wordle = function (g) {
    var word = FIVE[Math.floor(Math.random() * FIVE.length)];
    var rows = [], current = '', done = false;
    var h = shell(t(g.name),
      hint(t('Guess the five-letter word in six tries')) +
      '<div class="g-wordle" id="gWordle" role="grid" aria-label="' + esc(t('Word grid')) + '"></div>' +
      '<div class="g-keys" id="gKeys"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var gridEl = h.querySelector('#gWordle');
    var keysEl = h.querySelector('#gKeys');
    var sayEl = h.querySelector('#gSay');
    var letters = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');
    keysEl.innerHTML = letters.map(function (l) {
      return '<button type="button" class="g-key" data-l="' + l + '">' + l + '</button>';
    }).join('') + '<button type="button" class="g-key wide" data-enter="1">' + esc(t('Enter')) + '</button>';

    function paint() {
      var html = '';
      for (var r = 0; r < 6; r++) {
        var guess = rows[r] || (r === rows.length ? current : '');
        html += '<div class="g-wrow">';
        for (var c = 0; c < 5; c++) {
          var ch = guess[c] || '';
          var cls = 'g-wcell';
          if (rows[r]) {
            if (word[c] === ch) cls += ' hit';
            else if (word.indexOf(ch) !== -1) cls += ' near';
            else cls += ' miss';
          }
          html += '<span class="' + cls + '">' + esc(ch) + '</span>';
        }
        html += '</div>';
      }
      gridEl.innerHTML = html;
      var used = {};
      rows.forEach(function (row) {
        row.split('').forEach(function (ch) {
          used[ch] = word.indexOf(ch) !== -1 ? 'near' : 'miss';
          if (word.indexOf(ch) !== -1 && word.split('').some(function (w, i) { return w === ch && row[i] === ch; })) used[ch] = 'hit';
        });
      });
      keysEl.querySelectorAll('.g-key').forEach(function (b) {
        var l = b.getAttribute('data-l');
        if (l && used[l]) b.classList.add(used[l]);
      });
    }
    function submit() {
      if (done) return;
      if (current.length !== 5) { sayEl.textContent = t('Five letters, then Enter.'); return; }
      rows.push(current);
      var guess = current;
      current = '';
      if (guess === word) { done = true; sayEl.textContent = t('You won') + ' - ' + rows.length + '/' + 6; }
      else if (rows.length === 6) { done = true; sayEl.textContent = t('The word was') + ': ' + word; }
      else sayEl.textContent = '';
      paint();
    }
    keysEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-key');
      if (!b) return;
      if (b.hasAttribute('data-enter')) return submit();
      var l = b.getAttribute('data-l');
      if (!l || done || current.length >= 5) return;
      current += l;
      paint();
    });
    h.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); submit(); return; }
      if (ev.key === 'Backspace') { current = current.slice(0, -1); paint(); return; }
      if (ev.key.length === 1 && !done && current.length < 5) { current += ev.key; paint(); }
    });
    paint();
    return h;
  };

  /* ---------------- reaction speed ---------------- */
  SOLO.reaction = function (g) {
    var h = shell(t(g.name),
      hint(t('Wait for the green, then tap as fast as you can')) +
      '<button type="button" class="g-react" id="gReact">' + esc(t('Tap to start')) + '</button>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var pad = h.querySelector('#gReact'), say = h.querySelector('#gSay');
    var armed = false, ready = false, timer = null, started = 0;
    function reset() {
      armed = false; ready = false;
      clearTimeout(timer);
      pad.className = 'g-react';
      pad.textContent = t('Tap to start');
      say.textContent = '';
    }
    pad.addEventListener('click', function () {
      if (!armed) {
        armed = true;
        pad.className = 'g-react wait';
        pad.textContent = t('Wait...');
        timer = setTimeout(function () {
          ready = true;
          started = performance.now();
          pad.className = 'g-react go';
          pad.textContent = t('Tap now');
        }, 900 + Math.random() * 2600);
        return;
      }
      if (!ready) { say.textContent = t('Too early. Try again.'); return reset(); }
      var ms = Math.round(performance.now() - started);
      pad.className = 'g-react';
      pad.textContent = ms + ' ms';
      say.textContent = ms < 220 ? t('That is fast.') : ms < 400 ? t('Not bad.') : t('Slow and steady.');
      armed = false; ready = false;
      var x = h.querySelector('#gAgain');
      if (x) x.remove();
    });
    return h;
  };

  /* ---------------- number order ---------------- */
  SOLO.order = function (g) {
    var next = 1;
    var nums = [];
    for (var i = 1; i <= 9; i++) nums.push(i);
    nums.sort(function () { return Math.random() - 0.5; });
    var h = shell(t(g.name),
      hint(t('Tap the numbers from 1 to 9, in order')) +
      '<div class="g-order" id="gOrder" role="grid" aria-label="' + esc(t('Number grid')) + '"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var grid = h.querySelector('#gOrder'), say = h.querySelector('#gSay');
    grid.innerHTML = nums.map(function (n) {
      return '<button type="button" class="g-otile" data-n="' + n + '">' + n + '</button>';
    }).join('');
    grid.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-otile');
      if (!b || b.disabled) return;
      var n = +b.getAttribute('data-n');
      if (n !== next) { say.textContent = t('That is not the next one.'); return; }
      b.disabled = true;
      b.classList.add('done');
      next++;
      say.textContent = next > 9 ? t('Done in order.') : next - 1 + '/9';
    });
    return h;
  };

  /* ---------------- sliding puzzle ---------------- */
  SOLO.slide = function (g) {
    var tiles = [];
    for (var i = 1; i <= 15; i++) tiles.push(i);
    tiles.push(0);
    var h = shell(t(g.name),
      hint(t('Slide the tiles back into order')) +
      '<div class="g-slide" id="gSlide" role="grid" aria-label="' + esc(t('Puzzle board')) + '"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var grid = h.querySelector('#gSlide'), say = h.querySelector('#gSay');
    function neighbours() {
      var z = tiles.indexOf(0), out = [];
      var r = Math.floor(z / 4), c = z % 4;
      if (r > 0) out.push(z - 4);
      if (r < 3) out.push(z + 4);
      if (c > 0) out.push(z - 1);
      if (c < 3) out.push(z + 1);
      return out;
    }
    function shuffled() {
      for (var k = 0; k < 200; k++) {
        var opts = neighbours();
        var pick = opts[Math.floor(Math.random() * opts.length)];
        var z = tiles.indexOf(0);
        tiles[z] = tiles[pick];
        tiles[pick] = 0;
      }
    }
    function solved() {
      for (var k = 0; k < 15; k++) if (tiles[k] !== k + 1) return false;
      return tiles[15] === 0;
    }
    function paint() {
      grid.innerHTML = tiles.map(function (v, idx) {
        return '<button type="button" class="g-tile' + (v ? '' : ' empty') + '" data-idx="' + idx + '"' +
          (v ? '' : ' tabindex="-1" aria-hidden="true"') + '>' + (v || '') + '</button>';
      }).join('');
      say.textContent = solved() ? t('Solved.') : '';
    }
    grid.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-tile');
      if (!b) return;
      var idx = +b.getAttribute('data-idx');
      if (neighbours().indexOf(idx) === -1) return;
      var z = tiles.indexOf(0);
      tiles[z] = tiles[idx];
      tiles[idx] = 0;
      paint();
    });
    shuffled();
    paint();
    return h;
  };
})();
