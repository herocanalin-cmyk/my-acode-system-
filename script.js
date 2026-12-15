/**
 * @typedef {Object} Product
 * @property {number} id
 * @property {string} name
 * @property {string} category
 * @property {number} price
 * @property {number} stock
 */

/**
 * @typedef {Object} CartItem
 * @property {number} productId
 * @property {string} name
 * @property {number} price
 * @property {number} qty
 */

/**
 * @typedef {Object} SaleItemSummary
 * @property {string} name
 * @property {number} qty
 * @property {number} price
 * @property {number} subtotal
 */

/**
 * @typedef {Object} Sale
 * @property {number} id
 * @property {SaleItemSummary[]} items
 * @property {number} total
 * @property {number} cashReceived
 * @property {number} change
 * @property {string} date
 * @property {string} time
 */

const LOW_STOCK_THRESHOLD = 5;

/** @type {Product[]} */
const DEFAULT_PRODUCTS = [
  { id: 1, name: 'Lucky Me Pancit Canton Original', category: 'Canned & Noodles', price: 15.0, stock: 24 },
  { id: 2, name: '555 Sardines in Tomato Sauce 155g', category: 'Canned & Noodles', price: 24.0, stock: 4 },
  { id: 3, name: 'Coca-Cola 1.5L', category: 'Beverages', price: 75.0, stock: 10 },
  { id: 4, name: 'Safeguard White 135g', category: 'Toiletries & Household', price: 52.0, stock: 3 }
];

/**
 * Safely loads an array from localStorage.
 * @template T
 * @param {string} key
 * @param {T[]} fallback
 * @returns {T[]}
 */
function loadStorageArray(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [...fallback];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...fallback];
  } catch {
    return [...fallback];
  }
}

/** @type {Product[]} */
let products = loadStorageArray('gsm_products', DEFAULT_PRODUCTS);

/** @type {Sale[]} */
let sales = loadStorageArray('gsm_sales', []);

/** @type {CartItem[]} */
let cart = [];

/**
 * Formats a number as Philippine Peso.
 * @param {number} amount
 * @returns {string}
 */
function formatPeso(amount) {
  return `₱${Number(amount || 0).toFixed(2)}`;
}

/**
 * Escapes text before inserting into HTML strings.
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function saveData() {
  localStorage.setItem('gsm_products', JSON.stringify(products));
  localStorage.setItem('gsm_sales', JSON.stringify(sales));
  updateDashboard();
}

/**
 * Switches visible tab and highlights active button.
 * @param {string} tabName
 * @param {HTMLElement} clickedBtn
 */
