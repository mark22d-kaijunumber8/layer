/* Layer — motion for the product page.
 *
 * The page is complete without this file: every word and picture is in the HTML, and the CSS
 * draws each scene in its finished state. This only adds movement on top of that.
 *
 *   Scenes    A [data-scene] section reports how far it has scrolled as --p (0 → 1). The section,
 *             or any element inside, with data-tl gets named, eased variables from that:
 *               data-tl="move .58 .8 inOut"  →  --move runs 0 → 1 while --p runs .58 → .8
 *             Modes: "sticky" (a tall section whose .sticky stage stays pinned), "view" (while
 *             the section crosses the screen) and "exit" (while it scrolls away, for the hero).
 *   Reveal    [data-reveal], and the children of [data-reveal-group] in turn, rise in once seen.
 *   Counters  [data-count] numbers count up as they appear.
 *   Demos     [data-demo] loops play only while on screen.
 *   Look      the highlights' segmented control shows one screen and its caption at a time.
 *   Bar       the floating bar turns dark glass over the black sections ([data-nav-dark]).
 *
 * Scrolling costs one requestAnimationFrame per frame that reads scrollY once and writes custom
 * properties; layout is measured only on load and resize, so scrolling never forces a reflow.
 * With reduced motion (or a window too short to pin a scene) the scenes are left alone and the
 * CSS shows their finished state.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  root.classList.add('js');

  const calm = window.matchMedia('(prefers-reduced-motion: reduce), (max-height: 500px)');
  const hasIO = 'IntersectionObserver' in window;
  let motion = !calm.matches;

  const EASE = {
    linear: (t) => t,
    in: (t) => t * t * t,
    out: (t) => 1 - (1 - t) ** 3,
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  };
  const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

  /* ---------- Scenes ---------- */

  /** "move .58 .8 inOut; tray .5 .7" → one track per named variable. */
  function tracksOf(el) {
    return el.dataset.tl.split(';').map((s) => s.trim()).filter(Boolean).map((spec) => {
      const [name, a, b, ease] = spec.split(/\s+/);
      return { el, prop: `--${name}`, a: Number(a), b: Number(b), ease: EASE[ease] || EASE.inOut, value: NaN };
    });
  }

  class Scene {
    constructor(el) {
      this.el = el;
      this.mode = el.dataset.scene || 'sticky';
      this.stage = el.querySelector('.sticky');
      const owners = el.hasAttribute('data-tl') ? [el] : [];
      this.tracks = owners.concat(Array.from(el.querySelectorAll('[data-tl]'))).flatMap(tracksOf);
      this.progress = NaN;
      this.start = 0;
      this.length = 1;
    }

    measure() {
      const vh = window.innerHeight;
      const top = this.el.getBoundingClientRect().top + window.scrollY;
      const height = this.el.offsetHeight;
      if (this.mode === 'sticky') {
        this.start = top;
        this.length = height - (this.stage ? this.stage.offsetHeight : vh);
      } else if (this.mode === 'view') {
        this.start = top - vh;
        this.length = height + vh;
      } else {
        this.start = top;
        this.length = height;
      }
      this.length = Math.max(1, this.length);
      this.progress = NaN;
    }

    update(y) {
      const p = clamp01((y - this.start) / this.length);
      if (p === this.progress) return;
      this.progress = p;
      this.el.style.setProperty('--p', p.toFixed(4));
      for (const t of this.tracks) {
        const local = t.b > t.a ? (p - t.a) / (t.b - t.a) : (p >= t.b ? 1 : 0);
        const v = Math.round(t.ease(clamp01(local)) * 10000) / 10000;
        if (v !== t.value) {
          t.value = v;
          t.el.style.setProperty(t.prop, String(v));
        }
      }
    }

    clear() {
      this.el.style.removeProperty('--p');
      for (const t of this.tracks) {
        t.el.style.removeProperty(t.prop);
        t.value = NaN;
      }
      this.progress = NaN;
    }
  }

  const scenes = Array.from(document.querySelectorAll('[data-scene]'), (el) => new Scene(el));
  const sceneOf = new Map(scenes.map((s) => [s.el, s]));
  const onScreen = new Set();
  let frame = 0;

  /* The bar turns dark while a black section is under it. [data-nav-dark] marks one; on a
     pinned scene that darkens part of the way through, its value is the progress where it has
     turned dark. Kept as ranges of scrollY, so each frame only compares numbers. */
  const nav = document.querySelector('.nav');
  const NAV_LINE = 36; // the middle of the bar, from the top of the window
  let darkRanges = [];

  function measureDark() {
    darkRanges = Array.from(document.querySelectorAll('[data-nav-dark]'), (el) => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const scene = sceneOf.get(el);
      const at = Number(el.dataset.navDark);
      const from = motion && scene && at ? scene.start + at * scene.length : top - NAV_LINE;
      return { from, to: top + el.offsetHeight - NAV_LINE };
    });
  }

  function tick() {
    frame = 0;
    const y = window.scrollY;
    if (nav) {
      nav.classList.toggle('is-scrolled', y > 8);
      nav.classList.toggle('is-dark', darkRanges.some((r) => y >= r.from && y < r.to));
    }
    if (!motion) return;
    for (const s of onScreen) s.update(y);
  }
  const requestTick = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  function measureAll() {
    if (motion) {
      for (const s of scenes) s.measure();
      const y = window.scrollY;
      for (const s of scenes) s.update(y); // off-screen scenes start in the right state too
    }
    measureDark();
    requestTick();
  }

  let measureFrame = 0;
  const remeasure = () => {
    cancelAnimationFrame(measureFrame);
    measureFrame = requestAnimationFrame(measureAll);
  };

  if (hasIO) {
    const sceneWatch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const s = sceneOf.get(entry.target);
        entry.target.classList.toggle('is-active', entry.isIntersecting);
        if (entry.isIntersecting) {
          onScreen.add(s);
        } else {
          onScreen.delete(s);
          if (motion) s.update(window.scrollY); // settle at 0 or 1 after a fast scroll
        }
      }
      requestTick();
    }, { rootMargin: '20% 0px' });
    scenes.forEach((s) => sceneWatch.observe(s.el));
  } else {
    scenes.forEach((s) => onScreen.add(s));
  }

  function setMotion(on) {
    motion = on;
    if (!on) scenes.forEach((s) => s.clear());
    measureAll();
  }
  if (calm.addEventListener) calm.addEventListener('change', () => setMotion(!calm.matches));

  window.addEventListener('scroll', requestTick, { passive: true });
  window.addEventListener('resize', remeasure);
  window.addEventListener('load', remeasure);
  if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe(document.body);
  measureAll();

  /* ---------- Reveal, counters ---------- */

  function countUp(el) {
    const to = Number(el.dataset.count);
    if (!motion || !Number.isFinite(to)) return;
    const start = performance.now();
    const duration = 1400;
    const step = (now) => {
      const t = clamp01((now - start) / duration);
      el.textContent = String(Math.round(EASE.out(t) * to));
      if (t < 1) requestAnimationFrame(step);
    };
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  const revealables = document.querySelectorAll('[data-reveal], [data-reveal-group]');
  document.querySelectorAll('[data-reveal-group]').forEach((group) => {
    Array.from(group.children).forEach((child, i) => child.style.setProperty('--d', String(i)));
  });

  if (hasIO) {
    const revealWatch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        entry.target.querySelectorAll('[data-count]').forEach(countUp);
        revealWatch.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -10% 0px' });
    revealables.forEach((el) => revealWatch.observe(el));
  } else {
    revealables.forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- Demos that loop while on screen ---------- */

  if (hasIO) {
    const demoWatch = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target.classList.toggle('is-playing', entry.isIntersecting && motion);
    }, { threshold: 0.35 });
    document.querySelectorAll('[data-demo]').forEach((el) => demoWatch.observe(el));
  }

  /* ---------- Highlights: one screen at a time ----------
     The tabs follow the WAI-ARIA tabs pattern: arrow keys, Home and End move between them, and
     only the chosen one is in the tab order. Each tab's caption is its panel; the screen that
     goes with it is matched by data-shot and is only a picture. */

  function closerLook(box) {
    const list = box.querySelector('[role="tablist"]');
    const tabs = Array.from(box.querySelectorAll('[role="tab"]'));
    const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));
    const shots = panels.map((panel) => panel && box.querySelector(`[data-shot="${panel.id}"]`));
    if (!list || !tabs.length || panels.some((panel, i) => !panel || !shots[i])) return;
    let index = Math.max(0, tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true'));

    function select(i, focus) {
      index = (i + tabs.length) % tabs.length;
      tabs.forEach((tab, k) => {
        const on = k === index;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        panels[k].classList.toggle('is-on', on);
        shots[k].classList.toggle('is-on', on);
      });
      list.style.setProperty('--i', String(index));
      if (focus) tabs[index].focus();
    }

    tabs.forEach((tab, i) => tab.addEventListener('click', () => select(i)));
    list.addEventListener('keydown', (e) => {
      const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      select(to, true);
    });
    panels.forEach((panel) => { panel.tabIndex = 0; }); // a caption has nothing focusable in it
    select(index);
    // The first screen and the thumb start in place; things fade and slide only from the first change on.
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('is-ready')));
  }

  document.querySelectorAll('[data-look]').forEach(closerLook);
})();
