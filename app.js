/* =========================================================
   BIGGIES TECHMART — COMPLETE STOREFRONT JAVASCRIPT
   Brand: Navy | Orange | White
   Backend: Node.js / Express / PostgreSQL
   Payment: Paystack
========================================================= */

// ========================================
// INITIAL SAMPLE PRODUCTS
// ========================================

const initialProducts = [
  { id: 'demo-1', name: '5kVA Hybrid Solar Inverter', category: 'Solar Power Systems', price: 550000, tag: 'POWER SYSTEM', stock: 8 },
  { id: 'demo-2', name: '150Ah Deep-Cycle Battery', category: 'Solar Power Systems', price: 280000, tag: 'BATTERY', stock: 12 },
  { id: 'demo-3', name: '550W Monocrystalline Panel', category: 'Solar Power Systems', price: 95000, tag: 'SOLAR PANEL', stock: 20 },
  { id: 'demo-4', name: 'iPhone 13 — 128GB', category: 'Phones & Accessories', price: 650000, tag: 'SMARTPHONE', stock: 5 },
  { id: 'demo-5', name: 'iPhone 14 — 128GB', category: 'Phones & Accessories', price: 820000, tag: 'SMARTPHONE', stock: 4 },
  { id: 'demo-6', name: 'USB-C Fast Charger', category: 'Phones & Accessories', price: 18000, tag: 'ACCESSORY', stock: 25 }
];

// ========================================
// CONFIGURATION
// ========================================

if (!API) {
  apiOnline = false;
  products = initialProducts;
  renderProducts();
  renderShowcase();
  return;
}

const money = n =>
  '₦' + Number(n || 0).toLocaleString('en-NG');

const $ = selector => document.querySelector(selector);

let products = initialProducts;
let apiOnline = false;
let cart = [];
let pendingPayment = null;
let paymentBusy = false;

// Slideshow state
let showcaseMode = 'products'; // 'products' | 'brands' | 'promotions'
let showcaseIndex = 0;
let showcaseTimer = null;
let showcasePaused = false;

// ========================================
// LOAD SAVED CART
// ========================================

try {
  const stored = JSON.parse(localStorage.getItem('bt_cart') || '[]');

  cart = Array.isArray(stored)
    ? stored
        .filter(item =>
          item &&
          item.id !== undefined &&
          Number.isFinite(Number(item.qty)) &&
          Number(item.qty) > 0
        )
        .map(item => ({
          id: item.id,
          name: String(item.name || 'Product'),
          price: Math.max(0, Number(item.price) || 0),
          qty: Math.floor(Number(item.qty))
        }))
    : [];
} catch (error) {
  console.error('Could not load saved cart:', error);
  cart = [];
}

// ========================================
// HTML SECURITY
// ========================================

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[character]));
}

// ========================================
// PRODUCT IMAGE URL
// ========================================

