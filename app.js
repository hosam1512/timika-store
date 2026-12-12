const cfg = window.TIMIKA_CONFIG || {};
const configured = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

let db = null;
let products = [];
let cart = readCart();

const el = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("en-EG", { maximumFractionDigits: 0 });
const price = (n) => `${money.format(Number(n) || 0)} ج.م`;

function readCart() {
  try {
    const raw = JSON.parse(localStorage.getItem("timika_cart") || "[]");
    return Array.isArray(raw) ? raw.filter((l) => l && l.id && l.qty > 0) : [];
  } catch {
    return [];
  }
}
function saveCart() {
  localStorage.setItem("timika_cart", JSON.stringify(cart));
}

async function getDb() {
  if (!configured) return null;
  if (db) return db;
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  db = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: "timika-customer" },
  });
  return db;
}

async function loadProducts() {
  if (configured) {
    try {
      const client = await getDb();
      const { data, error } = await client
        .from("products")
        .select("id,name_ar,description_ar,short_desc,long_desc,price,image_url,images,category,stock,delivery_days")
        .eq("active", true)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      if (data && data.length) {
        return data.map((p) => ({
          id: p.id,
          name_ar: p.name_ar,
          description_ar: p.description_ar,
          short_desc: p.short_desc,
          long_desc: p.long_desc,
          price: p.price,
          image: p.image_url,
          images: Array.isArray(p.images) && p.images.length ? p.images : (p.image_url ? [p.image_url] : []),
          category: p.category || null,
          stock: p.stock,
          delivery_days: p.delivery_days,
        }));
      }
    } catch (err) {
      console.warn("تعذر القراءة من سوبا بيز، هنستخدم البيانات المحلية:", err);
    }
  }
  const res = await fetch("data/products.json", { cache: "no-cache" });
  return (await res.json()).filter((p) => p.active !== false);
}

const CATEGORIES = {
  home: "المنزل",
  electronics: "إلكترونيات",
  beauty: "الجمال",
  kids: "الأطفال",
  clothing: "ملابس",
};
let activeCat = (() => {
  const c = new URLSearchParams(location.search).get("cat");
  return c && ["home", "electronics", "beauty", "kids", "clothing"].includes(c) ? c : "all";
})();

function renderChips() {
  const bar = el("cat-bar");
  if (!bar) return;
  bar.innerHTML =
    `<button class="chip${activeCat === "all" ? " active" : ""}" type="button" data-cat="all">الكل</button>` +
    Object.entries(CATEGORIES)
      .map(([k, v]) => `<button class="chip${activeCat === k ? " active" : ""}" type="button" data-cat="${k}">${v}</button>`)
      .join("");
  bar.hidden = false;
  bar.querySelectorAll(".chip").forEach((b) => {
    b.addEventListener("click", () => {
      activeCat = b.dataset.cat;
      const u = new URL(location.href);
      if (activeCat === "all") u.searchParams.delete("cat"); else u.searchParams.set("cat", activeCat);
      history.replaceState(null, "", u);
      renderChips();
      renderProducts();
    });
  });
}

function renderProducts() {
  const grid = el("grid");
  grid.setAttribute("aria-busy", "false");
  grid.innerHTML = "";
  const list = activeCat === "all" ? products : products.filter((p) => p.category === activeCat);
  if (!list.length) {
    grid.innerHTML = '<p class="muted">مفيش منتجات في القسم ده دلوقتي.</p>';
    return;
  }
  for (const p of list) {
    const card = document.createElement("article");
    card.className = "card";
    card.innerHTML = `
      <div class="card-media">
        <img src="${p.image || (p.images && p.images[0]) || ""}" alt="${escapeHtml(p.name_ar)}" loading="lazy" width="900" height="900">
      </div>
      <div class="card-body">
        <h3 class="card-title">${escapeHtml(p.name_ar)}</h3>
        <p class="card-desc">${escapeHtml(p.short_desc || p.description_ar || "")}</p>
        <div class="card-foot">
          <span class="price">${price(p.price)}</span>
          <button class="add-btn" type="button" data-id="${p.id}">أضف للسلة</button>
        </div>
      </div>`;
    grid.appendChild(card);
  }
  grid.querySelectorAll(".add-btn").forEach((btn) => {
    btn.addEventListener("click", () => addToCart(btn.dataset.id, btn));
  });
  grid.querySelectorAll(".card").forEach((card) => {
    const id = card.querySelector(".add-btn").dataset.id;
    card.querySelector(".card-media").addEventListener("click", () => openProduct(id));
    card.querySelector(".card-title").addEventListener("click", () => openProduct(id));
  });
}

function escapeHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function addToCart(id, btn) {
  const p = products.find((x) => String(x.id) === String(id));
  const line = cart.find((l) => l.id === id);
  const inCart = line ? line.qty : 0;
  if (p && p.stock !== null && p.stock !== undefined && inCart + 1 > p.stock) {
    alert(p.stock > 0 ? `المتاح من "${p.name_ar}" ${p.stock} بس.` : `"${p.name_ar}" خلص من المخزون.`);
    return;
  }
  if (line) line.qty += 1;
  else cart.push({ id, qty: 1 });
  saveCart();
  renderCart();
  if (btn) {
    const old = btn.textContent;
    btn.textContent = "اتضاف ✓";
    btn.disabled = true;
    setTimeout(() => { btn.textContent = old; btn.disabled = false; }, 900);
  }
}

function cartLines() {
  return cart
    .map((l) => {
      const p = products.find((x) => String(x.id) === String(l.id));
      return p ? { ...p, qty: l.qty, lineTotal: p.price * l.qty } : null;
    })
    .filter(Boolean);
}

function cartTotal() {
  return cartLines().reduce((s, l) => s + l.lineTotal, 0);
}

function renderCart() {
  const box = el("cart-items");
  const lines = cartLines();
  const count = cart.reduce((s, l) => s + l.qty, 0);

  const badge = el("cart-count");
  badge.textContent = count;
  badge.hidden = count === 0;

  if (!lines.length) {
    box.innerHTML = '<p class="cart-empty">السلة فاضية لسه.</p>';
    el("cart-total").textContent = price(0);
    el("checkout-btn").disabled = true;
    return;
  }

  el("checkout-btn").disabled = false;
  box.innerHTML = "";
  for (const l of lines) {
    const row = document.createElement("div");
    row.className = "cart-line";
    row.innerHTML = `
      <img src="${l.image}" alt="" width="56" height="56" loading="lazy">
      <div class="cart-line-main">
        <p class="cart-line-title">${escapeHtml(l.name_ar)}</p>
        <p class="cart-line-price">${price(l.lineTotal)}</p>
        <div class="qty">
          <button type="button" data-act="dec" data-id="${l.id}" aria-label="تقليل">−</button>
          <span>${l.qty}</span>
          <button type="button" data-act="inc" data-id="${l.id}" aria-label="زيادة">+</button>
        </div>
      </div>
      <button class="remove" type="button" data-act="rm" data-id="${l.id}">مسح</button>`;
    box.appendChild(row);
  }
  box.querySelectorAll("button[data-act]").forEach((b) => {
    b.addEventListener("click", () => {
      const line = cart.find((l) => String(l.id) === String(b.dataset.id));
      if (!line) return;
      if (b.dataset.act === "inc") line.qty += 1;
      if (b.dataset.act === "dec") line.qty -= 1;
      if (b.dataset.act === "rm" || line.qty <= 0) {
        cart = cart.filter((l) => String(l.id) !== String(b.dataset.id));
      }
      saveCart();
      renderCart();
    });
  });
  el("cart-total").textContent = price(cartTotal());
}