function showTab(tabName, clickedBtn) {
  document.querySelectorAll('.tab-content').forEach((tab) => tab.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach((btn) => btn.classList.remove('active'));

  const targetTab = document.getElementById(`${tabName}-tab`);
  if (targetTab) {
    targetTab.classList.add('active');
  }
  if (clickedBtn) {
    clickedBtn.classList.add('active');
  }
}

function updateDashboard() {
  const totalProductsEl = document.getElementById('total-products');
  const lowStockEl = document.getElementById('low-stock-count');
  const todaySalesEl = document.getElementById('today-sales');

  if (totalProductsEl) {
    totalProductsEl.textContent = String(products.length);
  }

  if (lowStockEl) {
    const lowStockCount = products.filter((p) => p.stock <= LOW_STOCK_THRESHOLD).length;
    lowStockEl.textContent = String(lowStockCount);
  }

  if (todaySalesEl) {
    const today = new Date().toLocaleDateString();
    const todayTotal = sales
      .filter((s) => s.date === today)
      .reduce((sum, s) => sum + Number(s.total || 0), 0);
    todaySalesEl.textContent = formatPeso(todayTotal);
  }
}

/**
 * Returns remaining stock of a product after accounting for items currently in cart.
 * @param {number} productId
 * @returns {number}
 */
function getAvailableStock(productId) {
  const product = products.find((p) => p.id === productId);
  if (!product) return 0;

  const inCart = cart.find((item) => item.productId === productId);
  const reservedQty = inCart ? inCart.qty : 0;
  return Math.max(0, product.stock - reservedQty);
}

function renderProductDropdown() {
  const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('sale-product'));
  const posSearch = /** @type {HTMLInputElement | null} */ (document.getElementById('pos-search'));
  if (!select) return;

  const query = posSearch ? posSearch.value.trim().toLowerCase() : '';
  const currentSelection = select.value;

  const matching = products.filter(
    (p) => p.name.toLowerCase().includes(query) || p.category.toLowerCase().includes(query)
  );

  select.innerHTML = '';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent =
    matching.length === 0 && query ? '-- No matching product --' : '-- Choose Product --';
  select.appendChild(placeholder);

  matching.forEach((p) => {
    const available = getAvailableStock(p.id);
    const option = document.createElement('option');
    option.value = String(p.id);
    option.disabled = available <= 0;

    const stockLabel =
      p.stock <= 0
        ? 'OUT OF STOCK'
        : available <= 0
          ? 'ALL IN CART'
          : `Avail: ${available}`;
    option.textContent = `${p.name} - ${formatPeso(p.price)} (${stockLabel})`;
    select.appendChild(option);
  });

  if (currentSelection && matching.some((p) => String(p.id) === currentSelection && getAvailableStock(p.id) > 0)) {
    select.value = currentSelection;
  } else if (query) {
    const firstAvailable = matching.find((p) => getAvailableStock(p.id) > 0);
    if (firstAvailable) {
      select.value = String(firstAvailable.id);
    }
  }

  updateItemSubtotalPreview();
}

function updateItemSubtotalPreview() {
  const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('sale-product'));
  const qtyInput = /** @type {HTMLInputElement | null} */ (document.getElementById('sale-qty'));
  const subtotalEl = document.getElementById('item-subtotal');
  if (!select || !qtyInput || !subtotalEl) return;

  const prodId = Number(select.value);
  const qty = Number(qtyInput.value) || 0;
  const product = products.find((p) => p.id === prodId);

  const subtotal = product && qty > 0 ? product.price * qty : 0;
  subtotalEl.textContent = formatPeso(subtotal);
}

function getCartGrandTotal() {
  return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function updateCheckoutPreview() {
  const grandTotalEl = document.getElementById('grand-total');
  const cashInput = /** @type {HTMLInputElement | null} */ (document.getElementById('cash-received'));
  const changeEl = document.getElementById('sale-change');
  const changeBox = document.getElementById('change-box');
  const completeBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('complete-sale-btn'));

  const grandTotal = getCartGrandTotal();
  if (grandTotalEl) {
    grandTotalEl.textContent = formatPeso(grandTotal);
  }

  if (!cashInput || !changeEl || !changeBox) return;

  const rawCash = cashInput.value.trim();
  const hasCash = rawCash !== '';
  const cash = hasCash ? parseFloat(rawCash) : NaN;
  const validCash = hasCash && !Number.isNaN(cash) && cash > 0;

  if (!validCash) {
    changeEl.textContent = formatPeso(0);
    changeBox.classList.remove('insufficient');
  } else if (grandTotal > 0 && cash < grandTotal) {
    changeEl.textContent = `Kulang ng ${formatPeso(grandTotal - cash)}`;
    changeBox.classList.add('insufficient');
  } else {
    const change = grandTotal > 0 ? cash - grandTotal : 0;
    changeEl.textContent = formatPeso(change);
    changeBox.classList.remove('insufficient');
  }

  if (completeBtn) {
    completeBtn.disabled = cart.length === 0 || !validCash || cash < grandTotal;
  }
}