function getImageUrl(imageUrl) {
  if (!imageUrl) return '';
  const value = String(imageUrl).trim();
  if (!value) return '';

  // Keep relative paths (e.g. assets/products/...) relative to GitHub Pages
  if (!/^https?:\/\//i.test(value) && !value.startsWith('/')) {
    return value.replace(/^\.\//, '');
  }

  try {
    if (value.startsWith('/')) {
      return new URL(value, new URL(API).origin).href;
    }
    return new URL(value).href;
  } catch {
    return '';
  }
}

// ========================================
// IMAGE FALLBACK
// ========================================

function activateImageFallbacks(container) {
  if (!container) return;

  container.querySelectorAll('img[data-image-fallback]').forEach(image => {
    image.addEventListener('error', () => {
      image.style.display = 'none';

      const placeholder = image.nextElementSibling;

      if (placeholder) {
        placeholder.style.display = 'flex';
      }
    }, { once: true });
  });
}

// ========================================
// LOAD PRODUCTS FROM DATABASE
// ========================================

async function loadProducts() {
  try {
    const response = await fetch(`${API}/products`);

    if (!response.ok) {
      throw new Error('Could not load products from the store API.');
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
      throw new Error('Invalid product response from server.');
    }

    products = data;
    apiOnline = true;

    const statusEl = $('#connection-status');
    if (statusEl) {
      statusEl.textContent = '';
    }

    // Update saved cart prices and names from current products.
    cart = cart.map(item => {
      const product = products.find(
        p => String(p.id) === String(item.id)
      );

      if (!product) return item;

      return {
        ...item,
        name: product.name,
        price: Number(product.price)
      };
    });

    saveCart();

    console.log(`BIGGIES TECHMART: ${products.length} products loaded.`);
  } catch (error) {
    apiOnline = false;

    console.error('Product loading error:', error);

    if ($('#connection-status')) {
      $('#connection-status').textContent =
        'Showing sample products. Store API is offline.';
    }
  }

  renderProducts();
  renderShowcase();
}

// ========================================
// RENDER PRODUCTS
// ========================================

function renderProducts() {
  const grid = $('#product-grid');

  if (!grid) {
    console.error('Product grid #product-grid was not found.');
    return;
  }

  const search = ($('#search')?.value || '').toLowerCase().trim();
  const category = $('#category')?.value || 'All';

  const filtered = products.filter(product => {
    const name = String(product.name || '').toLowerCase();
    const productCategory = product.category || '';

    return (
      (category === 'All' || productCategory === category) &&
      name.includes(search)
    );
  });

  grid.innerHTML = filtered.map(product => {
    const imageUrl = getImageUrl(product.imageUrl);
    const inStock = Number(product.stock) > 0;

    const imageSection = imageUrl
      ? `
        <div class="product-image-wrap">
          <img
            class="product-image"
            src="${esc(imageUrl)}"
            alt="${esc(product.name)}"
            loading="lazy"
            data-image-fallback
          >
          <div class="product-placeholder" style="display:none">
            <span>BIGGIES TECHMART</span>
            <small>Image unavailable</small>
          </div>
        </div>
      `
      : `
        <div class="product-image-wrap">
          <div class="product-placeholder">
            <span>BIGGIES TECHMART</span>
            <small>Product image coming soon</small>
          </div>
        </div>
      `;

    return `
      <article class="product-card">
        ${imageSection}
        <div class="product-info">
          <small class="product-category">
            ${esc(product.category || 'Electronics')}
            ·
            ${inStock ? 'In stock' : 'Out of stock'}
          </small>

          <h3>${esc(product.name)}</h3>

          <div class="price-row">
            <span class="price">${money(product.price)}</span>

            <button
              type="button"
              class="add-btn"
              data-product-id="${esc(product.id)}"
              ${!inStock ? 'disabled' : ''}
            >
              ${inStock ? 'Add to cart' : 'Out of stock'}
            </button>
          </div>
        </div>
      </article>
    `;
  }).join('') || '<p class="empty">No products match your search.</p>';

  activateImageFallbacks(grid);
}

// ========================================
// DYNAMIC SHOWCASE DATA (MODES A, B, C)
// ========================================

function getShowcaseProducts() {
  return products.filter(product =>
    product &&
    product.name &&
    Number(product.stock) > 0
  );
}

function getShowcaseSlides() {
  const stocked = getShowcaseProducts();
  if (!stocked.length) return [];

  if (showcaseMode === 'brands') {
    const grouped = new Map();

    stocked.forEach(product => {
      const brandLabel = String(product.brand || product.category || 'BIGGIES TECHMART').trim();
      if (!grouped.has(brandLabel)) {
        grouped.set(brandLabel, product);
      }
    });

    return Array.from(grouped.entries()).map(([brandName, sample]) => ({
      eyebrow: 'STOCKED BRAND',
      title: brandName,
      meta: `Starting from ${money(sample.price)}`,
      stockText: `${stocked.filter(p => (p.brand || p.category) === brandName).length} active items`,
      category: sample.category || '',
      imageUrl: sample.imageUrl || '',
      cta: 'Explore brand'
    }));
  }

  if (showcaseMode === 'promotions') {
    const tagged = stocked.filter(p => p.tag || p.promotion || p.isFeatured);
    const source = tagged.length ? tagged : stocked.slice(0, 4);

    return source.map(product => ({
      eyebrow: product.tag || 'STORE HIGHLIGHT',
      title: product.name,
      meta: money(product.price),
      stockText: `${Number(product.stock)} available · Ready for dispatch`,
      category: product.category || '',
      imageUrl: product.imageUrl || '',
      cta: 'Shop promotion'
    }));
  }

  return stocked.map(product => ({
    eyebrow: product.category || 'BIGGIES TECHMART',
    title: product.name,
    meta: money(product.price),
    stockText: `${Number(product.stock)} available`,
    category: product.category || '',
    imageUrl: product.imageUrl || '',
    cta: 'Explore products'
  }));
}

// ========================================
// RENDER SLIDESHOW
// ========================================

function renderShowcase() {
  const container = $('#showcase-slides');
  const caption = $('#showcase-caption');

  if (!container) {
    console.error('Slideshow container #showcase-slides was not found.');
    return;
  }

  const slidesData = getShowcaseSlides();

  if (showcaseTimer) {
    clearInterval(showcaseTimer);
    showcaseTimer = null;
  }

  if (!slidesData.length) {
    container.innerHTML = `
      <div class="showcase-loading">
        Your featured products will appear here when products are available.
      </div>
    `;

    if (caption) {
      caption.textContent = 'Discover something new';
    }

    return;
  }

  showcaseIndex = 0;

  container.innerHTML = slidesData.map((slide, index) => {
    const imageUrl = getImageUrl(slide.imageUrl);

    const imageSection = imageUrl
      ? `
        <img
          src="${esc(imageUrl)}"
          alt="${esc(slide.title)}"
          loading="${index === 0 ? 'eager' : 'lazy'}"
          data-image-fallback
        >
        <div class="showcase-placeholder" style="display:none">
          <span>BIGGIES TECHMART</span>
          <strong>${esc(slide.title)}</strong>
          <small>Your Tech, Our Care.</small>
        </div>
      `
      : `
        <div class="showcase-placeholder">
          <span>BIGGIES TECHMART</span>
          <strong>${esc(slide.title)}</strong>
          <small>Product image coming soon</small>
        </div>
      `;

    return `
      <article
        class="showcase-slide"
        style="display:${index === 0 ? 'grid' : 'none'}"
      >
        <div class="showcase-slide-content">
          <small class="showcase-eyebrow">${esc(slide.eyebrow)}</small>
          <h3>${esc(slide.title)}</h3>
          <p class="showcase-price">${esc(slide.meta)}</p>
          <p class="showcase-stock">${esc(slide.stockText)}</p>
          <button
            type="button"
            class="showcase-shop-btn"
            data-showcase-category="${esc(slide.category)}"
          >
            ${esc(slide.cta)}
          </button>
        </div>

        <div class="showcase-slide-image">
          ${imageSection}
        </div>
      </article>
    `;
  }).join('');

  activateImageFallbacks(container);
  updateShowcaseCaption();
  startShowcase();
}

function updateShowcaseCaption() {
  const slidesData = getShowcaseSlides();
  const caption = $('#showcase-caption');
  const current = slidesData[showcaseIndex];

  if (caption && current) {
    caption.textContent = `${current.title} — ${current.meta}`;
  }
}

function showShowcaseSlide(direction = 1) {
  const slides = document.querySelectorAll('#showcase-slides .showcase-slide');
  if (!slides.length) return;

  slides[showcaseIndex].style.display = 'none';
  showcaseIndex = (showcaseIndex + direction + slides.length) % slides.length;
  slides[showcaseIndex].style.display = 'grid';

  updateShowcaseCaption();
}

function startShowcase() {
  if (showcaseTimer) {
    clearInterval(showcaseTimer);
    showcaseTimer = null;
  }

  if (showcasePaused) return;

  const slides = document.querySelectorAll('#showcase-slides .showcase-slide');
  if (slides.length <= 1) return;

  showcaseTimer = setInterval(() => {
    showShowcaseSlide(1);
  }, 5500);
}

// Slideshow mode tabs
document.querySelectorAll('.showcase-mode-btn[data-showcase-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.showcaseMode;
    if (!mode || mode === showcaseMode) return;

    showcaseMode = mode;

    document.querySelectorAll('.showcase-mode-btn').forEach(tab => {
      const active = tab === btn;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    renderShowcase();
  });
});

