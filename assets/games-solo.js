/* ==========================================================================
   Nokveth Chat - the games you play alone
   Every game here cleans up after itself: the dialog can be closed by the X,
   by the backdrop or by Escape, and a timer or a key listener that outlived
   the dialog would make the next round play twice.
   ========================================================================== */
(function () {
  'use strict';
  var I = window.NokvethGames._internal;
  var SOLO = I.SOLO, esc = I.esc, t = I.t, shell = I.shell, onClose = I.onClose;

  function board(cls, label) {
    return '<div class="' + cls + '" role="grid" aria-label="' + esc(label) + '"></div>';
  }
  function hint(text) { return '<p class="g-hint">' + esc(text) + '</p>'; }
  /* the score was a bare number beside «لعبة جديدة», and the review read it as
     an unexplained zero. The label belongs to the number, so it is drawn with
     it and the number keeps its own element for the updates. The dictionary is
     minified and has no entry for it, so the two words live here. */
  function scoreLabel() {
    return (window.NokvethI18n && window.NokvethI18n.lang() === 'ar') ? 'النقاط' : 'Score';
  }
  /* the header every game shares: the score on one side, a new round on the
     other, so a finished game is never a dead end */
  function top(scoreHtml) {
    return '<div class="g-top"><span class="g-score-wrap">' +
      '<span class="g-score-label">' + esc(scoreLabel()) + '</span>' +
      '<span class="g-score" id="gScore">' + (scoreHtml || '') + '</span></span>' +
      '<button type="button" class="g-btn" id="gAgain">' + esc(t('New game')) + '</button></div>';
  }
  function again(fn, el) {
    var b = el.querySelector('#gAgain');
    if (b) b.addEventListener('click', fn);
  }
  /* a full restart: the dialog is closed first, so the old round's timers and
     listeners go before the new round puts its own in place */
  function restart(g) { I.close(); return SOLO[g.id](g); }

  /* the small record book: one number per game on this device */
  function bestGet(key) {
    var v = 0;
    try { v = Number(localStorage.getItem('nokveth.games.best.' + key)) || 0; } catch (e) {}
    return v;
  }
  function bestSet(key, v) {
    try { localStorage.setItem('nokveth.games.best.' + key, String(v)); } catch (e) {}
  }
  /* t() hands back the English key and lets the page's own pass translate the
     text node. That cannot work inside an attribute or in a line that carries
     a number, so those go through the literal table here, at build time. */
  function tr(key) {
    var L = window.NOKVETH_LITERALS || {};
    if (window.NokvethI18n && window.NokvethI18n.lang() === 'ar' && L[key]) return L[key];
    return t(key);
  }

  /* ---------------- 2048 ---------------- */
  SOLO.g2048 = function (g) {
    var h = shell(t(g.name),
      top('0') +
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
    var b, score, dead = false;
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
      scoreEl.textContent = dead ? score + ' - ' + t('Game over') : String(score);
    }
    /* no empty square and no two neighbours that match: nothing can move */
    function stuck() {
      for (var k = 0; k < 16; k++) {
        if (!b[k]) return false;
        if (k % 4 < 3 && b[k] === b[k + 1]) return false;
        if (k < 12 && b[k] === b[k + 4]) return false;
      }
      return true;
    }
    function reset() {
      b = new Array(16).fill(0);
      score = 0;
      dead = false;
      spawn(); spawn(); paint();
    }
    function move(dir) {
      if (dead) return;
      var moved = false;
      for (var line = 0; line < 4; line++) {
        var idx = [], r, k;
        for (k = 0; k < 4; k++) {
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
      if (moved) {
        spawn();
        if (stuck()) { dead = true; bestSet('2048', Math.max(bestGet('2048'), score)); }
        paint();
      }
    }
    function onKey(ev) {
      var map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
      if (!map[ev.key]) return;
      ev.preventDefault();
      move(map[ev.key]);
    }
    document.addEventListener('keydown', onKey);
    onClose(function () { document.removeEventListener('keydown', onKey); });
    h.querySelectorAll('[data-dir]').forEach(function (btn) {
      btn.addEventListener('click', function () { move(btn.getAttribute('data-dir')); });
    });
    again(reset, h);
    reset();
    return h;
  };

  /* ---------------- snake ---------------- */
  SOLO.snake = function (g) {
    var N = 15;
    var h = shell(t(g.name),
      top('0') +
      board('g-snake', t('Snake board')) +
      hint(t('Arrow keys to steer')));
    var grid = h.querySelector('.g-snake'), scoreEl = h.querySelector('#gScore');
    var cells = [];
    for (var i = 0; i < N * N; i++) { var c = document.createElement('div'); grid.appendChild(c); cells.push(c); }
    var snake, dir, food, timer = null, dead;
    function place() {
      var free = [];
      for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
        if (!snake.some(function (s) { return s.x === x && s.y === y; })) free.push({ x: x, y: y });
      }
      food = free.length ? free[Math.floor(Math.random() * free.length)] : { x: 0, y: 0 };
    }
    function paint() {
      cells.forEach(function (c) { c.className = 'g-cell'; });
      if (food) cells[food.y * N + food.x].className = 'g-cell food';
      snake.forEach(function (s, i) { cells[s.y * N + s.x].className = 'g-cell body' + (i === 0 ? ' head' : ''); });
      scoreEl.textContent = dead ? (snake.length - 1) + ' - ' + t('Game over') : String(snake.length - 1);
    }
    function step() {
      if (dead) return;
      var head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
      var hit = head.x < 0 || head.y < 0 || head.x >= N || head.y >= N ||
        snake.some(function (s) { return s.x === head.x && s.y === head.y; });
      if (hit) {
        dead = true;
        clearInterval(timer);
        timer = null;
        bestSet('snake', Math.max(bestGet('snake'), snake.length - 1));
        paint();
        return;
      }
      snake.unshift(head);
      if (head.x === food.x && head.y === food.y) place();
      else snake.pop();
      paint();
    }
    function reset() {
      snake = [{ x: 7, y: 7 }];
      dir = { x: 1, y: 0 };
      dead = false;
      place();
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
    onClose(function () {
      clearInterval(timer);
      timer = null;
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
    ['مطبخ', 'بتطبخ فيه'], ['سيارة', 'بتسوقها'], ['نافذة', 'بتطل منها'],
    ['تليفون', 'بتكلم بيه'], ['شجرة', 'بتدّي ظل'], ['سحابة', 'بتمشي في السما'],
    ['ملح', 'بيتحط في الأكل'], ['جزيرة', 'أرض حواليها مياه'], ['قلم', 'بتكتب بيه'],
    ['مدينة', 'مكان كبير فيه ناس كتير'], ['فراولة', 'فاكهة حمرا'],
    ['نجمة', 'بتلمع في السما بالليل'], ['سكين', 'بتقطع بيه']
  ];
  /* every letter a word here can need, including the ones a word ends with:
     without ة the player could never finish "ساعة" and the round was a dead end */
  var AR_LETTERS = ('ابتثجحخدذرزسشصضطظعغفقكلمنهوي' +
    'ةىءأإآؤئ').split('');
  SOLO.hangman = function (g) {
    var pick = WORDS[Math.floor(Math.random() * WORDS.length)];
    var word = pick[0], wordHint = pick[1];
    var guessed = {}, wrong = 0, MAXW = 6, over = false;
    var h = shell(t(g.name),
      top('') +
      hint(tr('Hint') + ': ' + wordHint) +
      '<div class="g-word" id="gWord" aria-live="polite"></div>' +
      '<div class="g-lives" id="gLives"></div>' +
      '<div class="g-keys" id="gKeys">' + AR_LETTERS.map(function (l) {
        return '<button type="button" class="g-key" data-l="' + l + '">' + l + '</button>';
      }).join('') + '</div>');
    var wordEl = h.querySelector('#gWord');
    var livesEl = h.querySelector('#gLives');
    var keysEl = h.querySelector('#gKeys');
    function won() { return word.split('').every(function (ch) { return guessed[ch]; }); }
    function paint() {
      wordEl.innerHTML = word.split('').map(function (ch) {
        return '<span class="g-letter">' + (guessed[ch] ? esc(ch) : '') + '</span>';
      }).join('');
      livesEl.innerHTML = new Array(MAXW).fill(0).map(function (_, i) {
        return '<span class="g-heart' + (i < MAXW - wrong ? ' on' : '') + '">♥</span>';
      }).join('');
      if (won()) { over = true; wordEl.setAttribute('data-end', tr('You won')); }
      else if (wrong >= MAXW) { over = true; wordEl.setAttribute('data-end', tr('Out of tries') + ': ' + word); }
      keysEl.querySelectorAll('.g-key').forEach(function (b) {
        b.disabled = over || !!guessed[b.getAttribute('data-l')];
      });
    }
    keysEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-key');
      if (!b || over) return;
      var l = b.getAttribute('data-l');
      if (guessed[l]) return;
      guessed[l] = true;
      if (word.indexOf(l) === -1) wrong++;
      paint();
    });
    again(function () { restart(g); }, h);
    paint();
    return h;
  };

  /* ---------------- guess the number ---------------- */
  SOLO.guess = function (g) {
    var secret = 1 + Math.floor(Math.random() * 100), tries = 0, lo = 1, hi = 100, done = false;
    var h = shell(t(g.name),
      top('') +
      hint(t('Pick a number from 1 to 100')) +
      '<div class="g-guess"><input type="number" id="gNum" min="1" max="100" inputmode="numeric" aria-label="' +
      esc(t('Your guess')) + '"><button type="button" class="g-btn primary" id="gGo">' + esc(t('Try')) + '</button></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var input = h.querySelector('#gNum'), say = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    function play() {
      if (done) return;
      var v = parseInt(input.value, 10);
      if (!v || v < 1 || v > 100) { say.textContent = tr('A number from 1 to 100.'); return; }
      tries++;
      if (v === secret) {
        done = true;
        say.textContent = tr('Right') + ' - ' + tries + ' ' + tr('tries');
        scoreEl.textContent = tries + ' ' + tr('tries');
        input.disabled = true;
        var b = h.querySelector('#gGo');
        if (b) b.disabled = true;
      } else {
        if (v < secret) lo = Math.max(lo, v + 1); else hi = Math.min(hi, v - 1);
        say.textContent = (v < secret ? tr('Higher') : tr('Lower')) + ' - ' + tries +
          ' · ' + tr('Between') + ' ' + lo + ' - ' + hi;
      }
      input.value = '';
      input.focus();
    }
    h.querySelector('#gGo').addEventListener('click', play);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); play(); }
    });
    again(function () { restart(g); }, h);
    return h;
  };

  /* ---------------- five-letter word ---------------- */
  /* every word here is five letters and every letter it uses is on the
     keyboard below, so a round can always be won */
  var FIVE = [
    'مفتاح', 'مدرسة', 'سحابة', 'بحيرة', 'مدينة', 'حديقة', 'طاولة', 'ملعقة', 'نافذة', 'تفاحة',
    'صديقة', 'جميلة', 'كبيرة', 'صغيرة', 'سريعة', 'حكاية', 'رسالة', 'بطولة', 'عائلة', 'طبيعة',
    'جزيرة', 'سفينة', 'حقيقة', 'ثقافة', 'مصباح', 'سلسلة', 'زجاجة', 'دجاجة', 'مزرعة', 'خريطة',
    'مروحة', 'جريدة', 'حاسبة', 'تلفاز', 'تمثال', 'حدائق', 'صحراء', 'دلفين', 'طاووس', 'تمساح',
    'فراشة', 'جرادة', 'زرافة', 'باندا', 'مفتوح', 'مشهور', 'قريبة', 'سيارة', 'طائرة', 'ليمون',
    'فطيرة', 'ملابس', 'حقيبة', 'ستارة', 'سجادة', 'وسادة', 'ثلاجة', 'غسالة', 'مكنسة', 'راديو',
    'مراوح', 'تكييف', 'مكتبة', 'جامعة', 'كافيه', 'عربية', 'تاكسي', 'دراجة', 'طيارة', 'شمسية',
    'مطرية', 'نعناع', 'ريحان', 'شوربة', 'جمبري', 'معلقة'
  ];
  SOLO.wordle = function (g) {
    var word = FIVE[Math.floor(Math.random() * FIVE.length)];
    var rows = [], current = '', done = false, keyState = {};
    var h = shell(t(g.name),
      top('') +
      hint(t('Guess the five-letter word in six tries')) +
      '<div class="g-wordle" id="gWordle" role="grid" aria-label="' + esc(t('Word grid')) + '"></div>' +
      '<div class="g-keys" id="gKeys"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var gridEl = h.querySelector('#gWordle');
    var keysEl = h.querySelector('#gKeys');
    var sayEl = h.querySelector('#gSay');
    keysEl.innerHTML = AR_LETTERS.map(function (l) {
      return '<button type="button" class="g-key" data-l="' + l + '">' + l + '</button>';
    }).join('') +
      '<button type="button" class="g-key wide" data-back="1">' + esc(t('Erase')) + '</button>' +
      '<button type="button" class="g-key wide" data-enter="1">' + esc(t('Enter')) + '</button>';

    /* the two passes that make a repeated letter honest: exact places first,
       then the letters that are in the word but somewhere else */
    function marks(guess) {
      var res = new Array(5).fill('miss');
      var left = {};
      for (var i = 0; i < 5; i++) left[word[i]] = (left[word[i]] || 0) + 1;
      for (i = 0; i < 5; i++) if (guess[i] === word[i]) { res[i] = 'hit'; left[guess[i]]--; }
      for (i = 0; i < 5; i++) {
        if (res[i] === 'hit') continue;
        if (left[guess[i]] > 0) { res[i] = 'near'; left[guess[i]]--; }
      }
      return res;
    }
    function paint() {
      var html = '';
      for (var r = 0; r < 6; r++) {
        var row = rows[r];
        var guess = row ? row.w : (r === rows.length ? current : '');
        html += '<div class="g-wrow">';
        for (var c = 0; c < 5; c++) {
          var ch = guess[c] || '';
          var cls = 'g-wcell' + (row ? ' ' + row.m[c] : '');
          html += '<span class="' + cls + '">' + esc(ch) + '</span>';
        }
        html += '</div>';
      }
      gridEl.innerHTML = html;
      keysEl.querySelectorAll('.g-key').forEach(function (b) {
        var l = b.getAttribute('data-l');
        if (!l) return;
        b.className = 'g-key' + (keyState[l] ? ' ' + keyState[l] : '');
      });
    }
    function submit() {
      if (done) return;
      if (current.length !== 5) { sayEl.textContent = tr('Five letters, then Enter.'); return; }
      var m = marks(current);
      rows.push({ w: current, m: m });
      for (var i = 0; i < 5; i++) {
        var l = current[i], s = m[i];
        if (keyState[l] === 'hit') continue;
        if (s === 'hit' || s === 'near' || !keyState[l]) keyState[l] = s;
      }
      if (current === word) { done = true; sayEl.textContent = tr('You won') + ' - ' + rows.length + '/6'; }
      else if (rows.length === 6) { done = true; sayEl.textContent = tr('The word was') + ': ' + word; }
      else sayEl.textContent = '';
      current = '';
      paint();
    }
    function press(l) {
      if (done || current.length >= 5) return;
      current += l;
      paint();
    }
    keysEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-key');
      if (!b) return;
      if (b.hasAttribute('data-enter')) return submit();
      if (b.hasAttribute('data-back')) { current = current.slice(0, -1); paint(); return; }
      var l = b.getAttribute('data-l');
      if (l) press(l);
    });
    /* the keyboard is the page's, not the dialog's: a phone gets the buttons
       above, a laptop gets this */
    function onKey(ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); submit(); return; }
      if (ev.key === 'Backspace') { ev.preventDefault(); current = current.slice(0, -1); paint(); return; }
      if (ev.key.length === 1 && AR_LETTERS.indexOf(ev.key) !== -1) { ev.preventDefault(); press(ev.key); }
    }
    document.addEventListener('keydown', onKey);
    onClose(function () { document.removeEventListener('keydown', onKey); });
    again(function () { restart(g); }, h);
    paint();
    return h;
  };

  /* ---------------- reaction speed ---------------- */
  SOLO.reaction = function (g) {
    var best = bestGet('reaction');
    var h = shell(t(g.name),
      top(best ? tr('Best') + ': ' + best + ' ms' : '') +
      hint(t('Wait for the green, then tap as fast as you can')) +
      '<button type="button" class="g-react" id="gReact">' + esc(t('Tap to start')) + '</button>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var pad = h.querySelector('#gReact'), say = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    var armed = false, ready = false, timer = null, started = 0;
    function reset() {
      armed = false; ready = false;
      clearTimeout(timer);
      timer = null;
      pad.className = 'g-react';
      pad.textContent = t('Tap to start');
      say.textContent = '';
    }
    pad.addEventListener('click', function () {
      if (!armed) {
        armed = true;
        ready = false;
        pad.className = 'g-react wait';
        pad.textContent = t('Wait...');
        timer = setTimeout(function () {
          timer = null;
          ready = true;
          started = performance.now();
          pad.className = 'g-react go';
          pad.textContent = t('Tap now');
        }, 900 + Math.random() * 2600);
        return;
      }
      if (!ready) { say.textContent = tr('Too early. Try again.'); reset(); return; }
      var ms = Math.round(performance.now() - started);
      pad.className = 'g-react';
      pad.textContent = ms + ' ms';
      say.textContent = ms < 220 ? tr('That is fast.') : ms < 400 ? tr('Not bad.') : tr('Slow and steady.');
      if (!best || ms < best) { best = ms; bestSet('reaction', ms); }
      scoreEl.textContent = tr('Best') + ': ' + best + ' ms';
      armed = false; ready = false;
    });
    onClose(function () { clearTimeout(timer); timer = null; });
    again(reset, h);
    return h;
  };

  /* ---------------- number order ---------------- */
  SOLO.order = function (g) {
    var best = bestGet('order');
    var h = shell(t(g.name),
      top(best ? tr('Best') + ': ' + (best / 1000).toFixed(1) + ' s' : '') +
      hint(t('Tap the numbers from 1 to 9, in order')) +
      '<div class="g-order" id="gOrder" role="grid" aria-label="' + esc(t('Number grid')) + '"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var grid = h.querySelector('#gOrder'), say = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    var next = 1, startedAt = 0;
    function deal() {
      next = 1;
      startedAt = 0;
      var nums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
      for (var i = nums.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = nums[i]; nums[i] = nums[j]; nums[j] = tmp;
      }
      grid.innerHTML = nums.map(function (n) {
        return '<button type="button" class="g-otile" data-n="' + n + '">' + n + '</button>';
      }).join('');
      say.textContent = '';
    }
    grid.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-otile');
      if (!b || b.disabled) return;
      var n = +b.getAttribute('data-n');
      if (n !== next) { say.textContent = tr('That is not the next one.'); return; }
      if (!startedAt) startedAt = performance.now();
      b.disabled = true;
      b.classList.add('done');
      next++;
      if (next > 9) {
        var ms = Math.round(performance.now() - startedAt);
        say.textContent = tr('Done in order.') + ' ' + (ms / 1000).toFixed(1) + ' s';
        if (!best || ms < best) { best = ms; bestSet('order', ms); }
        scoreEl.textContent = tr('Best') + ': ' + (best / 1000).toFixed(1) + ' s';
      } else {
        say.textContent = (next - 1) + '/9';
      }
    });
    again(deal, h);
    deal();
    return h;
  };

  /* ---------------- sliding puzzle ---------------- */
  SOLO.slide = function (g) {
    var tiles = [];
    var h = shell(t(g.name),
      top('') +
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
    function solved() {
      for (var k = 0; k < 15; k++) if (tiles[k] !== k + 1) return false;
      return tiles[15] === 0;
    }
    /* a board built by legal moves is always solvable; the deal keeps doing
       moves until the picture is properly mixed */
    function deal() {
      tiles = [];
      for (var i = 1; i <= 15; i++) tiles.push(i);
      tiles.push(0);
      var last = -1;
      for (var k = 0; k < 300; k++) {
        var opts = neighbours().filter(function (x) { return x !== last; });
        var pick = opts[Math.floor(Math.random() * opts.length)];
        last = tiles.indexOf(0);
        var z = tiles.indexOf(0);
        tiles[z] = tiles[pick];
        tiles[pick] = 0;
      }
      paint();
    }
    function paint() {
      grid.innerHTML = tiles.map(function (v, idx) {
        return '<button type="button" class="g-tile' + (v ? '' : ' empty') + '" data-idx="' + idx + '"' +
          (v ? '' : ' tabindex="-1" aria-hidden="true"') + '>' + (v || '') + '</button>';
      }).join('');
      say.textContent = solved() ? tr('Solved.') : '';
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
    again(deal, h);
    deal();
    return h;
  };

  /* ---------------- the clock every quick game shares ---------------- */
  function clock(h, seconds, onEnd) {
    var bar = h.querySelector('#gBar > i');
    var left = seconds * 1000, last = Date.now(), id = null;
    function stop() { if (id) { clearInterval(id); id = null; } }
    function tick() {
      var now = Date.now();
      left -= (now - last);
      last = now;
      if (left < 0) left = 0;
      if (bar) bar.style.width = (left / (seconds * 1000)) * 100 + '%';
      if (left <= 0) { stop(); onEnd(); }
    }
    id = setInterval(tick, 100);
    onClose(stop);
    return { stop: stop };
  }
  function bar() { return '<div class="g-bar" id="gBar"><i></i></div>'; }

  /* ---------------- quick maths ---------------- */
  function mathsQuestion(level) {
    var ops = level < 2 ? ['+', '-'] : level < 4 ? ['+', '-', '×'] : ['+', '-', '×', '÷'];
    var op = ops[Math.floor(Math.random() * ops.length)];
    var a, b, ans;
    if (op === '+') {
      a = 5 + Math.floor(Math.random() * (10 + level * 12));
      b = 3 + Math.floor(Math.random() * (8 + level * 8));
      ans = a + b;
    } else if (op === '-') {
      a = 12 + Math.floor(Math.random() * (10 + level * 12));
      b = 2 + Math.floor(Math.random() * (a - 2));
      ans = a - b;
    } else if (op === '×') {
      a = 2 + Math.floor(Math.random() * (level < 4 ? 9 : 12));
      b = 2 + Math.floor(Math.random() * 9);
      ans = a * b;
    } else {
      b = 2 + Math.floor(Math.random() * 9);
      ans = 2 + Math.floor(Math.random() * 11);
      a = b * ans;
    }
    return { text: a + ' ' + op + ' ' + b, ans: ans };
  }
  /* three wrong answers near the right one, so the options cannot be guessed
     from their size */
  function optionsFor(ans) {
    var out = [ans], guard = 0;
    while (out.length < 4 && guard++ < 80) {
      var spread = Math.max(3, Math.round(Math.abs(ans) * 0.3));
      var d = ans + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * spread));
      if (d >= 0 && out.indexOf(d) === -1) out.push(d);
    }
    while (out.length < 4) out.push(ans + out.length);
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t2 = out[i]; out[i] = out[j]; out[j] = t2;
    }
    return out;
  }
  SOLO.math = function (g) {
    var score = 0, streak = 0, best = bestGet('math'), over = false, level = 1;
    var h = shell(t(g.name),
      top('') + bar() +
      hint(t('Answer as many as you can in 60 seconds')) +
      '<div class="g-q" id="gQ" aria-live="polite"></div>' +
      '<div class="g-opts" id="gOpts"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var qEl = h.querySelector('#gQ'), optsEl = h.querySelector('#gOpts');
    var sayEl = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    var q = null, locked = false;
    function paintScore() {
      scoreEl.textContent = score + (streak > 1 ? ' · ' + streak + ' ' + tr('in a row') : '');
    }
    function ask() {
      if (over) return;
      locked = false;
      q = mathsQuestion(level);
      qEl.textContent = q.text + ' = ?';
      optsEl.innerHTML = optionsFor(q.ans).map(function (v) {
        return '<button type="button" class="g-opt" data-v="' + v + '">' + v + '</button>';
      }).join('');
      sayEl.textContent = '';
    }
    optsEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-opt');
      if (!b || locked || over) return;
      locked = true;
      var v = +b.getAttribute('data-v');
      if (v === q.ans) {
        score++;
        streak++;
        level = 1 + Math.floor(score / 4);
        b.classList.add('right');
        paintScore();
        setTimeout(ask, 220);
      } else {
        streak = 0;
        b.classList.add('wrong');
        optsEl.querySelectorAll('.g-opt').forEach(function (o) {
          if (+o.getAttribute('data-v') === q.ans) o.classList.add('right');
        });
        sayEl.textContent = tr('The answer was') + ' ' + q.ans;
        paintScore();
        setTimeout(ask, 900);
      }
    });
    function finish() {
      over = true;
      if (score > best) { best = score; bestSet('math', score); }
      qEl.textContent = tr('Time is up');
      optsEl.innerHTML = '';
      sayEl.textContent = tr('You got') + ' ' + score + ' · ' + tr('Best') + ' ' + best;
    }
    clock(h, 60, finish);
    again(function () { restart(g); }, h);
    paintScore();
    ask();
    return h;
  };

  /* ---------------- number race ---------------- */
  SOLO.numrace = function (g) {
    var score = 0, best = bestGet('numrace'), over = false, picked = [];
    var h = shell(t(g.name),
      top('') + bar() +
      hint(t('Tap two numbers that add up to the target')) +
      '<div class="g-target" id="gT">' + esc(tr('Target')) + ': <b id="gTarget">0</b></div>' +
      '<div class="g-ngrid" id="gGrid" role="grid" aria-label="' + esc(t('Number grid')) + '"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var grid = h.querySelector('#gGrid'), tEl = h.querySelector('#gTarget');
    var sayEl = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    var nums = [], target = 0;
    function paintScore() { scoreEl.textContent = score; }
    function deal() {
      nums = [];
      for (var i = 0; i < 16; i++) nums.push(1 + Math.floor(Math.random() * 9));
      /* the target is the sum of two squares that are really on the board, so
         every round can be finished */
      var a = Math.floor(Math.random() * 16), b;
      do { b = Math.floor(Math.random() * 16); } while (b === a);
      target = nums[a] + nums[b];
      picked = [];
      paint();
    }
    function paint() {
      grid.innerHTML = nums.map(function (v, i) {
        return '<button type="button" class="g-ntile' + (picked.indexOf(i) !== -1 ? ' on' : '') +
          '" data-i="' + i + '">' + v + '</button>';
      }).join('');
      tEl.textContent = target;
    }
    grid.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-ntile');
      if (!b || over) return;
      var i = +b.getAttribute('data-i');
      var at = picked.indexOf(i);
      if (at !== -1) { picked.splice(at, 1); paint(); return; }
      picked.push(i);
      if (picked.length < 2) { paint(); return; }
      var sum = nums[picked[0]] + nums[picked[1]];
      if (sum === target) {
        score++;
        paintScore();
        sayEl.textContent = '';
        nums[picked[0]] = 1 + Math.floor(Math.random() * 9);
        nums[picked[1]] = 1 + Math.floor(Math.random() * 9);
        var a = Math.floor(Math.random() * 16), c;
        do { c = Math.floor(Math.random() * 16); } while (c === a);
        target = nums[a] + nums[c];
        picked = [];
        paint();
      } else {
        picked = [];
        sayEl.textContent = tr('Not the target');
        paint();
      }
    });
    function finish() {
      over = true;
      if (score > best) { best = score; bestSet('numrace', score); }
      sayEl.textContent = tr('Time is up') + ' · ' + score + ' · ' + tr('Best') + ' ' + best;
      grid.innerHTML = '';
    }
    clock(h, 60, finish);
    again(function () { restart(g); }, h);
    paintScore();
    deal();
    return h;
  };

  /* ---------------- order the sentence ---------------- */
  var SENTENCES = [
    ['أنا', 'بحب', 'القهوة', 'الصبح'],
    ['النهاردة', 'الجو', 'حر', 'أوي'],
    ['المدرسة', 'قريبة', 'من', 'البيت'],
    ['أكلنا', 'كشري', 'امبارح', 'بالليل'],
    ['هروح', 'النادي', 'بعد', 'الشغل'],
    ['القطة', 'نايمة', 'تحت', 'السرير'],
    ['بابا', 'اشترى', 'عربية', 'جديدة'],
    ['الامتحان', 'بكرة', 'الصبح', 'بدري'],
    ['بحب', 'أسمع', 'أغاني', 'في', 'الطريق'],
    ['المطعم', 'ده', 'أكله', 'حلو', 'جداً'],
    ['الشمس', 'بتغيب', 'ورا', 'الجبل'],
    ['صاحبي', 'ساكن', 'في', 'مدينة', 'تانية'],
    ['هنتقابل', 'قدام', 'المحطة', 'الساعة', 'ستة'],
    ['الجو', 'في', 'الإسكندرية', 'أحلى'],
    ['قرأت', 'كتاب', 'جميل', 'الأسبوع', 'اللي', 'فات'],
    ['الولد', 'بيلعب', 'كورة', 'في', 'الشارع'],
    ['المفتاح', 'سايبه', 'على', 'الطرابيزة'],
    ['قهوة', 'سادة', 'من', 'غير', 'سكر'],
    ['الطيارة', 'وصلت', 'متأخرة', 'ساعتين'],
    ['الامتحان', 'كان', 'سهل', 'الحمد', 'لله'],
    ['بنتعلم', 'عربي', 'كل', 'يوم'],
    ['الشغل', 'خلص', 'بدري', 'النهاردة'],
    ['هشتري', 'فاكهة', 'من', 'السوق'],
    ['الفيلم', 'ده', 'حلو', 'بس', 'طويل'],
    ['مفيش', 'نت', 'في', 'البيت', 'امبارح'],
    ['أمي', 'بتطبخ', 'أحلى', 'أكلة']
  ];
  SOLO.sentence = function (g) {
    var done = 0, wrong = 0, idx = -1, order = [], pool = [];
    var h = shell(t(g.name),
      top('') +
      hint(t('Tap the words in the right order')) +
      '<div class="g-line" id="gLine" aria-live="polite"></div>' +
      '<div class="g-chips" id="gPool"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var lineEl = h.querySelector('#gLine'), poolEl = h.querySelector('#gPool');
    var sayEl = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    function paintScore() { scoreEl.textContent = done + '/' + SENTENCES.length; }
    function deal() {
      idx = Math.floor(Math.random() * SENTENCES.length);
      var words = SENTENCES[idx].slice();
      pool = words.map(function (w, i) { return { id: i, w: w }; });
      /* a shuffle that never leaves the answer already in place */
      var tries = 0;
      do {
        for (var i = pool.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var t2 = pool[i]; pool[i] = pool[j]; pool[j] = t2;
        }
        tries++;
      } while (tries < 20 && pool.map(function (p) { return p.w; }).join(' ') === words.join(' '));
      order = [];
      sayEl.textContent = '';
      paint();
    }
    function paint() {
      lineEl.innerHTML = order.map(function (id) {
        return '<button type="button" class="g-chip placed" data-line="' + id + '">' + esc(byId(id).w) + '</button>';
      }).join('') || '<span class="g-hint">…</span>';
      poolEl.innerHTML = pool.map(function (p) {
        var used = order.indexOf(p.id) !== -1;
        return '<button type="button" class="g-chip' + (used ? ' done' : '') + '" data-pool="' + p.id + '"' +
          (used ? ' disabled' : '') + '>' + esc(p.w) + '</button>';
      }).join('');
      lineEl.className = 'g-line';
    }
    function byId(id) { return pool.filter(function (p) { return p.id === id; })[0]; }
    function check() {
      var words = SENTENCES[idx];
      var mine = order.map(function (id) { return byId(id).w; });
      if (mine.join(' ') === words.join(' ')) {
        done++;
        paintScore();
        lineEl.className = 'g-line ok';
        sayEl.textContent = tr('Right!') + ' ' + words.join(' ');
        setTimeout(deal, 900);
      } else {
        wrong++;
        sayEl.textContent = tr('Not quite. Tap a word to take it back.');
        lineEl.className = 'g-line bad';
      }
    }
    poolEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-pool]');
      if (!b || b.disabled) return;
      order.push(+b.getAttribute('data-pool'));
      paint();
      if (order.length === SENTENCES[idx].length) check();
    });
    lineEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-line]');
      if (!b) return;
      var id = +b.getAttribute('data-line');
      var at = order.indexOf(id);
      if (at !== -1) order.splice(at, 1);
      paint();
    });
    again(function () { done = 0; wrong = 0; paintScore(); deal(); }, h);
    paintScore();
    deal();
    return h;
  };

  /* ---------------- the shared quiz: a picture or a line, four answers -------- */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t2 = a[i]; a[i] = a[j]; a[j] = t2;
    }
    return a;
  }
  function quiz(g, cfg) {
    var items = cfg.items, key = cfg.key, size = Math.min(cfg.size || 10, items.length);
    var bag = shuffle(items.map(function (_, i) { return i; })).slice(0, size);
    var at = 0, score = 0, best = bestGet(key), locked = false;
    var h = shell(t(g.name),
      top('') +
      hint(t(cfg.hint)) +
      '<div class="' + cfg.cls + '" id="gPic" aria-live="polite"></div>' +
      '<div class="g-opts" id="gOpts"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var picEl = h.querySelector('#gPic'), optsEl = h.querySelector('#gOpts');
    var sayEl = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    function paintScore() { scoreEl.textContent = score + '/' + size; }
    function ask() {
      if (at >= bag.length) return finish();
      locked = false;
      var item = items[bag[at]];
      picEl.innerHTML = item.q;
      /* three wrong titles from the same list: no answer appears twice */
      var others = shuffle(items.filter(function (x) { return x.a !== item.a; })
        .map(function (x) { return x.a; })).slice(0, 3);
      var opts = shuffle(others.concat([item.a]));
      optsEl.innerHTML = opts.map(function (a) {
        return '<button type="button" class="g-opt" data-a="' + esc(a) + '">' + esc(a) + '</button>';
      }).join('');
      sayEl.textContent = '';
    }
    optsEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-opt');
      if (!b || locked) return;
      locked = true;
      var item = items[bag[at]];
      var picked = b.getAttribute('data-a');
      if (picked === item.a) {
        score++;
        b.classList.add('right');
        paintScore();
        at++;
        setTimeout(ask, 700);
      } else {
        b.classList.add('wrong');
        optsEl.querySelectorAll('.g-opt').forEach(function (o) {
          if (o.getAttribute('data-a') === item.a) o.classList.add('right');
        });
        sayEl.textContent = tr('It is') + ' ' + item.a;
        at++;
        setTimeout(ask, 1200);
      }
    });
    function finish() {
      if (score > best) { best = score; bestSet(key, score); }
      picEl.innerHTML = '<b>' + esc(tr('You got')) + ' ' + score + '/' + size + '</b>';
      optsEl.innerHTML = '';
      sayEl.textContent = tr('Best') + ': ' + best + '/' + size;
      var nb = h.querySelector('#gAgain');
      if (nb) nb.textContent = tr('Play again');
    }
    again(function () { restart(g); }, h);
    paintScore();
    ask();
    return h;
  }

  /* ---------------- guess the picture ---------------- */
  var PICTURES = [
    { q: '🐘', a: 'فيل' }, { q: '🦁', a: 'أسد' }, { q: '🐟', a: 'سمكة' }, { q: '🐍', a: 'تعبان' },
    { q: '🦋', a: 'فراشة' }, { q: '🐢', a: 'سلحفاة' }, { q: '🐝', a: 'نحلة' }, { q: '🐫', a: 'جمل' },
    { q: '🍉', a: 'بطيخ' }, { q: '🍌', a: 'موز' }, { q: '🍕', a: 'بيتزا' }, { q: '🥕', a: 'جزر' },
    { q: '🍇', a: 'عنب' }, { q: '🌵', a: 'صبار' }, { q: '🌻', a: 'عبّاد الشمس' }, { q: '🍓', a: 'فراولة' },
    { q: '🚗', a: 'عربية' }, { q: '✈️', a: 'طيارة' }, { q: '🚢', a: 'سفينة' }, { q: '🚲', a: 'عجلة' },
    { q: '🏠', a: 'بيت' }, { q: '🔑', a: 'مفتاح' }, { q: '☂️', a: 'شمسية' }, { q: '🕰️', a: 'ساعة' },
    { q: '📚', a: 'كتب' }, { q: '🎸', a: 'جيتار' }, { q: '👑', a: 'تاج' }, { q: '🎈', a: 'بالونة' },
    { q: '🌙', a: 'قمر' }, { q: '☀️', a: 'شمس' }, { q: '⚽', a: 'كورة' }, { q: '🧦', a: 'شراب' },
    { q: '🍞', a: 'عيش' }, { q: '🧀', a: 'جبنة' }, { q: '☕', a: 'قهوة' }, { q: '🦷', a: 'سنة' }
  ];
  SOLO.picword = function (g) {
    return quiz(g, { key: 'picword', cls: 'g-pic', hint: 'What is in the picture?', items: PICTURES, size: 10 });
  };

  /* ---------------- guess the song ----------------
     There is no music in this build: no audio file ships with the site, and a
     licensed clip is not something the code can supply. The game is the words
     instead - a famous line, and the song it opens. */
  var SONGS = [
    { q: 'أهواك، أهواك، ولو رحت بعيد', a: 'أهواك' },
    { q: 'ألف ليلة وليلة، حبيبي', a: 'ألف ليلة وليلة' },
    { q: 'أنت عمري، اللي ابتدا حبي معاك', a: 'أنت عمري' },
    { q: 'يا فؤادي لا تسل أين الهوى', a: 'الأطلال' },
    { q: 'قامت تعجن في الفجرية', a: 'الحلوة دي' },
    { q: 'سيرة الحب، سيرة الحب', a: 'سيرة الحب' },
    { q: 'فاتت جنبنا، فاتت جنبنا', a: 'فاتت جنبنا' },
    { q: 'حب إيه اللي انت جاي تقول عليه', a: 'حب إيه' },
    { q: 'أنا في انتظارك، والليل طويل', a: 'أنا في انتظارك' },
    { q: 'عوّدت عيني ع الحبايب', a: 'عوّدت عيني' },
    { q: 'تملي معاك، ولو حتى بعيد عني', a: 'تملي معاك' },
    { q: 'نور العين، يا نور العين', a: 'نور العين' },
    { q: 'لسه فاكر، لسه فاكر', a: 'لسه فاكر' },
    { q: 'بحلم بيك، والليل طوّال', a: 'بحلم بيك' },
    { q: 'على قد الشوق اللي في عيوني', a: 'على قد الشوق' },
    { q: 'أول مرة تحب يا قلبي', a: 'أول مرة تحب' },
    { q: 'يا حبيبتي يا مصر', a: 'يا حبيبتي يا مصر' },
    { q: 'بلادي بلادي بلادي، لكِ حبي وفؤادي', a: 'بلادي بلادي' },
    { q: 'زوروني كل سنة مرة', a: 'زوروني' },
    { q: 'الجندول، الجندول', a: 'الجندول' },
    { q: 'يا ورد على فل وياسمين', a: 'يا ورد على فل' },
    { q: 'أنا كل ما أقول التوبة', a: 'أنا كل ما أقول التوبة' },
    { q: 'يا مسافر وحدك، وفي الغربة', a: 'يا مسافر وحدك' },
    { q: 'يا حبيبي يا نور العين، يا أغلى من عيني', a: 'يا حبيبي يا نور العين' }
  ];
  SOLO.song = function (g) {
    return quiz(g, {
      key: 'song', cls: 'g-lyric', hint: 'Which song is this line from?',
      items: SONGS.map(function (s) { return { q: '«' + s.q + '»', a: s.a }; }), size: 10
    });
  };

  /* ---------------- mini sudoku ---------------- */
  function sudokuOk(g, r, c, v) {
    for (var i = 0; i < 6; i++) {
      if (g[r * 6 + i] === v) return false;
      if (g[i * 6 + c] === v) return false;
    }
    var br = Math.floor(r / 2) * 2, bc = Math.floor(c / 3) * 3;
    for (var rr = br; rr < br + 2; rr++) {
      for (var cc = bc; cc < bc + 3; cc++) if (g[rr * 6 + cc] === v) return false;
    }
    return true;
  }
  function sudokuFill(g) {
    var idx = g.indexOf(0);
    if (idx === -1) return true;
    var r = Math.floor(idx / 6), c = idx % 6;
    var vals = shuffle([1, 2, 3, 4, 5, 6]);
    for (var i = 0; i < 6; i++) {
      if (sudokuOk(g, r, c, vals[i])) {
        g[idx] = vals[i];
        if (sudokuFill(g)) return true;
        g[idx] = 0;
      }
    }
    return false;
  }
  function sudokuPuzzle(givens) {
    var full = new Array(36).fill(0);
    sudokuFill(full);
    var puzzle = full.slice();
    var order = shuffle(full.map(function (_, i) { return i; }));
    var taken = 0;
    for (var i = 0; i < order.length && taken < 36 - givens; i++) {
      puzzle[order[i]] = 0;
      taken++;
    }
    return { full: full, puzzle: puzzle };
  }
  SOLO.sudoku = function (g) {
    var made = sudokuPuzzle(19);
    var cells = made.puzzle.map(function (v) { return { v: v, given: v !== 0 }; });
    var sel = -1;
    var h = shell(t(g.name),
      top('') +
      hint(t('Fill every row, column and box with 1 to 6')) +
      '<div class="g-sud" id="gSud" role="grid" aria-label="' + esc(t('Sudoku board')) + '"></div>' +
      '<div class="g-numpad" id="gPad">' +
        [1, 2, 3, 4, 5, 6].map(function (n) {
          return '<button type="button" class="g-numbtn" data-n="' + n + '">' + n + '</button>';
        }).join('') +
        '<button type="button" class="g-numbtn erase" data-n="0" aria-label="' + esc(t('Erase')) + '">⌫</button>' +
      '</div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var grid = h.querySelector('#gSud'), say = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    function conflicts() {
      var bad = {};
      for (var i = 0; i < 36; i++) {
        var v = cells[i].v;
        if (!v) continue;
        var r = Math.floor(i / 6), c = i % 6;
        for (var k = 0; k < 36; k++) {
          if (k === i || cells[k].v !== v) continue;
          var r2 = Math.floor(k / 6), c2 = k % 6;
          var sameBox = Math.floor(r / 2) === Math.floor(r2 / 2) && Math.floor(c / 3) === Math.floor(c2 / 3);
          if (r === r2 || c === c2 || sameBox) { bad[i] = true; bad[k] = true; }
        }
      }
      return bad;
    }
    function paint() {
      var bad = conflicts();
      grid.innerHTML = cells.map(function (cell, i) {
        var r = Math.floor(i / 6), c = i % 6;
        var box = (Math.floor(r / 2) + Math.floor(c / 3)) % 2;
        return '<button type="button" class="g-scell' + (cell.given ? ' given' : '') +
          (i === sel ? ' sel' : '') + (bad[i] ? ' bad' : '') + '" data-i="' + i + '" data-box="' + box + '">' +
          (cell.v || '') + '</button>';
      }).join('');
      var filled = cells.filter(function (c2) { return c2.v; }).length;
      scoreEl.textContent = filled + '/36';
      if (filled === 36 && Object.keys(bad).length === 0) {
        say.textContent = tr('Solved.');
        grid.querySelectorAll('.g-scell').forEach(function (b) { b.disabled = true; });
      }
    }
    grid.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-scell');
      if (!b) return;
      var i = +b.getAttribute('data-i');
      if (cells[i].given) { sel = -1; paint(); return; }
      sel = i;
      paint();
    });
    h.querySelector('#gPad').addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-numbtn');
      if (!b) return;
      if (sel < 0) { say.textContent = tr('Pick a square first.'); return; }
      cells[sel].v = +b.getAttribute('data-n');
      say.textContent = '';
      paint();
    });
    again(function () { restart(g); }, h);
    paint();
    return h;
  };

  /* ---------------- jigsaw ---------------- */
  var ART = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">' +
      '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#60a5fa"/></linearGradient></defs>' +
      '<rect width="300" height="300" fill="url(#s)"/>' +
      '<circle cx="210" cy="80" r="34" fill="#fde047"/>' +
      '<rect y="180" width="300" height="120" fill="#0e7490"/>' +
      '<path d="M0 200 q40 -18 80 0 t80 0 t80 0 t80 0 v18 q-40 18 -80 0 t-80 0 t-80 0 t-80 0z" fill="#0891b2"/>' +
      '<path d="M0 240 q40 -18 80 0 t80 0 t80 0 t80 0 v20 q-40 18 -80 0 t-80 0 t-80 0 t-80 0z" fill="#155e75"/>' +
    '</svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">' +
      '<rect width="300" height="300" fill="#bfdbfe"/>' +
      '<circle cx="60" cy="60" r="26" fill="#fde047"/>' +
      '<rect y="200" width="300" height="100" fill="#4d7c0f"/>' +
      '<rect x="90" y="130" width="120" height="80" fill="#d6d3d1"/>' +
      '<path d="M80 130 L150 80 L220 130z" fill="#b91c1c"/>' +
      '<rect x="135" y="165" width="30" height="45" fill="#7c2d12"/>' +
      '<rect x="100" y="145" width="25" height="25" fill="#93c5fd"/>' +
      '<rect x="175" y="145" width="25" height="25" fill="#93c5fd"/>' +
      '<rect x="230" y="150" width="12" height="60" fill="#78350f"/>' +
      '<circle cx="236" cy="140" r="30" fill="#15803d"/>' +
    '</svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">' +
      '<rect width="300" height="300" fill="#0f172a"/>' +
      '<circle cx="220" cy="70" r="30" fill="#f8fafc"/>' +
      '<circle cx="208" cy="62" r="26" fill="#0f172a"/>' +
      '<circle cx="60" cy="50" r="3" fill="#e2e8f0"/><circle cx="110" cy="90" r="2.5" fill="#e2e8f0"/>' +
      '<circle cx="160" cy="40" r="2" fill="#e2e8f0"/><circle cx="90" cy="140" r="2" fill="#e2e8f0"/>' +
      '<circle cx="250" cy="150" r="2.5" fill="#e2e8f0"/><circle cx="40" cy="200" r="2" fill="#e2e8f0"/>' +
      '<path d="M0 260 L90 170 L170 250 L240 190 L300 240 v60 H0z" fill="#1e293b"/>' +
      '<path d="M0 300 L0 275 L300 250 v50z" fill="#334155"/>' +
    '</svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">' +
      '<rect width="300" height="300" fill="#fde68a"/>' +
      '<circle cx="70" cy="70" r="28" fill="#f97316"/>' +
      '<rect y="210" width="300" height="90" fill="#d97706"/>' +
      '<path d="M60 210 L140 110 L220 210z" fill="#b45309"/>' +
      '<path d="M170 210 L235 130 L300 210z" fill="#92400e"/>' +
      '<circle cx="250" cy="70" r="4" fill="#7c2d12"/><circle cx="200" cy="45" r="3" fill="#7c2d12"/>' +
    '</svg>'
  ];
  /* single quotes around the url: the tile's style attribute is written as
     double-quoted HTML, and a double quote inside it would cut the value */
  function artUrl(i) { return "url('data:image/svg+xml;charset=utf-8," + encodeURIComponent(ART[i]) + "')"; }
  SOLO.jigsaw = function (g) {
    var which = Math.floor(Math.random() * ART.length);
    var pos = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    var tries = 0;
    do { shuffle(pos); tries++; } while (tries < 30 && pos.join('') === '012345678');
    var sel = -1, moves = 0;
    var h = shell(t(g.name),
      top('') +
      hint(t('Tap two pieces to swap them until the picture is right')) +
      '<div class="g-jref" id="gRef" aria-hidden="true"></div>' +
      '<div class="g-jig" id="gJig" role="grid" aria-label="' + esc(t('Puzzle board')) + '"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var grid = h.querySelector('#gJig'), say = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    var ref = h.querySelector('#gRef');
    ref.style.backgroundImage = artUrl(which);
    function paint() {
      grid.innerHTML = pos.map(function (piece, slot) {
        var r = Math.floor(piece / 3), c = piece % 3;
        return '<button type="button" class="g-jtile' + (slot === sel ? ' sel' : '') + '" data-slot="' + slot + '"' +
          ' style="background-image:' + artUrl(which) + ';background-size:300% 300%;background-position:' +
          (c * 50) + '% ' + (r * 50) + '%" aria-label="' + esc(t('Piece')) + ' ' + (piece + 1) + '"></button>';
      }).join('');
      scoreEl.textContent = moves + ' ' + tr('moves');
      if (pos.join('') === '012345678') {
        say.textContent = tr('Solved.') + ' ' + moves + ' ' + tr('moves');
        grid.querySelectorAll('.g-jtile').forEach(function (b) { b.disabled = true; });
      }
    }
    grid.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-jtile');
      if (!b) return;
      var slot = +b.getAttribute('data-slot');
      if (sel === -1) { sel = slot; paint(); return; }
      if (sel === slot) { sel = -1; paint(); return; }
      var t2 = pos[sel]; pos[sel] = pos[slot]; pos[slot] = t2;
      moves++;
      sel = -1;
      paint();
    });
    again(function () { restart(g); }, h);
    paint();
    return h;
  };


  /* ---------------- crossword ----------------
     Three grids generated from one word list, with every run of two or more
     letters checked against that list, so no square can spell a word the
     player was never given a clue for. The grid is drawn right to left, the
     way an Arabic row reads. */
  var CW = [{"h": 7, "w": 7, "grid": [[null, null, null, null, "ج", "ب", "ل"], ["م", "ط", "ر", null, "ز", null, "ب"], ["د", null, null, null, "ي", null, "ن"], ["ي", null, "ط", "ي", "ر", null, null], ["ن", "ه", "ر", null, "ة", null, null], ["ة", null, "ي", null, null, null, null], [null, null, "ق", "ل", "م", null, null]], "entries": [{"dir": "across", "r": 0, "c": 4, "w": "جبل", "clue": "عالي أوي", "num": 1}, {"dir": "down", "r": 0, "c": 4, "w": "جزيرة", "clue": "أرض حواليها مية", "num": 1}, {"dir": "down", "r": 0, "c": 6, "w": "لبن", "clue": "بنشربه", "num": 2}, {"dir": "across", "r": 1, "c": 0, "w": "مطر", "clue": "بينزل من السما", "num": 3}, {"dir": "down", "r": 1, "c": 0, "w": "مدينة", "clue": "كبيرة وفيها ناس كتير", "num": 3}, {"dir": "across", "r": 3, "c": 2, "w": "طير", "clue": "بيطير", "num": 4}, {"dir": "down", "r": 3, "c": 2, "w": "طريق", "clue": "بنمشي فيه", "num": 4}, {"dir": "across", "r": 4, "c": 0, "w": "نهر", "clue": "مياه بتمشي", "num": 5}, {"dir": "across", "r": 6, "c": 2, "w": "قلم", "clue": "بنكتب بيه", "num": 6}]}, {"h": 5, "w": 7, "grid": [["ن", null, "ع", null, null, null, null], ["و", null, "س", "م", "ك", null, null], ["ر", "م", "ل", null, "ت", null, "ن"], [null, "ط", null, null, "ا", null, "ه"], ["و", "ر", "د", null, "ب", "ح", "ر"]], "entries": [{"dir": "down", "r": 0, "c": 0, "w": "نور", "clue": "بيضوي الدنيا", "num": 1}, {"dir": "down", "r": 0, "c": 2, "w": "عسل", "clue": "حلو وبيعملوه النحل", "num": 2}, {"dir": "across", "r": 1, "c": 2, "w": "سمك", "clue": "بيعيش في المية", "num": 3}, {"dir": "down", "r": 1, "c": 4, "w": "كتاب", "clue": "بنقرا فيه", "num": 4}, {"dir": "across", "r": 2, "c": 0, "w": "رمل", "clue": "في الصحرا", "num": 5}, {"dir": "down", "r": 2, "c": 1, "w": "مطر", "clue": "بينزل من السما", "num": 6}, {"dir": "down", "r": 2, "c": 6, "w": "نهر", "clue": "مياه بتمشي", "num": 7}, {"dir": "across", "r": 4, "c": 0, "w": "ورد", "clue": "ريحته حلوة", "num": 8}, {"dir": "across", "r": 4, "c": 4, "w": "بحر", "clue": "مياه كتير", "num": 9}]}, {"h": 7, "w": 7, "grid": [["ك", null, "ط", null, null, null, null], ["ت", "م", "ر", null, "ج", "ب", "ل"], ["ا", null, "ي", null, "س", null, "ب"], ["ب", null, "ق", "م", "ر", null, "ن"], [null, null, null, "ص", null, "و", null], [null, null, null, "ن", "و", "ر", null], [null, null, null, "ع", null, "د", null]], "entries": [{"dir": "down", "r": 0, "c": 0, "w": "كتاب", "clue": "بنقرا فيه", "num": 1}, {"dir": "down", "r": 0, "c": 2, "w": "طريق", "clue": "بنمشي فيه", "num": 2}, {"dir": "across", "r": 1, "c": 0, "w": "تمر", "clue": "فاكهة من الصحرا", "num": 3}, {"dir": "across", "r": 1, "c": 4, "w": "جبل", "clue": "عالي أوي", "num": 4}, {"dir": "down", "r": 1, "c": 4, "w": "جسر", "clue": "بيعدي فوق النهر", "num": 4}, {"dir": "down", "r": 1, "c": 6, "w": "لبن", "clue": "بنشربه", "num": 5}, {"dir": "across", "r": 3, "c": 2, "w": "قمر", "clue": "بيبان بالليل", "num": 6}, {"dir": "down", "r": 3, "c": 3, "w": "مصنع", "clue": "بيتصنع فيه", "num": 7}, {"dir": "down", "r": 4, "c": 5, "w": "ورد", "clue": "ريحته حلوة", "num": 8}, {"dir": "across", "r": 5, "c": 3, "w": "نور", "clue": "بيضوي الدنيا", "num": 9}]}];
  SOLO.crossword = function (g) {
    var p = CW[Math.floor(Math.random() * CW.length)];
    var rows = p.h, cols = p.w;
    var solution = {};
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        if (p.grid[r][c]) solution[r + ',' + c] = p.grid[r][c];
      }
    }
    var typed = {};
    var sel = null;
    var entries = p.entries.map(function (e) {
      var cells = [];
      for (var i = 0; i < e.w.length; i++) {
        cells.push(e.dir === 'across' ? { r: e.r, c: e.c + i } : { r: e.r + i, c: e.c });
      }
      return { num: e.num, dir: e.dir, clue: e.clue, w: e.w, cells: cells };
    });
    var starts = {};
    entries.forEach(function (e) { starts[e.cells[0].r + ',' + e.cells[0].c] = e.num; });
    var h = shell(t(g.name),
      top('') +
      hint(t('Tap a square, then type the letters')) +
      '<div class="g-cw" id="gCw" role="grid" aria-label="' + esc(t('Crossword board')) + '"></div>' +
      '<div class="g-keys g-cwkeys" id="gCwKeys">' + AR_LETTERS.map(function (l) {
        return '<button type="button" class="g-key" data-l="' + l + '">' + l + '</button>';
      }).join('') + '<button type="button" class="g-key wide" data-back="1">' + esc(t('Erase')) + '</button></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>' +
      '<div class="g-clues" id="gClues"></div>');
    var grid = h.querySelector('#gCw'), say = h.querySelector('#gSay');
    grid.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
    var scoreEl = h.querySelector('#gScore');
    function entryOf(cell) {
      var list = entries.filter(function (e) {
        return e.cells.some(function (x) { return x.r === cell.r && x.c === cell.c; });
      });
      if (!list.length) return null;
      var same = list.filter(function (e) { return e.dir === sel.dir; })[0];
      return same || list[0];
    }
    function paint() {
      var active = sel ? entryOf(sel) : null;
      var html = '';
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var key = r + ',' + c;
          if (!solution[key]) { html += '<span class="g-cwblock"></span>'; continue; }
          var on = active && active.cells.some(function (x) { return x.r === r && x.c === c; });
          var bad = typed[key] && typed[key] !== solution[key];
          html += '<button type="button" class="g-cwcell' + (on ? ' on' : '') +
            (sel && sel.r === r && sel.c === c ? ' cur' : '') + (bad ? ' bad' : '') + '" data-r="' + r + '" data-c="' + c + '">' +
            (starts[key] ? '<i>' + starts[key] + '</i>' : '') +
            '<span class="g-cwl">' + esc(typed[key] || '') + '</span></button>';
        }
      }
      grid.innerHTML = html;
      var filled = Object.keys(solution).filter(function (k) { return typed[k]; }).length;
      scoreEl.textContent = filled + '/' + Object.keys(solution).length;
      var clues = '<div class="g-cluecol"><h4>' + esc(t('Across')) + '</h4>' +
        entries.filter(function (e) { return e.dir === 'across'; }).map(function (e) {
          return '<button type="button" class="g-clue' + (active === e ? ' on' : '') + '" data-num="' + e.num + '" data-dir="across">' +
            '<b>' + e.num + '</b> ' + esc(e.clue) + ' <em>(' + e.w.length + ')</em></button>';
        }).join('') + '</div>' +
        '<div class="g-cluecol"><h4>' + esc(t('Down')) + '</h4>' +
        entries.filter(function (e) { return e.dir === 'down'; }).map(function (e) {
          return '<button type="button" class="g-clue' + (active === e ? ' on' : '') + '" data-num="' + e.num + '" data-dir="down">' +
            '<b>' + e.num + '</b> ' + esc(e.clue) + ' <em>(' + e.w.length + ')</em></button>';
        }).join('') + '</div>';
      h.querySelector('#gClues').innerHTML = clues;
      if (filled === Object.keys(solution).length) {
        var wrong = Object.keys(solution).filter(function (k) { return typed[k] !== solution[k]; }).length;
        if (!wrong) {
          say.textContent = tr('Solved.');
          grid.querySelectorAll('.g-cwcell').forEach(function (b) { b.disabled = true; });
        } else {
          say.textContent = tr('Some letters are wrong.') ;
        }
      }
    }
    grid.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-cwcell');
      if (!b) return;
      var r = +b.getAttribute('data-r'), c = +b.getAttribute('data-c');
      if (sel && sel.r === r && sel.c === c) {
        var list = entries.filter(function (e) {
          return e.cells.some(function (x) { return x.r === r && x.c === c; });
        });
        if (list.length > 1) sel = { r: r, c: c, dir: sel.dir === 'across' ? 'down' : 'across' };
      } else sel = { r: r, c: c, dir: sel ? sel.dir : 'across' };
      paint();
    });
    h.querySelector('#gClues').addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-clue');
      if (!b) return;
      var num = +b.getAttribute('data-num'), dir = b.getAttribute('data-dir');
      var e = entries.filter(function (x) { return x.num === num && x.dir === dir; })[0];
      if (e) { sel = { r: e.cells[0].r, c: e.cells[0].c, dir: e.dir }; paint(); }
    });
    h.querySelector('#gCwKeys').addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-key');
      if (!b || !sel) return;
      var e = entryOf(sel);
      var at = e ? e.cells.findIndex(function (x) { return x.r === sel.r && x.c === sel.c; }) : -1;
      if (b.hasAttribute('data-back')) {
        typed[sel.r + ',' + sel.c] = '';
        paint();
        return;
      }
      var l = b.getAttribute('data-l');
      if (!l) return;
      typed[sel.r + ',' + sel.c] = l;
      if (e && at >= 0 && at < e.cells.length - 1) sel = { r: e.cells[at + 1].r, c: e.cells[at + 1].c, dir: e.dir };
      paint();
    });
    again(function () { restart(g); }, h);
    sel = { r: entries[0].cells[0].r, c: entries[0].cells[0].c, dir: entries[0].dir };
    paint();
    return h;
  };

  /* ---------------- dominoes ---------------- */
  var PIPS = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function halfHtml(n) {
    var on = PIPS[n] || [];
    var out = '<span class="g-dom-half">';
    for (var i = 0; i < 9; i++) out += '<i' + (on.indexOf(i) !== -1 ? ' class="on"' : '') + '></i>';
    return out + '</span>';
  }
  function domHtml(a, b, cls, attrs) {
    return '<button type="button" class="g-dom ' + (cls || '') + '" ' + (attrs || '') + '>' +
      halfHtml(a) + halfHtml(b) + '</button>';
  }
  SOLO.domino = function (g) {
    var deck = [], a, b;
    for (a = 0; a <= 6; a++) for (b = a; b <= 6; b++) deck.push([a, b]);
    shuffle(deck);
    var hand = deck.splice(0, 7), ai = deck.splice(0, 7), yard = deck;
    var chain = [], over = false, pending = null, turn = 'you', timer = null;
    var h = shell(t(g.name),
      top('') +
      hint(t('Match a tile to one of the two open ends')) +
      '<div class="g-chain" id="gChain"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>' +
      '<div class="g-hand" id="gHand"></div>');
    var chainEl = h.querySelector('#gChain'), handEl = h.querySelector('#gHand');
    var say = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    function ends() { return chain.length ? [chain[0][0], chain[chain.length - 1][1]] : [null, null]; }
    function fits(tile) {
      if (!chain.length) return ['first'];
      var e = ends(), out = [];
      if (tile[0] === e[0] || tile[1] === e[0]) out.push('left');
      if (tile[0] === e[1] || tile[1] === e[1]) out.push('right');
      return out;
    }
    function place(tile, side) {
      if (!chain.length) { chain.push([tile[0], tile[1]]); return; }
      var e = ends();
      if (side === 'left') chain.unshift(tile[0] === e[0] ? [tile[1], tile[0]] : [tile[0], tile[1]]);
      else chain.push(tile[1] === e[1] ? [tile[0], tile[1]] : [tile[1], tile[0]]);
    }
    function sum(list) { return list.reduce(function (s, t) { return s + t[0] + t[1]; }, 0); }
    function paint() {
      chainEl.innerHTML = chain.length ? chain.map(function (t) { return domHtml(t[0], t[1], 'chain'); }).join('') :
        '<span class="g-hint">' + esc(t('Play any tile to start')) + '</span>';
      handEl.innerHTML = hand.map(function (t, i) {
        var ok = fits(t).length > 0;
        return domHtml(t[0], t[1], ok ? 'playable' : '', 'data-i="' + i + '"');
      }).join('');
      scoreEl.textContent = tr('Tiles left') + ': ' + hand.length + ' · ' + tr('Opponent') + ': ' + ai.length +
        ' · ' + tr('Boneyard') + ': ' + yard.length;
    }
    function blockedEnd() {
      over = true;
      var mine = sum(hand), theirs = sum(ai);
      say.textContent = (mine < theirs ? tr('You won on points.') : mine > theirs ? tr('You lost on points.') : tr('A draw.')) +
        ' ' + mine + ' - ' + theirs;
      paint();
    }
    function drawFor(list) {
      var got = false;
      while (yard.length) {
        var t = yard.pop();
        list.push(t);
        got = true;
        if (fits(t).length) break;
      }
      return got;
    }
    function aiTurn() {
      if (over) return;
      timer = null;
      var pick = -1, bestSum = -1;
      for (var i = 0; i < ai.length; i++) {
        if (fits(ai[i]).length && sum([ai[i]]) > bestSum) { bestSum = sum([ai[i]]); pick = i; }
      }
      if (pick === -1) {
        if (drawFor(ai)) { timer = setTimeout(aiTurn, 400); return; }
        say.textContent = tr('The opponent cannot play.');
        turn = 'you';
        playerTurn(true);
        return;
      }
      var tile = ai.splice(pick, 1)[0];
      var f = fits(tile);
      place(tile, f[0] === 'left' ? 'left' : 'right');
      paint();
      if (!ai.length) { over = true; say.textContent = tr('You lost. The opponent finished.'); paint(); return; }
      turn = 'you';
      playerTurn(false);
    }
    /* the player's turn, including the two things a real game asks of them:
       draw while nothing fits, and pass when the boneyard is empty */
    function playerTurn(afterPass) {
      if (over) return;
      if (hand.some(function (t) { return fits(t).length; })) {
        if (!afterPass) say.textContent = tr('Your turn');
        paint();
        return;
      }
      if (yard.length) {
        say.innerHTML = esc(tr('Nothing fits. Draw a tile.')) + ' ' +
          '<button type="button" class="g-btn small" data-draw="1">' + esc(t('Draw')) + '</button>';
        paint();
        return;
      }
      var aiCan = ai.some(function (t) { return fits(t).length; });
      if (!aiCan) { blockedEnd(); return; }
      say.textContent = tr('You passed. Your turn is over.');
      turn = 'ai';
      timer = setTimeout(aiTurn, 600);
    }
    handEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-dom');
      if (!b || over || turn !== 'you') return;
      var i = +b.getAttribute('data-i');
      var tile = hand[i];
      var f = fits(tile);
      if (!f.length) { say.textContent = tr('That tile does not fit.'); return; }
      if (f.length === 2 && chain.length) {
        pending = i;
        paint();
        say.innerHTML = esc(tr('Which side?')) + ' ' +
          '<button type="button" class="g-btn small" data-side="left">' + esc(tr('Right end')) + '</button> ' +
          '<button type="button" class="g-btn small" data-side="right">' + esc(tr('Left end')) + '</button>';
        return;
      }
      hand.splice(i, 1);
      place(tile, f[0] === 'left' ? 'left' : 'right');
      say.textContent = '';
      paint();
      if (!hand.length) { over = true; say.textContent = tr('You won. Your hand is empty.'); return; }
      turn = 'ai';
      timer = setTimeout(aiTurn, 650);
    });
    h.addEventListener('click', function (ev) {
      var sideBtn = ev.target.closest('[data-side]');
      if (sideBtn && pending !== null) {
        var tile = hand[pending];
        hand.splice(pending, 1);
        pending = null;
        place(tile, sideBtn.getAttribute('data-side'));
        say.textContent = '';
        paint();
        if (!hand.length) { over = true; say.textContent = tr('You won. Your hand is empty.'); return; }
        turn = 'ai';
        timer = setTimeout(aiTurn, 650);
        return;
      }
      var drawBtn = ev.target.closest('[data-draw]');
      if (drawBtn && turn === 'you' && !over) {
        drawFor(hand);
        say.textContent = tr('You drew a tile.');
        paint();
        playerTurn(false);
      }
    });
    again(function () { restart(g); }, h);
    onClose(function () { clearTimeout(timer); timer = null; });
    paint();
    playerTurn(false);
    return h;
  };

  /* ---------------- cards (klondike) ---------------- */
  var SUITS = ['♠', '♥', '♦', '♣'];
  var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  function isRed(c) { return c.s === 1 || c.s === 2; }
  function cardHtml(c, attrs, cls) {
    if (!c) return '<span class="g-cd empty ' + (cls || '') + '" ' + (attrs || '') + '></span>';
    if (!c.up) return '<span class="g-cd back ' + (cls || '') + '" ' + (attrs || '') + '></span>';
    return '<span class="g-cd' + (isRed(c) ? ' red' : '') + (cls ? ' ' + cls : '') + '" ' + (attrs || '') + '>' +
      '<b>' + RANKS[c.r - 1] + '</b><i>' + SUITS[c.s] + '</i></span>';
  }
  SOLO.cards = function (g) {
    var deck = [], s, r, i, j;
    for (s = 0; s < 4; s++) for (r = 1; r <= 13; r++) deck.push({ r: r, s: s });
    shuffle(deck);
    var tab = [[], [], [], [], [], [], []], stock = [], waste = [], found = [[], [], [], []];
    for (i = 0; i < 7; i++) {
      for (j = i; j < 7; j++) {
        var c = deck.pop();
        c.up = (i === j);
        tab[j].push(c);
      }
    }
    stock = deck;
    var sel = null, moves = 0, won = false;
    var h = shell(t(g.name),
      top('') +
      hint(t('Move the cards to the four piles, ace first')) +
      '<div class="g-sol" id="gSol"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var board = h.querySelector('#gSol'), say = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    function paint() {
      var html = '<div class="g-soltop">' +
        '<span class="g-pile" data-draw="1">' + (stock.length ? cardHtml({ r: 0, s: 0, up: false }) :
          '<span class="g-cd empty reload">↻</span>') + '</span>' +
        '<span class="g-pile" data-waste="1">' + (waste.length ? cardHtml(waste[waste.length - 1], 'data-sel="waste"') : '') + '</span>' +
        '<span class="g-solgap"></span>';
      for (var f = 0; f < 4; f++) {
        html += '<span class="g-pile" data-found="' + f + '">' +
          (found[f].length ? cardHtml(found[f][found[f].length - 1], 'data-selfound="' + f + '"') : '<span class="g-cd empty">' + SUITS[f] + '</span>') +
          '</span>';
      }
      html += '</div><div class="g-soltab">';
      for (var t2 = 0; t2 < 7; t2++) {
        html += '<div class="g-col" data-col="' + t2 + '">';
        if (!tab[t2].length) html += '<span class="g-cd empty" data-col="' + t2 + '" data-idx="-1"></span>';
        tab[t2].forEach(function (card, k) {
          var on = sel && sel.from === 'tab' && sel.pile === t2 && k >= sel.idx;
          html += cardHtml(card, 'data-col="' + t2 + '" data-idx="' + k + '"',
            (card.up ? ' up' : '') + (on ? ' sel' : ''));
        });
        html += '</div>';
      }
      html += '</div>';
      board.innerHTML = html;
      var done = found.reduce(function (n, f) { return n + f.length; }, 0);
      scoreEl.textContent = done + '/52 · ' + moves + ' ' + tr('moves');
    }
    function seqOk(pile, idx) {
      for (var k = idx; k < pile.length; k++) {
        if (!pile[k].up) return false;
        if (k > idx) {
          if (pile[k].r !== pile[k - 1].r - 1) return false;
          if (isRed(pile[k]) === isRed(pile[k - 1])) return false;
        }
      }
      return true;
    }
    function takeSel() {
      if (!sel) return [];
      if (sel.from === 'waste') return [waste[waste.length - 1]];
      if (sel.from === 'found') return [found[sel.pile][found[sel.pile].length - 1]];
      return tab[sel.pile].slice(sel.idx);
    }
    function removeSel() {
      if (!sel) return;
      if (sel.from === 'waste') { waste.pop(); }
      else if (sel.from === 'found') { found[sel.pile].pop(); }
      else {
        tab[sel.pile].length = sel.idx;
        var last = tab[sel.pile][tab[sel.pile].length - 1];
        if (last && !last.up) last.up = true;
      }
      sel = null;
    }
    function tryTab(col) {
      var cards = takeSel();
      if (!cards.length) return false;
      var pile = tab[col];
      var top = pile[pile.length - 1];
      var ok = top ? (top.up && isRed(top) !== isRed(cards[0]) && top.r === cards[0].r + 1) : cards[0].r === 13;
      if (!ok) { say.textContent = tr('That card cannot go there.'); return false; }
      removeSel();
      cards.forEach(function (c) { pile.push(c); });
      moves++;
      return true;
    }
    function tryFound(f) {
      var cards = takeSel();
      if (cards.length !== 1) { say.textContent = tr('One card at a time.'); return false; }
      var pile = found[f], card = cards[0], top = pile[pile.length - 1];
      var ok = top ? (top.s === card.s && card.r === top.r + 1) : card.r === 1;
      if (!ok) { say.textContent = tr('That card cannot go there.'); return false; }
      removeSel();
      pile.push(card);
      moves++;
      return true;
    }
    function checkWin() {
      var done = found.reduce(function (n, f) { return n + f.length; }, 0);
      if (done === 52 && !won) {
        won = true;
        say.textContent = tr('You won.') + ' ' + moves + ' ' + tr('moves');
      }
    }
    board.addEventListener('click', function (ev) {
      if (won) return;
      var el = ev.target.closest('[data-draw],[data-waste],[data-found],[data-selfound],[data-col]');
      if (!el) return;
      say.textContent = '';
      if (el.hasAttribute('data-draw')) {
        if (stock.length) { var c = stock.pop(); c.up = true; waste.push(c); moves++; }
        else if (waste.length) { while (waste.length) { var w = waste.pop(); w.up = false; stock.push(w); } moves++; }
        sel = null;
        paint();
        return;
      }
      if (el.hasAttribute('data-waste')) {
        if (!waste.length) return;
        sel = { from: 'waste' };
        paint();
        return;
      }
      if (el.hasAttribute('data-selfound')) {
        sel = { from: 'found', pile: +el.getAttribute('data-selfound') };
        paint();
        return;
      }
      if (el.hasAttribute('data-found')) {
        if (sel && tryFound(+el.getAttribute('data-found'))) { paint(); checkWin(); return; }
        sel = null; paint();
        return;
      }
      var col = +el.getAttribute('data-col');
      var idx = +el.getAttribute('data-idx');
      if (sel) {
        if (tryTab(col)) { paint(); checkWin(); return; }
        sel = null;
        paint();
        return;
      }
      var pile = tab[col];
      if (idx < 0 || !pile.length) { sel = null; paint(); return; }
      if (!pile[idx].up) {
        if (idx === pile.length - 1) { pile[idx].up = true; moves++; }
        paint();
        return;
      }
      if (!seqOk(pile, idx)) { say.textContent = tr('Only a run can move together.'); return; }
      sel = { from: 'tab', pile: col, idx: idx };
      paint();
    });
    again(function () { restart(g); }, h);
    paint();
    return h;
  };

  /* ---------------- small chess ----------------
     Full moves, captures, castling, promotion and the three endings (mate,
     stalemate, and the fifty-move-free draw of a bare king against a bare
     king). En passant is left out, the way the small board games leave it out.
     The board is a string per square: upper case is white, lower case black. */
  var CH_VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  var CH_GLYPH = {
    K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
    k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟'
  };
  function chSide(p) { return p ? (p === p.toUpperCase() ? 'w' : 'b') : ''; }
  function chOn(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
  function chAt(bd, r, c) { return chOn(r, c) ? bd[r * 8 + c] : ''; }
  function chFindKing(bd, side) {
    var k = side === 'w' ? 'K' : 'k';
    for (var i = 0; i < 64; i++) if (bd[i] === k) return i;
    return -1;
  }
  function chAttacked(bd, sq, bySide) {
    var r = Math.floor(sq / 8), c = sq % 8;
    var p = bySide === 'w' ? 'P' : 'p';
    var dir = bySide === 'w' ? 1 : -1; /* a white pawn attacks upward from below */
    if (chAt(bd, r + dir, c - 1) === p || chAt(bd, r + dir, c + 1) === p) return true;
    var N = bySide === 'w' ? 'N' : 'n';
    var kn = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (var i = 0; i < kn.length; i++) if (chAt(bd, r + kn[i][0], c + kn[i][1]) === N) return true;
    var K = bySide === 'w' ? 'K' : 'k';
    for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      if (chAt(bd, r + dr, c + dc) === K) return true;
    }
    var R = bySide === 'w' ? 'R' : 'r', B = bySide === 'w' ? 'B' : 'b', Q = bySide === 'w' ? 'Q' : 'q';
    var lines = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (var l = 0; l < lines.length; l++) {
      var rr = r + lines[l][0], cc = c + lines[l][1];
      while (chOn(rr, cc)) {
        var t2 = bd[rr * 8 + cc];
        if (t2) {
          if (chSide(t2) === bySide) {
            var isStraight = l < 4;
            if (t2.toUpperCase() === Q || (isStraight ? t2.toUpperCase() === R : t2.toUpperCase() === B)) return true;
          }
          break;
        }
        rr += lines[l][0];
        cc += lines[l][1];
      }
    }
    return false;
  }
  function chPseudo(bd, side, rights) {
    var out = [];
    for (var i = 0; i < 64; i++) {
      var p = bd[i];
      if (!p || chSide(p) !== side) continue;
      var r = Math.floor(i / 8), c = i % 8, up = p.toUpperCase();
      function add(to, extra) {
        if (!chOn(Math.floor(to / 8), to % 8)) return;
        var t2 = bd[to];
        if (t2 && chSide(t2) === side) return;
        var m = { f: i, t: to, p: p, cap: t2 || '' };
        if (extra) Object.assign(m, extra);
        out.push(m);
      }
      if (up === 'P') {
        var dir = side === 'w' ? -8 : 8;
        var startRow = side === 'w' ? 6 : 1;
        var lastRow = side === 'w' ? 0 : 7;
        var one = i + dir;
        if (chOn(Math.floor(one / 8), one % 8) && !bd[one]) {
          if (Math.floor(one / 8) === lastRow) add(one, { promo: side === 'w' ? 'Q' : 'q' });
          else {
            add(one);
            var two = i + dir * 2;
            if (r === startRow && !bd[two]) add(two);
          }
        }
        [-1, 1].forEach(function (dc) {
          var to = i + dir + dc;
          if (!chOn(Math.floor(to / 8), c + dc)) return;
          if (bd[to] && chSide(bd[to]) !== side) {
            if (Math.floor(to / 8) === lastRow) add(to, { promo: side === 'w' ? 'Q' : 'q' });
            else add(to);
          }
        });
        continue;
      }
      if (up === 'N') {
        [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]].forEach(function (d) {
          if (chOn(r + d[0], c + d[1])) add((r + d[0]) * 8 + (c + d[1]));
        });
        continue;
      }
      if (up === 'K') {
        for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          if (chOn(r + dr, c + dc)) add((r + dr) * 8 + (c + dc));
        }
        /* castling: the king and the rook have not moved, the way between is
           empty, and the king does not walk through an attacked square */
        if (rights) {
          var homeRow = side === 'w' ? 7 : 0;
          if (i === homeRow * 8 + 4 && !chAttacked(bd, i, side === 'w' ? 'b' : 'w')) {
            if (rights[side + 'k'] && !bd[homeRow * 8 + 5] && !bd[homeRow * 8 + 6] &&
              !chAttacked(bd, homeRow * 8 + 5, side === 'w' ? 'b' : 'w') &&
              !chAttacked(bd, homeRow * 8 + 6, side === 'w' ? 'b' : 'w')) {
              out.push({ f: i, t: homeRow * 8 + 6, p: p, cap: '', castle: 'k' });
            }
            if (rights[side + 'q'] && !bd[homeRow * 8 + 3] && !bd[homeRow * 8 + 2] && !bd[homeRow * 8 + 1] &&
              !chAttacked(bd, homeRow * 8 + 3, side === 'w' ? 'b' : 'w') &&
              !chAttacked(bd, homeRow * 8 + 2, side === 'w' ? 'b' : 'w')) {
              out.push({ f: i, t: homeRow * 8 + 2, p: p, cap: '', castle: 'q' });
            }
          }
        }
        continue;
      }
      var dirs = up === 'R' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] :
        up === 'B' ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] :
          [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
      for (var d2 = 0; d2 < dirs.length; d2++) {
        var rr2 = r + dirs[d2][0], cc2 = c + dirs[d2][1];
        while (chOn(rr2, cc2)) {
          var to2 = rr2 * 8 + cc2;
          if (bd[to2]) {
            if (chSide(bd[to2]) !== side) out.push({ f: i, t: to2, p: p, cap: bd[to2] });
            break;
          }
          out.push({ f: i, t: to2, p: p, cap: '' });
          rr2 += dirs[d2][0];
          cc2 += dirs[d2][1];
        }
      }
    }
    return out;
  }
  function chApply(bd, m, rights) {
    var next = bd.slice();
    next[m.t] = m.promo || m.p;
    next[m.f] = '';
    if (m.castle === 'k') { next[m.t - 1] = next[m.t + 1]; next[m.t + 1] = ''; }
    if (m.castle === 'q') { next[m.t + 1] = next[m.t - 2]; next[m.t - 2] = ''; }
    var nr = rights ? Object.assign({}, rights) : null;
    if (nr) {
      var up = m.p.toUpperCase();
      if (up === 'K') { nr[chSide(m.p) + 'k'] = false; nr[chSide(m.p) + 'q'] = false; }
      if (up === 'R') {
        if (m.f === 63) nr.wk = false;
        if (m.f === 56) nr.wq = false;
        if (m.f === 7) nr.bk = false;
        if (m.f === 0) nr.bq = false;
      }
    }
    return { bd: next, rights: nr };
  }
  function chLegal(bd, side, rights) {
    var out = [];
    var all = chPseudo(bd, side, rights);
    for (var i = 0; i < all.length; i++) {
      var res = chApply(bd, all[i], rights);
      var k = chFindKing(res.bd, side);
      if (k === -1) continue;
      if (!chAttacked(res.bd, k, side === 'w' ? 'b' : 'w')) out.push(all[i]);
    }
    return out;
  }
  function chEval(bd) {
    var s = 0;
    for (var i = 0; i < 64; i++) {
      var p = bd[i];
      if (!p) continue;
      var v = CH_VAL[p.toLowerCase()];
      var r = Math.floor(i / 8), c = i % 8;
      /* the middle is worth a little: it keeps the engine off the rim */
      var centre = 3 - Math.max(Math.abs(3.5 - r), Math.abs(3.5 - c));
      v += centre * (p.toLowerCase() === 'n' || p.toLowerCase() === 'p' ? 4 : 1);
      s += chSide(p) === 'w' ? v : -v;
    }
    return s;
  }
  function chSearch(bd, side, rights, depth, alpha, beta) {
    var moves = chLegal(bd, side, rights);
    if (!moves.length) {
      var k = chFindKing(bd, side);
      if (k >= 0 && chAttacked(bd, k, side === 'w' ? 'b' : 'w')) return side === 'w' ? -90000 - depth : 90000 + depth;
      return 0;
    }
    if (depth === 0) return side === 'w' ? chEval(bd) : -chEval(bd);
    moves.sort(function (a, b) { return (b.cap ? CH_VAL[b.cap.toLowerCase()] : 0) - (a.cap ? CH_VAL[a.cap.toLowerCase()] : 0); });
    var best = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var res = chApply(bd, moves[i], rights);
      var score = -chSearch(res.bd, side === 'w' ? 'b' : 'w', res.rights, depth - 1, -beta, -alpha);
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }
  function chBest(bd, side, rights, depth) {
    var moves = chLegal(bd, side, rights);
    if (!moves.length) return null;
    moves.sort(function (a, b) { return (b.cap ? CH_VAL[b.cap.toLowerCase()] : 0) - (a.cap ? CH_VAL[a.cap.toLowerCase()] : 0); });
    var best = null, bestScore = -Infinity, tie = [];
    for (var i = 0; i < moves.length; i++) {
      var res = chApply(bd, moves[i], rights);
      var score = -chSearch(res.bd, side === 'w' ? 'b' : 'w', res.rights, depth - 1, -Infinity, Infinity);
      if (score > bestScore + 0.5) { bestScore = score; tie = [moves[i]]; }
      else if (Math.abs(score - bestScore) <= 0.5) tie.push(moves[i]);
    }
    return tie.length ? tie[Math.floor(Math.random() * tie.length)] : moves[0];
  }
  SOLO.chess = function (g) {
    var bd = [
      'r', 'n', 'b', 'q', 'k', 'b', 'n', 'r',
      'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p',
      '', '', '', '', '', '', '', '',
      '', '', '', '', '', '', '', '',
      '', '', '', '', '', '', '', '',
      '', '', '', '', '', '', '', '',
      'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P',
      'R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'
    ];
    var rights = { wk: true, wq: true, bk: true, bq: true };
    var turn = 'w', sel = -1, moves = [], last = null, over = false, timer = null;
    var h = shell(t(g.name),
      top('') +
      hint(t('You are white. Tap a piece, then tap where it goes.')) +
      '<div class="g-chess" id="gChess" role="grid" aria-label="' + esc(t('Chess board')) + '"></div>' +
      '<p class="g-say" id="gSay" aria-live="polite"></p>');
    var boardEl = h.querySelector('#gChess'), say = h.querySelector('#gSay'), scoreEl = h.querySelector('#gScore');
    function status() {
      var mine = chLegal(bd, 'w', rights), theirs = chLegal(bd, 'b', rights);
      var kW = chFindKing(bd, 'w'), kB = chFindKing(bd, 'b');
      var inCheckW = kW >= 0 && chAttacked(bd, kW, 'b');
      var inCheckB = kB >= 0 && chAttacked(bd, kB, 'w');
      if (!theirs.length) {
        over = true;
        if (inCheckB) return tr('Checkmate. You won.');
        return tr('Stalemate. A draw.');
      }
      if (!mine.length) {
        over = true;
        if (inCheckW) return tr('Checkmate. You lost.');
        return tr('Stalemate. A draw.');
      }
      if (turn === 'w') return inCheckW ? tr('Check. Your turn.') : tr('Your turn');
      return inCheckB ? tr('Check on the computer.') : tr('The computer is thinking.');
    }
    function paint() {
      var targets = {};
      moves.forEach(function (m) { if (m.f === sel) targets[m.t] = true; });
      var html = '';
      for (var i = 0; i < 64; i++) {
        var r = Math.floor(i / 8), c = i % 8;
        var dark = (r + c) % 2 === 1;
        var p = bd[i];
        html += '<button type="button" class="g-chsq' + (dark ? ' dark' : '') +
          (sel === i ? ' sel' : '') + (last && (last.f === i || last.t === i) ? ' last' : '') +
          (targets[i] ? ' to' : '') + '" data-i="' + i + '">' +
          (p ? '<span class="g-chp ' + (chSide(p) === 'w' ? 'w' : 'b') + '">' + CH_GLYPH[p] + '</span>' : '') +
          '</button>';
      }
      boardEl.innerHTML = html;
      var mineCount = bd.filter(function (p2) { return p2 && chSide(p2) === 'w'; }).length;
      var theirsCount = bd.filter(function (p2) { return p2 && chSide(p2) === 'b'; }).length;
      scoreEl.textContent = tr('You') + ': ' + mineCount + ' · ' + tr('Computer') + ': ' + theirsCount;
      /* the line under the board is worked out from the position itself, so a
         mate or a stalemate shows even when it happened on the computer's move */
      say.textContent = status();
    }
    function aiMove() {
      timer = null;
      if (over) return;
      var m = chBest(bd, 'b', rights, 3);
      if (!m) { paint(); return; }
      var res = chApply(bd, m, rights);
      bd = res.bd;
      rights = res.rights;
      last = m;
      turn = 'w';
      paint();
    }
    boardEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('.g-chsq');
      if (!b || over || turn !== 'w') return;
      var i = +b.getAttribute('data-i');
      var p = bd[i];
      if (sel >= 0) {
        var pick = moves.filter(function (m) { return m.f === sel && m.t === i; })[0];
        if (pick) {
          var res = chApply(bd, pick, rights);
          bd = res.bd;
          rights = res.rights;
          last = pick;
          sel = -1;
          moves = [];
          turn = 'b';
          paint();
          if (over) return;
          timer = setTimeout(aiMove, 350);
          return;
        }
      }
      if (p && chSide(p) === 'w') {
        sel = i;
        moves = chLegal(bd, 'w', rights).filter(function (m) { return m.f === i; });
      } else {
        sel = -1;
        moves = [];
      }
      paint();
    });
    again(function () { restart(g); }, h);
    onClose(function () { clearTimeout(timer); timer = null; });
    paint();
    return h;
  };

  /* @@APPEND@@ */
})();