function renderCart() {
  const list = document.getElementById('cart-list');
  const countEl = document.getElementById('cart-count');
  if (!list) return;

  const totalQtyInCart = cart.reduce((sum, item) => sum + item.qty, 0);
  if (countEl) {
    countEl.textContent = String(totalQtyInCart);
  }

  if (cart.length === 0) {
    list.innerHTML = '<p class="empty-msg">Cart is empty. Add products above to start a sale.</p>';
    updateCheckoutPreview();
    return;
  }

  list.innerHTML = cart
    .map((item) => {
      const subtotal = item.price * item.qty;
      return `
        <div class="item-card">
          <div class="item-info">
            <h4>${escapeHtml(item.name)}</h4>
            <small>${formatPeso(item.price)} x ${item.qty}</small>
          </div>
          <div class="cart-right">
            <strong>${formatPeso(subtotal)}</strong>
            <button type="button" class="btn-danger-sm remove-cart-btn" data-id="${item.productId}">Remove</button>
          </div>
        </div>
      `;
    })
    .join('');

  updateCheckoutPreview();
}

/**
 * @param {Event} e
 */
function handleAddToCart(e) {
  e.preventDefault();
  const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('sale-product'));
  const qtyInput = /** @type {HTMLInputElement | null} */ (document.getElementById('sale-qty'));
  const posSearch = /** @type {HTMLInputElement | null} */ (document.getElementById('pos-search'));

  if (!select || !qtyInput) return;

  const prodId = Number(select.value);
  const qty = parseInt(qtyInput.value, 10);
  const product = products.find((p) => p.id === prodId);

  if (!product) {
    alert('Please select a product first.');
    return;
  }
  if (Number.isNaN(qty) || qty <= 0) {
    alert('Please enter a valid quantity.');
    return;
  }

  const available = getAvailableStock(prodId);
  if (qty > available) {
    alert(`Only ${available} available stock left for ${product.name}.`);
    return;
  }

  const existing = cart.find((item) => item.productId === prodId);
  if (existing) {
    existing.qty += qty;
  } else {
    cart.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      qty
    });
  }

  qtyInput.value = '1';
  if (posSearch) posSearch.value = '';
  renderProductDropdown();
  renderCart();
}

/**
 * @param {number} productId
 */
function removeFromCart(productId) {
  cart = cart.filter((item) => item.productId !== productId);
  renderProductDropdown();
  renderCart();
}

function clearCart() {
  if (cart.length === 0) return;
  cart = [];
  renderProductDropdown();
  renderCart();
}

/**
 * @param {Event} e
 */
function handleCheckoutSubmit(e) {
  e.preventDefault();
  const cashInput = /** @type {HTMLInputElement | null} */ (document.getElementById('cash-received'));
  const checkoutForm = /** @type {HTMLFormElement | null} */ (document.getElementById('checkout-form'));

  if (cart.length === 0) {
    alert('Your cart is empty. Add at least one item first.');
    return;
  }

  const rawCash = cashInput ? cashInput.value.trim() : '';
  const cashReceived = rawCash === '' ? NaN : parseFloat(rawCash);
  const grandTotal = getCartGrandTotal();

  if (rawCash === '' || Number.isNaN(cashReceived) || cashReceived <= 0) {
    alert('Please enter the cash received from the customer.');
    if (cashInput) cashInput.focus();
    return;
  }

  if (cashReceived < grandTotal) {
    alert(`Insufficient cash! Kulang pa ng ${formatPeso(grandTotal - cashReceived)}.`);
    if (cashInput) cashInput.focus();
    return;
  }

  // Verify stock availability for every cart item before deducting
  for (const item of cart) {
    const product = products.find((p) => p.id === item.productId);
    if (!product || item.qty > product.stock) {
      alert(`Stock changed for ${item.name}. Please review your cart.`);
      renderProductDropdown();
      renderCart();
      return;
    }
  }

  /** @type {SaleItemSummary[]} */
  const saleItems = cart.map((item) => {
    const product = /** @type {Product} */ (products.find((p) => p.id === item.productId));
    product.stock -= item.qty;
    return {
      name: item.name,
      qty: item.qty,
      price: item.price,
      subtotal: item.price * item.qty
    };
  });

  const change = cashReceived - grandTotal;

  sales.unshift({
    id: Date.now(),
    items: saleItems,
    total: grandTotal,
    cashReceived,
    change,
    date: new Date().toLocaleDateString(),
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  });

  cart = [];
  saveData();
  if (checkoutForm) checkoutForm.reset();
  renderProductDropdown();
  renderCart();
  renderInventory();
  renderSalesHistory();

  alert(`Sale completed!\nTotal: ${formatPeso(grandTotal)}\nCash: ${formatPeso(cashReceived)}\nSukli: ${formatPeso(change)}`);
}