$('#showcase-prev')?.addEventListener('click', () => {
  showShowcaseSlide(-1);
  startShowcase();
});

$('#showcase-next')?.addEventListener('click', () => {
  showShowcaseSlide(1);
  startShowcase();
});

$('#showcase-slides')?.addEventListener('mouseenter', () => {
  showcasePaused = true;
  if (showcaseTimer) {
    clearInterval(showcaseTimer);
    showcaseTimer = null;
  }
});

$('#showcase-slides')?.addEventListener('mouseleave', () => {
  showcasePaused = false;
  startShowcase();
});

$('#showcase-slides')?.addEventListener('click', event => {
  const button = event.target.closest('[data-showcase-category]');
  if (!button) return;

  const category = button.dataset.showcaseCategory;
  const categorySelect = $('#category');

  if (categorySelect && category) {
    const exists = Array.from(categorySelect.options)
      .some(option => option.value === category);

    if (!exists) {
      const option = document.createElement('option');
      option.value = category;
      option.textContent = category;
      categorySelect.appendChild(option);
    }

    categorySelect.value = category;
    renderProducts();
  }

  $('#shop')?.scrollIntoView({ behavior: 'smooth' });
});

// ========================================
// ADD TO CART
// ========================================

function addToCart(id) {
  const product = products.find(p => String(p.id) === String(id));
  if (!product || Number(product.stock) <= 0) return;

  const line = cart.find(item => String(item.id) === String(id));
  const quantity = line ? line.qty : 0;

  if (quantity >= Number(product.stock)) {
    alert('You have reached the available stock quantity.');
    return;
  }

  if (line) {
    line.qty++;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: Number(product.price),
      qty: 1
    });
  }

  saveCart();
  openCart();
}

