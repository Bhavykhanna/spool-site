// Mood match demo: skip or keep the playing song and watch Spool learn. Each song has a kind (its mood) and a sound;
// a keep pulls both up, a skip pushes them down (an early skip counts more), and the queue re-sorts with a reason.
// A toy version of the idea (the app learns from tags, playlists and how songs sound), not the app's maths.
(() => {
  const SONGS = [
    ['Invincible', 'DEAF KEV', 'Energetic', 'Big drops'], ['Dreams', 'Lost Sky', 'Chill', 'Soft synths'],
    ['Sky High', 'Elektronomia', 'Energetic', 'Big drops'], ['Feel Good', 'Syn Cole', 'Happy', 'Bright vocals'],
    ['Fade', 'Alan Walker', 'Chill', 'Soft synths'], ['Heroes Tonight', 'Janji', 'Happy', 'Bright vocals'],
    ['Mortals', 'Warriyo', 'Dark', 'Heavy bass'], ['Fearless', 'Lost Sky', 'Chill', 'Bright vocals'],
    ['On & On', 'Cartoon', 'Happy', 'Bright vocals'], ['Blank', 'Disfigure', 'Energetic', 'Heavy bass'],
    ['Shine', 'Spektrem', 'Happy', 'Big drops'], ['Spectre', 'Alan Walker', 'Dreamy', 'Soft synths'],
    ['Nekozilla', 'Different Heaven', 'Dark', 'Heavy bass'], ['Cloud 9', 'Itro & Tobu', 'Dreamy', 'Bright vocals'],
    ['Symbolism', 'Electro-Light', 'Dreamy', 'Soft synths'], ['Hope', 'Tobu', 'Happy', 'Big drops'],
    ['Royalty', 'Egzod & Maestro Chives', 'Dark', 'Heavy bass'], ['Candyland', 'Tobu', 'Energetic', 'Bright vocals'],
  ].map(([t, a, k, snd], i) => ({ t, a, k, snd, i }));
  const KINDS = ['Energetic', 'Chill', 'Happy', 'Dark', 'Dreamy'];

  const $ = (id) => document.getElementById(id);
  const list = $('demo-queue');
  if (!list) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, ws, now, queue, last, count;

  function reset() {
    w = Object.fromEntries(KINDS.map((k) => [k, 0]));
    ws = {};
    SONGS.forEach((s) => { s.played = false; });
    [now, ...queue] = SONGS;
    last = null; count = 0;
    $('demo-why').textContent = 'Skip or keep a few songs and watch the queue change.';
    render(false);
  }

  const soundW = (s) => ws[s.snd] || 0;
  // learned kind first, then the sound, then the original shuffle order; songs already played wait at the back
  const score = (s) => (s.played ? -1000 : 0) + w[s.k] * 10 + soundW(s) * 4 - s.i * 0.01;
  // what the row shows: how well it fits what Spool has learned so far
  const match = (s) => Math.max(3, Math.min(99, Math.round(50 + w[s.k] * 13 + soundW(s) * 6)));

  function act(kind) {
    const step = kind === 'keep' ? 1 : kind === 'skip-early' ? -1.5 : -0.6;
    w[now.k] += step;
    ws[now.snd] = soundW(now) + step / 2;
    count++;
    last = { kind: now.k, up: step > 0 };
    $('demo-why').textContent = step > 0
      ? `Kept "${now.t}": more ${now.k} songs and more with ${now.snd.toLowerCase()} move up.`
      : kind === 'skip-early'
        ? `Skipped "${now.t}" at once: a strong no, ${now.k} songs drop down.`
        : `Skipped "${now.t}" near the end: a soft no, ${now.k} songs slip a little.`;
    now.played = true;
    queue.push(now);
    if (queue.every((s) => s.played)) queue.forEach((s) => { s.played = false; });
    queue.sort((a, b) => score(b) - score(a));
    now = queue.shift();
    render(true);
  }

  function mood() {
    const ranked = Object.entries(w).sort((a, b) => b[1] - a[1]);
    if (!count) return 'learning';
    if (ranked[0][1] <= 0) return 'still finding it';
    if (ranked[1][1] > 0 && ranked[0][1] - ranked[1][1] < 1) return `${ranked[0][0]} + ${ranked[1][0]}`;
    return ranked[0][0];
  }

  function bars() {
    const box = $('demo-learned');
    if (!box.children.length) {
      box.replaceChildren(...KINDS.map((k) => {
        const row = document.createElement('div');
        row.className = 'bar'; row.dataset.k = k;
        row.innerHTML = '<span class="bar-name"></span><span class="bar-track"><span class="bar-fill"></span></span>';
        row.firstChild.textContent = k;
        return row;
      }));
    }
    for (const row of box.children) {
      const v = Math.max(-4, Math.min(4, w[row.dataset.k]));
      const fill = row.querySelector('.bar-fill');
      // centre line = nothing learned; right = wanted, left = skipped
      fill.style.left = v >= 0 ? '50%' : `${50 + v * 12.5}%`;
      fill.style.width = `${Math.abs(v) * 12.5}%`;
      fill.classList.toggle('neg', v < 0);
    }
  }

  function render(animate) {
    // FLIP: remember where each row was, re-render, then slide from old to new
    const before = new Map([...list.children].map((li) => [li.dataset.id, li.getBoundingClientRect().top]));
    $('demo-title').textContent = now.t;
    $('demo-meta').textContent = `${now.a} · ${now.k} · ${now.snd}`;
    $('demo-mood').textContent = mood();
    bars();
    list.replaceChildren(...queue.slice(0, 6).map((s) => {
      const li = document.createElement('li');
      li.dataset.id = s.i;
      if (last && s.k === last.kind) li.className = last.up ? 'up' : 'down';
      li.innerHTML = '<span class="q-song"><span class="q-title"></span><span class="q-kind"></span></span>' +
        '<span class="q-match"><span class="q-meter"><span></span></span><span class="q-pct"></span></span>';
      li.querySelector('.q-title').textContent = `${s.t} · ${s.a}`;
      li.querySelector('.q-kind').textContent = `${s.k} · ${s.snd}`;
      const m = match(s);
      li.querySelector('.q-meter > span').style.width = `${m}%`;
      li.querySelector('.q-pct').textContent = `${m}%`;
      return li;
    }));
    if (!animate || reduce) return;
    for (const li of list.children) {
      const was = before.get(li.dataset.id);
      const dy = was === undefined ? 24 : was - li.getBoundingClientRect().top;
      if (!dy) continue;
      li.animate(
        [{ transform: `translateY(${dy}px)`, opacity: was === undefined ? 0 : 1 }, { transform: 'none', opacity: 1 }],
        { duration: 460, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    $('demo-title').animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { duration: 300, easing: 'ease-out' });
  }

  document.querySelector('.demo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'reset') reset(); else act(b.dataset.act);
  });
  reset();
})();