/**
 * @param {Event} e
 */
function handleProductSubmit(e) {
  e.preventDefault();
  const form = /** @type {HTMLFormElement} */ (e.currentTarget);
  const nameInput = /** @type {HTMLInputElement | null} */ (document.getElementById('prod-name'));
  const categorySelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('prod-category'));
  const priceInput = /** @type {HTMLInputElement | null} */ (document.getElementById('prod-price'));
  const stockInput = /** @type {HTMLInputElement | null} */ (document.getElementById('prod-stock'));

  if (!nameInput || !categorySelect || !priceInput || !stockInput) return;

  const name = nameInput.value.trim();
  const category = categorySelect.value;
  const price = parseFloat(priceInput.value);
  const stock = parseInt(stockInput.value, 10);

  if (!name || Number.isNaN(price) || price < 0 || Number.isNaN(stock) || stock < 0) {
    alert('Please fill out all product fields correctly.');
    return;
  }

  products.push({
    id: Date.now(),
    name,
    category,
    price,
    stock
  });

  saveData();
  renderProductDropdown();
  renderInventory();
  form.reset();
}

/**
 * @param {number} id
 */
function restockItem(id) {
  const rawInput = prompt('Enter quantity to add to stock:');
  if (rawInput === null) return;

  const addQty = parseInt(rawInput, 10);
  if (Number.isNaN(addQty) || addQty <= 0) {
    alert('Please enter a valid positive number.');
    return;
  }

  const product = products.find((p) => p.id === id);
  if (!product) return;

  product.stock += addQty;
  saveData();
  renderProductDropdown();
  renderInventory();
}

/**
 * @param {number} id
 */
function deleteItem(id) {
  if (!confirm('Delete this grocery item?')) return;

  products = products.filter((p) => p.id !== id);
  cart = cart.filter((item) => item.productId !== id);
  saveData();
  renderProductDropdown();
  renderCart();
  renderInventory();
}

