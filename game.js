(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const dialog = document.querySelector('dialog');
  const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const levels = { easy: 'Лёгкая', medium: 'Средняя', hard: 'Сложная' };
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const indices = Array.from({ length: 81 }, (_, i) => i);
  const row = i => Math.floor(i / 9);
  const col = i => i % 9;
  const box = i => 3 * Math.floor(row(i) / 3) + Math.floor(col(i) / 3);
  const peers = indices.map(i => indices.filter(j =>
    i !== j && (row(i) === row(j) || col(i) === col(j) || box(i) === box(j))));
  const storageKey = 'colordoku-v1';
  const options = { numbers: false, mistakes: true, highlight: true, sound: true };
  const hintLimit = 3;

  let game;
  let selected = -1;
  let brush = 0;
  let erasing = false;
  let pencil = false;
  let runningSince = null;
  let audio;
  let toastTimer;
  let lastSave = 0;

  function newGame(level) {
    const { puzzle, solution } = Sudoku.generate(level);
    return {
      level, puzzle, solution, colors: ColordokuPalette.generate(),
      values: puzzle.slice(), notes: Array(81).fill(0), history: [],
      hints: hintLimit, elapsed: 0, started: false, won: false,
    };
  }

  function restore() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey));
      if (!data) return;
      const saved = data.game;
      if (!Object.hasOwn(levels, saved.level) || !Array.isArray(saved.history) ||
          !['puzzle', 'values', 'notes', 'solution'].every(key => saved[key]?.length === 81) ||
          saved.colors?.length !== 9 || !saved.colors.every(v => /^#[0-9a-f]{6}$/i.test(v)) ||
          !saved.values.every(v => digits.includes(v) || v === 0) ||
          !saved.puzzle.every((v, i) => !v || (v === saved.solution[i] && v === saved.values[i])) ||
          !saved.solution.every(n => digits.includes(n)) || !Sudoku.countSolutions(saved.solution)) return;
      for (const key of Object.keys(options)) {
        if (typeof data.options?.[key] === 'boolean') options[key] = data.options[key];
      }
      return saved;
    } catch { /* Start a fresh game if storage is unavailable or corrupt. */ }
  }

  function elapsed() {
    return game.elapsed + (runningSince === null ? 0 : performance.now() - runningSince);
  }

  function save() {
    lastSave = performance.now();
    try {
      localStorage.setItem(storageKey, JSON.stringify({ game: { ...game, elapsed: elapsed() }, options }));
    } catch { /* Play can continue with in-memory state. */ }
  }

  function formatTime(ms) {
    const seconds = Math.floor(ms / 1000);
    const two = n => String(n).padStart(2, '0');
    return [Math.floor(seconds / 60), seconds % 60].map(two).join(':');
  }

  function updateClock() {
    const text = formatTime(elapsed());
    if ($('clock').textContent !== text) $('clock').textContent = text;
    if (runningSince !== null && performance.now() - lastSave > 5000) save();
  }

  function syncTimer() {
    if (game.started && !game.won && !dialog.open && !document.hidden) {
      if (runningSince === null) runningSince = performance.now();
    } else if (runningSince !== null) {
      game.elapsed = elapsed();
      runningSince = null;
    }
    updateClock();
  }

  function startTimer() {
    if (game.started) return;
    game.started = true;
    syncTimer();
  }

  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').classList.add('visible');
    toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 2100);
  }

  // Short, locally synthesized feedback for buttons and game moves.
  function pop(type = 'tap') {
    if (!options.sound || !window.AudioContext) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const [from, to, length] = {
        tap: [530, 400, .058], fill: [490, 780, .105], error: [215, 132, .14],
        erase: [350, 235, .09], win: [680, 1450, .35],
      }[type];
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const now = audio.currentTime;
      tone.frequency.setValueAtTime(from, now);
      tone.frequency.exponentialRampToValueAtTime(to, now + length * .7);
      volume.gain.setValueAtTime(.0001, now);
      volume.gain.exponentialRampToValueAtTime(.068, now + .008);
      volume.gain.exponentialRampToValueAtTime(.0001, now + length);
      tone.connect(volume).connect(audio.destination);
      tone.start(now);
      tone.stop(now + length);
    } catch { /* Sound is optional. */ }
  }

  // Explicit grid tracks leave wider gutters between the nine regions.
  const track = n => String(n + Math.floor(n / 3) + 1);
  const cells = indices.map(i => {
    const button = document.createElement('button');
    button.style.gridRow = track(row(i));
    button.style.gridColumn = track(col(i));
    button.addEventListener('click', () => selectCell(i));
    $('board').append(button);
    return button;
  });
  const swatches = digits.map(n => {
    const button = document.createElement('button');
    button.title = `Цвет ${n} · клавиша ${n}`;
    button.addEventListener('click', () => selectColor(n));
    $('palette').append(button);
    return button;
  });

  function renderCell(i, highlight) {
    const cell = cells[i];
    const value = game.values[i];
    const mistake = value && value !== game.solution[i] && options.mistakes;
    let label = `Строка ${row(i) + 1}, столбец ${col(i) + 1}`;
    let content = '';
    cell.className = 'cell';
    const current = i === selected;
    if (current) cell.classList.add('selected');
    if (selected !== -1 && options.highlight && peers[selected].includes(i)) cell.classList.add('peer');
    if (value) {
      cell.classList.add('filled');
      cell.style.setProperty('--paint', game.colors[value - 1]);
      if (!game.puzzle[i]) cell.classList.add('mine');
      if (highlight === value && !current) cell.classList.add('match');
      if (options.numbers) content += value;
      if (mistake) content += `<span class="wrong">${icon('close')}</span>`;
      label += `, цвет ${value}${game.puzzle[i] ? ', задан' : ''}${mistake ? ', ошибка' : ''}`;
    } else if (game.notes[i]) {
      const marks = digits.filter(n => game.notes[i] & (1 << n));
      label += ', заметки ' + marks.join(', ');
      content = '<span class="marks">' + marks.map(n =>
        `<i style="grid-area:${Math.floor((n - 1) / 3) + 1} / ${(n - 1) % 3 + 1};--paint:${game.colors[n - 1]}">${options.numbers ? n : ''}</i>`
      ).join('') + '</span>';
    } else {
      label += ', пусто';
    }
    if (cell.innerHTML !== content) cell.innerHTML = content;
    cell.setAttribute('aria-label', label);
    cell.setAttribute('aria-pressed', current);
    cell.tabIndex = (selected === -1 ? i === 0 : current) ? 0 : -1;
  }

  function render() {
    const highlight = brush || game.values[selected];
    const counts = Array(10).fill(0);
    for (const i of indices) {
      renderCell(i, highlight);
      if (game.values[i] === game.solution[i]) counts[game.values[i]]++;
    }
    swatches.forEach((button, i) => {
      const n = i + 1;
      const complete = counts[n] === 9;
      button.className = 'swatch' + (complete ? ' complete' : '');
      button.style.setProperty('--paint', game.colors[i]);
      button.setAttribute('aria-pressed', brush === n);
      button.setAttribute('aria-label', `Цвет ${n}${complete ? ', собран' : ''}`);
      button.innerHTML = String(n) + (complete ? `<span class="done">${icon('check')}</span>` : '');
    });
    $('pencil').setAttribute('aria-pressed', pencil);
    $('erase').setAttribute('aria-pressed', erasing);
    $('undo').disabled = !game.history.length;
    $('hint').disabled = game.hints === 0;
    $('hints').textContent = game.hints;
    $('level').querySelector('span').textContent = levels[game.level];
    document.querySelector('.bar-2').style.opacity = game.level === 'easy' ? .4 : 1;
    document.querySelector('.bar-3').style.opacity = game.level === 'hard' ? 1 : .4;
    $('sound').title = options.sound ? 'Выключить звук' : 'Включить звук';
    $('sound').setAttribute('aria-pressed', options.sound);
    $('sound').innerHTML = icon(options.sound ? 'audio' : 'mute');
    updateClock();
  }

  function deselect() {
    brush = 0;
    selected = -1;
    erasing = false;
  }

  function selectCell(i) {
    if (game.won) return;
    startTimer();
    if (!game.puzzle[i] && (brush || erasing)) {
      move(i, brush);
      return;
    }
    const previous = selected;
    deselect();
    if (previous !== i) selected = i;
    pop();
    render();
  }

  // Both cell-first and color-first input are supported. In the latter
  // mode a color stays on the brush until it is tapped again.
  function selectColor(n) {
    if (game.won) return;
    startTimer();
    if (selected !== -1 && !game.puzzle[selected]) {
      move(selected, n);
    } else {
      const previous = brush;
      deselect();
      if (previous !== n) brush = n;
      pop();
      render();
    }
  }

  function move(i, value, isHint = false) {
    if (game.won || game.puzzle[i]) return;
    const note = pencil && value && !isHint;
    if (note && game.values[i]) {
      toast('Для заметок нужна пустая клетка');
      return;
    }
    if (!note && value === game.values[i] && !game.notes[i]) return;
    startTimer();
    game.history.push({ i, values: game.values.slice(), notes: game.notes.slice() });
    if (game.history.length > 150) game.history.shift();
    if (note) {
      game.notes[i] ^= 1 << value;
    } else {
      game.values[i] = value;
      game.notes[i] = 0;
      if (isHint) game.hints--;
      if (value && (!options.mistakes || value === game.solution[i])) {
        for (const j of peers[i]) game.notes[j] &= ~(1 << value);
      }
    }
    const wrong = options.mistakes && !note && value && value !== game.solution[i];
    game.won = game.values.every((v, j) => v === game.solution[j]);
    syncTimer();
    save();
    render();
    cells[i].classList.add(wrong ? 'mistake' : 'pop');
    if (game.won) {
      pop('win');
      showModal('win');
    } else {
      pop(wrong ? 'error' : note ? 'tap' : !value ? 'erase' : 'fill');
      if (!note && value && game.values.every(Boolean)) toast('На поле есть ошибки. Проверьте цвета.');
    }
  }

  function undo() {
    if (!game.history.length || game.won) return;
    const last = game.history.pop();
    game.values = last.values;
    game.notes = last.notes;
    deselect();
    selected = last.i;
    pop('erase');
    render();
    save();
  }

  function erase() {
    if (selected !== -1 && !game.puzzle[selected] && (game.values[selected] || game.notes[selected])) {
      move(selected, 0);
      return;
    }
    const active = erasing;
    deselect();
    pencil = false;
    erasing = !active;
    pop();
    render();
  }

  function toggleNotes() {
    pencil = !pencil;
    erasing = false;
    pop();
    render();
  }

  function hint() {
    if (!game.hints || game.won) return;
    const open = i => game.values[i] !== game.solution[i];
    // Honor the player's selection, otherwise repair an error or reveal a constrained cell.
    let i = selected;
    if (i < 0 || !open(i)) {
      const choices = indices.filter(open);
      const used = n => new Set(peers[n].map(j => game.values[j]).filter(Boolean)).size;
      i = choices.find(n => game.values[n]) ?? choices.sort((a, b) => used(b) - used(a))[0];
    }
    deselect();
    pencil = false;
    selected = i;
    move(i, game.solution[i], true);
  }

  function changeOption(key) {
    options[key] = !options[key];
    pop();
    render();
    save();
  }

  function reset(level, restart = false) {
    game = restart
      ? { ...game, values: game.puzzle.slice(), notes: Array(81).fill(0),
          hints: hintLimit, history: [], elapsed: 0, started: false, won: false }
      : newGame(level);
    runningSince = null;
    deselect();
    pencil = false;
    dialog.close();
    pop();
    render();
    save();
  }

  function closeModal() {
    if (game.won) {
      showModal('win');
      return;
    }
    dialog.close();
    syncTimer();
  }

  function showModal(view) {
    const title = text => `<h2 id="modal-title">${text}</h2>`;
    const action = text => `<button id="action" class="primary">${text}</button>`;
    const content = $('modal-content');
    $('toast').classList.remove('visible');
    $('close').hidden = view === 'win' || view === 'pause';
    let accept = closeModal;
    if (view === 'help') {
      const rule = (symbol, text) => `<div class="rule">${icon(symbol)}<p>${text}</p></div>`;
      content.innerHTML = title('Как играть') +
        rule('check', 'В каждой строке, столбце и квадрате <b>3 × 3</b> каждый цвет должен встретиться ровно один раз.') +
        rule('color', 'Нажмите на клетку, затем на цвет. Чтобы закрасить несколько клеток подряд, сначала выберите цвет.') +
        rule('pen', 'Белая точка отмечает ваш ход. В <b>заметках</b> можно выбрать несколько цветов для одной клетки.') +
        rule('hint', 'За игру можно трижды открыть верный цвет выбранной клетки.') +
        '<p>В настройках можно включить цифры на поле. На клавиатуре используйте клавиши <b>1–9</b>.</p>' +
        action('Понятно');
    } else if (view === 'settings') {
      const labels = {
        numbers: 'Цифры на поле', mistakes: 'Отмечать ошибки',
        highlight: 'Подсвечивать строку, столбец и квадрат', sound: 'Звук',
      };
      content.innerHTML = title('Настройки') + Object.entries(labels).map(([key, text]) =>
        `<label class="setting">${text}<input type="checkbox" role="switch" name="${key}" ${options[key] ? 'checked' : ''}></label>`
      ).join('') + action('Готово');
      content.querySelectorAll('input').forEach(input => {
        input.onchange = () => changeOption(input.name);
      });
    } else if (view === 'new') {
      let choice = game.level;
      const progress = !game.won && (game.history.length || game.hints < hintLimit);
      content.innerHTML = title('Новая игра') + '<p>Сложность</p><div class="levels">' +
        Object.entries(levels).map(([key, text]) =>
          `<button data-level="${key}" aria-pressed="${key === choice}">${text}</button>`
        ).join('') + '</div>' +
        (progress ? '<p>Текущая партия будет заменена.</p>' : '') + action('Начать игру') +
        (progress ? '<button id="restart" class="text-button">Начать эту партию заново</button>' : '');
      const choices = content.querySelectorAll('[data-level]');
      choices.forEach(button => {
        button.onclick = () => {
          choice = button.dataset.level;
          choices.forEach(b => b.setAttribute('aria-pressed', b === button));
          pop();
        };
      });
      if (progress) $('restart').onclick = () => reset(game.level, true);
      accept = () => reset(choice);
    } else {
      const win = view === 'win';
      const detail = win ? ` · Подсказки ${hintLimit - game.hints}/${hintLimit}` : '';
      content.innerHTML = '<div class="summary">' + (win ? icon('star') : '') +
        title(win ? 'Победа!' : 'Пауза') +
        `<p>${levels[game.level]}${detail}</p><time>${formatTime(game.elapsed)}</time>` +
        (win ? action('Новая игра') : action(icon('play') + 'Продолжить')) + '</div>';
      if (win) accept = () => showModal('new');
    }
    $('action').onclick = accept;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    syncTimer();
    save();
    if (view === 'pause') content.querySelector('time').textContent = formatTime(game.elapsed);
  }

  function back() {
    if (dialog.open) {
      if (game.won && $('close').hidden) return false;
      closeModal();
    } else if (selected !== -1 || brush || erasing || pencil) {
      deselect();
      pencil = false;
      render();
    } else return false;
    return true;
  }

  globalThis.colordokuBack = back;
  $('sound').onclick = () => changeOption('sound');
  $('help').onclick = () => showModal('help');
  $('settings').onclick = () => showModal('settings');
  $('new').onclick = $('level').onclick = () => showModal('new');
  $('pause').onclick = () => showModal('pause');
  $('close').onclick = closeModal;
  $('undo').onclick = undo;
  $('erase').onclick = erase;
  $('pencil').onclick = toggleNotes;
  $('hint').onclick = hint;

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    back();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) back();
  });
  document.addEventListener('keydown', event => {
    if (dialog.open || game.won || event.altKey) return;
    const { code, key } = event;
    if ((event.ctrlKey || event.metaKey) && code === 'KeyZ') {
      event.preventDefault();
      undo();
      return;
    }
    if (event.ctrlKey || event.metaKey) return;
    if (key.startsWith('Arrow')) {
      event.preventDefault();
      const before = selected === -1 ? Math.max(0, cells.indexOf(document.activeElement)) : selected;
      const clamp = n => Math.min(8, Math.max(0, n));
      const x = col(before) + (key === 'ArrowRight') - (key === 'ArrowLeft');
      const y = row(before) + (key === 'ArrowDown') - (key === 'ArrowUp');
      deselect();
      selected = 9 * clamp(y) + clamp(x);
      render();
      cells[selected].focus({ preventScroll: true });
      return;
    }
    if (event.repeat) return;
    if (/^[1-9]$/.test(key)) selectColor(Number(key));
    else if (key === 'Escape') back();
    else if (['Backspace', 'Delete', '0'].includes(key)) {
      event.preventDefault();
      if (selected !== -1) move(selected, 0);
      else erase();
    } else if (code === 'KeyN') toggleNotes();
    else if (code === 'KeyH') hint();
    else if (code === 'KeyP') showModal('pause');
  });

  document.addEventListener('visibilitychange', () => {
    syncTimer();
    save();
  });
  window.addEventListener('pagehide', save);
  game = restore() || newGame('easy');
  render();
  if (game.won) showModal('win');
  syncTimer();
  save();
  setInterval(updateClock, 400);
})();
