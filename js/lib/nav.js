/* NAVIGATION AND APPEARANCE
   The phone menu is a native popover (partials/nav.html) and works without
   this file. Loaded in <head> after the stylesheet so a saved theme is set
   before first paint: one of four known names, else Charcoal. */
(function () {
    'use strict';

    const KEY = 'portfolio-theme';
    const THEMES = ['charcoal', 'porcelain', 'linen', 'research'];
    const root = document.documentElement;

    const apply = (/** @type {string} */ name) => {
        if (name === 'charcoal') root.removeAttribute('data-theme');
        else root.dataset.theme = name;
        const tint = document.querySelector('meta[name="theme-color"]');
        if (tint) tint.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg-primary').trim());
    };

    let theme = 'charcoal';
    try {
        const saved = localStorage.getItem(KEY) || '';
        if (THEMES.includes(saved)) theme = saved;
    } catch (e) { /* refused */ }
    apply(theme);

    function appearance() {
        const item = /** @type {HTMLElement|null} */ (document.querySelector('.nav-appearance'));
        const panel = item && item.querySelector('details');
        if (!item || !panel) return;
        item.hidden = false;
        item.querySelectorAll('input').forEach((radio) => { radio.checked = radio.value === theme; });
        item.addEventListener('change', (e) => {
            theme = /** @type {HTMLInputElement} */ (e.target).value;
            apply(theme);
            try { localStorage.setItem(KEY, theme); } catch (err) { /* this page only */ }
        });
        panel.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && panel.open) { panel.open = false; panel.querySelector('summary')?.focus(); e.stopPropagation(); }
        });
        panel.addEventListener('focusout', (e) => { if (!panel.contains(/** @type {Node|null} */ (e.relatedTarget))) panel.open = false; });
    }

    function menu() {
        const toggle = /** @type {HTMLElement|null} */ (document.querySelector('.nav-toggle'));
        const nav = document.getElementById('primary-nav');
        if (!toggle || !nav || typeof nav.hidePopover !== 'function') return;
        const isOpen = () => nav.matches(':popover-open');

        // aria-expanded follows the popover, so it is never stale.
        const syncState = () => toggle.setAttribute('aria-expanded', String(isOpen()));
        nav.addEventListener('toggle', syncState);
        syncState();

        // A same-page link does not unload the page: close the menu over it.
        nav.addEventListener('click', (e) => {
            if (/** @type {Element} */ (e.target).closest('a') && isOpen()) nav.hidePopover();
        });

        // Focus arriving outside the menu closes it, the step off the toggle too.
        document.addEventListener('focusin', (e) => {
            const at = /** @type {Node} */ (e.target);
            if (isOpen() && at !== toggle && !nav.contains(at)) nav.hidePopover();
        });

        // Crossing the breakpoint swaps which control exists: keep the keyboard position.
        let held = /** @type {HTMLElement|null} */ (null);
        const remember = (e) => { held = /** @type {Element} */ (e.target).closest?.('.nav-toggle, .nav-menu :is(a, summary, input)') || null; };
        document.addEventListener('focusin', remember);
        document.addEventListener('pointerdown', remember);

        window.matchMedia('(max-width: 768px)').addEventListener('change', (e) => {
            const from = held;
            if (!e.matches && isOpen()) nav.hidePopover();
            if (!from) return;
            if (e.matches) toggle.focus();
            else (from === toggle ? nav.querySelector('a') : from).focus();
            // A radio in a closed disclosure cannot take focus.
            if (document.activeElement === document.body) nav.querySelector('summary')?.focus();
        });
    }

    const ready = () => { menu(); appearance(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
    else ready();
})();