let sheetProduct = null;
function openProduct(id) {
  const p = products.find((x) => String(x.id) === String(id));
  if (!p) return;
  sheetProduct = p;
  el("p-title").textContent = p.name_ar;
  const gal = Array.isArray(p.images) && p.images.length ? p.images : (p.image ? [p.image] : []);
  el("p-img").src = gal[0] || p.image || "";
  el("p-img").alt = p.name_ar;
  const thumbs = el("p-thumbs");
  if (thumbs) {
    thumbs.innerHTML = gal.map((u, i) => `<button class="p-thumb${i === 0 ? " active" : ""}" type="button" data-img="${escapeHtml(u)}"><img src="${escapeHtml(u)}" alt="" loading="lazy"></button>`).join("");
    thumbs.hidden = gal.length < 2;
    thumbs.querySelectorAll("[data-img]").forEach((b) => {
      b.addEventListener("click", () => {
        el("p-img").src = b.dataset.img;
        thumbs.querySelectorAll(".p-thumb").forEach((x) => x.classList.toggle("active", x === b));
      });
    });
  }
  el("p-desc").textContent = p.long_desc || p.description_ar || "";
  el("p-price").textContent = price(p.price);
  const stockLine = p.stock === null || p.stock === undefined
    ? "متوفر"
    : (p.stock > 0 ? `متوفر: ${p.stock}` : "خلص من المخزون");
  el("p-stock").textContent = stockLine;
  el("p-stock").hidden = stockLine === "";
  el("p-delivery").textContent = p.delivery_days ? `التوصيل خلال ${p.delivery_days} أيام` : "";
  el("p-add").disabled = p.stock !== null && p.stock !== undefined && p.stock <= 0;
  openPanel(el("product"));
}

/* ---------- payment ---------- */
const methodLabels = { vodafone: "فودافون كاش", instapay: "انستاباي", cod: "الدفع عند الاستلام" };
let payInfo = {};

function currentMethod() {
  const r = document.querySelector('input[name="method"]:checked');
  return r ? r.value : "vodafone";
}

function codFee(subtotal) {
  const raw = Math.round(subtotal * 0.03);
  return Math.min(50, Math.max(10, raw));
}

function renderPayNumber() {
  const m = currentMethod();
  const cod = m === "cod";
  el("prepaid-box").hidden = cod;
  const v = payInfo[m];
  el("pay-number").textContent = v || "هيتحدد لما نكلمك";
  el("pay-note").textContent = cod
    ? "هتدفع للمندوب عند الاستلام، ومصاريف الخدمة بتتضاف على الإجمالي فوق."
    : "حوّل المبلغ على الرقم اللي فوق، وارفع صورة التحويل، وطلبك بيتنفذ الأول.";
  renderSummary();
}

function renderSummary() {
  const sub = cartTotal();
  const fee = currentMethod() === "cod" ? codFee(sub) : 0;
  el("sum-subtotal").textContent = price(sub);
  el("cod-line").hidden = fee === 0;
  el("sum-cod").textContent = price(fee);
  el("sum-total").textContent = price(sub + fee);
}

async function loadSettings() {
  if (!configured) return;
  try {
    const client = await getDb();
    const { data } = await client.from("settings").select("vodafone,instapay,bank").limit(1);
    if (data && data[0]) {
      payInfo = data[0];
      renderPayNumber();
    }
  } catch (err) {
    console.warn("تعذر تحميل بيانات الدفع:", err);
  }
}

document.querySelectorAll('input[name="method"]').forEach((r) => {
  r.addEventListener("change", renderPayNumber);
});

/* ---------- panels ---------- */
const overlay = el("overlay");
function openPanel(node) {
  overlay.hidden = false;
  requestAnimationFrame(() => overlay.classList.add("show"));
  node.classList.add("open");
  node.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}
function closePanels() {
  overlay.classList.remove("show");
  setTimeout(() => { overlay.hidden = true; }, 200);
  document.querySelectorAll(".drawer.open,.modal.open").forEach((n) => {
    n.classList.remove("open");
    n.setAttribute("aria-hidden", "true");
  });
  document.body.style.overflow = "";
}

el("cart-btn").addEventListener("click", () => openPanel(el("cart")));
el("cart-close").addEventListener("click", closePanels);
el("checkout-close").addEventListener("click", closePanels);
el("product-close").addEventListener("click", closePanels);
el("p-add").addEventListener("click", () => {
  if (!sheetProduct) return;
  addToCart(sheetProduct.id, null);
  closePanels();
  openPanel(el("cart"));
});
el("done-close").addEventListener("click", closePanels);
overlay.addEventListener("click", closePanels);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanels(); });