function renderInventory() {
  const list = document.getElementById('inventory-list');
  const searchInput = /** @type {HTMLInputElement | null} */ (document.getElementById('search-input'));
  if (!list) return;

  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
  const filtered = products.filter(
    (p) => p.name.toLowerCase().includes(query) || p.category.toLowerCase().includes(query)
  );

  if (filtered.length === 0) {
    list.innerHTML = '<p class="empty-msg">No products found.</p>';
    return;
  }

  list.innerHTML = filtered
    .map((p) => {
      const lowBadge =
        p.stock <= LOW_STOCK_THRESHOLD ? '<span class="badge-low">Low Stock</span>' : '';
      return `
        <div class="item-card">
          <div class="item-info">
            <h4>${escapeHtml(p.name)}${lowBadge}</h4>
            <small>${escapeHtml(p.category)} • ${formatPeso(p.price)} • Stock: <strong>${p.stock}</strong></small>
          </div>
          <div class="actions">
            <button type="button" class="btn-sm restock-btn" data-id="${p.id}">+Stock</button>
            <button type="button" class="btn-danger-sm delete-btn" data-id="${p.id}">Delete</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderSalesHistory() {
  const list = document.getElementById('sales-list');
  if (!list) return;

  if (sales.length === 0) {
    list.innerHTML = '<p class="empty-msg">No sales recorded yet.</p>';
    return;
  }

  list.innerHTML = sales
    .map((s) => {
      const itemsText = Array.isArray(s.items)
        ? s.items.map((it) => `${escapeHtml(it.name)} (x${it.qty})`).join(', ')
        : 'Sale item';
      const cashMeta =
        typeof s.cashReceived === 'number' && typeof s.change === 'number'
          ? ` • Cash: ${formatPeso(s.cashReceived)} • Sukli: ${formatPeso(s.change)}`
          : '';
      return `
        <div class="item-card">
          <div class="item-info">
            <h4>${itemsText}</h4>
            <small>${escapeHtml(s.date)} at ${escapeHtml(s.time)}${cashMeta}</small>
          </div>
          <strong>${formatPeso(s.total)}</strong>
        </div>
      `;
    })
    .join('');
}

function clearHistory() {
  if (!confirm('Clear all sales history?')) return;
  sales = [];
  saveData();
  renderSalesHistory();
}

function initEventListeners() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tabName = btn.getAttribute('data-tab');
      if (tabName) {
        showTab(tabName, /** @type {HTMLElement} */ (btn));
      }
    });
  });

  const posSearchInput = document.getElementById('pos-search');
  const saleProductSelect = document.getElementById('sale-product');
  const saleQtyInput = document.getElementById('sale-qty');
  const addToCartForm = document.getElementById('add-to-cart-form');
  const cartList = document.getElementById('cart-list');
  const clearCartBtn = document.getElementById('clear-cart-btn');
  const cashReceivedInput = document.getElementById('cash-received');
  const checkoutForm = document.getElementById('checkout-form');
  const productForm = document.getElementById('product-form');
  const searchInput = document.getElementById('search-input');
  const inventoryList = document.getElementById('inventory-list');
  const clearHistoryBtn = document.getElementById('clear-history-btn');

  if (posSearchInput) posSearchInput.addEventListener('input', renderProductDropdown);
  if (saleProductSelect) saleProductSelect.addEventListener('change', updateItemSubtotalPreview);
  if (saleQtyInput) saleQtyInput.addEventListener('input', updateItemSubtotalPreview);
  if (addToCartForm) addToCartForm.addEventListener('submit', handleAddToCart);
  if (clearCartBtn) clearCartBtn.addEventListener('click', clearCart);
  if (cashReceivedInput) cashReceivedInput.addEventListener('input', updateCheckoutPreview);
  if (checkoutForm) checkoutForm.addEventListener('submit', handleCheckoutSubmit);
  if (productForm) productForm.addEventListener('submit', handleProductSubmit);
  if (searchInput) searchInput.addEventListener('input', renderInventory);
  if (clearHistoryBtn) clearHistoryBtn.addEventListener('click', clearHistory);

  if (cartList) {
    cartList.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement | null} */ (e.target);
      if (!target) return;
      const removeBtn = target.closest('.remove-cart-btn');
      if (removeBtn) {
        const id = Number(removeBtn.getAttribute('data-id'));
        if (id) removeFromCart(id);
      }
    });
  }

  if (inventoryList) {
    inventoryList.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement | null} */ (e.target);
      if (!target) return;

      const restockBtn = target.closest('.restock-btn');
      if (restockBtn) {
        const id = Number(restockBtn.getAttribute('data-id'));
        if (id) restockItem(id);
        return;
      }

      const deleteBtn = target.closest('.delete-btn');
      if (deleteBtn) {
        const id = Number(deleteBtn.getAttribute('data-id'));
        if (id) deleteItem(id);
      }
    });
  }
}

initEventListeners();
updateDashboard();
renderProductDropdown();
renderCart();
renderInventory();
renderSalesHistory();
