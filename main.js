// Mood match demo: skip or keep the playing song; songs of that kind move down or up the queue.
// A toy version of the idea (the app learns from tags, playlists and sound), not the app's maths.
(() => {
  const SONGS = [
    ['Invincible', 'DEAF KEV', 'Energetic'], ['Dreams', 'Lost Sky', 'Chill'], ['Sky High', 'Elektronomia', 'Energetic'],
    ['Feel Good', 'Syn Cole', 'Happy'], ['Fade', 'Alan Walker', 'Chill'], ['Heroes Tonight', 'Janji', 'Happy'],
    ['Mortals', 'Warriyo', 'Energetic'], ['Fearless', 'Lost Sky', 'Chill'], ['On & On', 'Cartoon', 'Happy'],
    ['Blank', 'Disfigure', 'Energetic'], ['Shine', 'Spektrem', 'Happy'], ['Spectre', 'Alan Walker', 'Chill'],
  ].map(([t, a, k], i) => ({ t, a, k, i }));

  const $ = (id) => document.getElementById(id);
  const list = $('demo-queue');
  if (!list) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, now, queue, last;

  function reset() {
    w = { Energetic: 0, Chill: 0, Happy: 0 };
    SONGS.forEach((s) => { s.played = false; });
    [now, ...queue] = SONGS;
    last = null;
    render(false);
  }

  // learned weight first, then the original shuffle order; songs already played wait at the back
  function score(s) { return (s.played ? -1000 : 0) + w[s.k] * 10 - s.i * 0.01; }

  function act(kind) {
    w[now.k] += kind === 'keep' ? 1 : -1;
    last = { kind: now.k, dir: kind === 'keep' ? 'up' : 'down' };
    now.played = true;
    queue.push(now);
    if (queue.every((s) => s.played)) queue.forEach((s) => { s.played = false; });
    queue.sort((a, b) => score(b) - score(a));
    now = queue.shift();
    render(true);
  }

  function mood() {
    const best = Object.entries(w).sort((a, b) => b[1] - a[1])[0];
    const moved = Object.values(w).some((v) => v !== 0);
    if (!moved) return 'learning';
    return best[1] > 0 ? best[0] : 'still finding it';
  }

  function render(animate) {
    // FLIP: remember where each row was, re-render, then slide from old to new
    const before = new Map([...list.children].map((li) => [li.dataset.id, li.getBoundingClientRect().top]));
    $('demo-title').textContent = now.t;
    $('demo-meta').textContent = `${now.a} · ${now.k}`;
    $('demo-mood').textContent = mood();
    list.replaceChildren(...queue.slice(0, 6).map((s) => {
      const li = document.createElement('li');
      li.dataset.id = s.i;
      if (last && s.k === last.kind) li.className = last.dir;
      li.innerHTML = `<span></span><span class="kind"></span>`;
      li.firstChild.textContent = `${s.t} · ${s.a}`;
      li.lastChild.textContent = s.k;
      return li;
    }));
    if (!animate || reduce) return;
    for (const li of list.children) {
      const was = before.get(li.dataset.id);
      const dy = was === undefined ? 24 : was - li.getBoundingClientRect().top;
      if (!dy) continue;
      li.animate(
        [{ transform: `translateY(${dy}px)`, opacity: was === undefined ? 0 : 1 }, { transform: 'none', opacity: 1 }],
        { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
  }

  document.querySelector('.demo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'reset') reset(); else act(b.dataset.act);
  });
  reset();
})();