el("checkout-btn").addEventListener("click", () => {
  el("cart").classList.remove("open");
  el("cart").setAttribute("aria-hidden", "true");
  renderSummary();
  openPanel(el("checkout"));
});

/* ---------- order ---------- */
function newOrderNo() {
  const rnd = crypto.getRandomValues(new Uint32Array(1))[0] % 100000;
  return "TM-" + String(rnd).padStart(5, "0");
}

el("order-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const errBox = el("form-error");
  errBox.hidden = true;

  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  const lines = cartLines();
  if (!lines.length) return;

  const fd = new FormData(form);
  const method = currentMethod();
  const proofFile = el("proof").files[0];
  if (method !== "cod" && !proofFile) {
    errBox.textContent = "لازم ترفع صورة التحويل عشان نقدر نأكد الطلب.";
    errBox.hidden = false;
    return;
  }
  const order = {
    order_no: newOrderNo(),
    customer_name: String(fd.get("customer_name") || "").trim(),
    phone: String(fd.get("phone") || "").trim(),
    email: String(fd.get("email") || "").trim(),
    city: String(fd.get("city") || "").trim(),
    address: String(fd.get("address") || "").trim(),
    notes: String(fd.get("notes") || "").trim(),
    items: lines.map((l) => ({
      id: l.id, name: l.name_ar, price: l.price, qty: l.qty,
    })),
    total: cartTotal(),
    method: methodLabels[method],
    cod_fee: method === "cod" ? codFee(cartTotal()) : 0,
    total: cartTotal() + (method === "cod" ? codFee(cartTotal()) : 0),
    is_priority: method !== "cod",
    status: "new",
  };

  const btn = el("submit-order");
  btn.disabled = true;
  btn.textContent = "بيتبعت…";

  try {
    if (configured) {
      const client = await getDb();
      if (proofFile) {
        const ext = (proofFile.name.split(".").pop() || "jpg").toLowerCase().slice(0, 5);
        const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await client.storage.from("payment-proofs").upload(path, proofFile, {
          cacheControl: "3600",
          upsert: false,
          contentType: proofFile.type || "image/jpeg",
        });
        if (upErr) throw upErr;
        order.proof_path = path;
      }
      const { error } = await client.from("orders").insert(order);
      if (error) throw error;
    } else {
      const all = JSON.parse(localStorage.getItem("timika_orders") || "[]");
      all.push({ ...order, created_at: new Date().toISOString() });
      localStorage.setItem("timika_orders", JSON.stringify(all));
    }

    // الحساب بيتعمل تلقائيًا من نفس الفورم، من غير أي خطوة زيادة ولا باسورد
    let accountState = "";
    if (configured && !currentUser) {
      try {
        const made = await ensureCustomerAccount({
          email: order.email,
          name: order.customer_name,
          phone: order.phone,
          city: order.city,
          address: order.address,
        });
        accountState = made === "created" ? "created" : made === "existing" ? "existing" : "failed";
      } catch (accErr) {
        console.warn("تعذر إنشاء الحساب:", accErr);
        accountState = "failed";
      }
    }

    // نسجّل الطلب في حساب العميل كمان (لو داخل بحسابه)
    try { await recordCustomerOrder(order); }
    catch (fbErr) { console.warn("تعذر تسجيل الطلب في حساب العميل:", fbErr); }

    const note = el("account-note");
    if (note) {
      const notes = {
        created: `عملنالك حساب على ${order.email}. عيّن كلمة سر من صفحة الدخول في أي وقت عشان تتابع طلبك وتشوف طلباتك القديمة.`,
        existing: `الإيميل ${order.email} مسجل عندنا قبل كده. ادخل بحسابك أو عيّن كلمة سر من صفحة الدخول عشان تشوف الطلب في حسابك.`,
        failed: "مقدرناش نعمل الحساب تلقائيًا، لكن طلبك مسجل ووصلنا. كلمنا على نفس الصفحة لو محتاج تتابعه من حسابك.",
      };
      note.textContent = notes[accountState] || "";
      note.hidden = !note.textContent;
    }

    el("order-no").textContent = order.order_no;
    cart = [];
    saveCart();
    renderCart();
    form.reset();
    el("checkout").classList.remove("open");
    el("checkout").setAttribute("aria-hidden", "true");
    openPanel(el("done"));
  } catch (err) {
    console.error(err);
    const msg = String(err && err.message ? err.message : "");
    errBox.textContent = msg.includes("الكمية المطلوبة")
      ? msg
      : "حصلت مشكلة وإحنا بنسجل الطلب. جرب تاني، أو كلمنا على نفس الصفحة.";
    errBox.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "تأكيد الطلب";
  }
});