// ========================================
// CHANGE QUANTITY
// ========================================

function changeQuantity(id, change) {
  const item = cart.find(line => String(line.id) === String(id));
  if (!item) return;

  const product = products.find(p => String(p.id) === String(id));
  const stock = product ? Number(product.stock) : Infinity;
  const newQuantity = item.qty + change;

  if (newQuantity <= 0) {
    removeFromCart(id);
    return;
  }

  if (newQuantity > stock) {
    alert('You have reached the available stock quantity.');
    return;
  }

  item.qty = newQuantity;
  saveCart();
}

// ========================================
// REMOVE PRODUCT
// ========================================

function removeFromCart(id) {
  cart = cart.filter(item => String(item.id) !== String(id));
  saveCart();
}

// ========================================
// SAVE AND DISPLAY CART
// ========================================

function saveCart() {
  localStorage.setItem('bt_cart', JSON.stringify(cart));

  const count = cart.reduce((total, item) => total + item.qty, 0);

  if ($('#cart-count')) {
    $('#cart-count').textContent = count;
  }

  if ($('#cart-items')) {
    $('#cart-items').innerHTML = cart.length
      ? cart.map(item => `
          <div class="cart-line">
            <div class="cart-product-details">
              <strong>${esc(item.name)}</strong>
              <small>${money(item.price)} each</small>
              <div class="quantity-controls">
                <button type="button" data-cart-action="decrease" data-id="${esc(item.id)}" aria-label="Decrease quantity">−</button>
                <span>${item.qty}</span>
                <button type="button" data-cart-action="increase" data-id="${esc(item.id)}" aria-label="Increase quantity">+</button>
              </div>
            </div>

            <div class="cart-product-total">
              <b>${money(item.price * item.qty)}</b>
              <button type="button" class="remove-cart-item" data-cart-action="remove" data-id="${esc(item.id)}">
                Remove
              </button>
            </div>
          </div>
        `).join('')
      : '<p class="empty">Your cart is empty.</p>';
  }

  if ($('#cart-total')) {
    $('#cart-total').textContent = money(
      cart.reduce((total, item) => total + item.price * item.qty, 0)
    );
  }
}

