/* ==========================================================================
   Purelane — section behaviour
   --------------------------------------------------------------------------
   The prototype ran one page-level IIFE that queried `document` once, bound a
   global scroll listener and kept references to nodes forever. In a theme
   that is three separate bugs:

     - a section added in the editor is never initialised, so it renders in
       its hidden pre-reveal state and simply stays invisible;
     - a section removed in the editor leaves observers and timers running
       against detached nodes, which leak and keep firing;
     - reordering changes the scroll offsets the scene picker depends on, and
       nothing recomputes them.

   So behaviour is organised as modules that mount against a root element and
   return a teardown function. Shopify's editor lifecycle events mount and
   unmount them; the same code path runs on first paint and on every editor
   change, which means the editor is not a special case that can rot.
   ========================================================================== */

(function () {
  'use strict';

  if (window.Purelane) return;

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ----------------------------------------------------------------------
     Module registry
     ---------------------------------------------------------------------- */

  var modules = [];
  var mounted = new WeakMap();

  function register(name, selector, mount) {
    modules.push({ name: name, selector: selector, mount: mount });
  }

  function mountWithin(root) {
    modules.forEach(function (mod) {
      var nodes = [];
      if (root.matches && root.matches(mod.selector)) nodes.push(root);
      nodes = nodes.concat(Array.prototype.slice.call(root.querySelectorAll(mod.selector)));

      nodes.forEach(function (node) {
        var instances = mounted.get(node) || {};
        if (instances[mod.name]) return;
        try {
          instances[mod.name] = mod.mount(node) || function () {};
          mounted.set(node, instances);
        } catch (err) {
          // A broken module must never take the rest of the page with it.
          if (window.console) console.error('[purelane] ' + mod.name + ' failed to mount', err);
        }
      });
    });
  }

  function unmountWithin(root) {
    var nodes = Array.prototype.slice.call(root.querySelectorAll('*'));
    nodes.push(root);
    nodes.forEach(function (node) {
      var instances = mounted.get(node);
      if (!instances) return;
      Object.keys(instances).forEach(function (key) {
        try {
          instances[key]();
        } catch (err) {
          if (window.console) console.error('[purelane] teardown failed', err);
        }
      });
      mounted.delete(node);
    });
  }

  /* ----------------------------------------------------------------------
     Reveal on scroll

     The prototype set `.rv{opacity:0}` in CSS, so a script error or a browser
     without IntersectionObserver left the entire page blank. Here the hidden
     state is applied by JS immediately before observing, so content is
     readable by default and only ever hidden when we know we can reveal it.
     ---------------------------------------------------------------------- */

  register('reveal', '[data-purelane-reveal]', function (root) {
    var targets = Array.prototype.slice.call(root.querySelectorAll('.pl-rv'));
    if (!targets.length) return;

    if (!('IntersectionObserver' in window) || reduceMotion.matches) return;

    targets.forEach(function (el) {
      el.classList.add('pl-rv--armed');
    });

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          // Swap, never stack — see the note in purelane-base.css.
          entry.target.classList.remove('pl-rv--armed');
          entry.target.classList.add('pl-rv--in');
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0 }
    );

    targets.forEach(function (el) {
      observer.observe(el);
    });

    return function () {
      observer.disconnect();
      // Leave content visible on teardown rather than stranding it hidden.
      targets.forEach(function (el) {
        el.classList.remove('pl-rv--armed', 'pl-rv--in');
      });
    };
  });

  /* ----------------------------------------------------------------------
     Backdrop

     One coordinator owns the scroll listener. Sections opt in by carrying
     `data-purelane-depth="n"`; the coordinator re-reads them whenever the
     editor adds, removes or reorders anything, so the crossfade keeps working
     through arbitrary rearrangement. If the backdrop section is not on the
     page, nothing here runs and the sections render on a flat background.
     ---------------------------------------------------------------------- */

  register('backdrop', '[data-purelane-backdrop]', function (root) {
    var scenes = Array.prototype.slice.call(root.querySelectorAll('.pl-scene'));
    if (!scenes.length) return;

    var zones = [];
    var current = 0;
    var frame = null;

    function readZones() {
      zones = Array.prototype.slice.call(document.querySelectorAll('[data-purelane-depth]'));
    }

    function offsetTop(el) {
      var rect = el.getBoundingClientRect();
      return rect.top + (window.scrollY || window.pageYOffset);
    }

    function setDepth(n) {
      if (n === current) return;
      current = n;
      scenes.forEach(function (scene, i) {
        scene.classList.toggle('pl-scene--on', i + 1 === n);
      });
      root.setAttribute('data-depth', String(n));
    }

    function pick() {
      frame = null;
      var focus = (window.scrollY || window.pageYOffset) + window.innerHeight * 0.5;
      var n = 1;
      for (var i = 0; i < zones.length; i++) {
        if (offsetTop(zones[i]) <= focus) {
          n = parseInt(zones[i].getAttribute('data-purelane-depth'), 10) || n;
        }
      }
      // Never point past the number of scenes a merchant actually kept.
      setDepth(Math.min(n, scenes.length));
    }

    function schedule() {
      if (frame === null) frame = window.requestAnimationFrame(pick);
    }

    function onVisibility() {
      if (document.hidden) root.setAttribute('data-paused', '');
      else root.removeAttribute('data-paused');
    }

    readZones();
    pick();

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('purelane:sections-changed', readZones);

    return function () {
      if (frame !== null) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('purelane:sections-changed', readZones);
    };
  });

  /* ----------------------------------------------------------------------
     Hero stage — cycles 1 / 2 / 3 product groupings
     ---------------------------------------------------------------------- */

  register('hero-stage', '[data-purelane-stage]', function (root) {
    var slides = Array.prototype.slice.call(root.querySelectorAll('[data-stage-slide]'));
    var dots = Array.prototype.slice.call(root.querySelectorAll('[data-stage-dot]'));
    if (slides.length < 2) return;

    var interval = parseInt(root.getAttribute('data-interval'), 10) || 3800;
    var index = 0;
    var timer = null;
    var observer = null;
    var locked = false; // set while the merchant has the section selected

    function show(n) {
      index = (n + slides.length) % slides.length;
      slides.forEach(function (slide, i) {
        var on = i === index;
        slide.classList.toggle('pl-stage__slide--on', on);
        slide.setAttribute('aria-hidden', on ? 'false' : 'true');
      });
      dots.forEach(function (dot, i) {
        dot.classList.toggle('pl-stage__dot--on', i === index);
        dot.setAttribute('aria-selected', i === index ? 'true' : 'false');
        dot.setAttribute('tabindex', i === index ? '0' : '-1');
      });
    }

    function play() {
      if (timer || locked || reduceMotion.matches) return;
      timer = window.setInterval(function () {
        show(index + 1);
      }, interval);
    }

    function stop() {
      if (!timer) return;
      window.clearInterval(timer);
      timer = null;
    }

    function onDotClick(event) {
      stop();
      show(dots.indexOf(event.currentTarget));
      play();
    }

    // Arrow-key support on the tablist. The prototype's dots were mouse-only.
    function onKeydown(event) {
      var delta = 0;
      if (event.key === 'ArrowRight') delta = 1;
      else if (event.key === 'ArrowLeft') delta = -1;
      else return;
      event.preventDefault();
      stop();
      show(index + delta);
      dots[index].focus();
      play();
    }

    dots.forEach(function (dot) {
      dot.addEventListener('click', onDotClick);
      dot.addEventListener('keydown', onKeydown);
    });

    root.addEventListener('mouseenter', stop);
    root.addEventListener('mouseleave', play);
    root.addEventListener('focusin', stop);
    root.addEventListener('focusout', play);

    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) play();
            else stop();
          });
        },
        { threshold: 0.2 }
      );
      observer.observe(root);
    } else {
      play();
    }

    show(0);

    // The editor selecting this section should freeze it, so a merchant can
    // actually look at the slide they just edited instead of chasing it.
    root.purelaneLock = function (state) {
      locked = state;
      if (state) stop();
      else play();
    };

    return function () {
      stop();
      if (observer) observer.disconnect();
      dots.forEach(function (dot) {
        dot.removeEventListener('click', onDotClick);
        dot.removeEventListener('keydown', onKeydown);
      });
      root.removeEventListener('mouseenter', stop);
      root.removeEventListener('mouseleave', play);
      root.removeEventListener('focusin', stop);
      root.removeEventListener('focusout', play);
      delete root.purelaneLock;
    };
  });

  /* ----------------------------------------------------------------------
     Boot + Shopify editor lifecycle
     ---------------------------------------------------------------------- */

  function announceChange() {
    document.dispatchEvent(new CustomEvent('purelane:sections-changed'));
  }

  function boot() {
    mountWithin(document.documentElement);
    announceChange();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  document.addEventListener('shopify:section:load', function (event) {
    mountWithin(event.target);
    announceChange();
  });

  document.addEventListener('shopify:section:unload', function (event) {
    unmountWithin(event.target);
    announceChange();
  });

  document.addEventListener('shopify:section:reorder', announceChange);

  document.addEventListener('shopify:section:select', function (event) {
    var stage = event.target.querySelector('[data-purelane-stage]');
    if (stage && stage.purelaneLock) stage.purelaneLock(true);
  });

  document.addEventListener('shopify:section:deselect', function (event) {
    var stage = event.target.querySelector('[data-purelane-stage]');
    if (stage && stage.purelaneLock) stage.purelaneLock(false);
  });

  // Blocks get the same treatment, so selecting a single hero slide or tier
  // in the editor holds it still.
  document.addEventListener('shopify:block:select', function (event) {
    var slide = event.target.closest ? event.target.closest('[data-stage-slide]') : null;
    var stage = slide ? slide.closest('[data-purelane-stage]') : null;
    if (!stage) return;
    if (stage.purelaneLock) stage.purelaneLock(true);
    var slides = Array.prototype.slice.call(stage.querySelectorAll('[data-stage-slide]'));
    var dots = Array.prototype.slice.call(stage.querySelectorAll('[data-stage-dot]'));
    slides.forEach(function (s, i) {
      s.classList.toggle('pl-stage__slide--on', s === slide);
      s.setAttribute('aria-hidden', s === slide ? 'false' : 'true');
      if (dots[i]) dots[i].classList.toggle('pl-stage__dot--on', s === slide);
    });
  });

  document.addEventListener('shopify:block:deselect', function (event) {
    var slide = event.target.closest ? event.target.closest('[data-stage-slide]') : null;
    var stage = slide ? slide.closest('[data-purelane-stage]') : null;
    if (stage && stage.purelaneLock) stage.purelaneLock(false);
  });

  window.Purelane = { register: register, mountWithin: mountWithin, unmountWithin: unmountWithin };
})();
