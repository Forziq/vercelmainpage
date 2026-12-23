/* Egor's portfolio stage. Canvas 2D, no libraries.
   Four letters, five states: the name, then each letter opened in turn. Scroll picks the state. */
(function () {
  "use strict";
  var root = document.documentElement;
  var fits = matchMedia("(min-height: 520px) and (prefers-reduced-motion: no-preference)");
  var narrowMq = matchMedia("(max-width: 900px), (max-aspect-ratio: 1/1)");
  var finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var stage = $(".stage"), page = $(".page"), canvas = $(".ink"), g = canvas.getContext("2d");
  var grip = $(".grip"), gripLabel = $("span", grip), home = $(".home"), tabs = $(".tabs");
  var parts = $$(".part", page);
  var WORD = "Egor", FONT = window.LETTERS;

  var css = getComputedStyle(root), colour = function (n) { return css.getPropertyValue(n).trim(); };
  var INK = colour("--ink"), GROUND = colour("--ground"), LINE = colour("--line"), MARK = colour("--mark"), MONO = '400 14px "Sometype Mono", monospace';

  /* ---------- timeline, in screen heights ---------- */
  var MOVE = 0.95;                          // scroll needed to open or close a letter
  var HOLD = [0.1, 1.5, 1.35, 0.45, 0.1];   // scroll spent on each state
  var AT = [0];
  for (var a = 0; a < 4; a++) AT.push(AT[a] + HOLD[a] + MOVE);
  var LENGTH = AT[4] + HOLD[4];

  function read(y) {                        // scroll position -> state s, travel t to the next one, hold h
    for (var i = 0; i < 5; i++) {
      if (y < AT[i] + HOLD[i] || i === 4) return { s: i, t: 0, h: clamp((y - AT[i]) / HOLD[i]) };
      if (y < AT[i + 1]) return { s: i, t: (y - AT[i] - HOLD[i]) / MOVE, h: 1 };
    }
  }

  function clamp(v, lo, hi) { lo = lo === undefined ? 0 : lo; hi = hi === undefined ? 1 : hi; return v < lo ? lo : v > hi ? hi : v; }
  function mix(p, q, t) { return p + (q - p) * t; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  /* ---------- letters: even samples along each curve, plus the designer's own points ---------- */
  var letters = WORD.split("").map(function (ch) {
    var glyph = FONT.glyphs[ch];
    var contours = glyph.contours.map(function (q) {
      var s = [], ctl = [], n = q.length, i = 0;
      while (i < n) {
        var p0 = q[i], p1 = q[(i + 1) % n], first = s.length, k, j, t, u;
        if (p1[2]) {
          k = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 16));
          for (j = 0; j < k; j++) s.push({ x: mix(p0[0], p1[0], j / k), y: mix(p0[1], p1[1], j / k), node: !j && p0[3] });
          i += 1;
        } else {
          var p2 = q[(i + 2) % n];
          k = Math.max(3, Math.ceil((Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1])) / 12));
          for (j = 0; j < k; j++) { t = j / k; u = 1 - t; s.push({ x: u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], y: u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1], node: !j && p0[3] }); }
          ctl.push({ x: p1[0], y: p1[1], a: first, b: first + k });
          i += 2;
        }
      }
      ctl.forEach(function (c) { c.b %= s.length; });
      var m = s.length * 2;
      return { s: s, ctl: ctl, n: s.length, off: new Float32Array(m), vel: new Float32Array(m), out: new Float32Array(m), at: [] };
    });
    contours[0].outer = true;               // in these four glyphs the outline always comes first
    var xs = contours[0].s.map(function (p) { return p.x; }), ys = contours[0].s.map(function (p) { return p.y; });
    return { ch: ch, advance: glyph.advance, contours: contours, l: Math.min.apply(0, xs), r: Math.max.apply(0, xs), b: Math.min.apply(0, ys), t: Math.max.apply(0, ys) };
  });
  var pointCount = letters.reduce(function (n, L) { return n + L.contours.reduce(function (m, c) { return m + c.n; }, 0); }, 0);
  var wordWidth = (letters.reduce(function (w, L) { return w + L.advance; }, 0) - letters[0].l) / FONT.upm;

  /* ---------- second copies of the page, for the build side and the light menu ---------- */
  function copyOf(el, cls) {
    var c = el.cloneNode(true);
    c.className = cls; c.setAttribute("aria-hidden", "true"); c.inert = true;
    $$("[id]", c).concat(c).forEach(function (n) { n.removeAttribute("id"); });
    $$("[aria-labelledby]", c).forEach(function (n) { n.removeAttribute("aria-labelledby"); });
    $$("img, source", c).forEach(function (n) { n.remove(); });
    return c;
  }
  var twin = copyOf(page, "twin");
  var readout = document.createElement("div"); readout.className = "read"; twin.appendChild(readout);
  stage.insertBefore(twin, grip);
  var lightMenu = copyOf($(".top"), "top top--light");
  page.appendChild(lightMenu);
  var twinParts = $$(".part", twin), allTabs = [tabs, $(".tabs", twin)];

  var pictures = [$$(".work--right img", page), $$(".work--left img", page)];
  pictures[0].concat(pictures[1]).forEach(function (im) { im.addEventListener("load", wake); });

  /* ---------- layout ---------- */
  var W = 0, H = 0, dpr = 1, narrow = false, big, small, rects;

  function setWord(size, x, y) {
    var k = size / FONT.upm, cx = x - letters[0].l * k;
    return letters.map(function (L) { var o = { k: k, x: cx, y: y }; cx += L.advance * k; return o; });
  }
  function plain(c, o) {
    var out = new Float32Array(c.n * 2);
    c.s.forEach(function (p, i) { out[i * 2] = o.x + p.x * o.k; out[i * 2 + 1] = o.y - p.y * o.k; });
    return out;
  }
  // Unfold an outline onto a rectangle: the letter's four extreme points become the corners.
  function onto(c, L, r) {
    var out = new Float32Array(c.n * 2), n = c.n, i, j;
    if (!c.outer) { for (i = 0; i < n; i++) { out[i * 2] = r.x + r.w / 2; out[i * 2 + 1] = r.y + r.h / 2; } return out; }
    var corner = [[L.l, L.t], [L.r, L.t], [L.r, L.b], [L.l, L.b]].map(function (q) {
      var best = 0, d = Infinity;
      c.s.forEach(function (p, k) { var e = Math.hypot(p.x - q[0], p.y - q[1]); if (e < d) { d = e; best = k; } });
      return best;
    });
    var to = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
    var clockwise = (corner[1] - corner[0] + n) % n < (corner[3] - corner[0] + n) % n, order = clockwise ? [0, 1, 2, 3] : [0, 3, 2, 1];
    for (var e = 0; e < 4; e++) {
      var from = corner[order[e]], next = corner[order[(e + 1) % 4]], k = (next - from + n) % n, p = to[order[e]], q = to[order[(e + 1) % 4]];
      for (j = 0; j < k; j++) { i = (from + j) % n; out[i * 2] = mix(p[0], q[0], j / k); out[i * 2 + 1] = mix(p[1], q[1], j / k); }
    }
    return out;
  }

  function layout() {
    if (!root.classList.contains("live")) return;
    narrow = narrowMq.matches;
    W = stage.clientWidth; H = stage.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    root.style.setProperty("--length", (LENGTH + 1).toFixed(3));
    var m = parts[0].offsetLeft;              // the page margin, --m
    parts.concat(twinParts).forEach(function (p) { p.style.transform = ""; });

    // the name: as wide as the page allows, sitting between the menu and the introduction
    var top = m + 58, foot = parts[0].offsetTop - 20, room = foot - top, tall = (FONT.cap - letters[1].b) / FONT.upm;
    var size = Math.min((W - 2 * m - (narrow ? 0 : 84)) / wordWidth, narrow ? room / tall : (H - m - top) / tall);
    var wideFoot = H - m - 8;
    var y = narrow ? top + (room - size * tall) * 0.42 : Math.min(top + Math.max(0, (foot - top - size * FONT.cap / FONT.upm) * 0.55), wideFoot - size * tall);
    // on wide screens the g may hang beside the introduction, never on top of it
    if (!narrow) {
      var k0 = size / FONT.upm, gLeft = m + (letters[0].advance - letters[0].l + letters[1].l) * k0, lead = $(".lead", parts[0]);
      if (m + lead.offsetWidth > gLeft - 16) { size = Math.min(size, room / tall); y = top + (room - size * tall) * 0.5; }
    }
    big = setWord(size, m, y + size * FONT.cap / FONT.upm);
    small = setWord(narrow ? 36 : 44, m, m + (narrow ? 22 : 26));

    // project windows
    var w, h, ry;
    var words = $$(".words", page), under = Math.max(words[0].offsetHeight, words[1].offsetHeight + 34);
    if (narrow) { w = W - 2 * m; ry = m + 58; h = Math.max(120, Math.min(H * 0.5, W > 620 ? w / 1.6 : w * 1.25, H - ry - 20 - under - 84)); }
    else { w = Math.min(W * 0.63, H * 0.7 * 1.6); h = w / 1.6; ry = Math.max(m + 62, (H - h) / 2); }
    rects = [{ x: W - m - w, y: ry, w: w, h: h }, { x: m, y: ry, w: w, h: h }];
    root.style.setProperty("--under", (narrow ? ry + h + 20 : ry - 4) + "px");
    allTabs.forEach(function (el) { el.style.left = m + "px"; el.style.top = (ry + h + 6) + "px"; });
    var journalWords = [$(".work--left .words", page), $(".work--left .words", twin)];
    journalWords.forEach(function (el) { el.style.marginTop = narrow ? "34px" : ""; });

    // the o, large enough for its opening to hold the About text
    var o = letters[2], hole = o.contours[1].s, hx = hole.map(function (p) { return p.x; }), hy = hole.map(function (p) { return p.y; });
    var hw = Math.max.apply(0, hx) - Math.min.apply(0, hx), hh = Math.max.apply(0, hy) - Math.min.apply(0, hy);
    var ko = narrow ? Math.max(W * 0.84 / hw, Math.min(H * 0.76 / hh, W * 1.05 / hw)) : Math.max(W * 0.4 / hw, H * 1.02 / hh);
    var drop = narrow ? Math.max(0, m + 60 - (H / 2 - hh * ko / 2 - 13 * ko)) : 0;   // keep it clear of the menu
    var ring = { k: ko, x: W / 2 - (Math.min.apply(0, hx) + hw / 2) * ko, y: H / 2 + drop + (Math.min.apply(0, hy) + hh / 2) * ko };
    parts[3].style.marginTop = twinParts[3].style.marginTop = drop / 2 + "px";

    // the r, flat under the email address
    var mail = $(".mail", page), stageTop = stage.getBoundingClientRect().top, mb = mail.getBoundingClientRect();
    var bar = { x: m, y: mb.bottom - stageTop + (narrow ? 6 : 10), w: mb.width, h: narrow ? 4 : 7 };

    letters.forEach(function (L, l) {
      L.contours.forEach(function (c) {
        c.at = [0, 1, 2, 3, 4].map(function (s) {
          if (s === 0) return plain(c, big[l]);
          if (s !== l + 1) return plain(c, small[l]);
          return l < 2 ? onto(c, L, rects[l]) : l === 2 ? plain(c, ring) : onto(c, L, bar);
        });
      });
    });
    placeDemo();
    $$("h2, .mail, .go", twin).forEach(function (el) {
      var st = getComputedStyle(el), f = st.fontFamily.split(",")[0].replace(/"/g, "");
      if (el.offsetWidth) el.setAttribute("data-spec", f + " " + Math.round(parseFloat(st.fontSize)) + "px  " + Math.round(el.offsetWidth) + " × " + Math.round(el.offsetHeight));
    });
    wake();
  }

  /* ---------- pointer: letters give way, then spring back ---------- */
  var ptr = { x: 0, y: 0, vx: 0, vy: 0, on: false };
  stage.addEventListener("pointermove", function (e) {
    var top = stage.getBoundingClientRect().top, x = e.clientX, y = e.clientY - top;
    if (ptr.on) { ptr.vx += x - ptr.x; ptr.vy += y - ptr.y; }
    ptr.x = x; ptr.y = y; ptr.on = true; wake();
  });
  stage.addEventListener("pointerleave", function () { ptr.on = false; });
  stage.addEventListener("pointerdown", function (e) {
    ptr.on = false;
    if (state.s !== 0 || state.t > 0.3 || e.target.closest("a, button")) return;
    var x = e.clientX, y = e.clientY - stage.getBoundingClientRect().top;
    eachContour(function (c) {
      for (var i = 0; i < c.n * 2; i += 2) {
        var dx = c.out[i] - x, dy = c.out[i + 1] - y, d = Math.hypot(dx, dy) || 1, f = 26 * Math.exp(-d * d / (narrow ? 6000 : 26000));
        c.vel[i] += dx / d * f; c.vel[i + 1] += dy / d * f;
      }
    });
    wake();
  });
  function eachContour(fn) { letters.forEach(function (L, l) { L.contours.forEach(function (c) { fn(c, l, L); }); }); }

  /* ---------- the loop: runs only while something is moving ---------- */
  var running = false, quiet = 0, last = 0, born = 0, eyeY = null, state = read(0);
  var seam = 1, seamTo = 1, held = false, dragging = false, cost = 0.5, carry = 0;

  function wake() { quiet = 0; if (!running && big && root.classList.contains("live")) { running = true; last = 0; requestAnimationFrame(tick); } }

  function tick(now) {
    if (!root.classList.contains("live")) { running = false; return; }
    var began = performance.now(), dt = last ? Math.min(50, now - last) : 16.7; last = now;
    if (!born) born = now;
    var y = window.scrollY / H;
    if (eyeY === null) eyeY = y;
    eyeY += (y - eyeY) * (1 - Math.exp(-dt / 70));
    if (Math.abs(y - eyeY) < 0.0004) eyeY = y;
    state = read(clamp(eyeY, 0, LENGTH));
    var s = state.s, t = ease(clamp((state.t - 0.06) / 0.88)), next = Math.min(4, s + 1);

    if (!held) seamTo = s === 0 && state.t < 0.06 ? (narrow ? 0.74 : 0.67) : 1;
    seam += (seamTo - seam) * (1 - Math.exp(-dt / (dragging ? 30 : 210)));
    if (Math.abs(seamTo - seam) < 0.0004) seam = seamTo;

    var moving = dragging || eyeY !== y || seam !== seamTo || now - born < 2000 || H !== stage.clientHeight;
    var loose = s === 0 ? 1 - clamp(state.t * 3) : 0, reach = 2 * Math.pow(narrow ? 46 : Math.min(150, W * 0.085), 2);
    var px = clamp(ptr.vx, -60, 60), py = clamp(ptr.vy, -60, 60); ptr.vx = ptr.vy = 0;
    carry = Math.min(3, carry + dt / 16.7);
    var steps = Math.floor(carry + 0.05); carry = Math.max(0, carry - steps);

    eachContour(function (c) {
      var A = c.at[s], B = c.at[next], n = c.n, off = c.off, vel = c.vel, out = c.out, i, j, stir = 0;
      if ((px || py) && !dragging && loose > 0) {
        for (i = 0; i < n * 2; i += 2) {
          var ex = out[i] - ptr.x, ey = out[i + 1] - ptr.y, f = Math.exp(-(ex * ex + ey * ey) / reach) * loose * 0.2;
          vel[i] += px * f; vel[i + 1] += py * f;
        }
      }
      for (var step = 0; step < steps; step++) {
        for (i = 0; i < n * 2; i++) {
          var back = i < 2 ? i + n * 2 - 2 : i - 2, on = i >= n * 2 - 2 ? i - n * 2 + 2 : i + 2;
          vel[i] = (vel[i] - off[i] * 0.055 + (off[back] + off[on] - 2 * off[i]) * 0.16) * 0.885;
        }
        for (i = 0; i < n * 2; i++) off[i] += vel[i];
      }
      for (j = 0; j < n * 2; j++) { stir = Math.max(stir, Math.abs(vel[j]), Math.abs(off[j]) * 0.2); out[j] = mix(A[j], B[j], t) + off[j]; }
      if (stir > 0.02) moving = true;
      else for (j = 0; j < n * 2; j++) { vel[j] = 0; off[j] = 0; out[j] = mix(A[j], B[j], t); }
    });

    paint(s, t, state.h, (now - born) / 1000);
    furniture(s, state.t, t);
    cost = mix(cost, performance.now() - began, 0.08);
    if (moving) quiet = 0; else quiet += 1;
    if (quiet < 6) requestAnimationFrame(tick); else running = false;
  }

  /* ---------- everything that is HTML ---------- */
  var shown = "";
  function furniture(s, raw, t) {
    root.style.setProperty("--seam", (seam * W).toFixed(1) + "px");
    parts.forEach(function (p, i) {
      var o = i === s ? 1 - clamp(raw / 0.16) : i === s + 1 ? clamp((raw - 0.84) / 0.16) : 0, dy = (i === s ? -1 : 1) * (1 - o) * 28;
      [p, twinParts[i]].forEach(function (el) { el.style.opacity = o; el.style.transform = o < 1 ? "translateY(" + dy.toFixed(1) + "px)" : ""; });
      p.classList.toggle("is-on", o > 0.5);
    });
    home.classList.toggle("is-off", s === 0 && raw < 0.6);

    var shot = s === 2 ? shotAt(state.h).now : -1;
    if (s !== 2 && s + 1 === 2) shot = 0;
    allTabs.forEach(function (el) { $$("button", el).forEach(function (b, i) { b.setAttribute("aria-pressed", String(i === shot)); }); });
    if (demo) demo.classList.toggle("is-away", !(s === 2 && raw === 0));

    var label = seam > 0.9 ? "See the build" : held ? "Hide the build" : narrow ? "Drag" : "Drag me";
    if (label !== shown) { gripLabel.textContent = shown = label; }
    grip.classList.toggle("is-flipped", seam * W < (narrow ? 170 : 340));
    grip.classList.toggle("is-shut", seam > 0.98);
    var pc = Math.round((1 - seam) * 100);
    grip.setAttribute("aria-valuenow", pc); grip.setAttribute("aria-valuetext", pc + "% of the page in build view");
    readout.textContent = pointCount.toLocaleString("en-IE") + " live points   " + cost.toFixed(1) + " ms a frame";

    // the menu turns light exactly where the big o runs beneath it
    var over = (s === 2 && t > 0) || s === 3, d = "";
    if (over) letters[2].contours.forEach(function (c) {
      for (var i = 0; i < c.n * 2; i += 2) d += (i ? "L" : "M") + c.out[i].toFixed(1) + " " + c.out[i + 1].toFixed(1);
      d += "Z";
    });
    lightMenu.style.clipPath = over ? 'path(evenodd, "' + d + '")' : "";
  }

  /* ---------- drawing ---------- */
  function trace(c, part) {
    var o = c.out, end = Math.ceil(c.n * part);
    if (end < 1) return;
    g.moveTo(o[0], o[1]);
    for (var i = 1; i < end; i++) g.lineTo(o[i * 2], o[i * 2 + 1]);
    if (part >= 1) g.closePath();
  }
  function shotAt(h) {                       // which Journal screen shows, and how far the next has risen
    var p = clamp(h) * 3, i = Math.min(2, Math.floor(p)), up = i < 2 ? ease(clamp((p - i - 0.72) / 0.28)) : 0;
    return { i: i, up: up, now: up > 0.5 ? i + 1 : i };
  }
  function ready(im) { return im && im.complete && im.naturalWidth; }

  function picture(l, open, alpha, s, h) {   // fill an unfolding letter with its project
    var out = letters[l].contours[0].out, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < out.length; i += 2) { x0 = Math.min(x0, out[i]); x1 = Math.max(x1, out[i]); y0 = Math.min(y0, out[i + 1]); y1 = Math.max(y1, out[i + 1]); }
    var w = x1 - x0, tall = y1 - y0, held = s === l + 1 ? h : 0;
    g.save(); g.beginPath(); trace(letters[l].contours[0], 1); g.clip();
    g.globalAlpha = clamp((open - 0.2) / 0.4) * alpha;
    var draw = function (im, dy, pan) {
      if (!ready(im)) return;
      var k = Math.max(w / im.naturalWidth, tall / im.naturalHeight), ih = im.naturalHeight * k;
      g.drawImage(im, x0, y0 + dy - pan * (ih - tall), im.naturalWidth * k, ih);
    };
    if (l === 0) draw(pictures[0][0], 0, ease(clamp((held - 0.14) / 0.74)));
    else {
      var f = shotAt(held);
      draw(pictures[1][f.i], -f.up * tall * 0.25, 0);
      if (f.up > 0) { g.beginPath(); g.rect(x0, y1 - f.up * tall, w, f.up * tall + 1); g.clip(); draw(pictures[1][f.i + 1], (1 - f.up) * tall, 0); }
    }
    g.restore();
  }

  function paint(s, t, h, age) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    var sx = seam * W, drawn = ease(clamp(age / 1.15)), filled = clamp((age - 0.85) / 0.55);
    if (eyeY > 0.3) drawn = filled = 1;
    var opening = s, closing = s - 1;                      // letter indexes
    var order = [0, 1, 2, 3].filter(function (l) { return l !== opening && l !== closing; });
    if (closing >= 0) order.push(closing);
    if (opening < 4) order.push(opening);
    var open = function (l) { return s === l + 1 ? 1 - t : s === l ? t : 0; };
    var overO = (s === 2 && t > 0) || s === 3;

    // design side
    g.save(); g.beginPath(); g.rect(0, 0, sx, H); g.clip();
    if (overO) order = [2].concat(order.filter(function (l) { return l !== 2; }));
    order.forEach(function (l) {
      var L = letters[l];
      g.globalCompositeOperation = overO && l !== 2 && open(l) === 0 ? "xor" : "source-over";
      g.beginPath(); L.contours.forEach(function (c) { trace(c, drawn); });
      if (filled < 1) { g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke(); }
      if (filled > 0) { g.globalAlpha = filled; g.fillStyle = INK; g.fill("evenodd"); g.globalAlpha = 1; }
      if (l < 2 && open(l) > 0.2) picture(l, open(l), 1, s, h);
      g.globalCompositeOperation = "source-over";
    });
    slot(s, t, INK);
    g.restore();
    if (sx < W - 0.5) blueprint(s, t, h, sx, order, open, drawn);
  }

  function slot(s, t, col) {                 // a hairline keeps the opened letter's place in the small name
    var l = t > 0.5 ? s : s - 1, al = (t > 0.5 ? clamp(t * 5 - 4) : 1 - clamp(t * 5)) * 0.5;
    if (l < 0 || l > 3 || al <= 0) return;
    var o = small[l];
    g.save(); g.globalAlpha = al; g.strokeStyle = col; g.lineWidth = 1; g.beginPath();
    letters[l].contours.forEach(function (c) { c.s.forEach(function (p, i) { g[i ? "lineTo" : "moveTo"](o.x + p.x * o.k, o.y - p.y * o.k); }); g.closePath(); });
    if (s === 2 && t > 0.5 || s === 3 && t < 0.5) { g.globalCompositeOperation = "xor"; }
    g.stroke(); g.restore();
  }

  function blueprint(s, t, h, sx, order, open, drawn) {
    g.save(); g.beginPath(); g.rect(sx, 0, W - sx, H); g.clip();
    g.fillStyle = INK; g.fillRect(sx, 0, W - sx, H);
    var m = small[0].x + letters[0].l * small[0].k, cols = narrow ? 4 : 12, gap = narrow ? 12 : 24, cw = (W - 2 * m - gap * (cols - 1)) / cols, i;
    g.globalAlpha = 0.045; g.fillStyle = LINE;
    for (i = 0; i < cols; i++) g.fillRect(m + i * (cw + gap), 0, cw, H);
    g.globalAlpha = 1; g.font = MONO; g.lineWidth = 1;

    var early = s === 0 ? 1 - clamp(t * 6) : 0;
    if (early > 0) {
      [["cap height", FONT.cap], ["x-height", FONT.xHeight], ["baseline", 0], ["descender", letters[1].b]].forEach(function (r) {
        var y = Math.round(big[0].y - r[1] * big[0].k) + 0.5;
        g.globalAlpha = early * 0.35; g.strokeStyle = LINE; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(sx, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]);
        if (!narrow) { g.globalAlpha = early; g.fillStyle = LINE; g.textAlign = "right"; g.fillText(r[0] + " " + r[1], W - 14, y - 6 < m + 62 ? y + 18 : y - 6); }
      });
      g.globalAlpha = 1;
    }
    order.forEach(function (l) {
      var L = letters[l], a = open(l);
      if (l < 2 && a > 0.2) picture(l, a, 0.26, s, h);
      g.beginPath(); L.contours.forEach(function (c) { trace(c, drawn); });
      g.strokeStyle = LINE; g.lineWidth = 1.5; g.stroke(); g.lineWidth = 1;
      if (drawn < 1 || (a === 0 && !(s === 0 && t < 0.6))) return;
      var handles = s === 0 ? 1 - clamp(t * 4) : 0;
      if (handles > 0) {
        g.globalAlpha = handles; g.strokeStyle = MARK; g.fillStyle = MARK;
        L.contours.forEach(function (c) {
          c.ctl.forEach(function (k) {
            var A = k.a * 2, B = k.b * 2, e = big[l], x = e.x + k.x * e.k + (c.off[A] + c.off[B]) / 2, y = e.y - k.y * e.k + (c.off[A + 1] + c.off[B + 1]) / 2;
            g.globalAlpha = handles * 0.6; g.beginPath(); g.moveTo(c.out[A], c.out[A + 1]); g.lineTo(x, y); g.lineTo(c.out[B], c.out[B + 1]); g.stroke();
            g.globalAlpha = handles; g.beginPath(); g.arc(x, y, narrow ? 1.8 : 2.5, 0, 7); g.fill();
          });
        });
        g.globalAlpha = 1;
      }
      var q = narrow ? 4 : 6; g.fillStyle = GROUND;
      L.contours.forEach(function (c) {
        if (!c.outer && l !== 2 && a > 0.5) return;
        c.s.forEach(function (p, j) { if (p.node) g.fillRect(c.out[j * 2] - q / 2, c.out[j * 2 + 1] - q / 2, q, q); });
      });
      if (a > 0.95 && l < 2) {
        var r = rects[l]; g.fillStyle = MARK; g.textAlign = "left";
        g.fillText(L.ch + " opened to " + Math.round(r.w) + " × " + Math.round(r.h), Math.max(r.x, sx + 14), r.y - 12);
      }
    });
    slot(s, t, LINE);
    g.restore();
  }

  /* ---------- the build handle ---------- */
  var downX = 0, slid = false;
  grip.addEventListener("pointerdown", function (e) { dragging = true; slid = false; downX = e.clientX; grip.setPointerCapture(e.pointerId); wake(); });
  grip.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    if (Math.abs(e.clientX - downX) > 4) slid = true;
    if (slid) { held = true; seamTo = clamp(e.clientX / W); if (seamTo > 0.97) seamTo = 1; wake(); }
  });
  ["pointerup", "pointercancel"].forEach(function (n) { grip.addEventListener(n, function () { dragging = false; wake(); }); });
  grip.addEventListener("click", function () { if (slid) { slid = false; return; } held = true; seamTo = seamTo > 0.9 ? 0.35 : 1; wake(); });
  grip.addEventListener("keydown", function (e) {
    var to = { ArrowLeft: seamTo - 0.05, ArrowRight: seamTo + 0.05, ArrowUp: seamTo - 0.05, ArrowDown: seamTo + 0.05, Home: 1, End: 0 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); held = true; slid = false; seamTo = clamp(to); wake();
  });

  /* ---------- the Journal demo, live in its window ---------- */
  var demo = null, demoBtn = $("[data-demo]", page), DEMO_W = 1360;
  function placeDemo() {
    if (!demo) return;
    if (narrow) { closeDemo(); return; }
    var r = rects[1], k = r.w / DEMO_W;
    demo.style.cssText = "left:" + r.x + "px;top:" + r.y + "px;width:" + DEMO_W + "px;height:" + Math.round(r.h / k) + "px;transform:scale(" + k + ")";
  }
  function closeDemo() { if (demo) { demo.remove(); demo = null; } demoBtn.textContent = "Use it right here"; tabs.style.visibility = ""; }
  demoBtn.addEventListener("click", function () {
    if (demo) { closeDemo(); return; }
    var hash = ["dashboard", "calendar", "inbox"][Math.max(0, shotAt(state.h).now)];
    demo = document.createElement("iframe");
    demo.className = "demo"; demo.title = "Solana Journal demo with invented data";
    demo.src = "TradingJournalshowcase/index.html#/" + hash;
    demo.addEventListener("load", function () { if (demo) demo.classList.add("is-on"); });
    parts[2].appendChild(demo); placeDemo();
    demoBtn.textContent = "Close the demo"; tabs.style.visibility = "hidden";
  });

  /* ---------- getting around ---------- */
  var IDS = ["top", "quotepaid", "journal", "about", "contact"];
  function goTo(i, smooth, inside) {
    var y = i ? AT[i] + (inside === undefined ? Math.min(0.05, HOLD[i] / 2) : inside * HOLD[i]) : 0;
    window.scrollTo({ top: Math.ceil(y * H), behavior: smooth ? "smooth" : "instant" });
  }
  document.addEventListener("click", function (e) {
    var link = e.target.closest('a[href^="#"]');
    if (!link || !root.classList.contains("live") || e.metaKey || e.ctrlKey) return;
    var i = IDS.indexOf(link.getAttribute("href").slice(1));
    if (i < 0) return;
    e.preventDefault(); history.pushState(null, "", i ? "#" + IDS[i] : location.pathname + location.search);
    goTo(i, true);
    if (link.classList.contains("skip")) { var h = $("h2", parts[i]); h.tabIndex = -1; h.focus({ preventScroll: true }); }
  });
  window.addEventListener("popstate", function () { if (root.classList.contains("live")) goTo(Math.max(0, IDS.indexOf(location.hash.slice(1))), false); });
  // tabbing to something in another part takes you there
  page.addEventListener("focusin", function (e) {
    if (!root.classList.contains("live") || !e.target.matches(":focus-visible")) return;
    var i = parts.indexOf(e.target.closest(".part"));
    if (i >= 0 && (state.s !== i || state.t > 0)) goTo(i, false);
  });
  $$("button", tabs).forEach(function (b, i) { b.addEventListener("click", function () { goTo(2, true, (i + 0.3) / 3); }); });

  /* ---------- start, and switch between the live and ordinary page ---------- */
  var timer = 0;
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(layout, 80); });
  document.addEventListener("visibilitychange", wake);
  fits.addEventListener("change", function () {
    root.classList.toggle("live", fits.matches);
    if (!fits.matches) { closeDemo(); parts.forEach(function (p) { p.style.cssText = ""; }); $$(".words", page).forEach(function (p) { p.style.marginTop = ""; }); }
    layout();
  });
  function start() {
    if ("scrollRestoration" in history && location.hash) history.scrollRestoration = "manual";
    layout();
    var i = IDS.indexOf(location.hash.slice(1));
    if (i > 0 && root.classList.contains("live")) requestAnimationFrame(function () { goTo(i, false); eyeY = null; wake(); });
  }
  start();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
})();
