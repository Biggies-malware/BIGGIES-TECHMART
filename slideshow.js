/* =========================================================
   BIGGIES TECHMART — STANDALONE DYNAMIC SHOWCASE
   Independent of app.js, cart, checkout, and Paystack.
   No eval(), no inline handlers, CSP-safe.
========================================================= */

(function () {
  'use strict';

  const API_BASE = (window.BIGGIES_API_BASE || 'http://localhost:4000/api').replace(/\/$/, '');
  const INTERVAL_MS = 5500;

  let items = [];
  let mode = 'products'; // 'products' | 'brands' | 'promotions'
  let index = 0;
  let timer = null;
  let paused = false;

  const fallbackProducts = [
    { id: 'demo-1', name: '5kVA Hybrid Solar Inverter', category: 'Solar Power Systems', price: 550000, tag: 'POWER SYSTEM', stock: 8, imageUrl: '' },
    { id: 'demo-2', name: '150Ah Deep-Cycle Battery', category: 'Solar Power Systems', price: 280000, tag: 'BATTERY', stock: 12, imageUrl: '' },
    { id: 'demo-3', name: '550W Monocrystalline Panel', category: 'Solar Power Systems', price: 95000, tag: 'SOLAR PANEL', stock: 20, imageUrl: '' },
    { id: 'demo-4', name: 'iPhone 13 — 128GB', category: 'Phones & Accessories', price: 650000, tag: 'SMARTPHONE', stock: 5, imageUrl: '' }
  ];

  function money(n) {
    return '₦' + Number(n || 0).toLocaleString('en-NG');
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

 function resolveImage(url) {
  if (!url) return '';
  const value = String(url).trim();
  if (!value) return '';

  if (!/^https?:\/\//i.test(value) && !value.startsWith('/')) {
    return value.replace(/^\.\//, '');
  }

  try {
    if (value.startsWith('/')) {
      return new URL(value, new URL(API_BASE).origin).href;
    }
    return new URL(value).href;
  } catch {
    return '';
  }
}

  function buildSlides() {
    const stocked = items.filter(function (p) {
      return p && p.name && Number(p.stock) > 0;
    });
    if (!stocked.length) return [];

    if (mode === 'brands') {
      const seen = new Map();
      stocked.forEach(function (p) {
        const label = String(p.brand || p.category || 'BIGGIES TECHMART').trim();
        if (!seen.has(label)) seen.set(label, p);
      });
      return Array.from(seen.entries()).map(function (entry) {
        const label = entry[0];
        const sample = entry[1];
        const count = stocked.filter(function (p) {
          return String(p.brand || p.category || 'BIGGIES TECHMART').trim() === label;
        }).length;
        return {
          eyebrow: 'STOCKED BRAND',
          title: label,
          meta: 'From ' + money(sample.price),
          stockText: count + ' available item' + (count === 1 ? '' : 's'),
          category: sample.category || '',
          imageUrl: sample.imageUrl || '',
          cta: 'Explore brand'
        };
      });
    }

    if (mode === 'promotions') {
      const featured = stocked.filter(function (p) {
        return p.tag || p.promotion || p.isFeatured;
      });
      const source = featured.length ? featured : stocked.slice(0, 4);
      return source.map(function (p) {
        return {
          eyebrow: p.tag || 'STORE HIGHLIGHT',
          title: p.name,
          meta: money(p.price),
          stockText: Number(p.stock) + ' available · Ready to order',
          category: p.category || '',
          imageUrl: p.imageUrl || '',
          cta: 'Shop promotion'
        };
      });
    }

    return stocked.map(function (p) {
      return {
        eyebrow: p.category || 'BIGGIES TECHMART',
        title: p.name,
        meta: money(p.price),
        stockText: Number(p.stock) + ' available',
        category: p.category || '',
        imageUrl: p.imageUrl || '',
        cta: 'Explore products'
      };
    });
  }

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function startTimer() {
    stopTimer();
    if (paused) return;
    const slides = document.querySelectorAll('#showcase-slides .showcase-slide');
    if (slides.length <= 1) return;
    timer = setInterval(function () {
      moveSlide(1);
    }, INTERVAL_MS);
  }

  function updateCaption(slidesData) {
    const caption = document.getElementById('showcase-caption');
    const current = slidesData[index];
    if (caption && current) {
      caption.textContent = current.title + ' — ' + current.meta;
    }
  }

  function moveSlide(direction) {
    const slides = document.querySelectorAll('#showcase-slides .showcase-slide');
    if (!slides.length) return;
    const slidesData = buildSlides();

    slides[index].style.display = 'none';
    index = (index + direction + slides.length) % slides.length;
    slides[index].style.display = 'grid';

    updateCaption(slidesData);
  }

  function render() {
    const container = document.getElementById('showcase-slides');
    const caption = document.getElementById('showcase-caption');
    if (!container) return;

    stopTimer();
    const slidesData = buildSlides();

    if (!slidesData.length) {
      container.innerHTML = '<div class="showcase-loading">Featured products will appear here when available.</div>';
      if (caption) caption.textContent = 'Discover something new';
      return;
    }

    index = 0;

    container.innerHTML = slidesData.map(function (slide, i) {
      const imgSrc = resolveImage(slide.imageUrl);
      const media = imgSrc
        ? '<img src="' + esc(imgSrc) + '" alt="' + esc(slide.title) + '" loading="' + (i === 0 ? 'eager' : 'lazy') + '" data-bt-fallback>' +
          '<div class="showcase-placeholder" style="display:none"><span>BIGGIES TECHMART</span><strong>' + esc(slide.title) + '</strong><small>Your Tech, Our Care.</small></div>'
        : '<div class="showcase-placeholder"><span>BIGGIES TECHMART</span><strong>' + esc(slide.title) + '</strong><small>Product image coming soon</small></div>';

      return (
        '<article class="showcase-slide" style="display:' + (i === 0 ? 'grid' : 'none') + '">' +
          '<div class="showcase-slide-content">' +
            '<small class="showcase-eyebrow">' + esc(slide.eyebrow) + '</small>' +
            '<h3>' + esc(slide.title) + '</h3>' +
            '<p class="showcase-price">' + esc(slide.meta) + '</p>' +
            '<p class="showcase-stock">' + esc(slide.stockText) + '</p>' +
            '<button type="button" class="showcase-shop-btn" data-bt-cat="' + esc(slide.category) + '">' + esc(slide.cta) + '</button>' +
          '</div>' +
          '<div class="showcase-slide-image">' + media + '</div>' +
        '</article>'
      );
    }).join('');

    container.querySelectorAll('img[data-bt-fallback]').forEach(function (img) {
      img.addEventListener('error', function () {
        img.style.display = 'none';
        if (img.nextElementSibling) {
          img.nextElementSibling.style.display = 'flex';
        }
      }, { once: true });
    });

    updateCaption(slidesData);
    startTimer();
  }

  function bindEvents() {
    const prevBtn = document.getElementById('showcase-prev');
    const nextBtn = document.getElementById('showcase-next');
    const container = document.getElementById('showcase-slides');

    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        moveSlide(-1);
        startTimer();
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        moveSlide(1);
        startTimer();
      });
    }

    if (container) {
      container.addEventListener('mouseenter', function () {
        paused = true;
        stopTimer();
      });

      container.addEventListener('mouseleave', function () {
        paused = false;
        startTimer();
      });

      container.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-bt-cat]');
        if (!btn) return;
        const category = btn.getAttribute('data-bt-cat');
        const select = document.getElementById('category');
        if (select && category) {
          const exists = Array.from(select.options).some(function (o) { return o.value === category; });
          if (!exists) {
            const opt = document.createElement('option');
            opt.value = category;
            opt.textContent = category;
            select.appendChild(opt);
          }
          select.value = category;
          select.dispatchEvent(new Event('change'));
        }
        const shop = document.getElementById('shop');
        if (shop) shop.scrollIntoView({ behavior: 'smooth' });
      });
    }

    document.querySelectorAll('.showcase-mode-btn[data-showcase-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const nextMode = btn.getAttribute('data-showcase-mode');
        if (!nextMode || nextMode === mode) return;
        mode = nextMode;
        document.querySelectorAll('.showcase-mode-btn').forEach(function (tab) {
          const active = tab === btn;
          tab.classList.toggle('is-active', active);
          tab.setAttribute('aria-selected', String(active));
        });
        render();
      });
    });
  }

  async function init() {
    bindEvents();
    try {
      const res = await fetch(API_BASE + '/products');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      items = Array.isArray(data) && data.length ? data : fallbackProducts;
    } catch (err) {
      console.warn('Showcase falling back to sample products:', err);
      items = fallbackProducts;
    }
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
