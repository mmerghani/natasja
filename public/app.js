/* NATASJA SAAD — site script (shop, cart, gallery, forms) */
(function () {
  "use strict";

  var CART_KEY = "natasja_cart_v1";
  var dataCache = {};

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

  function money(n, label) {
    var num = Number(n) || 0;
    var s = num.toFixed(2).replace(".", ",");
    return s + " " + (label || "kr");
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

  /* ---------- cart ---------- */
  function readCart() {
    try {
      var raw = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter(function (i) { return i && i.slug && i.qty > 0; });
    } catch (e) { return []; }
  }

  function writeCart(cart) {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) {}
    updateCartCount();
  }

  function cartCount() {
    return readCart().reduce(function (sum, i) { return sum + Number(i.qty || 0); }, 0);
  }

  function updateCartCount() {
    var n = cartCount();
    $$("[data-cart-count]").forEach(function (el) { el.textContent = n; });
  }

  function addToCart(slug, qty) {
    qty = Math.max(1, parseInt(qty, 10) || 1);
    var cart = readCart();
    var found = cart.find(function (i) { return i.slug === slug; });
    if (found) found.qty += qty;
    else cart.push({ slug: slug, qty: qty });
    writeCart(cart);
    toast("Added to bag");
  }

  function setQty(slug, qty) {
    qty = parseInt(qty, 10) || 0;
    var cart = readCart();
    if (qty <= 0) cart = cart.filter(function (i) { return i.slug !== slug; });
    else cart.forEach(function (i) { if (i.slug === slug) i.qty = qty; });
    writeCart(cart);
  }

  function removeFromCart(slug) {
    writeCart(readCart().filter(function (i) { return i.slug !== slug; }));
  }

  /* ---------- shared chrome ---------- */
  function initChrome() {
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
      if (e.key === CART_KEY) updateCartCount();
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
      var to = site[emailKey || "orderEmail"] || site.orderEmail || site.contactEmail;
      if (!to) {
        if (noteEl) {
          noteEl.textContent = "Email is not set up yet. Please try again later.";
        }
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

  /* ---------- product card ---------- */
  function priceHTML(p, label) {
    var sale = p.compareAtPrice && p.compareAtPrice > p.price;
    if (sale) {
      return '<span class="sale">' + money(p.price, label) + '</span><del>' + money(p.compareAtPrice, label) + "</del>";
    }
    return "<span>" + money(p.price, label) + "</span>";
  }

  function productCard(p, label) {
    var sale = p.compareAtPrice && p.compareAtPrice > p.price;
    var badge = p.badge ? '<span class="badge' + (sale ? " sale" : "") + '">' + esc(p.badge) + "</span>" : "";
    return (
      '<article class="product-card reveal">' +
        '<a class="product-thumb" href="/product?slug=' + encodeURIComponent(p.slug) + '" aria-label="' + esc(p.name) + '">' +
          badge +
          '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy">' +
        "</a>" +
        '<div class="product-body">' +
          '<div class="product-cat">' + esc(p.category || "Shop") + "</div>" +
          '<h3 class="product-title"><a href="/product?slug=' + encodeURIComponent(p.slug) + '">' + esc(p.name) + "</a></h3>" +
          '<div class="product-price">' + priceHTML(p, label) + "</div>" +
          '<button class="btn btn-sm btn-outline btn-block" type="button" data-add="' + esc(p.slug) + '">Add to bag</button>' +
        "</div>" +
      "</article>"
    );
  }

  function bindAddButtons(root) {
    $$("[data-add]", root || document).forEach(function (btn) {
      if (btn._bound) return;
      btn._bound = true;
      btn.addEventListener("click", function () {
        addToCart(btn.getAttribute("data-add"), 1);
      });
    });
  }

  /* ---------- shop page ---------- */
  function initShop() {
    var grid = $("#product-grid");
    var controls = $("#shop-filters");
    var countEl = $("#shop-count");
    if (!grid) return;

    loadJSON("/data/products.json").then(function (data) {
      var products = data.products || [];
      var label = data.currencyLabel || "kr";
      var active = "All";
      var cats = ["All"];
      products.forEach(function (p) {
        if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category);
      });

      if (controls) {
        controls.innerHTML = cats.map(function (c) {
          return '<button type="button" class="chip' + (c === active ? " active" : "") + '" data-cat="' + esc(c) + '">' + esc(c) + "</button>";
        }).join("");
        controls.addEventListener("click", function (e) {
          var btn = e.target.closest("[data-cat]");
          if (!btn) return;
          active = btn.getAttribute("data-cat");
          $$(".chip", controls).forEach(function (c) { c.classList.toggle("active", c === btn); });
          render();
        });
      }

      function render() {
        var list = active === "All" ? products : products.filter(function (p) { return p.category === active; });
        grid.innerHTML = list.map(function (p) { return productCard(p, label); }).join("");
        if (countEl) countEl.textContent = list.length + (list.length === 1 ? " product" : " products");
        $$(".reveal", grid).forEach(function (el) { el.classList.add("in"); });
        bindAddButtons(grid);
      }
      render();
    }).catch(function () {
      grid.innerHTML = '<div class="empty-state"><h3>Shop is unavailable</h3><p>Could not load products.</p></div>';
    });
  }

  /* ---------- product page ---------- */
  function initProduct() {
    var root = $("#product-detail");
    if (!root) return;
    var slug = new URLSearchParams(location.search).get("slug");
    loadJSON("/data/products.json").then(function (data) {
      var label = data.currencyLabel || "kr";
      var p = (data.products || []).find(function (x) { return x.slug === slug; });
      if (!p) {
        root.innerHTML = '<div class="empty-state"><h3>Product not found</h3><p>This product is not in the shop.</p><p><a class="text-link" href="/shop">Back to shop</a></p></div>';
        return;
      }
      document.title = p.name + " | Natasja Saad";
      var sale = p.compareAtPrice && p.compareAtPrice > p.price;
      root.innerHTML =
        '<div class="product-detail-media"><img src="' + esc(p.image) + '" alt="' + esc(p.name) + '"></div>' +
        '<div class="product-detail-info">' +
          (p.category ? '<div class="product-cat">' + esc(p.category) + "</div>" : "") +
          "<h1>" + esc(p.name) + "</h1>" +
          '<div class="price-row">' + priceHTML(p, label) + "</div>" +
          '<p class="product-desc">' + esc(p.description) + "</p>" +
          '<div class="qty-row">' +
            '<div class="qty" aria-label="Quantity">' +
              '<button type="button" data-qty="-1" aria-label="Decrease quantity">−</button>' +
              '<input id="qty-input" type="number" value="1" min="1" inputmode="numeric" aria-label="Quantity">' +
              '<button type="button" data-qty="1" aria-label="Increase quantity">+</button>' +
            "</div>" +
            '<button class="btn" type="button" id="add-to-bag">Add to bag</button>' +
          "</div>" +
          '<p class="form-note" id="product-note"></p>' +
          '<ul class="meta-list">' +
            (p.sku ? "<li><strong>SKU:</strong> " + esc(p.sku) + "</li>" : "") +
            "<li><strong>Orders:</strong> You send your order by email. We confirm stock and shipping by reply.</li>" +
            "<li><strong>Support:</strong> Every purchase supports the Estate of Natasja Saad.</li>" +
          "</ul>" +
          '<p style="margin-top:24px"><a class="text-link" href="/shop">← Back to shop</a></p>' +
        "</div>";

      var input = $("#qty-input");
      $$("[data-qty]", root).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var v = Math.max(1, (parseInt(input.value, 10) || 1) + parseInt(btn.getAttribute("data-qty"), 10));
          input.value = v;
        });
      });
      $("#add-to-bag").addEventListener("click", function () {
        addToCart(p.slug, input.value);
      });
    }).catch(function () {
      root.innerHTML = '<div class="empty-state"><h3>Product is unavailable</h3><p>Could not load the product.</p></div>';
    });
  }

  /* ---------- checkout page ---------- */
  function initCheckout() {
    var root = $("#checkout-root");
    if (!root) return;

    loadJSON("/data/products.json").then(function (data) {
      var products = data.products || [];
      var label = data.currencyLabel || "kr";

      function details() {
        return readCart().map(function (i) {
          var p = products.find(function (x) { return x.slug === i.slug; });
          if (!p) return null;
          return { product: p, qty: i.qty, line: p.price * i.qty };
        }).filter(Boolean);
      }

      function render() {
        var items = details();
        if (!items.length) {
          root.innerHTML =
            '<div class="empty-state">' +
              "<h3>Your bag is empty</h3>" +
              "<p>Find albums, the book, the poster and more in the shop.</p>" +
              '<a class="btn" href="/shop">Go to the shop</a>' +
            "</div>";
          updateCartCount();
          return;
        }
        var total = items.reduce(function (s, i) { return s + i.line; }, 0);
        var count = items.reduce(function (s, i) { return s + i.qty; }, 0);

        root.innerHTML =
          '<div class="checkout-layout">' +
            "<div>" +
              '<div class="cart-items">' +
                items.map(function (i) {
                  var p = i.product;
                  return (
                    '<div class="cart-item">' +
                      '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '">' +
                      "<div>" +
                        "<h4><a href=\"/product?slug=" + encodeURIComponent(p.slug) + '">' + esc(p.name) + "</a></h4>" +
                        '<div class="unit">' + money(p.price, label) + " each</div>" +
                        '<div class="qty">' +
                          '<button type="button" data-dec="' + esc(p.slug) + '" aria-label="Decrease quantity">−</button>' +
                          '<input type="number" min="1" value="' + i.qty + '" data-qty-for="' + esc(p.slug) + '" aria-label="Quantity for ' + esc(p.name) + '">' +
                          '<button type="button" data-inc="' + esc(p.slug) + '" aria-label="Increase quantity">+</button>' +
                        "</div>" +
                      "</div>" +
                      '<div><div class="line-total">' + money(i.line, label) + "</div>" +
                        '<button type="button" class="remove" data-remove="' + esc(p.slug) + '">Remove</button>' +
                      "</div>" +
                    "</div>"
                  );
                }).join("") +
              "</div>" +
              '<p><a class="text-link" href="/shop">← Continue shopping</a></p>' +
            "</div>" +
            "<div>" +
              '<div class="summary">' +
                '<div class="summary-row"><span>Items</span><span>' + count + "</span></div>" +
                '<div class="summary-row total"><span>Total</span><span>' + money(total, label) + "</span></div>" +
                '<p class="hint">Shipping is added when we confirm your order by email.</p>' +
              "</div>" +
              '<form class="form-card" id="order-form" style="margin-top:20px">' +
                "<h3>Delivery details</h3>" +
                '<div class="field-grid">' +
                  '<div class="field"><label for="o-first">First name *</label><input id="o-first" name="first" required autocomplete="given-name"></div>' +
                  '<div class="field"><label for="o-last">Last name *</label><input id="o-last" name="last" required autocomplete="family-name"></div>' +
                  '<div class="field full"><label for="o-email">Email *</label><input id="o-email" name="email" type="email" required autocomplete="email"></div>' +
                  '<div class="field full"><label for="o-address">Address *</label><input id="o-address" name="address" required autocomplete="street-address"></div>' +
                  '<div class="field"><label for="o-postal">Postal code *</label><input id="o-postal" name="postal" required autocomplete="postal-code"></div>' +
                  '<div class="field"><label for="o-city">City *</label><input id="o-city" name="city" required autocomplete="address-level2"></div>' +
                  '<div class="field full"><label for="o-country">Country *</label><input id="o-country" name="country" required autocomplete="country-name"></div>' +
                  '<div class="field full"><label for="o-note">Note (optional)</label><textarea id="o-note" name="note"></textarea></div>' +
                "</div>" +
                '<button class="btn btn-block" type="submit">Send order by email</button>' +
                '<p class="form-note" id="order-note"></p>' +
              "</form>" +
            "</div>" +
          "</div>";

        updateCartCount();

        $$("[data-inc]", root).forEach(function (b) {
          b.addEventListener("click", function () {
            var slug = b.getAttribute("data-inc");
            var cur = readCart().find(function (i) { return i.slug === slug; });
            setQty(slug, (cur ? cur.qty : 0) + 1);
            render();
          });
        });
        $$("[data-dec]", root).forEach(function (b) {
          b.addEventListener("click", function () {
            var slug = b.getAttribute("data-dec");
            var cur = readCart().find(function (i) { return i.slug === slug; });
            setQty(slug, (cur ? cur.qty : 0) - 1);
            render();
          });
        });
        $$("[data-remove]", root).forEach(function (b) {
          b.addEventListener("click", function () {
            removeFromCart(b.getAttribute("data-remove"));
            render();
          });
        });
        $$("[data-qty-for]", root).forEach(function (inp) {
          inp.addEventListener("change", function () {
            setQty(inp.getAttribute("data-qty-for"), inp.value);
            render();
          });
        });

        var form = $("#order-form");
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var note = $("#order-note");
          var f = new FormData(form);
          var get = function (k) { return (f.get(k) || "").toString().trim(); };
          if (!get("first") || !get("email") || !get("address") || !get("city") || !get("country")) {
            note.textContent = "Please fill in all required fields.";
            return;
          }
          var items = details();
          var sum = items.reduce(function (s, i) { return s + i.line; }, 0);
          var lines = items.map(function (i) {
            return "• " + i.product.name + " × " + i.qty + " — " + money(i.line, label);
          }).join("\n");
          var body =
            "Order from the Natasja website\n\n" +
            "ITEMS\n" + lines + "\n" +
            "TOTAL: " + money(sum, label) + " (shipping not included)\n\n" +
            "DELIVERY\n" +
            "Name: " + get("first") + " " + get("last") + "\n" +
            "Email: " + get("email") + "\n" +
            "Address: " + get("address") + "\n" +
            "Postal code: " + get("postal") + "\n" +
            "City: " + get("city") + "\n" +
            "Country: " + get("country") + "\n" +
            (get("note") ? "Note: " + get("note") + "\n" : "");
          openMail("New order — " + get("first") + " " + get("last"), body, note, "orderEmail");
        });
      }

      render();
      window.addEventListener("storage", function (e) { if (e.key === CART_KEY) render(); });
    }).catch(function () {
      root.innerHTML = '<div class="empty-state"><h3>Bag is unavailable</h3><p>Could not load the shop data.</p></div>';
    });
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
      $$(".reveal", root).forEach(function (el) { el.classList.add("in"); });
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
      $$(".reveal", grid).forEach(function (el) { el.classList.add("in"); });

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
      $$(".reveal", root).forEach(function (el) { el.classList.add("in"); });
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
      $$(".reveal", root).forEach(function (el) { el.classList.add("in"); });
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
    if (page === "news") initNews();
    if (page === "gallery") initGallery();
    if (page === "foundation") initFoundation();
    if (page === "shows") initShows();
  });
})();
