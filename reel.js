// The Reel. The header icon drops into a big spool (same drawing, same pose), lets go of its note, and starts
// paying tape out to the phone. The tape runs down the page; scrolling plays it: the spool empties and spins
// faster, and at the end a second spool winds the tape up and turns back into the icon.
// The page is complete without this file. One rAF loop.
(() => {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const deskQ = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1000px)');
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const hero = $('.hero'), slot = $('.hero .reel-slot'), svg = slot && $('.spool', slot), phone = $('.hero-phone');
  const tape = $('.ptape'), heroBand = $('.pt-hero'), heroTicks = $('.pt-hero-ticks'), guide = $('#pt-hero-guide');
  const tText = $('.pt-text'), tPath = tText && tText.querySelector('textPath');
  const pageBand = $('.pt-page'), pageTicks = $('.pt-page-ticks');
  const segG = $('.pt-segs');
  const NS = 'http://www.w3.org/2000/svg';
  let railPt = null, railBand = null, railTicks = null, railLen = 0, railFeed = 0, railHead = -1;
  let bandB = null, lenA = 0, lenB = 0, cutB = 0;
  const RAIL_EXIT = 120;
  // inside the icon's tile the tape goes thin: from the tile's edge to the drum (a short taper, then a strand)
  let thin = null, thinG = null;
  const rail = $('.rail'), track = $('.rail-track'), takeup = $('.takeup');
  if (!hero || !slot || !svg) return;

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const eOut = (t) => 1 - Math.pow(1 - t, 4);
  const eInOut = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2);
  const TAU = Math.PI * 2;
  const DBG = /[?&]debug/.test(location.search);
  // ?t=ms freezes the intro at that moment (for checking it frame by frame)
  const FREEZE = (() => { const v = new URLSearchParams(location.search).get('t'); return v === null ? null : +v; })();

  /* ---------- a spool you can pose, empty and turn ---------- */
  function Spool(el) {
    const head = $('.sp-head', el), drum = $('.sp-drum', el), lines = $('.sp-lines', el);
    const ticks = $$('.sp-tick', el), stem = $('.sp-stem', el), flag = $('.sp-flag', el), exit = $('.sp-exit', el);
    return {
      exit, stem, flag,
      // g: 0 = icon pose (small, lower-left like the launcher icon), 1 = big and centred
      pose(g) {
        head.setAttribute('transform', `translate(${lerp(42, 47.9, g).toFixed(2)} ${lerp(66, 49.5, g).toFixed(2)}) ` +
          `scale(${lerp(0.85, 2.4, g).toFixed(3)}) rotate(-20)`);
      },
      // w: how much tape is wound (1 full .. ~0.3 near the axle); phase: turn angle (rad)
      turn(w, phase) {
        drum.setAttribute('transform', `scale(${w.toFixed(3)} 1)`);
        lines.setAttribute('transform', `translate(${(((phase * 17) % 60) + 60) % 60 - 30} 0)`);
        ticks.forEach((t, i) => {
          const a = phase + (i * TAU) / ticks.length, c = Math.cos(a);
          if (c <= 0.02) { t.setAttribute('opacity', '0'); return; }
          t.setAttribute('opacity', (Math.sqrt(c)).toFixed(2));
          t.setAttribute('transform', `translate(${(15.5 * Math.sin(a)).toFixed(2)} 0) scale(${Math.max(0.2, c).toFixed(2)} 1)`);
        });
      },
      note(v) { stem.style.strokeDashoffset = flag.style.strokeDashoffset = String(1 - v); stem.style.opacity = flag.style.opacity = v < 0.02 ? '0' : '1'; },   // round caps leave a dot at 0
      noteParts(f, st) { flag.style.strokeDashoffset = String(1 - f); stem.style.strokeDashoffset = String(1 - st); },
    };
  }
  const main = Spool(svg);

  // the second spool (end of page): a copy of the first with its own ids
  let take = null, takeEl = null;
  if (takeup) {
    takeEl = svg.cloneNode(true);
    takeEl.innerHTML = takeEl.innerHTML.replaceAll('sp-clip', 'tu-clip').replaceAll('sp-shade', 'tu-shade');
    const bg = document.createElement('div'); bg.className = 'takeup-bg';
    // the tape lands in the gap under the note's foot and above the lower flange, never through the white parts
    const tx = takeEl.querySelector('.sp-exit'); tx.setAttribute('cx', '15.6'); tx.setAttribute('cy', '8');
    takeup.prepend(takeEl); takeup.prepend(bg);
    take = Spool(takeEl); take.bg = bg;
  }

  /* ---------- tape: titles on it ---------- */
  const TITLES = ['Invincible · DEAF KEV', 'Dreams · Lost Sky', 'Sky High · Elektronomia', 'Fade · Alan Walker',
    'Cloud 9 · Itro & Tobu', 'Mortals · Warriyo', 'Symbolism · Electro-Light', 'Hope · Tobu', 'Spectre · Alan Walker',
    'Feel Good · Syn Cole', 'Heroes Tonight · Janji', 'Blank · Disfigure', 'Why We Lose · Cartoon', 'Energy · Elektronomia',
    'Superhero · Unknown Brain', 'Sunburst · Itro & Tobu', 'Make Me Move · Culture Code', 'Firefly · Jim Yosef',
    'Ark · Ship Wrek & Zookeepers', 'Earth · K-391', 'Cradles · Sub Urban', 'Nekozilla · Different Heaven'];
  if (tPath) tPath.textContent = (TITLES.join('\u00a0\u00a0\u00a0\u2022\u00a0\u00a0\u00a0') + '\u00a0\u00a0\u00a0\u2022\u00a0\u00a0\u00a0').repeat(2);
  let textHalf = 0, textOff = 0;

  const page = (r) => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height,
    cx: r.left + scrollX + r.width / 2, cy: r.top + scrollY + r.height / 2 });

  function layoutHeroTape() {
    let e;
    if (state.exit && slot.classList.contains('gl-on')) {
      const r = slot.getBoundingClientRect(), k = r.width / slot.offsetWidth;
      e = { cx: r.left + scrollX + state.exit.x * k, cy: r.top + scrollY + state.exit.y * k };
    } else e = page(main.exit.getBoundingClientRect());
    const ph = page(phone.getBoundingClientRect());
    const py = clamp(e.cy + ph.h * 0.08, ph.y + ph.h * 0.3, ph.y + ph.h * 0.9);   // into the phone at about the spool's height
    const k = Math.max(40, (ph.x - e.cx) * 0.45);
    const d = `M${e.cx.toFixed(1)} ${e.cy.toFixed(1)} C${(e.cx + k).toFixed(1)} ${e.cy.toFixed(1)} ` +
      `${(ph.x - k).toFixed(1)} ${py.toFixed(1)} ${(ph.x + 24).toFixed(1)} ${py.toFixed(1)} L${ph.cx.toFixed(1)} ${py.toFixed(1)}`;
    heroBand.setAttribute('d', d); heroTicks.setAttribute('d', d); guide.setAttribute('d', d);
    if (!textHalf && tText.getComputedTextLength) textHalf = tText.getComputedTextLength() / 2;
    return py;
  }

  // the long tape: out of the phone, down the side margins, across each section edge, into the second spool
  let pageOn = false, revealRect = null, revealRow = null, docH = 0;
  // the tape's leading end follows the reader: samples of the path (length -> x, y) and its horizontal rows
  let pLen = [], pX = [], pY = [], pTotal = 0, rows = [], headL = -1, segs = [];
  function layoutPageTape(py) {
    const W = root.clientWidth, wrap = $('.hero-grid').getBoundingClientRect();
    const m = wrap.left;                                   // side margin width
    pageOn = deskQ.matches && m >= 40 && !!takeup;
    root.classList.toggle('has-ptape', pageOn);
    docH = root.scrollHeight;
    tape.setAttribute('width', W); tape.setAttribute('height', docH);
    tape.style.height = `${docH}px`;
    if (!pageOn) return;
    const xR = W - m / 2, xL = m / 2;
    const tops = ['#mood', '.rail', '#privacy', '.faq', '#get'].map((s) => page($(s).getBoundingClientRect()).y);
    const ph = page(phone.getBoundingClientRect()), tu = page(takeup.getBoundingClientRect());
    // out of the phone's bottom (the tape runs through the player), down to the first section edge
    const pinned = !!rail && rail.hasAttribute('data-pinned');
    const rr = rail ? page(rail.getBoundingClientRect()) : null;
    // where the tape lands on the take-up spool: the drum's exit point, from the right
    const ex = page(takeEl.querySelector('.sp-exit').getBoundingClientRect());
    const A = [[ph.cx, ph.y + ph.h * 0.7], [ph.cx, ph.y + ph.h + 10]], B = [];
    let cur = A, right = true;
    tops.forEach((y, i) => {
      const from = i === 0 ? ph.cx : right ? xR : xL, to = right ? xL : xR;
      if (i === 1 && pinned) {
        // into the pinned rail at its top edge; out of it at its bottom edge on the other side
        // the rail's tape ends RAIL_EXIT above the rail's bottom, so the page tape has room to round the next turn
        A.push([from, rr.y]); cur = B; B.push([to, rr.y + rr.h - RAIL_EXIT]); right = !right; return;
      }
      if (i === tops.length - 1) {
        const gx = Math.min(from - 80, ex.cx + 150);
        const edge = tu.x + tu.w;                       // the tile's right border
        cur.push([from, y], [gx, y], [gx, ex.cy], [edge, ex.cy]);
        thinG = { x0: edge, x1: ex.cx, y: ex.cy };
        return;
      }
      cur.push([from, y], [to, y]); right = !right;
    });
    const parts = B.length ? [A, B] : [A];
    const dA = rounded(A, 56), dB = B.length ? rounded(B, 56) : '';
    pageBand.setAttribute('d', dA); pageTicks.setAttribute('d', `${dA} ${dB}`);
    if (!bandB) { bandB = pageBand.cloneNode(); pageBand.after(bandB); }
    bandB.setAttribute('d', dB || 'M0 0');
    lenA = pageBand.getTotalLength(); lenB = dB ? bandB.getTotalLength() : 0; pTotal = lenA + lenB;
    pLen = []; pX = []; pY = [];
    const samp = (L) => { const q = L <= lenA ? pageBand.getPointAtLength(L) : bandB.getPointAtLength(L - lenA); pLen.push(L); pX.push(q.x); pY.push(q.y); };
    for (let L = 0; L < lenA; L += 6) samp(L);
    samp(lenA);
    for (let L = lenA + 6; L < pTotal; L += 6) samp(L);
    if (pTotal > lenA) samp(pTotal);
    // the last two runs (down beside the spool, then into it) are what gets wound in at the end
    const last = parts[parts.length - 1], n = last.length;
    const tail = Math.abs(last[n - 2][1] - last[n - 3][1]) + Math.abs(last[n - 1][0] - last[n - 2][0]);
    cutB = (B.length ? lenB : lenA) - tail + 40;
    rows = []; const at = [];
    parts.forEach((p) => {
      for (let i = 1; i < p.length; i++) if (p[i][1] === p[i - 1][1] && Math.abs(p[i][0] - p[i - 1][0]) > 200) {
        rows.push({ y: p[i][1], x0: p[i - 1][0], x1: p[i][0] });
        at.push([(p[i][0] + p[i - 1][0]) / 2, p[i][1]]);
      }
    });
    pageBand.style.strokeDasharray = `${lenA + 10} ${lenA + 10}`;
    bandB.style.strokeDasharray = `${lenB + 10} ${lenB + 10}`;
    layoutSegs(parts); headL = -1;
    // the story, one upright line per chapter, centred on the tape where it crosses into that section
    chapters(at);
    layoutRailTape(pinned, xL, xR);
    if (!thin) {
      thin = document.createElementNS(NS, 'polygon'); thin.setAttribute('class', 'pt-thin'); tape.append(thin);
      // the strand's tip fades a little as it goes into the drum (full colour for 80 %, then down to 45 %)
      const g = document.createElementNS(NS, 'linearGradient'); g.id = 'pt-thin-fade'; g.setAttribute('gradientUnits', 'userSpaceOnUse');
      g.innerHTML = '<stop offset="0" stop-color="#f6b93b"/><stop offset=".8" stop-color="#f6b93b"/><stop offset="1" stop-color="#f6b93b" stop-opacity=".45"/>';
      tape.prepend(g); thin.style.fill = 'url(#pt-thin-fade)'; thin.fade = g;
    }
    if (thinG) { thin.fade.setAttribute('x1', thinG.x0); thin.fade.setAttribute('x2', thinG.x1); thin.fade.setAttribute('y1', 0); thin.fade.setAttribute('y2', 0); }
    if (!revealRect) {
      const ns = 'http://www.w3.org/2000/svg';
      const cp = document.createElementNS(ns, 'clipPath'); cp.id = 'pt-reveal';
      revealRect = document.createElementNS(ns, 'rect'); revealRect.setAttribute('x', '0'); revealRect.setAttribute('y', '0');
      revealRow = document.createElementNS(ns, 'rect'); revealRow.setAttribute('height', '0');
      cp.append(revealRect, revealRow); tape.prepend(cp);
      pageTicks.setAttribute('clip-path', 'url(#pt-reveal)'); segG.setAttribute('clip-path', 'url(#pt-reveal)');
    }
    revealRect.setAttribute('width', W);
  }
  // song titles on the page tape: one strip per straight run, always reading left-to-right or top-down,
  // kept off the rounded corners; each strip still moves the way the tape moves
  function layoutSegs(parts) {
    const ns = 'http://www.w3.org/2000/svg', R = 70, upper = TITLES.map((t) => t.toUpperCase());
    segs.forEach((s) => { s.text.remove(); s.guide.remove(); }); segs = [];
    for (const pts of parts) for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 2 * R + 120) continue;
      const horiz = y0 === y1, rev = horiz && x1 < x0;
      const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
      let a = [x0 + ux * R, y0 + uy * R], b = [x1 - ux * R, y1 - uy * R];
      if (rev) [a, b] = [b, a];
      const id = `pt-seg-${segs.length}`;
      const guide = document.createElementNS(ns, 'path'); guide.id = id; guide.setAttribute('class', 'pt-guide');
      guide.setAttribute('d', `M${a[0].toFixed(1)} ${a[1].toFixed(1)} L${b[0].toFixed(1)} ${b[1].toFixed(1)}`);
      const text = document.createElementNS(ns, 'text'); text.setAttribute('class', 'pt-text pt-page-text');
      const tp = document.createElementNS(ns, 'textPath'); tp.setAttribute('href', `#${id}`);
      const k = (segs.length * 5) % upper.length;
      const one = upper.slice(k).concat(upper.slice(0, k)).join('   \u2022   ') + '   \u2022   ';
      tp.textContent = one.repeat(Math.max(2, Math.ceil((len * 2.2) / (one.length * 7.2))));
      text.append(tp); segG.append(guide, text);
      segs.push({ text, guide, tp, rev, half: 0, last: '' });
    }
  }
  function layoutRailTape(pinned, xL, xR) {
    if (!rail || !pinned) { railLen = 0; return; }
    const st = $('.rail-sticky'), sr = st.getBoundingClientRect();
    if (!railPt) {
      railPt = document.createElementNS(NS, 'svg'); railPt.setAttribute('class', 'rail-pt'); railPt.setAttribute('aria-hidden', 'true');
      railBand = document.createElementNS(NS, 'path'); railBand.setAttribute('class', 'pt-band');
      railTicks = document.createElementNS(NS, 'path'); railTicks.setAttribute('class', 'pt-ticks');
      railPt.append(railBand, railTicks); st.prepend(railPt);
    }
    // the row runs through the cards' pictures, where the old in-track tape ran
    const art = $('.feat .art'), ar = art ? art.getBoundingClientRect() : null;
    const rowY = ar ? ar.top + ar.height / 2 - sr.top : sr.height / 2;
    const H = sr.height, x0 = xL - sr.left, x1 = xR - sr.left;
    const d = rounded([[x0, -1], [x0, rowY], [x1, rowY], [x1, H - RAIL_EXIT + 1]], 56);   // 1 px overlap at both seams
    railBand.setAttribute('d', d); railTicks.setAttribute('d', d);
    railLen = railBand.getTotalLength(); railFeed = rowY - 56 + Math.PI * 28;
    railBand.style.strokeDasharray = `${railLen + 10} ${railLen + 10}`; railHead = -1;
  }
  // inside the pinned rail the tape's end follows the eye line down the left, then the rail's own progress
  function flowRail(dt, flow) {
    if (!railLen) return;
    const st = $('.rail-sticky').getBoundingClientRect();
    const eye = innerHeight * 0.62 - st.top, rowY = railFeed + 56 - Math.PI * 28;
    const tgt = headL < lenA - 1 ? 0 : eye < rowY ? Math.max(0, eye) : Math.min(railLen, railFeed + clamp(railRaw() / 0.96) * (railLen - railFeed));
    const k = 22;                                                // keeps pace with the scroll both ways
    railHead = railHead < 0 || !dt ? tgt : railHead + (tgt - railHead) * (1 - Math.exp(-dt * k));
    railBand.style.strokeDashoffset = String(railLen + 10 - railHead);
    railTicks.style.strokeDasharray = `1.5 30`;
    railTicks.style.strokeDashoffset = String(-flow);
    railTicks.style.clipPath = `inset(0 0 0 0)`;
    railTicks.style.opacity = railHead > 4 ? '1' : '0';
  }
  // polyline with rounded corners
  function rounded(p, r) {
    let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
    for (let i = 1; i < p.length - 1; i++) {
      const [x0, y0] = p[i - 1], [x1, y1] = p[i], [x2, y2] = p[i + 1];
      const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      const ax = x1 - ((x1 - x0) / (l1 || 1)) * rr, ay = y1 - ((y1 - y0) / (l1 || 1)) * rr;
      const bx = x1 + ((x2 - x1) / (l2 || 1)) * rr, by = y1 + ((y2 - y1) / (l2 || 1)) * rr;
      d += ` L${ax.toFixed(1)} ${ay.toFixed(1)} Q${x1.toFixed(1)} ${y1.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`;
    }
    const z = p[p.length - 1];
    return d + ` L${z[0].toFixed(1)} ${z[1].toFixed(1)}`;
  }
  const STORY_ALL = ['Skip one and it learns', 'More on the reel', 'Your music never leaves your phone', 'Questions on the B-side', 'Wind it back'];
  let STORY = STORY_ALL;
  let capTexts = null;
  function chapters(at) {
    const want = at.length === 4 ? STORY_ALL.filter((_, i) => i !== 1) : STORY_ALL;
    if (capTexts && want !== STORY && want.join() !== STORY.join()) { capTexts.forEach((t) => t.parentNode.remove()); capTexts = null; }
    STORY = want;
    const ns = 'http://www.w3.org/2000/svg';
    if (!capTexts) capTexts = STORY.map((line) => {
      const g = document.createElementNS(ns, 'g'); g.setAttribute('class', 'pt-label'); g.setAttribute('clip-path', 'url(#pt-reveal)');
      const r = document.createElementNS(ns, 'rect'); r.setAttribute('class', 'pt-plate');
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('class', 'pt-text pt-cap'); t.setAttribute('text-anchor', 'middle');
      t.textContent = line; g.append(r, t); tape.append(g); return t;
    });
    capTexts.forEach((t, i) => {
      const c = at[i], r = t.previousSibling; if (!c) { t.parentNode.setAttribute('transform', 'translate(-9999 0)'); return; }
      t.parentNode.removeAttribute('transform');
      t.setAttribute('x', c[0].toFixed(1)); t.setAttribute('y', c[1].toFixed(1));
      const w = (t.getComputedTextLength ? t.getComputedTextLength() : t.textContent.length * 8) + 36;
      r.setAttribute('x', (c[0] - w / 2).toFixed(1)); r.setAttribute('y', (c[1] - 15).toFixed(1));
      r.setAttribute('width', w.toFixed(1)); r.setAttribute('height', '30'); r.setAttribute('rx', '3');
    });
  }
  // The icon (spool + note) and the phone are one composition, in icon units of the slot size S:
  // content spans x 0.30..1.08 S (phone's right edge) and y 0.22..0.98 S (phone's bottom).
  const sticky = $('.hero-sticky'), copy = $('.hero-text'), stageEl = $('.hero-stage'), wrapPhone = $('.phone-wrap');
  function placeHero() {
    const W = root.clientWidth, hr = sticky.getBoundingClientRect(), gr = $('.hero-grid').getBoundingClientRect();
    const narrow = innerWidth <= 860;
    if (innerWidth <= 640) {
      // phones: the app's screen is the picture that sells it, so it gets 42 % of the width; the spool stands beside it on the same floor
      const w = gr.width, pw = Math.round(w * 0.42), ph = Math.round((pw - 16) * 2400 / 1080 + 16), S = w * 1.08, top = 20;
      stageEl.style.height = `${top + ph + 8}px`;
      Object.assign(slot.style, { left: `${(gr.left - 0.30 * S).toFixed(0)}px`, top: `${(top + ph - 0.98 * S).toFixed(0)}px`, width: `${S.toFixed(0)}px`, bottom: 'auto' });
      Object.assign(wrapPhone.style, { left: `${(gr.right - pw).toFixed(0)}px`, top: `${top}px`, width: `${pw}px`, right: 'auto', translate: 'none' });
      wrapPhone.classList.remove('callouts-right');
      return;
    }
    let l, r, t, b;
    if (narrow) {
      l = gr.left; r = gr.right; t = 0;
      const S0 = (r - l) / 0.78;
      stageEl.style.height = `${Math.ceil(0.76 * S0 + 24)}px`; b = 0.76 * S0 + 12;
    } else {
      stageEl.style.height = '';
      const m = gr.left, xR = W - m / 2;
      l = copy.getBoundingClientRect().right - hr.left + 48;
      r = m >= 40 ? Math.min(W - 24, xR - 70) : gr.right;
      t = 28; b = hr.height - 28;
    }
    const S = clamp(Math.min((r - l) / 0.78, (b - t) / 0.76), 260, 1600);
    const sl = l + ((r - l) - 0.78 * S) / 2 - 0.30 * S, stp = t + ((b - t) - 0.76 * S) / 2 - 0.22 * S;
    Object.assign(slot.style, { left: `${sl.toFixed(0)}px`, top: `${stp.toFixed(0)}px`, width: `${S.toFixed(0)}px`, bottom: 'auto' });
    Object.assign(wrapPhone.style, { left: `${(sl + 0.82 * S).toFixed(0)}px`, top: `${(stp + 0.40 * S).toFixed(0)}px`,
      width: `${(0.26 * S).toFixed(0)}px`, right: 'auto', translate: 'none' });
    // callouts sit to the right of the phone when there is room for them
    const room = W - (sl + 1.08 * S) - 24;
    wrapPhone.classList.toggle('callouts-right', !narrow && room >= 230);
  }
  function layoutAll() { placeHero(); textHalf = 0; layoutPageTape(layoutHeroTape()); sizeRail(); }

  /* ---------- feature rail (desktop: vertical scroll pans it sideways) ---------- */
  const railOverflow = () => (track ? track.scrollWidth - innerWidth : 0);
  function sizeRail() {
    if (!rail) return;
    const pin = deskQ.matches && !reduce && railOverflow() > 160;
    rail.toggleAttribute('data-pinned', pin);
    if (pin) rail.style.height = `${railOverflow() * 1.3 + innerHeight * 1.15}px`;
    else { rail.style.height = ''; rail.style.removeProperty('--x'); }
  }
  function railRaw() {
    const top = rail.getBoundingClientRect().top - 76;
    return clamp(-top / Math.max(rail.offsetHeight - innerHeight + 76, 1));
  }
  const railProgress = () => clamp(railRaw() / 0.8);

  /* ---------- shared with the WebGL spool (reel-gl.js) ---------- */
  const state = { intro: reduce ? 1 : 0, p: 0, spin: 0, wound: 1, visible: true };

  /* ---------- intro: header icon -> big spool ---------- */
  const mark = $('.top .brand .mark');
  let t0 = 0, introDone = reduce, fly = null;
  function introStart() {
    const R = slot.getBoundingClientRect(), M = mark ? mark.getBoundingClientRect() : null;
    fly = M && M.width ? { dx: M.left + M.width / 2 - (R.left + R.width / 2), dy: M.top + M.height / 2 - (R.top + R.height / 2), s: M.width / R.width }
      : { dx: 0, dy: -R.height * 0.3, s: 0.2 };
    main.pose(0); main.note(1);
  }
  function introFrame(t) {
    // along the top first (x leads), then down into place (y lags): the path stays clear of the headline
    const fx = eOut(span(t, 0, 1150)), fy = eInOut(span(t, 120, 1300)), f = eInOut(span(t, 0, 1300));
    const settle = 1 + 0.035 * Math.sin(Math.PI * span(t, 1150, 1650));   // lands, breathes once
    const sc = lerp(fly.s, 1, f) * settle;
    slot.style.transform = `translate(${(fly.dx * (1 - fx)).toFixed(1)}px, ${(fly.dy * (1 - fy)).toFixed(1)}px) scale(${sc.toFixed(4)})`;
    stageEl.classList.toggle('flying', t < 1300);
    slot.style.opacity = String(span(t, 0, 120));
    state.intro = 1;
    heroBand.style.strokeDashoffset = String(1 - eInOut(span(t, 1500, 2150)));
    const tv = String(span(t, 1950, 2350)); tText.style.opacity = tv; heroTicks.style.opacity = tv;
    if (t >= 2400 && FREEZE === null || t >= 99999) {
      introDone = true; root.classList.remove('intro'); requestAnimationFrame(layoutAll);
      slot.style.transform = ''; slot.style.opacity = '';
      heroBand.style.strokeDashoffset = ''; tText.style.opacity = ''; heroTicks.style.opacity = '';
      $$('.callouts li').forEach((li, i) => li.animate(
        [{ opacity: 0, transform: 'translateX(12px)' }, { opacity: 1, transform: 'none' }],
        { duration: 400, delay: i * 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }));
    }
  }

  /* ---------- the loop ---------- */
  let takeQ = 0, endC = 0, introY = scrollY;
  // The tape always runs, tuned to how people read (D:/claude-data/skills/web-design/references/psychology.md):
  // - common fate: it moves with your scroll, so tape and page read as one thing;
  // - inertia: when you stop it coasts down like a real reel (fast to speed up, slow to settle);
  // - low salience while you read: after a few still seconds it drops to a slow crawl, so steady motion
  //   at the edge of the eye does not pull attention off the words;
  // - WCAG 2.2.2: anything that keeps moving gets a pause (the footer's Pause motion), remembered.
  const RUN = 40, CRAWL = 9;                       // px/s along the tape: just after you act / reading
  let play = 0, PLAY = RUN, lastAct = performance.now();
  let paused = localStorage.getItem('spool-motion') === 'off';
  for (const ev of ['scroll', 'pointermove', 'keydown', 'touchstart']) addEventListener(ev, () => { lastAct = performance.now(); }, { passive: true });
  let lastEx = null, lastY = scrollY, lastT = 0, vel = 0, phase = 0, tPhase = 0, wound = 1, lastWound = -1, tick = 0, heroVis = true, takeVis = false;
  const pxPerUnit = () => (slot.offsetWidth / 108) * 0.66 * 0.85;
  function frame(now) {
    if (!lastT) lastT = now;
    const dt = Math.min(64, now - lastT) / 1000; lastT = now;
    const y = scrollY, dy = y - lastY; lastY = y;
    vel = lerp(vel, dt ? dy / dt : 0, 0.2);
    const maxY = Math.max(1, root.scrollHeight - innerHeight), prog = clamp(y / maxY);
    if (!introDone && FREEZE === null && Math.abs(y - introY) > 24) t0 = now - 2400;   // they scrolled: skip to the end
    if (!introDone) introFrame(FREEZE !== null ? FREEZE : now - t0);

    {
      const idle = now - lastAct;
      const base = paused ? 0 : idle < 2500 ? RUN : lerp(RUN, CRAWL, eInOut(span(idle, 2500, 6000)));
      const target = paused ? 0 : base + Math.min(Math.abs(vel) * 0.18, 160);   // a flick leaves some run-out
      PLAY += (target - PLAY) * (1 - Math.exp(-dt * (target > PLAY ? 9 : 1.4)));
    }
    // tape speed: a slow play speed plus whatever the scroll adds (px/s along the tape)
    const ramp = introDone ? 1 : span(now - t0, 1250, 2000);
    const speed = (PLAY + (paused ? 0 : Math.abs(vel) * 0.3)) * ramp;
    wound = 1 - prog * 0.62;
    state.wound = wound; state.p = prog;
    const radiusPx = Math.max(4, 17 * wound * pxPerUnit());
    const omega = speed / radiusPx;                         // rad/s: emptier spool spins faster
    state.spin = Math.min(14, omega * Math.sign(vel || 1));
    if (heroVis) {
      phase += omega * dt;
      main.turn(wound, phase);
      tick += speed * dt;
      heroTicks.style.strokeDashoffset = String(-tick);
      if (textHalf) {
        textOff = (textOff + speed * dt) % textHalf;
        tPath.setAttribute('startOffset', (textOff - textHalf).toFixed(1));
      }
      if (!introDone || Math.abs(wound - lastWound) > 0.004 || (state.exit && (state.exit.x !== lastEx))) {
        lastWound = wound; lastEx = state.exit && state.exit.x; layoutHeroTape();
      }
    }
    if (take && takeVis) {
      const r = takeup.getBoundingClientRect();
      takeQ = clamp((innerHeight - r.top) / (innerHeight * 0.75));
      endC = eInOut(span(takeQ, 0.62, 1));
    } else endC = 0;
    if (pageOn) {
      flowPage(y, prog, dt);
    }
    if (rail && rail.hasAttribute('data-pinned')) rail.style.setProperty('--x', `${(-railProgress() * railOverflow()).toFixed(1)}px`);

    // second spool: winds up as it comes into view, then becomes the icon
    if (take && takeVis) {
      const q = takeQ, c = endC;
      // winds while the tape comes in (fastest while the last piece is pulled in), still once it is the icon
      // turns at the speed the tape comes in (tape px/s over the drum radius), faster while you scroll
      const rTake = Math.max(4, (takeup.offsetWidth / 108) * 0.66 * 0.85 * 17);
      tPhase += ((PLAY + (paused ? 0 : Math.abs(vel) * 0.3)) / rTake) * dt;
      take.turn(lerp(0.3, 1, eOut(span(q, 0, 0.7)) * 0.8 + c * 0.2), tPhase);
      take.pose(0); take.note(c);
      take.bg.style.opacity = '1';
      if (c > 0.98 && !takeup.classList.contains('done')) takeup.classList.add('done');
      else if (c < 0.5 && takeup.classList.contains('done')) takeup.classList.remove('done');                         // the tile is there first: the tape goes thin at its edge
    }
    requestAnimationFrame(frame);
  }

  // where the tape's end should be: the point on the path at the reader's eye line (62 % down the screen)
  function targetLen(y, prog) {
    if (prog > 0.985) return pTotal;
    const ty = y + innerHeight * 0.62;
    let lo = 0, hi = pY.length - 1;
    if (pY[0] > ty) return 0;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pY[m] <= ty) lo = m; else hi = m - 1; }
    return pLen[lo];
  }
  function flowPage(y, prog, dt) {
    if (!pLen.length) return;
    const tgt = targetLen(y, prog);
    if (headL < 0 || dt === 0) headL = tgt;
    // vertical runs follow the scroll almost 1:1 (same feel down and back up); a jump across a section edge
    // (a horizontal run) still races over with an ease-out
    else headL += (tgt - headL) * (1 - Math.exp(-dt * (Math.abs(tgt - headL) > 300 ? 9 : 22)));
    if (Math.abs(tgt - headL) < 1.5) headL = tgt;               // lands exactly (seams need the exact end)
    // one tape: below the rail only once the rail's tape is out; above it only once the rail's tape is back in
    if (railLen && headL > lenA && railHead < railLen - 2) headL = lenA;
    if (railLen && headL < lenA && railHead > 1) headL = lenA;
    if (DBG) window.__tape = { L: headL, t: tgt, lenA, lenB, r: railHead, rl: railLen };
    const L = Math.max(0, headL);
    pageBand.style.strokeDashoffset = String(lenA + 10 - Math.min(L, lenA));
    const onB = lenB ? bandB : pageBand, lenE = lenB || lenA, base = lenB ? lenA : 0;
    if (lenB) bandB.style.strokeDashoffset = String(lenB + 10 - Math.max(0, L - lenA));
    // the end: once the tape has reached the take-up spool, its last piece is pulled in (a gap opens behind
    // the cut and runs into the drum) while the spool turns, then the note comes back: the icon
    void onB; void lenE; void base;
    let lo = 0, hi = pLen.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pLen[m] <= L + 0.01) lo = m; else hi = m - 1; }
    const i = lo, hx = pX[i], hy = pY[i];
    const row = rows.find((r) => Math.abs(hy - r.y) < 16);
    if (row) {
      const dir = Math.sign(row.x1 - row.x0) || 1, a = row.x0 - dir * 16;
      revealRect.setAttribute('height', Math.max(0, row.y - 16).toFixed(0));
      revealRow.setAttribute('x', Math.min(a, hx).toFixed(0)); revealRow.setAttribute('width', Math.abs(hx - a).toFixed(0));
      revealRow.setAttribute('y', (row.y - 16).toFixed(0)); revealRow.setAttribute('height', '32');
    } else {
      revealRect.setAttribute('height', hy.toFixed(0)); revealRow.setAttribute('height', '0');
    }
    // the tape moves toward the take-up spool as you scroll (and creeps at play speed)
    if (!document.hidden) play += PLAY * dt;
    const flow = y * 1.0 + play;
    pageTicks.style.strokeDashoffset = String(-flow);
    flowRail(dt, flow);
    if (thin && thinG) {
      const arrived = clamp((L - (pTotal - 30)) / 30);
      const keep = 1;                                           // the strand stays: the tape ends inside the icon
      const { x0, x1, y: ty } = thinG, W2 = 12, t = 2.6;
      let pts = '';
      if (keep < 1) {                                          // strand pulled into the drum
        const xe = x1 + (x0 - x1) * keep;
        if (xe - x1 > 0.5) pts = `${xe},${ty - t} ${x1},${ty - t} ${x1},${ty + t} ${xe},${ty + t}`;
      } else if (arrived > 0) {                                // tape arrives: wide at the border, thin into the drum
        const xe = x0 - (x0 - x1) * arrived, xb = Math.max(xe, x0 - 26);
        pts = `${x0},${ty - W2} ${xb},${ty - t} ${xe},${ty - t} ${xe},${ty + t} ${xb},${ty + t} ${x0},${ty + W2}`;
      }
      thin.setAttribute('points', pts);
    }
    // the song titles on the page tape stay still: words in motion shimmer and are hard to read; the ticks run
  }

  /* ---------- the writing: each section's words come in as the tape crosses into it ---------- */
  const inkSel = {
    '#mood': '.ms-text > *', '.rail': '.rail-head h2', '#privacy': '.privacy-body > *, .keep-vis',
    '.faq': 'h2, dl > div', '#get': 'h2, p',
  };
  const inkIO = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.remove('rv-wait'); e.target.classList.add('inked'); inkIO.unobserve(e.target); }
  }, { rootMargin: '0px 0px -38% 0px' });
  function setupInk() {
    for (const [sel, kids] of Object.entries(inkSel)) {
      const s = $(sel); if (!s) continue;
      const r = s.getBoundingClientRect();
      if (r.top < innerHeight * 0.62) { s.classList.add('inked'); continue; }   // already passed (reload mid-page)
      s.classList.add('rv-wait');
      s.querySelectorAll(kids).forEach((el, i) => { el.classList.add('rv'); el.style.setProperty('--i', String(i)); });
      inkIO.observe(s);
    }
  }

  const motionBtn = $('#motion-toggle');
  function setPaused(v) {
    paused = v; localStorage.setItem('spool-motion', v ? 'off' : 'on');
    root.classList.toggle('motion-paused', v);
    if (motionBtn) { motionBtn.setAttribute('aria-pressed', String(v)); motionBtn.textContent = v ? 'Play motion' : 'Pause motion'; }
  }
  if (motionBtn) motionBtn.addEventListener('click', () => setPaused(!paused));
  setPaused(paused);

  /* ---------- visibility ---------- */
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      e.target.classList.toggle('is-off', !e.isIntersecting);
      e.target.classList.toggle('on', e.isIntersecting);
      if (e.target === hero) { heroVis = e.isIntersecting; state.visible = heroVis && !document.hidden; }
      if (e.target === takeup) takeVis = e.isIntersecting;
    }
  }, { rootMargin: '120px' });
  [hero, takeup, ...$$('.feat, .privacy')].filter(Boolean).forEach((el) => io.observe(el));
  document.addEventListener('visibilitychange', () => { state.visible = heroVis && !document.hidden; });

  /* ---------- go ---------- */
  main.pose(0); main.note(1); main.turn(1, 0.6);
  if (take) { take.turn(1, 0.6); take.pose(0); take.note(1); take.bg.style.opacity = '1'; }
  if (reduce) {                       // still: big spool, tape drawn, titles at rest, the end shows the icon
    root.classList.remove('intro');
    requestAnimationFrame(() => { layoutAll(); if (tPath) tPath.setAttribute('startOffset', '0'); if (pLen.length) { headL = pTotal; flowPage(0, 1, 0); headL = pTotal; pageBand.style.strokeDashoffset = '10'; revealRect.setAttribute('height', docH); revealRow.setAttribute('height', '0'); } });
    return;
  }
  root.classList.add('motion');
  setupInk();
  if (takeup) takeup.classList.add('live');
  introStart();
  layoutAll();
  let rT = 0;
  new ResizeObserver(() => { clearTimeout(rT); rT = setTimeout(layoutAll, 60); }).observe(document.body);
  document.fonts && document.fonts.ready.then(layoutAll);
  addEventListener('load', layoutAll);
  t0 = performance.now();
  requestAnimationFrame(frame);

  // real 3D spool: desktop with a mouse only, not on Save-Data
  if (deskQ.matches && !saveData) {
    import('/reel-gl.js?v=10').then((m) => m.mount(slot, state).ready).catch(() => { /* SVG spool stays */ });
  }
})();