$('#cart-items')?.addEventListener('click', event => {
  const button = event.target.closest('[data-cart-action]');
  if (!button) return;

  const id = button.dataset.id;
  const action = button.dataset.cartAction;

  if (action === 'increase') changeQuantity(id, 1);
  if (action === 'decrease') changeQuantity(id, -1);
  if (action === 'remove') removeFromCart(id);
});

function openCart() {
  document.body.classList.add('cart-open');
}

function closeCart() {
  document.body.classList.remove('cart-open');
}

$('#cart-open')?.addEventListener('click', openCart);
$('#cart-close')?.addEventListener('click', closeCart);
$('#backdrop')?.addEventListener('click', closeCart);

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeCart();
    if (!paymentBusy) {
      closeCheckout();
    }
  }
});

// ========================================
// PRODUCT EVENTS
// ========================================

$('#product-grid')?.addEventListener('click', event => {
  const button = event.target.closest('.add-btn[data-product-id]');
  if (!button) return;
  addToCart(button.dataset.productId);
});

$('#search')?.addEventListener('input', renderProducts);
$('#category')?.addEventListener('change', renderProducts);

document.querySelectorAll('.category-card[data-category]').forEach(card => {
  card.addEventListener('click', () => {
    const category = card.dataset.category;
    const categorySelect = $('#category');
    if (!categorySelect) return;

    const optionExists = Array.from(categorySelect.options)
      .some(option => option.value === category);

    if (!optionExists) {
      const option = document.createElement('option');
      option.value = category;
      option.textContent = category;
      categorySelect.appendChild(option);
    }

    categorySelect.value = category;
    renderProducts();
    $('#shop')?.scrollIntoView({ behavior: 'smooth' });
  });
});

// ========================================
// SOLAR CALCULATOR
// ========================================

['inverter', 'battery', 'panels'].forEach(id => {
  $(`#${id}`)?.addEventListener('change', updateQuote);
});

function updateQuote() {
  const total = ['inverter', 'battery', 'panels'].reduce(
    (sum, id) => sum + Number($(`#${id}`)?.value || 0),
    0
  );

  if ($('#quote-total')) {
    $('#quote-total').textContent = money(total);
  }
}

$('#quote-request')?.addEventListener('click', () => {
  alert(
    'The solar calculator is a design estimate. ' +
    'Final system sizing should be confirmed using your actual appliance wattages, ' +
    'backup requirements and available sunlight.'
  );
});

// ========================================
// CHECKOUT MODAL
// ========================================

function openCheckout() {
  const modal = $('#checkout-modal');
  if (!modal) {
    alert('The checkout form was not found. Please check your index.html.');
    return;
  }

  closeCart();
  modal.hidden = false;
  modal.classList.add('active');
  document.body.classList.add('checkout-open');
}

function closeCheckout() {
  const modal = $('#checkout-modal');
  if (!modal) return;

  modal.hidden = true;
  modal.classList.remove('active');
  document.body.classList.remove('checkout-open');
}

$('#checkout')?.addEventListener('click', () => {
  if (!cart.length) {
    alert('Your cart is empty.');
    return;
  }

  if (!apiOnline) {
    alert(
      'The live ordering service is not connected. ' +
      'Start the backend and refresh this page.'
    );
    return;
  }

  openCheckout();
});

$('#checkout-close')?.addEventListener('click', () => {
  if (!paymentBusy) {
    closeCheckout();
  }
});

function setCheckoutBusy(busy, message) {
  paymentBusy = busy;
  const button = $('#paystack-pay');

  if (button) {
    button.disabled = busy;
    button.textContent = message ||
      (pendingPayment ? 'Retry payment' : 'Continue to secure payment');
  }
}

// ========================================
// VERIFY PAYMENT ON OUR BACKEND
// ========================================

