/* NATASJA SAAD — site script (shop, bag, gallery, forms) */
(function () {
  "use strict";

  var CART_KEY = "natasja_cart_v2";
  var OLD_CART_KEY = "natasja_cart_v1";
  var dataCache = {};
  var api = { config: null, products: null };
  var turnstilePromise = null;

  /* ---------- helpers ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadJSON(path) {
    if (dataCache[path]) return dataCache[path];
    dataCache[path] = fetch(path).then(function (r) {
      if (!r.ok) throw new Error("Could not load " + path);
      return r.json();
    });
    return dataCache[path];
  }

  function money(ore, label) {
    var n = Math.round(Number(ore) || 0);
    var neg = n < 0;
    n = Math.abs(n);
    var whole = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    var frac = String(n % 100);
    if (frac.length < 2) frac = "0" + frac;
    return (neg ? "−" : "") + whole + "," + frac + " " + (label || "kr");
  }

  function clamp(n, min, max) {
    n = Number(n);
    if (!isFinite(n)) n = min;
    return Math.min(max, Math.max(min, n));
  }

  function toast(msg) {
    var el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.className = "toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }

  function fetchJSON(url, options) {
    options = options || {};
    return fetch(url, options).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) {}
        if (!res.ok) {
          var info = data && data.error ? data.error : {};
          var err = new Error(info.message || "Something went wrong. Please try again.");
          err.code = info.code;
          err.details = info.details;
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  /* ---------- shop API ---------- */
  function getConfig(force) {
    if (!force && api.config) return Promise.resolve(api.config);
    return fetchJSON("/api/shop/config", { headers: { Accept: "application/json" } }).then(function (config) {
      api.config = config;
      return config;
    });
  }

  function getProducts(force) {
    if (!force && api.products) return Promise.resolve(api.products);
    return fetchJSON("/api/shop/products", { cache: "no-store", headers: { Accept: "application/json" } }).then(function (catalog) {
      api.products = catalog;
      return catalog;
    });
  }

  /* ---------- bag ---------- */
  function clearOldCart() {
    try { localStorage.removeItem(OLD_CART_KEY); } catch (e) {}
  }

  function readCart() {
    clearOldCart();
    var raw;
    try { raw = JSON.parse(localStorage.getItem(CART_KEY) || "[]"); } catch (e) { raw = []; }
    if (!Array.isArray(raw)) return [];
    var merged = [];
    var byId = {};
    raw.forEach(function (i) {
      if (!i) return;
      var id = Number(i.variantId);
      var qty = Math.floor(Number(i.qty));
      if (!isFinite(id) || id <= 0 || !isFinite(qty) || qty <= 0) return;
      if (byId[id]) {
        byId[id].qty = Math.min(999, byId[id].qty + qty);
      } else {
        var item = { variantId: id, qty: Math.min(999, qty) };
        byId[id] = item;
        merged.push(item);
      }
    });
    return merged;
  }

  function writeCart(cart) {
    var clean = [];
    var seen = {};
    (cart || []).forEach(function (i) {
      var id = Number(i && i.variantId);
      var qty = Math.floor(Number(i && i.qty));
      if (!isFinite(id) || id <= 0 || !isFinite(qty) || qty <= 0 || seen[id]) return;
      seen[id] = true;
      clean.push({ variantId: id, qty: qty });
    });
    try { localStorage.setItem(CART_KEY, JSON.stringify(clean)); } catch (e) {}
    updateCartCount();
  }

  function cartCount() {
    return readCart().reduce(function (sum, i) { return sum + Number(i.qty || 0); }, 0);
  }

  function updateCartCount() {
    var n = cartCount();
    $$("[data-cart-count]").forEach(function (el) { el.textContent = n; });
  }

  function clearCart() {
    writeCart([]);
  }

  function variantLookup(products) {
    var map = {};
    (products || []).forEach(function (p) {
      (p.variants || []).forEach(function (v) { map[v.id] = { product: p, variant: v }; });
    });
    return map;
  }

  function displayName(product, variant) {
    if (variant && variant.label) return product.name + " (" + variant.label + ")";
    return product.name;
  }

  function normalizeCart(products, maxQty) {
    maxQty = Math.max(1, Math.floor(Number(maxQty) || 10));
    var raw = readCart();
    var lookup = variantLookup(products);
    var items = [];
    var notices = [];
    var missingNoted = false;
    var changed = false;

    raw.forEach(function (entry) {
      var found = lookup[entry.variantId];
      if (!found) {
        if (!missingNoted) {
          notices.push("Some items in your bag are no longer available and were removed.");
          missingNoted = true;
        }
        changed = true;
        return;
      }
      var p = found.product;
      var v = found.variant;
      var name = displayName(p, v);

      if (!(Number(v.stock) > 0)) {
        notices.push(name + " is sold out and was removed from your bag.");
        changed = true;
        return;
      }

      var stockCap = Math.min(Number(v.stock), maxQty);
      var qty = Math.min(entry.qty, stockCap);
      if (qty !== entry.qty) {
        if (Number(v.stock) < maxQty) {
          notices.push("Only " + Math.min(Number(v.stock), maxQty) + " of " + name + " available. Quantity updated.");
        } else {
          notices.push("You can order up to " + maxQty + " of " + name + ". Quantity updated.");
        }
        changed = true;
      }

      items.push({
        product: p,
        variant: v,
        qty: qty,
        lineTotalOre: Number(p.priceOre) * qty
      });
    });

    var nextCart = items.map(function (i) { return { variantId: i.variant.id, qty: i.qty }; });
    if (changed || JSON.stringify(raw) !== JSON.stringify(nextCart)) {
      writeCart(nextCart);
    }
    return { items: items, notices: notices };
  }

  function addVariantToCart(variantId, qty, limit) {
    variantId = Number(variantId);
    qty = Math.max(1, Math.floor(Number(qty) || 1));
    limit = Math.max(1, Math.floor(Number(limit) || 1));
    var cart = readCart();
    var found = null;
    cart.forEach(function (i) { if (i.variantId === variantId) found = i; });
    var existing = found ? found.qty : 0;
    var target = Math.min(limit, existing + qty);
    var added = target - existing;
    if (added > 0) {
      if (found) found.qty = target;
      else cart.push({ variantId: variantId, qty: target });
      writeCart(cart);
    }
    return { added: added, capped: existing + qty > limit, qty: Math.max(existing, target) };
  }

  function setVariantQty(variantId, qty) {
    variantId = Number(variantId);
    qty = Math.floor(Number(qty) || 0);
    var next = [];
    readCart().forEach(function (i) {
      if (i.variantId === variantId) {
        if (qty > 0) next.push({ variantId: variantId, qty: qty });
      } else {
        next.push(i);
      }
    });
    writeCart(next);
  }

  function removeVariant(variantId) {
    variantId = Number(variantId);
    writeCart(readCart().filter(function (i) { return i.variantId !== variantId; }));
  }

  /* ---------- HTML fragments ---------- */
  function productImageHTML(p, eager) {
    var src = p.imageUrl || "";
    if (src) {
      return '<img src="' + esc(src) + '" alt="' + esc(p.name) + '"' + (eager ? "" : ' loading="lazy"') + ">";
    }
    return '<div class="product-noimg" aria-hidden="true"><span>NATASJA</span><small>SAAD</small></div>';
  }

  function priceHTML(p, label) {
    var sale = p.compareAtPriceOre && Number(p.compareAtPriceOre) > Number(p.priceOre);
    if (sale) {
      return '<span class="sale">' + money(p.priceOre, label) + "</span><del>" + money(p.compareAtPriceOre, label) + "</del>";
    }
    return "<span>" + money(p.priceOre, label) + "</span>";
  }

  function stockPillHTML(variant, threshold, large) {
    var cls, text;
    var stock = variant ? Number(variant.stock) || 0 : 0;
    if (stock <= 0) {
      cls = "out";
      text = "Sold out";
    } else if (stock <= threshold) {
      cls = "low";
      text = "Only " + stock + " left";
    } else {
      cls = "in";
      text = "In stock";
    }
    return '<span class="stock-pill ' + cls + (large ? " lg" : "") + '">' + esc(text) + "</span>";
  }

  function totalStockOf(p) {
    return (p.variants || []).reduce(function (sum, v) { return sum + Math.max(0, Number(v.stock) || 0); }, 0);
  }

  function hasNamedVariants(p) {
    return (p.variants || []).some(function (v) { return v.label != null && String(v.label) !== ""; });
  }

  function categoryOf(p) {
    return String(p.category || "").trim() || "Other";
  }

  function noticeStackHTML(notices) {
    if (!notices || !notices.length) return "";
    return '<div class="notice-stack" role="status" aria-live="polite">' +
      notices.map(function (n) { return '<div class="notice-banner">' + esc(n) + "</div>"; }).join("") +
      "</div>";
  }

  function setNotices(el, notices) {
    if (!el) return;
    if (!notices || !notices.length) {
      el.innerHTML = "";
      el.hidden = true;
      return;
    }
    el.innerHTML = notices.map(function (n) { return '<div class="notice-banner">' + esc(n) + "</div>"; }).join("");
    el.hidden = false;
  }

  function revealNow(root) {
    $$(".reveal", root || document).forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- tracking ---------- */
  function track(kind, key) {
    if (!kind || !key) return;
    var body = JSON.stringify({ kind: kind, key: String(key) });
    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: "application/json" });
        if (navigator.sendBeacon("/api/track", blob)) return;
      }
    } catch (e) {}
    try {
      fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body,
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  /* ---------- shared chrome ---------- */
  function initChrome() {
    clearOldCart();
    var toggle = $(".menu-toggle");
    var nav = $(".main-nav");
    if (toggle && nav) {
      toggle.addEventListener("click", function () {
        var open = nav.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.textContent = open ? "✕" : "☰";
      });
      $$("a", nav).forEach(function (a) {
        a.addEventListener("click", function () {
          nav.classList.remove("open");
          toggle.setAttribute("aria-expanded", "false");
          toggle.textContent = "☰";
        });
      });
    }

    // active nav link
    var path = location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
    if (path === "" || path === "/index") path = "/";
    $$(".main-nav a").forEach(function (a) {
      var href = a.getAttribute("href").replace(/\.html$/, "");
      if (href === path || (href !== "/" && path.indexOf(href + "/") === 0)) a.classList.add("active");
    });

    $$("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });

    updateCartCount();
    window.addEventListener("storage", function (e) {
      if (e.key === CART_KEY || e.key === OLD_CART_KEY) updateCartCount();
    });

    // reveal on scroll
    var reveals = $$(".reveal");
    if (reveals.length && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
        });
      }, { threshold: 0.12 });
      reveals.forEach(function (el) { io.observe(el); });
    } else {
      reveals.forEach(function (el) { el.classList.add("in"); });
    }
  }

  function openMail(subject, body, noteEl, emailKey) {
    return loadJSON("/data/site.json").then(function (site) {
      var to = site[emailKey || "contactEmail"] || site.contactEmail;
      if (!to) {
        if (noteEl) noteEl.textContent = "Email is not set up yet. Please try again later.";
        return false;
      }
      var href = "mailto:" + String(to).trim() +
        "?subject=" + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent(body);
      window.location.href = href;
      if (noteEl) noteEl.textContent = "Opening your email app…";
      return true;
    }).catch(function () {
      if (noteEl) noteEl.textContent = "Something went wrong. Please try again.";
      return false;
    });
  }

  /* ---------- forms: contact + newsletter ---------- */
  function initForms() {
    var emailSlot = $("[data-contact-email]");
    if (emailSlot) {
      loadJSON("/data/site.json").then(function (site) {
        if (!site.contactEmail) return;
        emailSlot.innerHTML = 'Email: <a href="mailto:' + esc(site.contactEmail) + '">' + esc(site.contactEmail) + "</a>";
        emailSlot.hidden = false;
      }).catch(function () {});
    }

    var contact = $('form[data-form="contact"]');
    if (contact) {
      contact.addEventListener("submit", function (e) {
        e.preventDefault();
        var note = $(".form-note", contact);
        var f = new FormData(contact);
        var first = (f.get("first") || "").toString().trim();
        var last = (f.get("last") || "").toString().trim();
        var email = (f.get("email") || "").toString().trim();
        var message = (f.get("message") || "").toString().trim();
        if (!first || !email || !message) {
          if (note) note.textContent = "Please fill in your name, email and message.";
          return;
        }
        var body = "Name: " + first + " " + last + "\nEmail: " + email + "\n\n" + message;
        openMail("Website contact from " + first + " " + last, body, note, "contactEmail");
      });
    }

    $$('form[data-form="subscribe"]').forEach(function (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var note = $(".form-note", form);
        var email = (form.elements.email && form.elements.email.value || "").trim();
        if (!email || email.indexOf("@") < 1) {
          if (note) note.textContent = "Please enter your email address.";
          return;
        }
        var body = "Please subscribe this email to the Natasja newsletter:\n" + email;
        openMail("Newsletter subscription", body, note, "contactEmail");
      });
    });
  }

  /* ---------- shop page ---------- */
  function shopCardHTML(p, label, lowStock) {
    var variants = p.variants || [];
    var inStock = variants.some(function (v) { return Number(v.stock) > 0; });
    var total = totalStockOf(p);
    var named = hasNamedVariants(p);
    var sale = p.compareAtPriceOre && Number(p.compareAtPriceOre) > Number(p.priceOre);
    var badge = p.badge ? '<span class="badge' + (sale ? " sale" : "") + '">' + esc(p.badge) + "</span>" : "";
    var href = "/product?slug=" + encodeURIComponent(p.slug);
    var action;

    if (!inStock) {
      action = '<button class="btn btn-sm btn-outline btn-block" type="button" disabled>Sold out</button>';
    } else if (named) {
      action = '<a class="btn btn-sm btn-outline btn-block" href="' + href + '">Choose size</a>';
    } else {
      var single = variants.find(function (x) { return Number(x.stock) > 0; });
      action = '<button class="btn btn-sm btn-block" type="button" data-add-variant="' + single.id + '">Add to bag</button>';
    }

    var stockHTML = !inStock
      ? '<span class="stock-pill out">Sold out</span>'
      : (total <= lowStock ? '<span class="stock-pill low">Only ' + total + " left</span>" : '<span class="stock-pill in">In stock</span>');

    return (
      '<article class="product-card reveal">' +
        '<a class="product-thumb" href="' + href + '" aria-label="' + esc(p.name) + '">' +
          badge + productImageHTML(p, false) +
        "</a>" +
        '<div class="product-body">' +
          '<div class="product-cat">' + esc(categoryOf(p)) + "</div>" +
          '<h3 class="product-title"><a href="' + href + '">' + esc(p.name) + "</a></h3>" +
          '<div class="product-price">' + priceHTML(p, label) + "</div>" +
          '<div class="product-stock">' + stockHTML + "</div>" +
          action +
        "</div>" +
      "</article>"
    );
  }

  function initShop() {
    var grid = $("#product-grid");
    if (!grid) return;
    var controls = $("#shop-filters");
    var countEl = $("#shop-count");
    var noticeEl = $("#shop-notices");

    Promise.all([getConfig(), getProducts()]).then(function (res) {
      var config = res[0];
      var catalog = res[1];
      var products = catalog.products || [];
      var label = catalog.currencyLabel || config.currencyLabel || "kr";
      var lowStock = Number(catalog.lowStockThreshold != null ? catalog.lowStockThreshold : config.lowStockThreshold) || 0;
      var maxQty = Number(catalog.maxQtyPerItem || config.maxQtyPerItem) || 10;
      var lookup = variantLookup(products);
      var reconciled = normalizeCart(products, maxQty);
      var notices = reconciled.notices.slice();
      if (!config.shopOpen) notices.push("The shop is paused right now. You can look around, but checkout is closed.");
      setNotices(noticeEl, notices);

      var active = "All";
      var cats = ["All"];
      products.forEach(function (p) {
        var c = categoryOf(p);
        if (cats.indexOf(c) < 0) cats.push(c);
      });

      if (controls) {
        controls.innerHTML = cats.map(function (c) {
          return '<button type="button" class="chip' + (c === active ? " active" : "") + '" data-cat="' + esc(c) + '" aria-pressed="' + (c === active ? "true" : "false") + '">' + esc(c) + "</button>";
        }).join("");
        controls.addEventListener("click", function (e) {
          var btn = e.target.closest("[data-cat]");
          if (!btn) return;
          active = btn.getAttribute("data-cat");
          $$(".chip", controls).forEach(function (c) {
            var on = c === btn;
            c.classList.toggle("active", on);
            c.setAttribute("aria-pressed", on ? "true" : "false");
          });
          render();
        });
      }

      function bindAdd() {
        $$("[data-add-variant]", grid).forEach(function (btn) {
          if (btn._bound) return;
          btn._bound = true;
          btn.addEventListener("click", function () {
            var id = Number(btn.getAttribute("data-add-variant"));
            var found = lookup[id];
            if (!found) {
              toast("This item is not available.");
              return;
            }
            var limit = Math.min(Number(found.variant.stock), maxQty);
            var result = addVariantToCart(id, 1, limit);
            if (result.added === 0) toast("You already have the maximum available in your bag.");
            else if (result.capped) toast("Only " + limit + " in stock — your bag was updated.");
            else toast("Added to bag");
          });
        });
      }

      function render() {
        var list = active === "All" ? products : products.filter(function (p) { return categoryOf(p) === active; });
        if (!list.length) {
          grid.innerHTML = '<div class="empty-state"><h3>Nothing here yet</h3><p>New items are on the way. Check back soon.</p></div>';
        } else {
          grid.innerHTML = list.map(function (p) { return shopCardHTML(p, label, lowStock); }).join("");
        }
        if (countEl) countEl.textContent = list.length + (list.length === 1 ? " product" : " products");
        revealNow(grid);
        bindAdd();
      }

      render();
    }).catch(function () {
      grid.innerHTML = '<div class="empty-state"><h3>Shop is unavailable</h3><p>Could not load products. Please try again in a moment.</p></div>';
      if (countEl) countEl.textContent = "Unavailable";
    });
  }

  /* ---------- product page ---------- */
  function initProduct() {
    var root = $("#product-detail");
    if (!root) return;
    var noticeEl = $("#product-notices");
    var slug = new URLSearchParams(location.search).get("slug");
    var state = {
      product: null,
      config: null,
      selectedId: null,
      qty: 1,
      note: ""
    };

    Promise.all([getConfig(), getProducts()]).then(function (res) {
      var config = res[0];
      var catalog = res[1];
      state.config = config;
      var products = catalog.products || [];
      var label = catalog.currencyLabel || config.currencyLabel || "kr";
      var lowStock = Number(catalog.lowStockThreshold != null ? catalog.lowStockThreshold : config.lowStockThreshold) || 0;
      var maxQty = Number(catalog.maxQtyPerItem || config.maxQtyPerItem) || 10;
      var reconciled = normalizeCart(products, maxQty);
      var notices = reconciled.notices.slice();
      if (!config.shopOpen) notices.push("The shop is paused right now. You can look around, but checkout is closed.");
      setNotices(noticeEl, notices);

      var p = products.find(function (x) { return x.slug === slug; });
      if (!p) {
        root.innerHTML = '<div class="empty-state"><h3>Product not found</h3><p>This product is not in the shop.</p><p><a class="text-link" href="/shop">Back to shop</a></p></div>';
        return;
      }

      state.product = p;
      document.title = p.name + " | Natasja Saad";
      track("product", p.slug);

      var named = hasNamedVariants(p);
      var firstInStock = (p.variants || []).find(function (v) { return Number(v.stock) > 0; });
      if (named) state.selectedId = firstInStock ? firstInStock.id : null;
      else state.selectedId = p.variants && p.variants.length ? p.variants[0].id : null;
      state.qty = 1;
      state.note = "";

      function selectedVariant() {
        return (p.variants || []).find(function (v) { return v.id === state.selectedId; }) || null;
      }

      function render() {
        var v = selectedVariant();
        var stock = v ? Math.max(0, Number(v.stock) || 0) : 0;
        var limit = Math.min(stock, maxQty);
        var maxSelectable = limit > 0 ? limit : 1;
        state.qty = clamp(state.qty, 1, maxSelectable);

        var sale = p.compareAtPriceOre && Number(p.compareAtPriceOre) > Number(p.priceOre);
        var badge = p.badge ? '<span class="badge' + (sale ? " sale" : "") + '">' + esc(p.badge) + "</span>" : "";
        var sizeHTML = "";

        if (named) {
          sizeHTML =
            '<div class="option-block">' +
              '<div class="option-head">' +
                '<span class="option-label">Size</span>' +
                '<span class="option-value">' + (v && v.label ? "Selected: " + esc(v.label) : "Choose a size") + "</span>" +
              "</div>" +
              '<div class="size-picker" role="group" aria-label="Choose a size">' +
                (p.variants || []).map(function (sv) {
                  var out = !(Number(sv.stock) > 0);
                  var selected = v && sv.id === v.id;
                  return '<button type="button" class="size-chip' + (selected ? " selected" : "") + (out ? " soldout" : "") +
                    '" data-size="' + sv.id + '" aria-pressed="' + (selected ? "true" : "false") + '"' + (out ? " disabled" : "") + ">" +
                    esc(sv.label || "") + "</button>";
                }).join("") +
              "</div>" +
            "</div>";
        }

        var stockLine = v ? stockPillHTML(v, lowStock, true) : '<span class="stock-pill out lg">Sold out</span>';
        var sku = v && v.sku ? v.sku : (p.variants && p.variants[0] && p.variants[0].sku ? p.variants[0].sku : "");
        var freeThreshold = Number(config.freeShippingThresholdOre) || 0;
        var shippingLine = freeThreshold > 0
          ? "Calculated at checkout. Free shipping on orders over " + money(freeThreshold, label) + "."
          : "Free shipping on all orders.";

        root.innerHTML =
          '<div class="product-detail-media">' + badge + productImageHTML(p, true) + "</div>" +
          '<div class="product-detail-info">' +
            (p.category ? '<div class="product-cat">' + esc(p.category) + "</div>" : "") +
            "<h1>" + esc(p.name) + "</h1>" +
            '<div class="price-row">' + priceHTML(p, label) + "</div>" +
            (p.description ? '<p class="product-desc">' + esc(p.description) + "</p>" : "") +
            sizeHTML +
            '<div class="stock-line">' + stockLine + "</div>" +
            '<div class="qty-row">' +
              '<div class="qty" aria-label="Quantity">' +
                '<button type="button" data-qty="-1" aria-label="Decrease quantity"' + (limit <= 0 || state.qty <= 1 ? " disabled" : "") + ">−</button>" +
                '<input id="qty-input" type="number" value="' + state.qty + '" min="1" max="' + maxSelectable + '" inputmode="numeric" aria-label="Quantity"' + (limit <= 0 ? " disabled" : "") + ">" +
                '<button type="button" data-qty="1" aria-label="Increase quantity"' + (limit <= 0 || state.qty >= limit ? " disabled" : "") + ">+</button>" +
              "</div>" +
              '<button class="btn btn-add" type="button" id="add-to-bag"' + (limit <= 0 ? " disabled" : "") + ">" + (limit > 0 ? "Add to bag" : "Sold out") + "</button>" +
            "</div>" +
            '<p class="form-note product-note" id="product-note" role="status">' + esc(state.note) + "</p>" +
            '<ul class="meta-list">' +
              (sku ? "<li><strong>SKU:</strong> " + esc(sku) + "</li>" : "") +
              "<li><strong>Payment:</strong> Secure card payment via Stripe. VAT is included.</li>" +
              "<li><strong>Shipping:</strong> " + esc(shippingLine) + "</li>" +
              "<li><strong>Support:</strong> Every purchase supports the Estate of Natasja Saad.</li>" +
            "</ul>" +
            '<p class="product-back"><a class="text-link" href="/shop">← Back to shop</a></p>' +
          "</div>";

        bind();
      }

      function bind() {
        var v = selectedVariant();
        var stock = v ? Math.max(0, Number(v.stock) || 0) : 0;
        var limit = Math.min(stock, maxQty);

        $$("[data-size]", root).forEach(function (btn) {
          btn.addEventListener("click", function () {
            if (btn.disabled) return;
            state.selectedId = Number(btn.getAttribute("data-size"));
            state.qty = 1;
            state.note = "";
            render();
          });
        });

        $$("[data-qty]", root).forEach(function (btn) {
          btn.addEventListener("click", function () {
            if (limit <= 0) return;
            var next = state.qty + parseInt(btn.getAttribute("data-qty"), 10);
            state.qty = clamp(next, 1, limit);
            state.note = "";
            render();
          });
        });

        var input = $("#qty-input", root);
        if (input) {
          input.addEventListener("change", function () {
            var n = parseInt(input.value, 10);
            state.qty = limit > 0 ? clamp(n, 1, limit) : 1;
            state.note = "";
            render();
          });
          input.addEventListener("keydown", function (e) {
            if (e.key === "Enter") { e.preventDefault(); input.blur(); }
          });
        }

        var addBtn = $("#add-to-bag", root);
        if (addBtn) {
          addBtn.addEventListener("click", function () {
            var v2 = selectedVariant();
            if (!v2 || !(Number(v2.stock) > 0)) return;
            var lim = Math.min(Number(v2.stock), maxQty);
            var result = addVariantToCart(v2.id, state.qty, lim);
            if (result.added === 0) {
              state.note = "You already have the maximum available in your bag.";
            } else if (result.capped) {
              state.note = "Only " + lim + " in stock. Your bag was updated to the maximum.";
            } else {
              state.note = "Added to bag.";
              toast("Added to bag");
            }
            render();
          });
        }
      }

      render();
    }).catch(function () {
      root.innerHTML = '<div class="empty-state"><h3>Product is unavailable</h3><p>Could not load the product. Please try again in a moment.</p><p><a class="text-link" href="/shop">Back to shop</a></p></div>';
    });
  }

  /* ---------- Turnstile ---------- */
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (turnstilePromise) return turnstilePromise;
    turnstilePromise = new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-turnstile="1"]');
      function ok() {
        if (window.turnstile) resolve(window.turnstile);
        else reject(new Error("Turnstile did not load."));
      }
      function fail() {
        turnstilePromise = null;
        reject(new Error("Turnstile did not load."));
      }
      if (existing) {
        if (existing.getAttribute("data-loaded") === "1") { ok(); return; }
        existing.addEventListener("load", function () { existing.setAttribute("data-loaded", "1"); ok(); });
        existing.addEventListener("error", fail);
        return;
      }
      var s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.defer = true;
      s.setAttribute("data-turnstile", "1");
      s.addEventListener("load", function () { s.setAttribute("data-loaded", "1"); ok(); });
      s.addEventListener("error", fail);
      document.head.appendChild(s);
    });
    return turnstilePromise;
  }

  /* ---------- checkout page ---------- */
  function initCheckout() {
    var root = $("#checkout-root");
    if (!root) return;

    var params = new URLSearchParams(location.search);
    var cancelled = params.get("cancelled") === "1";
    var state = {
      config: null,
      catalog: null,
      products: [],
      label: "kr",
      lowStock: 0,
      maxQty: 10,
      items: [],
      baseNotices: cancelled ? ["Payment was cancelled. Your bag is still here."] : [],
      notices: [],
      error: "",
      paying: false,
      turnstileToken: "",
      widgetId: null,
      renderSeq: 0,
      lastTotalLabel: ""
    };

    function syncFromCart() {
      var r = normalizeCart(state.products, state.maxQty);
      state.items = r.items;
      var notices = [];
      if (!state.config.shopOpen) notices.push("The shop is paused right now. Checkout is closed.");
      if (state.items.length) notices = notices.concat(state.baseNotices);
      notices = notices.concat(r.notices);
      state.notices = notices;
      return r;
    }

    function totals() {
      var subtotal = state.items.reduce(function (s, i) { return s + i.lineTotalOre; }, 0);
      var count = state.items.reduce(function (s, i) { return s + i.qty; }, 0);
      var threshold = Number(state.config.freeShippingThresholdOre) || 0;
      var flat = Number(state.config.shippingFlatOre) || 0;
      var shipping = (subtotal <= 0 || threshold <= 0 || subtotal >= threshold) ? 0 : flat;
      return {
        subtotal: subtotal,
        count: count,
        shipping: shipping,
        total: subtotal + shipping,
        threshold: threshold,
        flat: flat
      };
    }

    function setPayError(msg) {
      state.error = msg || "";
      var el = $("#pay-error");
      if (!el) return;
      if (msg) {
        el.textContent = msg;
        el.hidden = false;
      } else {
        el.textContent = "";
        el.hidden = true;
      }
    }

    function updatePayButton() {
      var btn = $("#pay-button");
      if (!btn) return;
      btn.disabled = state.paying || !state.config.shopOpen;
      if (state.paying) btn.textContent = "Redirecting to secure payment…";
      else if (!state.config.shopOpen) btn.textContent = "Shop is paused";
      else btn.textContent = "Pay with card · " + state.lastTotalLabel;
    }

    function destroyTurnstile() {
      state.turnstileToken = "";
      if (state.widgetId != null) {
        try {
          if (window.turnstile && window.turnstile.remove) window.turnstile.remove(state.widgetId);
        } catch (e) {}
        state.widgetId = null;
      }
    }

    function resetTurnstile() {
      state.turnstileToken = "";
      if (state.widgetId != null && window.turnstile && window.turnstile.reset) {
        try { window.turnstile.reset(state.widgetId); } catch (e) {}
      }
    }

    function mountTurnstile(seq) {
      var siteKey = state.config.turnstileSiteKey || "";
      if (!siteKey) return;
      loadTurnstile().then(function (ts) {
        if (seq !== state.renderSeq) return;
        var target = $("#turnstile-widget");
        if (!target) return;
        try {
          state.widgetId = ts.render(target, {
            sitekey: siteKey,
            theme: "dark",
            callback: function (token) {
              if (seq === state.renderSeq) {
                state.turnstileToken = token;
                setPayError("");
              }
            },
            "expired-callback": function () {
              if (seq === state.renderSeq) state.turnstileToken = "";
            },
            "timeout-callback": function () {
              if (seq === state.renderSeq) state.turnstileToken = "";
            },
            "error-callback": function () {
              if (seq === state.renderSeq) {
                state.turnstileToken = "";
                setPayError("The security check failed. Please refresh the page and try again.");
              }
            }
          });
        } catch (e) {
          if (seq === state.renderSeq) setPayError("The security check could not start. Please refresh the page.");
        }
      }).catch(function () {
        if (seq === state.renderSeq) setPayError("The security check could not load. Please refresh the page.");
      });
    }

    function renderEmpty() {
      root.innerHTML =
        noticeStackHTML(state.notices) +
        '<div class="empty-state checkout-empty">' +
          "<h3>Your bag is empty</h3>" +
          "<p>Find albums, apparel, the book, the poster and more in the shop.</p>" +
          '<a class="btn" href="/shop">Go to the shop</a>' +
        "</div>";
      updateCartCount();
    }

    function render() {
      destroyTurnstile();
      state.renderSeq++;
      var seq = state.renderSeq;

      if (!state.items.length) {
        renderEmpty();
        return;
      }

      var t = totals();
      var label = state.label;
      var siteKey = state.config.turnstileSiteKey || "";
      state.lastTotalLabel = money(t.total, label);

      var freeHint;
      if (t.threshold <= 0) freeHint = "Free shipping on all orders.";
      else if (t.shipping === 0) freeHint = "Free shipping unlocked.";
      else freeHint = "Add " + money(t.threshold - t.subtotal, label) + " more for free shipping.";

      var itemsHTML = state.items.map(function (i) {
        var p = i.product;
        var v = i.variant;
        var limit = Math.min(Number(v.stock), state.maxQty);
        var name = esc(p.name);
        var href = "/product?slug=" + encodeURIComponent(p.slug);
        return (
          '<div class="cart-item">' +
            '<a class="cart-item-img" href="' + href + '" aria-label="' + name + '">' + productImageHTML(p, false) + "</a>" +
            '<div class="cart-item-info">' +
              '<h4><a href="' + href + '">' + name + "</a></h4>" +
              (v.label ? '<span class="variant">' + esc(v.label) + "</span>" : "") +
              '<div class="unit">' + money(p.priceOre, label) + " each</div>" +
              '<div class="qty" aria-label="Quantity for ' + name + '">' +
                '<button type="button" data-dec="' + v.id + '" aria-label="Decrease quantity"' + (i.qty <= 1 ? " disabled" : "") + ">−</button>" +
                '<input type="number" min="1" max="' + limit + '" value="' + i.qty + '" data-qty-for="' + v.id + '" inputmode="numeric" aria-label="Quantity for ' + name + '">' +
                '<button type="button" data-inc="' + v.id + '" aria-label="Increase quantity"' + (i.qty >= limit ? " disabled" : "") + ">+</button>" +
              "</div>" +
              (limit <= state.lowStock ? '<div class="line-stock">Only ' + limit + " left</div>" : "") +
            "</div>" +
            '<div class="cart-item-side">' +
              '<div class="line-total">' + money(i.lineTotalOre, label) + "</div>" +
              '<button type="button" class="remove" data-remove="' + v.id + '">Remove</button>' +
            "</div>" +
          "</div>"
        );
      }).join("");

      root.innerHTML =
        noticeStackHTML(state.notices) +
        '<div class="checkout-layout">' +
          '<div class="checkout-main">' +
            '<div class="checkout-head"><h2>Your bag</h2><span>' + t.count + (t.count === 1 ? " item" : " items") + "</span></div>" +
            '<div class="cart-items">' + itemsHTML + "</div>" +
            '<ul class="trust-list">' +
              "<li>Secure card payment with Stripe</li>" +
              "<li>VAT included in all prices</li>" +
              "<li>Ships to the EU, UK and Nordics</li>" +
            "</ul>" +
            '<p class="checkout-back"><a class="text-link" href="/shop">← Continue shopping</a></p>' +
          "</div>" +
          '<aside class="checkout-aside">' +
            '<div class="summary checkout-summary">' +
              '<h3 class="summary-title">Order summary</h3>' +
              '<div class="summary-row"><span>Items</span><span>' + t.count + (t.count === 1 ? " item" : " items") + "</span></div>" +
              '<div class="summary-row"><span>Subtotal</span><span>' + money(t.subtotal, label) + "</span></div>" +
              '<div class="summary-row"><span>Shipping</span><span>' + (t.shipping === 0 ? '<span class="free">Free</span>' : money(t.shipping, label)) + "</span></div>" +
              '<p class="ship-hint">' + esc(freeHint) + "</p>" +
              '<div class="summary-row total"><span>Total</span><span>' + money(t.total, label) + "</span></div>" +
              '<p class="vat-note">VAT is included. The final VAT breakdown is shown on your Stripe receipt.</p>' +
              '<div class="checkout-pay">' +
                '<div id="pay-error" class="pay-error" role="alert"' + (state.error ? "" : " hidden") + ">" + esc(state.error) + "</div>" +
                (siteKey ? '<div id="turnstile-widget" class="turnstile-slot"></div>' : "") +
                '<button id="pay-button" class="btn btn-block btn-pay" type="button"' + (state.paying || !state.config.shopOpen ? " disabled" : "") + ">" + esc(
                  state.paying ? "Redirecting to secure payment…" : (!state.config.shopOpen ? "Shop is paused" : "Pay with card · " + state.lastTotalLabel)
                ) + "</button>" +
                '<p class="secure-hint">Secure payment by Stripe. Stripe collects your email and delivery address.</p>' +
              "</div>" +
            "</div>" +
          "</aside>" +
        "</div>";

      updateCartCount();
      bind();
      if (siteKey) mountTurnstile(seq);
    }

    function changeQty(variantId, delta) {
      var item = state.items.find(function (i) { return i.variant.id === variantId; });
      if (!item) return;
      var limit = Math.min(Number(item.variant.stock), state.maxQty);
      var next = clamp(item.qty + delta, 1, limit);
      setVariantQty(variantId, next);
      state.error = "";
      syncFromCart();
      render();
    }

    function setQtyFromInput(variantId, value) {
      var item = state.items.find(function (i) { return i.variant.id === variantId; });
      if (!item) return;
      var limit = Math.min(Number(item.variant.stock), state.maxQty);
      var n = parseInt(value, 10);
      if (!isFinite(n) || n < 1) n = 1;
      setVariantQty(variantId, clamp(n, 1, limit));
      state.error = "";
      syncFromCart();
      render();
    }

    function reloadAfterCheckoutError() {
      Promise.all([getConfig(true), getProducts(true)]).then(function (res) {
        state.config = res[0];
        state.catalog = res[1];
        state.products = state.catalog.products || [];
        state.label = state.catalog.currencyLabel || state.config.currencyLabel || "kr";
        state.lowStock = Number(state.catalog.lowStockThreshold != null ? state.catalog.lowStockThreshold : state.config.lowStockThreshold) || 0;
        state.maxQty = Number(state.catalog.maxQtyPerItem || state.config.maxQtyPerItem) || 10;
        syncFromCart();
        render();
      }).catch(function () {
        resetTurnstile();
      });
    }

    function payNow() {
      if (state.paying || !state.config.shopOpen) return;
      setPayError("");
      var siteKey = state.config.turnstileSiteKey || "";
      if (siteKey && !state.turnstileToken) {
        setPayError("Please complete the security check above.");
        return;
      }
      state.paying = true;
      updatePayButton();
      var payload = {
        items: state.items.map(function (i) { return { variantId: i.variant.id, qty: i.qty }; }),
        turnstileToken: state.turnstileToken || ""
      };
      fetchJSON("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      }).then(function (data) {
        if (!data || !data.url) throw new Error("Could not start the payment. Please try again.");
        window.location.href = data.url;
      }).catch(function (err) {
        state.paying = false;
        var message = err && err.message ? err.message : "Could not start the payment. Please try again.";
        if (!(err && err.code) && (!err || err.status === undefined)) {
          message = "We could not reach the payment server. Check your connection and try again.";
        }
        state.error = message;
        updatePayButton();
        setPayError(message);
        if (err && (err.code === "stock_changed" || err.code === "shop_paused")) {
          reloadAfterCheckoutError();
        } else {
          resetTurnstile();
        }
      });
    }

    function bind() {
      $$("[data-inc]", root).forEach(function (b) {
        b.addEventListener("click", function () { changeQty(Number(b.getAttribute("data-inc")), 1); });
      });
      $$("[data-dec]", root).forEach(function (b) {
        b.addEventListener("click", function () { changeQty(Number(b.getAttribute("data-dec")), -1); });
      });
      $$("[data-remove]", root).forEach(function (b) {
        b.addEventListener("click", function () {
          removeVariant(Number(b.getAttribute("data-remove")));
          state.error = "";
          syncFromCart();
          render();
        });
      });
      $$("[data-qty-for]", root).forEach(function (inp) {
        inp.addEventListener("change", function () {
          setQtyFromInput(Number(inp.getAttribute("data-qty-for")), inp.value);
        });
      });
      var payBtn = $("#pay-button", root);
      if (payBtn) payBtn.addEventListener("click", payNow);
    }

    Promise.all([getConfig(), getProducts()]).then(function (res) {
      state.config = res[0];
      state.catalog = res[1];
      state.products = state.catalog.products || [];
      state.label = state.catalog.currencyLabel || state.config.currencyLabel || "kr";
      state.lowStock = Number(state.catalog.lowStockThreshold != null ? state.catalog.lowStockThreshold : state.config.lowStockThreshold) || 0;
      state.maxQty = Number(state.catalog.maxQtyPerItem || state.config.maxQtyPerItem) || 10;
      syncFromCart();
      render();
      window.addEventListener("storage", function (e) {
        if (e.key === CART_KEY || e.key === OLD_CART_KEY) {
          state.error = "";
          syncFromCart();
          render();
        }
      });
    }).catch(function () {
      root.innerHTML = '<div class="empty-state"><h3>Bag is unavailable</h3><p>Could not load the shop data. Please try again in a moment.</p><p><a class="text-link" href="/shop">Back to shop</a></p></div>';
    });
  }

  /* ---------- order success page ---------- */
  function initSuccess() {
    var root = $("#order-success-root");
    if (!root) return;

    var sessionId = new URLSearchParams(location.search).get("session_id");
    var started = Date.now();
    var stopped = false;
    var label = "kr";

    getConfig().then(function (config) {
      label = config.currencyLabel || "kr";
    }).catch(function () {});

    var icons = {
      check: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
      clock: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
      alert: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
      refresh: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/></svg>'
    };

    function panel(opts) {
      return '<div class="success-panel ' + opts.cls + '">' +
        '<div class="success-icon">' + opts.icon + "</div>" +
        '<div class="success-eyebrow">' + esc(opts.eyebrow) + "</div>" +
        "<h2>" + opts.titleHTML + "</h2>" +
        (opts.lead ? '<p class="success-lead">' + esc(opts.lead) + "</p>" : "") +
        (opts.bodyHTML || "") +
        (opts.actionsHTML ? '<div class="success-actions">' + opts.actionsHTML + "</div>" : "") +
      "</div>";
    }

    function refChip(data) {
      return data && data.ref ? '<div class="success-ref">Order <strong>' + esc(data.ref) + "</strong></div>" : "";
    }

    function summaryHTML(data) {
      var items = Array.isArray(data.items) ? data.items : [];
      var itemsHTML = items.map(function (it) {
        var variant = it.variantLabel ? ' <span class="variant">' + esc(it.variantLabel) + "</span>" : "";
        return '<div class="success-item">' +
          "<div>" + esc(it.name || "Item") + variant + "<small>Qty " + (Number(it.qty) || 0) + "</small></div>" +
          "<div>" + money(it.lineTotalOre, label) + "</div>" +
        "</div>";
      }).join("");

      var rows = "";
      if (data.subtotalOre != null) {
        rows += '<div class="summary-row"><span>Subtotal</span><span>' + money(data.subtotalOre, label) + "</span></div>";
      }
      if (data.shippingOre != null) {
        rows += '<div class="summary-row"><span>Shipping</span><span>' +
          (Number(data.shippingOre) === 0 ? '<span class="free">Free</span>' : money(data.shippingOre, label)) + "</span></div>";
      }
      if (data.taxOre != null) {
        rows += '<div class="summary-row"><span>VAT included</span><span>' + money(data.taxOre, label) + "</span></div>";
      }
      if (data.totalOre != null) {
        rows += '<div class="summary-row total"><span>Total</span><span>' + money(data.totalOre, label) + "</span></div>";
      }

      var meta = "";
      if (data.email) meta += "<span>Receipt to <strong>" + esc(data.email) + "</strong></span>";
      if (data.name || data.city) {
        meta += "<span>Ships to <strong>" + esc([data.name, data.city].filter(Boolean).join(", ")) + "</strong></span>";
      }

      return '<div class="success-summary">' +
        (itemsHTML ? '<div class="success-items">' + itemsHTML + "</div>" : "") +
        (rows ? '<div class="success-totals">' + rows + "</div>" : "") +
        (meta ? '<div class="success-meta">' + meta + "</div>" : "") +
      "</div>";
    }

    function actions(primaryHref, primaryText, secondaryHref, secondaryText) {
      return '<a class="btn" href="' + (primaryHref || "/shop") + '">' + esc(primaryText || "Continue shopping") + "</a>" +
        (secondaryHref ? '<a class="btn btn-outline" href="' + secondaryHref + '">' + esc(secondaryText || "Back to home") + "</a>" : "");
    }

    function renderLoading() {
      root.innerHTML = panel({
        cls: "is-pending",
        icon: icons.clock,
        eyebrow: "Order confirmation",
        titleHTML: "Confirming your order…",
        lead: "This takes a few seconds. Please keep this page open."
      });
    }

    function renderPending(data) {
      root.innerHTML = panel({
        cls: "is-pending",
        icon: icons.clock,
        eyebrow: "Payment processing",
        titleHTML: "Confirming your payment…",
        lead: "We are waiting for Stripe to confirm" + (data && data.ref ? " order " + data.ref : " your payment") + ". This page updates by itself."
      });
    }

    function renderResult(data, timedOutPending) {
      var status = data && data.status;
      var ref = data && data.ref ? data.ref : "";
      if (status === "paid") {
        var title = ref ? "Thank you — order " + esc(ref) + " is paid" : "Thank you — your payment is confirmed";
        root.innerHTML = panel({
          cls: "is-paid",
          icon: icons.check,
          eyebrow: "Payment confirmed",
          titleHTML: title,
          lead: "A receipt is on its way. Thank you for supporting the legacy of Natasja Saad.",
          bodyHTML: refChip(data) + summaryHTML(data || {}),
          actionsHTML: actions("/shop", "Continue shopping", "/", "Back to home")
        });
        return;
      }
      if (status === "pending" || timedOutPending) {
        root.innerHTML = panel({
          cls: "is-pending",
          icon: icons.clock,
          eyebrow: "Payment received",
          titleHTML: "Payment received — your confirmation is on its way",
          lead: (ref ? "Stripe is still confirming order " + ref + ". " : "") + "You will get an email when it is confirmed. Your bag has been cleared.",
          bodyHTML: refChip(data) + summaryHTML(data || {}),
          actionsHTML: actions("/shop", "Continue shopping", "/", "Back to home")
        });
        return;
      }
      if (status === "refunded") {
        root.innerHTML = panel({
          cls: "is-refunded",
          icon: icons.refresh,
          eyebrow: "Order updated",
          titleHTML: ref ? "Order " + esc(ref) + " was refunded" : "This order was refunded",
          lead: "The payment for this order has been refunded. Contact us if you have any questions.",
          bodyHTML: refChip(data) + summaryHTML(data || {}),
          actionsHTML: actions("/shop", "Continue shopping", "/contact", "Contact us")
        });
        return;
      }
      if (status === "expired") {
        root.innerHTML = panel({
          cls: "is-expired",
          icon: icons.clock,
          eyebrow: "Checkout expired",
          titleHTML: "This checkout session has expired",
          lead: "No payment was taken. Your bag is still saved, so you can try again.",
          bodyHTML: refChip(data),
          actionsHTML: actions("/checkout", "Back to bag", "/shop", "Go to shop")
        });
        return;
      }
      root.innerHTML = panel({
        cls: "is-failed",
        icon: icons.alert,
        eyebrow: "Payment not completed",
        titleHTML: "Payment was not completed",
        lead: "No charge was made. Your bag is still saved, so you can try again.",
        bodyHTML: refChip(data),
        actionsHTML: actions("/checkout", "Back to bag", "/shop", "Go to shop")
      });
    }

    function renderMessage(kind) {
      if (kind === "missing") {
        root.innerHTML = panel({
          cls: "is-expired",
          icon: icons.alert,
          eyebrow: "No order selected",
          titleHTML: "No order to show",
          lead: "Open the link from your Stripe receipt or confirmation email to see your order.",
          actionsHTML: actions("/shop", "Go to shop", "/contact", "Contact us")
        });
      } else if (kind === "not_found") {
        root.innerHTML = panel({
          cls: "is-expired",
          icon: icons.alert,
          eyebrow: "Order not found",
          titleHTML: "We could not find that order",
          lead: "Check the link from your confirmation email, or contact us if you need help.",
          actionsHTML: actions("/shop", "Go to shop", "/contact", "Contact us")
        });
      } else {
        root.innerHTML = panel({
          cls: "is-failed",
          icon: icons.alert,
          eyebrow: "Something went wrong",
          titleHTML: "We could not load your order right now",
          lead: "Your payment may still be processing. Refresh this page in a moment, or check your email for the Stripe receipt.",
          actionsHTML: '<button class="btn" type="button" id="retry-order">Try again</button><a class="btn btn-outline" href="/contact">Contact us</a>'
        });
        var retry = $("#retry-order", root);
        if (retry) retry.addEventListener("click", function () { location.reload(); });
      }
    }

    if (!sessionId) {
      renderMessage("missing");
      return;
    }

    function fetchStatus() {
      return fetchJSON("/api/orders/status?session_id=" + encodeURIComponent(sessionId), {
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
    }

    function tick() {
      if (stopped) return;
      fetchStatus().then(function (data) {
        if (stopped) return;
        var status = data && data.status;
        if (status === "paid" || status === "refunded") {
          clearCart();
          stopped = true;
          renderResult(data, false);
          return;
        }
        if (status === "expired" || status === "failed") {
          stopped = true;
          renderResult(data, false);
          return;
        }
        if (Date.now() - started >= 30000) {
          clearCart();
          stopped = true;
          renderResult(data || {}, true);
          return;
        }
        renderPending(data);
        setTimeout(tick, 2000);
      }).catch(function (err) {
        if (stopped) return;
        if (err && err.status === 404) {
          stopped = true;
          renderMessage("not_found");
          return;
        }
        if (Date.now() - started >= 30000) {
          stopped = true;
          renderMessage("load_error");
          return;
        }
        setTimeout(tick, 2000);
      });
    }

    renderLoading();
    tick();
  }

  /* ---------- news page ---------- */
  function initNews() {
    var root = $("#news-list");
    if (!root) return;
    loadJSON("/data/content.json").then(function (data) {
      var items = data.news || [];
      root.innerHTML = items.map(function (n) {
        var hasImg = !!n.image;
        return (
          '<article class="news-card reveal' + (hasImg ? "" : " no-image") + '">' +
            (hasImg ? '<div class="media-frame"><img src="' + esc(n.image) + '" alt="' + esc(n.episode || n.title) + '" loading="lazy"></div>' : "") +
            "<div>" +
              '<div class="news-meta"><span>' + esc(n.title) + "</span>" + (n.date ? '<span class="date">' + esc(n.date) + "</span>" : "") + "</div>" +
              "<h3>" + esc(n.episode || n.title) + "</h3>" +
              "<p>" + esc(n.text) + "</p>" +
            "</div>" +
          "</article>"
        );
      }).join("");
      revealNow(root);
    }).catch(function () {
      root.innerHTML = '<div class="empty-state"><h3>News is unavailable</h3><p>Could not load the news data.</p></div>';
    });
  }

  /* ---------- gallery page ---------- */
  function initGallery() {
    var grid = $("#gallery-grid");
    if (!grid) return;

    loadJSON("/data/content.json").then(function (data) {
      var items = data.gallery || [];
      grid.innerHTML = items.map(function (g, i) {
        return (
          '<button type="button" class="gallery-item reveal" data-index="' + i + '" aria-label="Open image ' + (i + 1) + '">' +
            '<img src="' + esc(g.src) + '" alt="' + esc(g.alt || "Natasja gallery") + '" loading="lazy">' +
          "</button>"
        );
      }).join("");
      revealNow(grid);

      var box = $("#lightbox");
      var img = $("#lightbox-img", box);
      var current = 0;

      function show(i) {
        current = (i + items.length) % items.length;
        img.src = items[current].src;
        img.alt = items[current].alt || "Natasja gallery";
        box.classList.add("open");
        document.body.style.overflow = "hidden";
      }
      function close() {
        box.classList.remove("open");
        document.body.style.overflow = "";
      }

      grid.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-index]");
        if (btn) show(parseInt(btn.getAttribute("data-index"), 10));
      });
      $(".lightbox-close", box).addEventListener("click", close);
      $(".lightbox-nav.prev", box).addEventListener("click", function () { show(current - 1); });
      $(".lightbox-nav.next", box).addEventListener("click", function () { show(current + 1); });
      box.addEventListener("click", function (e) { if (e.target === box) close(); });
      document.addEventListener("keydown", function (e) {
        if (!box.classList.contains("open")) return;
        if (e.key === "Escape") close();
        if (e.key === "ArrowLeft") show(current - 1);
        if (e.key === "ArrowRight") show(current + 1);
      });
    }).catch(function () {
      grid.innerHTML = '<div class="empty-state"><h3>Gallery is unavailable</h3><p>Could not load the gallery data.</p></div>';
    });
  }

  /* ---------- foundation page ---------- */
  function initFoundation() {
    var root = $("#foundation-projects");
    if (!root) return;
    loadJSON("/data/content.json").then(function (data) {
      var items = data.foundation || [];
      root.innerHTML = items.map(function (p, i) {
        var thumbs = (p.gallery || []).map(function (src) {
          return '<img src="' + esc(src) + '" alt="' + esc(p.title) + '" loading="lazy">';
        }).join("");
        return (
          '<article class="project reveal' + (i % 2 ? " reverse" : "") + '">' +
            '<div class="project-media">' +
              '<img src="' + esc(p.image) + '" alt="' + esc(p.title) + '" loading="lazy">' +
              (thumbs ? '<div class="thumbs">' + thumbs + "</div>" : "") +
            "</div>" +
            "<div>" +
              '<div class="project-meta">' +
                (p.type ? "<span>" + esc(p.type) + "</span>" : "") +
                (p.date ? "<span>" + esc(p.date) + "</span>" : "") +
                (p.location ? "<span>" + esc(p.location) + "</span>" : "") +
              "</div>" +
              "<h2>" + esc(p.title) + "</h2>" +
              "<p>" + esc(p.text) + "</p>" +
            "</div>" +
          "</article>"
        );
      }).join("");
      revealNow(root);
    }).catch(function () {
      root.innerHTML = '<div class="empty-state"><h3>Foundation is unavailable</h3><p>Could not load the foundation data.</p></div>';
    });
  }

  /* ---------- shows page ---------- */
  function initShows() {
    var root = $("#shows-root");
    if (!root) return;
    loadJSON("/data/content.json").then(function (data) {
      var items = data.shows || [];
      if (!items.length) {
        root.innerHTML =
          '<div class="shows-empty reveal">' +
            "<h2>No shows announced right now</h2>" +
            "<p>Follow Natasja on Instagram for news about concerts, memorial events and releases.</p>" +
            '<a class="btn btn-outline" href="https://www.instagram.com/natasjahsaad/?hl=en" target="_blank" rel="noopener">Follow on Instagram</a>' +
          "</div>";
      } else {
        root.innerHTML = '<div class="listen-list">' + items.map(function (s) {
          return (
            '<a class="listen-card reveal" href="' + esc(s.url || "#") + '"' + (s.url ? ' target="_blank" rel="noopener"' : "") + ">" +
              "<div><strong>" + esc(s.title) + "</strong><span>" + esc([s.date, s.venue, s.city].filter(Boolean).join(" · ")) + "</span></div>" +
              '<span class="arrow">→</span>' +
            "</a>"
          );
        }).join("") + "</div>";
      }
      revealNow(root);
    }).catch(function () {});
  }

  /* ---------- boot ---------- */
  document.addEventListener("DOMContentLoaded", function () {
    initChrome();
    initForms();
    var page = document.body.getAttribute("data-page");
    if (page === "shop") initShop();
    if (page === "product") initProduct();
    if (page === "checkout") initCheckout();
    if (page === "success") initSuccess();
    if (page === "news") initNews();
    if (page === "gallery") initGallery();
    if (page === "foundation") initFoundation();
    if (page === "shows") initShows();
    if (page) track("page", page);
  });
})();
