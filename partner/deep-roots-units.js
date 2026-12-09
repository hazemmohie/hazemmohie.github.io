/*!
 * Deep Roots partner units widget (8 Dec 2026).
 *
 * One script tag on a partner's site shows the units the CRM publishes, and keeps itself current: a unit that stops
 * being available is gone at the next refresh (the CRM decides availability; services/partnerFeeds.cjs decides what may
 * go out at all).
 *
 *   <div id="deep-roots-units"></div>
 *   <script src="https://<crm-address>/api/partner/v1/widget.js"
 *           data-key="drp_..."
 *           data-lang="ar"
 *           data-limit="12"
 *           data-refresh="300"
 *           data-site="https://hazemmohie.github.io"></script>
 *
 * Every value the CRM returns is written with textContent, so nothing in a unit can inject markup into the partner's
 * page. No dependencies, no inline handlers, no cookies.
 */
(function () {
  'use strict';

  var script = document.currentScript;
  if (!script) {
    var all = document.getElementsByTagName('script');
    script = all[all.length - 1];
  }
  if (!script || script.getAttribute('data-dr-mounted') === '1') return;
  script.setAttribute('data-dr-mounted', '1');

  function attr(name) {
    return String(script.getAttribute(name) || '').trim();
  }

  var key = attr('data-key');
  if (!key) {
    console.warn('[Deep Roots] The units widget needs a data-key.');
    return;
  }

  var origin = '';
  try {
    origin = new URL(script.src, document.baseURI).origin;
  } catch (e) {
    origin = '';
  }

  var config = {
    key: key,
    origin: origin,
    target: attr('data-target') || '#deep-roots-units',
    lang: /^en/i.test(attr('data-lang')) ? 'en' : 'ar',
    limit: Math.min(48, Math.max(1, parseInt(attr('data-limit'), 10) || 12)),
    refresh: Math.max(60, parseInt(attr('data-refresh'), 10) || 300),
    site: attr('data-site').replace(/\/+$/, '')
  };

  var LABELS = {
    ar: {
      dir: 'rtl',
      forSale: 'للبيع',
      forRent: 'للإيجار',
      perDay: 'في اليوم',
      perMonth: 'في الشهر',
      perYear: 'في السنة',
      sqm: 'م²',
      beds: 'غرف',
      baths: 'حمام',
      currency: { EGP: 'جنيه', USD: 'دولار', EUR: 'يورو', GBP: 'جنيه إسترليني', SAR: 'ريال', AED: 'درهم' },
      open: 'تفاصيل الوحدة'
    },
    en: {
      dir: 'ltr',
      forSale: 'For sale',
      forRent: 'For rent',
      perDay: 'per day',
      perMonth: 'per month',
      perYear: 'per year',
      sqm: 'm²',
      beds: 'beds',
      baths: 'baths',
      currency: { EGP: 'EGP', USD: 'USD', EUR: 'EUR', GBP: 'GBP', SAR: 'SAR', AED: 'AED' },
      open: 'Unit details'
    }
  };
  var text = LABELS[config.lang];

  var STYLE_ID = 'deep-roots-units-style';
  var CSS = [
    '.dru-root{--dru-ink:#16211c;--dru-muted:#6b7a72;--dru-line:#e2e7e3;--dru-accent:#1f6b4a;display:block}',
    '.dru-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:16px;margin:0;padding:0;list-style:none}',
    '.dru-card{display:flex;flex-direction:column;background:#fff;border:1px solid var(--dru-line);border-radius:14px;overflow:hidden;color:var(--dru-ink);font-family:inherit;text-decoration:none;transition:box-shadow .18s ease,transform .18s ease}',
    '.dru-card:hover{box-shadow:0 10px 24px rgba(22,33,28,.10);transform:translateY(-2px)}',
    '.dru-media{position:relative;aspect-ratio:4/3;background:#f2f5f2;overflow:hidden}',
    '.dru-media img{width:100%;height:100%;object-fit:cover;display:block}',
    '.dru-badge{position:absolute;inset-inline-start:10px;top:10px;background:rgba(255,255,255,.94);color:var(--dru-accent);font-size:12px;font-weight:600;padding:4px 9px;border-radius:999px}',
    '.dru-body{display:flex;flex-direction:column;gap:6px;padding:12px 14px 14px}',
    '.dru-price{font-size:17px;font-weight:700;line-height:1.3}',
    '.dru-price small{font-size:12px;font-weight:500;color:var(--dru-muted)}',
    '.dru-title{font-size:14px;font-weight:600;line-height:1.45;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.dru-place{font-size:13px;color:var(--dru-muted);margin:0}',
    '.dru-facts{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 0;padding:0;list-style:none}',
    '.dru-facts li{font-size:12px;color:var(--dru-ink);background:#f4f7f4;border-radius:8px;padding:3px 8px}',
    '.dru-empty{font-size:14px;color:var(--dru-muted);margin:0}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.appendChild(document.createTextNode(CSS));
    document.head.appendChild(style);
  }

  var formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

  function money(amount, currency) {
    var name = text.currency[String(currency || '').toUpperCase()] || String(currency || '');
    return formatter.format(Number(amount) || 0) + ' ' + name;
  }

  function periodWord(period) {
    var value = String(period || '').toUpperCase();
    if (value === 'DAY' || value === 'DAILY') return text.perDay;
    if (value === 'YEAR' || value === 'YEARLY' || value === 'ANNUAL') return text.perYear;
    return text.perMonth;
  }

  function placeOf(unit) {
    var seen = [];
    [unit.location, unit.compound, unit.areaName, unit.city].forEach(function (value) {
      var clean = String(value || '').trim();
      if (clean && seen.indexOf(clean) === -1) seen.push(clean);
    });
    return seen.slice(0, 2).join(' · ');
  }

  function element(tag, className, content) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined && content !== null && content !== '') node.textContent = String(content);
    return node;
  }

  function photoUrl(url) {
    var value = String(url || '').trim();
    if (!value) return '';
    // The feed sends absolute URLs; a bare path is resolved against the CRM, never against the partner's own site.
    if (value.charAt(0) === '/') return config.origin + value;
    return /^https?:\/\//i.test(value) ? value : '';
  }

  function card(unit) {
    var rent = unit.operationType === 'RENT' || unit.saleRent === 'Rent';
    var wrap = element(config.site ? 'a' : 'article', 'dru-card');
    if (config.site) {
      wrap.href = config.site + '/properties/' + encodeURIComponent(String(unit.unitCode || ''));
      wrap.target = '_blank';
      wrap.rel = 'noopener';
      wrap.setAttribute('aria-label', text.open + ': ' + String(unit.title || unit.unitCode || ''));
    }

    var media = element('div', 'dru-media');
    var url = photoUrl(unit.image);
    if (url) {
      var img = document.createElement('img');
      img.src = url;
      img.alt = String(unit.title || unit.unitCode || '');
      // Eager on purpose: a partner page shows a handful of cards, and a card whose photo never arrives is worse than a
      // few hundred kilobytes. The feed caps the list at data-limit.
      img.loading = 'eager';
      img.decoding = 'async';
      media.appendChild(img);
    }
    media.appendChild(element('span', 'dru-badge', rent ? text.forRent : text.forSale));
    wrap.appendChild(media);

    var body = element('div', 'dru-body');
    var price = element('div', 'dru-price');
    price.appendChild(document.createTextNode(money(rent ? (unit.rentalPrice || unit.price) : unit.price, unit.currency)));
    if (rent) {
      price.appendChild(document.createTextNode(' '));
      price.appendChild(element('small', '', periodWord(unit.rentalPeriod)));
    }
    body.appendChild(price);
    body.appendChild(element('h3', 'dru-title', unit.title || unit.unitCode));
    var place = placeOf(unit);
    if (place) body.appendChild(element('p', 'dru-place', place));

    var facts = element('ul', 'dru-facts');
    if (Number(unit.area) > 0) facts.appendChild(element('li', '', formatter.format(Number(unit.area)) + ' ' + text.sqm));
    if (Number(unit.bedrooms) > 0) facts.appendChild(element('li', '', formatter.format(Number(unit.bedrooms)) + ' ' + text.beds));
    if (Number(unit.bathrooms) > 0) facts.appendChild(element('li', '', formatter.format(Number(unit.bathrooms)) + ' ' + text.baths));
    if (facts.childNodes.length) body.appendChild(facts);

    wrap.appendChild(body);
    return wrap;
  }

  var container = null;
  var rendered = false;

  function target() {
    if (container && document.body.contains(container)) return container;
    container = document.querySelector(config.target);
    return container;
  }

  function render(units) {
    var host = target();
    if (!host) {
      console.warn('[Deep Roots] No element matches ' + config.target + '; the units were not shown.');
      return;
    }
    ensureStyle();
    var root = host.querySelector('.dru-root');
    if (!root) {
      root = element('div', 'dru-root');
      root.setAttribute('dir', text.dir);
      host.appendChild(root);
    }
    root.textContent = '';
    if (!units.length) {
      root.appendChild(element('p', 'dru-empty', config.lang === 'ar' ? 'لا توجد وحدات متاحة الآن.' : 'No units are available right now.'));
      rendered = true;
      return;
    }
    var list = element('ul', 'dru-grid');
    units.slice(0, config.limit).forEach(function (unit) {
      var item = document.createElement('li');
      item.appendChild(card(unit));
      list.appendChild(item);
    });
    root.appendChild(list);
    rendered = true;
  }

  function feedUrl() {
    return config.origin + '/api/partner/v1/units?key=' + encodeURIComponent(config.key);
  }

  function loadJsonp(done, failed) {
    var name = '__drUnits' + Math.random().toString(36).slice(2);
    var node = document.createElement('script');
    var timer = setTimeout(function () {
      clean();
      failed();
    }, 10000);
    function clean() {
      clearTimeout(timer);
      try {
        delete window[name];
      } catch (e) {
        window[name] = undefined;
      }
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    window[name] = function (data) {
      clean();
      done(data);
    };
    node.onerror = function () {
      clean();
      failed();
    };
    node.src = config.origin + '/api/partner/v1/units?callback=' + name + '&key=' + encodeURIComponent(config.key);
    document.head.appendChild(node);
  }

  function load() {
    if (!target()) return;
    var settled = false;
    function accept(data) {
      if (settled) return;
      settled = true;
      var units = data && Array.isArray(data.units) ? data.units : [];
      render(units);
    }
    function fallback() {
      if (settled) return;
      loadJsonp(accept, function () {
        // The CRM is unreachable (his laptop off, the tunnel down). The cards already on the page stay as they are, and
        // a page that has never loaded stays empty: better nothing than a unit that may be sold.
        settled = true;
        if (!rendered) console.warn('[Deep Roots] The units could not be loaded.');
      });
    }
    try {
      fetch(feedUrl(), { credentials: 'omit', cache: 'no-store' })
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .then(accept)
        .catch(fallback);
    } catch (e) {
      fallback();
    }
  }

  function start() {
    load();
    setInterval(load, config.refresh * 1000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) load();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  window.DeepRootsUnits = { refresh: load };
})();
