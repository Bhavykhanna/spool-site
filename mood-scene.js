// Mood match scene: a pretend listener in a secret mood skips and keeps songs, and the toy shuffle learns it.
// Keep = that mood and sound move up, skip at once = a strong no, skip late = a soft no. A toy, not the app's maths.
// The first tap on a button hands the demo to the visitor. Runs only while on screen and the tab is visible.
(() => {
  const stage = document.getElementById('ms-stage');
  if (!stage) return;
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
    ['Horizon', 'Janji', 'Chill', 'Soft synths'], ['Where We Started', 'Lost Sky', 'Chill', 'Bright vocals'],
    ['Skyline', 'Kovan & Electro-Light', 'Dreamy', 'Soft synths'], ['You', 'Axol & Alex Skrindo', 'Dreamy', 'Soft synths'],
    ['Hellcat', 'Desmeon', 'Dark', 'Big drops'], ['Entropy', 'Distrion & Alex Skrindo', 'Dark', 'Heavy bass'],
    ['Nova', 'Ahrix', 'Energetic', 'Big drops'], ['Why We Lose', 'Cartoon', 'Dreamy', 'Bright vocals'],
    ['Energy', 'Elektronomia', 'Energetic', 'Big drops'], ['Limitless', 'Elektronomia', 'Happy', 'Big drops'],
    ['Superhero', 'Unknown Brain', 'Energetic', 'Bright vocals'], ['Infectious', 'Tobu', 'Happy', 'Big drops'],
    ['Sunburst', 'Itro & Tobu', 'Energetic', 'Big drops'], ['Make Me Move', 'Culture Code', 'Chill', 'Bright vocals'],
    ['Firefly', 'Jim Yosef', 'Chill', 'Soft synths'], ['Ark', 'Ship Wrek & Zookeepers', 'Dark', 'Heavy bass'],
    ['Earth', 'K-391', 'Dreamy', 'Soft synths'], ['Cradles', 'Sub Urban', 'Dark', 'Heavy bass'],
  ].map(([t, a, k, snd], i) => ({ t, a, k, snd, i }));
  const KINDS = ['Energetic', 'Chill', 'Happy', 'Dark', 'Dreamy'];
  const E = 'cubic-bezier(0.23, 1, 0.32, 1)', EIO = 'cubic-bezier(0.77, 0, 0.175, 1)';
  const $ = (id) => document.getElementById(id);
  const sec = $('mood'), card = $('ms-card'), tape = $('ms-tape'), drum = $('ms-drum'), finger = $('ms-finger'), list = $('ms-queue');
  const again = $('ms-again'), pauseBtn = $('ms-pause'), found = $('ms-found');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  let w, ws, now, queue, last, count, target, foundAt;
  let auto = !reduce, gen = 0, live = false, inView = false, paused = false, chain = Promise.resolve(), pending = 0;

  // waveform bars with their own speed and phase
  const wave = $('ms-wave');
  for (let j = 0; j < 18; j++) {
    const i = document.createElement('i');
    i.style.setProperty('--t', `${rnd(0.42, 0.9).toFixed(2)}s`);
    i.style.setProperty('--d', `${(-rnd(0, 0.9)).toFixed(2)}s`);
    wave.append(i);
  }
  // the spool's tape rolls by one stripe per loop; WAAPI so its speed can ramp (keep = faster,
  // skip = a quick roll backwards, then still) without a jump
  // the icon's tape lines are nearly flat; sliding them 60 units sideways moves them up one line (seamless loop)
  const spin = reduce ? null : tape.animate([{ transform: 'translateX(0px)' }, { transform: 'translateX(60px)' }],
    { duration: 2400, iterations: Infinity });
  if (spin) spin.currentTime = 2400 * 100000; // room to run backwards
  let rateRaf = 0;
  function rate(to, ms) {
    if (!spin) return;
    cancelAnimationFrame(rateRaf);
    const from = spin.playbackRate, t0 = performance.now();
    const f = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      spin.playbackRate = from + (to - from) * (1 - (1 - k) ** 3);
      if (k < 1) rateRaf = requestAnimationFrame(f);
    };
    rateRaf = requestAnimationFrame(f);
  }

  // the real 3D spool (desktop with a mouse): reel-gl.js draws it over the SVG spool, which stays as the fallback.
  // It reads its state every frame: spin follows the SVG roll's playbackRate (one stripe per 2.4 s = one turn),
  // wound follows the drum thinning, visible follows the scene's own on-screen/paused state.
  const glState = { intro: 1, p: 0, wound: 1, visible: false };
  Object.defineProperty(glState, 'spin', { enumerable: true, get: () => (spin ? spin.playbackRate * (Math.PI * 2 / 2.4) : 0) });
  const rec = card.querySelector('.ms-rec');
  if (rec && !reduce && 'IntersectionObserver' in window &&
      matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1000px)').matches &&
      !(navigator.connection && navigator.connection.saveData)) {
    const css = document.createElement('style');
    css.textContent = '.ms-rec.gl-on .ms-spool,.ms-rec.gl-wait .ms-spool{opacity:0}.ms-rec .reel-gl{filter:drop-shadow(0 10px 18px rgb(0 0 0/.45))}';
    document.head.append(css);
    // the flat SVG spool waits hidden while the 3D icon loads (no swap from old to new on screen); back if it fails
    rec.classList.add('gl-wait');
    const back = () => rec.classList.remove('gl-wait');
    setTimeout(() => { if (!rec.classList.contains('gl-on')) back(); }, 6000);
    const near = new IntersectionObserver((ens) => {
      if (!ens.some((en) => en.isIntersecting)) return;
      near.disconnect();
      import('/reel-gl.js?v=10')
        .then((m) => m.mount(rec, glState, { frame: 'fill', note: true, baseSpin: 0, spinEase: 14 }).ready)
        .catch(back); // no WebGL: the SVG spool simply stays
    }, { rootMargin: '1200px' });
    near.observe(sec);
  }

  const recent = (s) => count - s.at < 2; // a song just played waits a turn or two
  const score = (s) => (recent(s) ? -1000 : 0) + w[s.k] * 10 + (ws[s.snd] || 0) * 4 - s.o * 0.01;
  const fit = (s) => Math.max(0.04, Math.min(1, 0.5 + w[s.k] * 0.13 + (ws[s.snd] || 0) * 0.06));

  function reset(anim) {
    w = Object.fromEntries(KINDS.map((k) => [k, 0]));
    ws = {};
    const order = SONGS.slice();
    for (let j = order.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1)); [order[j], order[r]] = [order[r], order[j]]; }
    order.forEach((s, j) => { s.o = j; s.at = -99; });
    target = pick(KINDS);
    if (order[0].k === target) order.push(order.shift()); // open on a song it will not want
    [now, ...queue] = order;
    last = null; count = 0; foundAt = -1;
    why(auto ? 'A pretend listener is in a secret mood. Watch Spool work it out, or tap a button to take over.'
      : 'Skip or keep a song and watch the queue change.');
    hideFound();
    paintNow(); learn(); render(!!anim);
  }

  function mood() {
    const r = Object.entries(w).sort((a, b) => b[1] - a[1]);
    if (!count) return 'learning';
    if (r[0][1] <= 0) {
      // nothing liked yet: say what it has ruled out, so the readout moves with every skip
      const no = r.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]).map(([k]) => k);
      return no.length >= 2 ? `not ${no[0]} or ${no[1]}` : no.length ? `not ${no[0]}` : 'learning';
    }
    if (r[1][1] > 0 && r[0][1] - r[1][1] < 1) return `${r[0][0]} + ${r[1][0]}`;
    return r[0][0];
  }

  const why = (t) => { $('ms-why').textContent = t; };

  function paintNow() {
    $('ms-title').textContent = now.t;
    $('ms-artist').textContent = now.a;
    $('ms-kind').textContent = now.k;
    $('ms-snd').textContent = now.snd;
  }

  function learn() {
    const box = $('ms-bars');
    if (!box.children.length) {
      box.replaceChildren(...KINDS.map((k) => {
        const row = document.createElement('div');
        row.className = 'ms-row'; row.dataset.k = k;
        row.innerHTML = '<span></span><span class="ms-track"><span class="ms-fill"></span></span>';
        row.firstChild.textContent = k;
        return row;
      }));
    }
    for (const row of box.children) {
      const v = Math.max(-4, Math.min(4, w[row.dataset.k]));
      const fill = row.querySelector('.ms-fill');
      fill.style.transform = `scaleX(${(v / 4).toFixed(3)})`; // negative = grows to the left of the centre line
      fill.classList.toggle('neg', v < 0);
      row.classList.toggle('hot', !!last && last.k === row.dataset.k);
    }
    $('ms-mood').textContent = mood();
    const used = 1 - Math.min(count, 12) * 0.028;
    drum.style.transform = `scaleX(${used.toFixed(3)})`; // tape used up as songs play
    glState.wound = Math.max(0, Math.min(1, (used * 0.81 - 0.3) / 0.51)); // same drum width on the 3D spool
  }

  function render(animate) {
    const before = new Map([...list.children].map((li) => [li.dataset.id, li.getBoundingClientRect().top]));
    list.replaceChildren(...queue.slice(0, 8).map((s) => {
      const li = document.createElement('li');
      li.dataset.id = s.i;
      if (last && s.k === last.k) li.className = last.up ? 'up' : 'down';
      li.innerHTML = '<span class="ms-q"><span class="ms-qt"></span><span class="ms-qk"></span></span>' +
        '<span class="ms-meter" aria-hidden="true"><span></span></span>';
      li.querySelector('.ms-qt').textContent = `${s.t} · ${s.a}`;
      li.querySelector('.ms-qk').textContent = `${s.k} · ${s.snd}`;
      li.querySelector('.ms-meter > span').style.transform = `scaleX(${fit(s).toFixed(3)})`;
      return li;
    }));
    if (!animate || reduce) return;
    [...list.children].forEach((li, n) => {
      const was = before.get(li.dataset.id);
      const dy = was === undefined ? 36 : was - li.getBoundingClientRect().top;
      if (!dy) return;
      li.animate([{ transform: `translateY(${dy}px)`, opacity: was === undefined ? 0 : 1 }, { transform: 'none', opacity: 1 }],
        { duration: 420, delay: n * 40, easing: E, fill: 'backwards' });
    });
  }

  async function act(kind) {
    const s = now, step = kind === 'keep' ? 1 : kind === 'skip-early' ? -1.5 : -0.6;
    w[s.k] += step;
    ws[s.snd] = (ws[s.snd] || 0) + step / 2;
    count++; s.at = count;
    last = { k: s.k, up: step > 0 };
    why(step > 0 ? `Let it play: more ${s.k}, more ${s.snd.toLowerCase()}.`
      : kind === 'skip-early' ? `Skipped at once: a strong no. Fewer ${s.k} songs.`
        : `Skipped near the end: a soft no. ${s.k} slips a little.`);
    queue.push(s);
    queue.sort((a, b) => score(b) - score(a));
    now = queue.shift();
    hideFound();
    learn();
    if (!reduce) $('ms-mood').animate([{ transform: 'scale(1.12)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 400, easing: E });
    render(true);
    await swap(kind);
  }

  // the card's reaction, then the next song slides in from the queue side
  async function swap(kind) {
    if (reduce) { paintNow(); return; }
    let out;
    if (kind === 'keep') {
      stage.classList.add('ms-glow');
      rate(2.6, 260);
      await wait(auto ? 850 : 520);
      out = card.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-16px) scale(0.96)', opacity: 0 }],
        { duration: 300, easing: EIO, fill: 'forwards' });
    } else {
      stage.classList.add('ms-hush');
      rate(kind === 'skip-early' ? -9 : -5, 90);
      await wait(260);
      rate(0, 220);
      out = card.animate([{ transform: 'none', opacity: 1 },
        { transform: 'translateX(-112%) rotate(-7deg)', opacity: 0 }], { duration: 380, easing: EIO, fill: 'forwards' });
    }
    await out.finished;
    stage.classList.remove('ms-glow', 'ms-hush');
    paintNow();
    const inn = card.animate([{ transform: 'translateX(42%) rotate(3deg)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 420, easing: E });
    out.cancel();
    rate(1, 600);
    await inn.finished.catch(() => {});
  }

  // found as soon as the bars clearly agree: two songs' worth of yes, well ahead of every other mood.
  // Otherwise (slower runs) once the next songs lead with that mood.
  function isFound() {
    const m = mood();
    if (!KINDS.includes(m) || count < 3) return null;
    if (auto && m !== target) return null;
    const [a, b] = Object.values(w).sort((x, y) => y - x);
    if (a >= 2 && a - b >= 1.5) return m;
    if (count < 7) return null;
    const lead = [now, ...queue.slice(0, 2)].filter((s) => s.k === m).length;
    return lead >= 2 || (count >= 10 && lead >= 1) ? m : null;
  }

  function showFound(k) {
    foundAt = count;
    $('ms-found-k').textContent = k;
    $('ms-mood').textContent = k;
    why(`Mood found: ${k}. The queue now leads with ${k} songs.`);
    found.classList.add('on');
    if (reduce) return;
    glState.ring = (glState.ring || 0) + 1; // the 3D note rings
    stage.classList.add('ms-ringing');      // the rings may spread past the stage, over the panels beside it
    clearTimeout(ringOff); ringOff = setTimeout(() => stage.classList.remove('ms-ringing'), 2400);
    found.animate([{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: E });
    stage.querySelectorAll('.ms-ring').forEach((r, n) => r.animate(
      [{ transform: 'scale(1)', opacity: 0.6 }, { transform: 'scale(1.55)', opacity: 0 }],
      { duration: 1500, delay: n * 380, easing: E, fill: 'backwards' }));
    $('ms-mood').animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 700, easing: E });
    rate(1.8, 500);
  }
  let ringOff = 0;
  function hideFound() { found.classList.remove('on'); stage.classList.remove('ms-ringing'); }

  // the ghost finger
  let fx = 0, fy = 0;
  function fingerTo(x, y, ms) {
    const a = finger.animate([{ transform: `translate(${fx}px,${fy}px)` }, { transform: `translate(${x}px,${y}px)` }],
      { duration: ms, easing: EIO, fill: 'forwards' });
    fx = x; fy = y;
    return a.finished.catch(() => {});
  }
  function spot(btn) {
    const r = btn.getBoundingClientRect(), b = stage.getBoundingClientRect();
    return [r.left - b.left + r.width * rnd(0.35, 0.65) - 22, r.top - b.top + r.height * rnd(0.3, 0.7) - 22];
  }
  function rest() {
    const b = stage.getBoundingClientRect();
    return [b.width * rnd(0.5, 0.82) - 22, b.height - rnd(2, 14)]; // just under the buttons
  }
  async function tap(btn) {
    const t = `translate(${fx}px,${fy}px)`;
    finger.animate([{ transform: `${t} scale(1)` }, { transform: `${t} scale(0.78)` }, { transform: `${t} scale(1)` }],
      { duration: 280, easing: E });
    finger.firstElementChild.animate([{ transform: 'scale(0.6)', opacity: 0.8 }, { transform: 'scale(2.4)', opacity: 0 }],
      { duration: 560, easing: E });
    btn.classList.add('ms-press');
    await wait(150);
    btn.classList.remove('ms-press');
  }

  function decide() {
    if (Math.random() < 0.15) return pick(['keep', 'skip-early', 'skip-late']); // a human moment
    if (now.k === target) return 'keep';
    return Math.random() < 0.7 ? 'skip-early' : 'skip-late';
  }

  async function whenLive(g) { while (g === gen && !live) await wait(250); return g === gen; }

  async function loop(g) {
    const [x, y] = rest();
    fx = x; fy = y + 30;
    await fingerTo(x, y, 10);
    finger.classList.add('on');
    while (g === gen) {
      if (!await whenLive(g)) return;
      await wait(rnd(700, 1700));
      if (!await whenLive(g)) return;
      const kind = decide(), btn = stage.querySelector(`[data-act="${kind}"]`);
      await fingerTo(...spot(btn), rnd(600, 950));
      if (g !== gen) return;
      await tap(btn);
      if (g !== gen) return;
      await (chain = chain.then(() => act(kind)));
      if (g !== gen) return;
      const k = isFound();
      if (k || count >= 14) {
        if (k) showFound(k); else why('Still not sure. A new listener in a new mood steps in.');
        fingerTo(...rest(), 800);
        await wait(k ? 2600 : 1600);
        if (!await whenLive(g)) return;
        await card.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.96)' }], { duration: 260, easing: E }).finished;
        reset(true);
        await card.animate([{ opacity: 0, transform: 'translateX(42%)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: E }).finished;
      } else if (Math.random() < 0.5) fingerTo(...rest(), rnd(700, 1000));
    }
  }

  function setChip() {
    $('ms-chip-t').textContent = auto ? 'Auto demo' : 'Your turn';
    stage.classList.toggle('ms-user', !auto);
    again.hidden = auto;
    again.textContent = reduce ? 'Start again' : 'Watch it again';
    pauseBtn.hidden = reduce; // nothing moves, nothing to pause
  }

  function takeOver() {
    auto = false; gen++;
    finger.classList.remove('on');
    setChip();
  }

  function startAuto() {
    auto = !reduce; gen++;
    setChip();
    const g = gen;
    chain = chain.then(() => reset(true));
    if (auto) chain.then(() => loop(g));
  }

  stage.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (auto) takeOver();
    if (pending > 1) return; // two in line is enough
    pending++;
    chain = chain.then(() => act(b.dataset.act)).then(() => {
      pending--;
      const k = isFound();
      if (k && foundAt < 0) showFound(k);
    });
  });
  again.addEventListener('click', startAuto);
  pauseBtn.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.setAttribute('aria-pressed', paused);
    pauseBtn.textContent = paused ? 'Play' : 'Pause';
    setLive();
  });

  function setLive() {
    live = inView && !document.hidden && !paused;
    glState.visible = live;
    sec.classList.toggle('ms-off', !live);
    if (spin) live ? spin.play() : spin.pause();
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => { inView = en.intersectionRatio >= 0.4; setLive(); },
      { threshold: [0, 0.4, 0.6] }).observe(stage);
  } else inView = true;
  document.addEventListener('visibilitychange', setLive);
  setLive();
  setChip();
  reset();
  if (auto) loop(gen);
})();