/* ---------- حساب العميل (فايربيز) ---------- */
let fbCache = null;
let currentUser = null;

async function firebaseSession() {
  if (fbCache) return fbCache;
  try {
    const mod = await import("./auth-common.js?v=2");
    const fb = await mod.initFirebase();
    if (!fb) return null;
    fbCache = fb;
    fb.authMod.onAuthStateChanged(fb.auth, (u) => {
      currentUser = u;
      if (u) prefillCheckout();
    });
    return fb;
  } catch (err) {
    console.warn("تعذر تشغيل حسابات فايربيز:", err);
    return null;
  }
}

async function prefillCheckout() {
  if (!currentUser || !fbCache) return;
  try {
    const mod = await import("./auth-common.js?v=2");
    const p = await mod.loadProfile(fbCache.fsMod, fbCache.db, currentUser);
    if (!p) return;
    const form = document.querySelector('#checkout form');
    if (!form) return;
    const setIfEmpty = (name, val) => {
      const f = form.querySelector(`[name=${name}]`);
      if (f && !f.value && val) {
        f.value = val;
        f.dispatchEvent(new Event("input", { bubbles: true }));
      }
    };
    setIfEmpty("customer_name", p.name);
    setIfEmpty("phone", p.phone);
    setIfEmpty("city", p.city);
    setIfEmpty("address", p.address);
  } catch (err) {
    console.warn(err);
  }
}

async function ensureCustomerAccount(data) {
  const fb = await firebaseSession();
  if (!fb || !data.email) return null;
  const mod = await import("./auth-common.js?v=2");
  const { createUserWithEmailAndPassword } = fb.authMod;
  try {
    const cred = await createUserWithEmailAndPassword(fb.auth, data.email, randomPassword());
    await mod.saveProfile(fb.fsMod, fb.db, cred.user, {
      name: data.name, phone: data.phone, city: data.city, address: data.address,
    });
    currentUser = cred.user;
    return "created";
  } catch (err) {
    if (err && err.code === "auth/email-already-in-use") return "existing";
    throw err;
  }
}

function randomPassword() {
  const a = new Uint8Array(24);
  crypto.getRandomValues(a);
  return Array.from(a).map((b) => b.toString(36)).join("").slice(0, 28) + "Aa9!";
}

async function recordCustomerOrder(order) {
  const fb = await firebaseSession();
  if (!fb || !currentUser) return false;
  const { collection, addDoc, serverTimestamp } = fb.fsMod;
  await addDoc(collection(fb.db, "orders"), {
    uid: currentUser.uid,
    email: currentUser.email || "",
    order_no: order.order_no,
    customer_name: order.customer_name,
    phone: order.phone,
    email: order.email || "",
    city: order.city,
    address: order.address,
    notes: order.notes || "",
    items: order.items,
    total: order.total,
    cod_fee: order.cod_fee || 0,
    method: order.method,
    status: "new",
    created_at: serverTimestamp(),
  });
  return true;
}

/* ---------- boot ---------- */
el("year").textContent = new Date().getFullYear();
if (!configured) el("demo-banner").hidden = false;

renderCart();
loadSettings();
firebaseSession();
loadProducts()
  .then((list) => {
    products = list;
    renderChips();
    renderProducts();
    renderCart();
    el("products-note").textContent = configured ? "" : "منتجات تجريبية للعرض";
  })
  .catch((err) => {
    console.error(err);
    el("grid").innerHTML = '<p class="muted">تعذر تحميل المنتجات. جرب تحديث الصفحة.</p>';
  });
