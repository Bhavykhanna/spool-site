// Phones: a closed "On this page" list on the long pages, made from their headings (doc.css hides it on wide screens)
(() => {
  const doc = document.querySelector('.doc'), short = doc && doc.querySelector('.short'), heads = doc ? [...doc.querySelectorAll('h2')] : [];
  if (!short || heads.length < 6) return;
  const box = document.createElement('details'), sum = document.createElement('summary'), nav = document.createElement('nav');
  box.className = 'doc-toc'; sum.textContent = 'On this page'; nav.setAttribute('aria-label', 'On this page');
  heads.forEach((h, n) => {
    h.id ||= `part-${n + 1}`;
    const a = document.createElement('a');
    a.href = `#${h.id}`; a.textContent = h.textContent.trim();
    a.addEventListener('click', () => { box.open = false; }); // closed first, so the jump lands on the heading
    nav.append(a);
  });
  box.append(sum, nav); short.after(box);
})();
// The side tape on the text pages: a spool rolls down with the scroll, unwinding (and back up, rewinding);
// the words on the tape name the section beside them.
(() => {
  const doc = document.querySelector('.doc'), band = doc && doc.querySelector('.st-band');
  if (!band) return;
  const heads = [...doc.querySelectorAll('[data-tape]')];
  const spool = band.nextElementSibling, drum = spool.querySelector('.st-drum');
  const thread = spool.querySelector('.st-thread'), notch = spool.querySelector('.st-notch');
  const PITCH = 6; // space between two turns of thread
  const GAP = 380; // a long section says its words again, so they are always near what is being read
  const label = (text, y) => {
    const i = document.createElement('i');
    i.textContent = text; i.style.top = `${y}px`;
    band.append(i);
    return i.offsetHeight;
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let len = 0, top = 0, cur = 0, raf = 0, prev = 0, born = 0, intro = true;

  function place() {
    len = band.offsetHeight; top = band.getBoundingClientRect().top + scrollY;
    band.replaceChildren();
    heads.forEach((h, n) => {
      const y = h.offsetTop - 6, end = heads[n + 1] ? heads[n + 1].offsetTop - 6 : len - 30;
      const size = label(h.dataset.tape, y);
      for (let at = y + GAP; at + size + 60 < end; at += GAP) label(h.dataset.tape, at);
    });
    wake();
  }
  // the spool stays at the middle of the screen; if the page ends before it can land, it covers what is left
  // over the last stretch of scroll
  function target() {
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight), mid = innerHeight / 2 - top;
    const left = Math.max(0, len - (max + mid)), run = Math.min(max, innerHeight * 0.6);
    const k = run > 0 ? Math.min(1, Math.max(0, 1 - (max - scrollY) / run)) : 1;
    return Math.min(len, Math.max(0, scrollY + mid + left * k * k * (3 - 2 * k)));
  }
  function draw() {
    band.style.clipPath = `inset(0 0 ${(len - cur).toFixed(1)}px 0)`;
    spool.style.transform = `translate(-50%, ${(cur - len).toFixed(1)}px) rotate(90deg)`; // rests at the end of the tape
    const left = len ? 1 - cur / len : 1; // tape still on the drum
    drum.setAttribute('transform', `scale(${(0.5 + 0.5 * left).toFixed(3)} 1)`);
    const phi = cur / 26, turn = Math.PI * 2; // rolls as far as it travels
    // the thread is a helix around the drum: only its near half shows, as slanted lines that climb as it turns
    const shift = PITCH * ((phi / turn) % 1);
    let d = '';
    for (let y = -21; y <= 21; y += PITCH) {
      for (let n = 0; n <= 6; n++) {
        const a = -Math.PI / 2 + n * Math.PI / 6;
        d += `${n ? 'L' : 'M'}${(17 * Math.sin(a)).toFixed(1)},${(y + shift - PITCH * a / turn * 1.5).toFixed(2)}`;
      }
    }
    thread.setAttribute('d', d);
    // small notches on the two rims go round with it
    d = '';
    for (let n = 0; n < 5; n++) {
      const a = phi + n * turn / 5;
      if (Math.cos(a) < 0.15) continue; // round the back
      const x = (19.5 * Math.sin(a)).toFixed(1);
      d += `M${x},-19.4V-16.2M${x},16.2V19.4`;
    }
    notch.setAttribute('d', d);
  }
  function step(t) {
    const dt = Math.min(50, t - (prev || t)); prev = t;
    const to = target();
    if (intro) { // the first roll: a short beat, then ease in and out; done in under 1.5 s, and any scroll takes over
      born = born || t;
      const k = Math.min(1, Math.max(0, (t - born - 200) / 1200));
      cur = to * (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
      if (k === 1) intro = false;
    } else cur += (to - cur) * (1 - Math.exp(-dt / 130));
    if (!intro && Math.abs(to - cur) < 0.5) { cur = to; raf = 0; prev = 0; } else raf = requestAnimationFrame(step);
    draw();
  }
  function wake() {
    if (still.matches) { cur = len; draw(); return; }
    if (!raf) raf = requestAnimationFrame(step);
  }
  draw(); // starts empty, then runs down to where you are
  new ResizeObserver(place).observe(doc);
  addEventListener('scroll', () => { intro = false; wake(); }, { passive: true });
  addEventListener('resize', place);
  still.addEventListener('change', wake);
})();