async function verifyPayment(reference, orderNumber) {
  try {
    const response = await fetch(
      `${API}/payments/paystack/verify/${encodeURIComponent(reference)}`
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Payment verification could not be completed.');
    }

    if (data.paymentStatus === 'PAID') {
      cart = [];
      pendingPayment = null;

      saveCart();
      closeCheckout();

      if ($('#checkout-form')) {
        $('#checkout-form').reset();
      }

      await loadProducts();

      alert(
        `Payment successful!\n\n` +
        `Order number: ${orderNumber || data.orderNumber || 'Confirmed'}\n\n` +
        `Thank you for shopping with BIGGIES TECHMART.`
      );

      return true;
    }

    alert(
      'Your payment is not yet confirmed by our server.\n\n' +
      'Please do not pay again immediately. Your order is still being checked. ' +
      'You can retry payment verification by submitting the checkout form again.'
    );

    return false;
  } catch (error) {
    console.error('Payment verification error:', error);

    alert(
      'We could not confirm your payment right now.\n\n' +
      'Your cart has been kept. Please try again shortly. ' +
      'If you have already been debited, contact BIGGIES TECHMART with your payment reference.\n\n' +
      `Reference: ${reference}`
    );

    return false;
  }
}

// ========================================
// OPEN PAYSTACK PAYMENT
// ========================================

function startPaystackPayment(payment) {
  if (!window.PaystackPop) {
    setCheckoutBusy(false);
    alert('Paystack could not load. Please check your internet connection and refresh the page.');
    return;
  }

  if (!payment?.accessCode || !payment?.reference) {
    setCheckoutBusy(false);
    alert('The payment information is incomplete. Please contact support.');
    return;
  }

  try {
    const popup = new PaystackPop();

    popup.resumeTransaction(payment.accessCode, {
      onSuccess: async transaction => {
        const reference = transaction?.reference || payment.reference;
        setCheckoutBusy(true, 'Verifying payment...');

        const verified = await verifyPayment(reference, payment.orderNumber);
        setCheckoutBusy(false);

        if (!verified && $('#paystack-pay')) {
          $('#paystack-pay').textContent = 'Check payment again';
        }
      },

      onCancel: () => {
        setCheckoutBusy(false);
        alert('Payment was cancelled. Your cart has been kept. You can return to checkout to try again.');
      },

      onError: error => {
        console.error('Paystack error:', error);
        setCheckoutBusy(false);
        alert('Paystack could not open the payment window. Your cart has been kept. Please try again.');
      }
    });
  } catch (error) {
    console.error('Paystack popup error:', error);
    setCheckoutBusy(false);
    alert('Could not start Paystack payment. Please refresh the page and try again.');
  }
}

// ========================================
// SUBMIT CHECKOUT FORM
// ========================================

$('#checkout-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  if (paymentBusy) return;

  if (!cart.length) {
    alert('Your cart is empty.');
    closeCheckout();
    return;
  }

  if (!apiOnline) {
    alert('The ordering service is offline. Please refresh the page and try again.');
    return;
  }

  if (pendingPayment) {
    setCheckoutBusy(true, 'Opening payment...');
    startPaystackPayment(pendingPayment);
    return;
  }

  const form = $('#checkout-form');
  if (!form.reportValidity()) return;

  const formData = new FormData(form);

  const customer = {
    name: String(formData.get('name') || '').trim(),
    email: String(formData.get('email') || '').trim(),
    phone: String(formData.get('phone') || '').trim()
  };

  const deliveryAddress = String(formData.get('deliveryAddress') || '').trim();

  const items = cart.map(item => ({
    productId: item.id,
    quantity: item.qty
  }));

  setCheckoutBusy(true, 'Creating your order...');

  try {
    const response = await fetch(`${API}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customer, deliveryAddress, items })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || data.message || 'Your order could not be created.');
    }

    if (!data.accessCode || !data.reference) {
      throw new Error('The server did not return the required Paystack payment details.');
    }

    pendingPayment = {
      accessCode: data.accessCode,
      reference: data.reference,
      orderNumber: data.orderNumber
    };

    setCheckoutBusy(true, 'Opening Paystack...');
    startPaystackPayment(pendingPayment);
  } catch (error) {
    console.error('Checkout error:', error);
    setCheckoutBusy(false);
    alert(error.message || 'Something went wrong during checkout.');
  }
});

// ========================================
// FOOTER YEAR
// ========================================

if ($('#year')) {
  $('#year').textContent = new Date().getFullYear();
}

// ========================================
// START STOREFRONT
// ========================================

saveCart();
updateQuote();
loadProducts();
