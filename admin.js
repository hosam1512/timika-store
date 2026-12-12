const cfg = window.TIMIKA_CONFIG || {};
const configured = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
const el = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("en-EG", { maximumFractionDigits: 0 });
const price = (n) => `${money.format(Number(n) || 0)} ج.م`;

let db = null;
let currentTab = "orders";

const STATUS = {
  new: "جديد",
  confirmed: "متأكد",
  shipped: "اتشحن",
  delivered: "اتسلم",
  cancelled: "ملغي",
};

const CATEGORIES = {
  home: "المنزل",
  electronics: "إلكترونيات",
  beauty: "الجمال",
  kids: "الأطفال",
  clothing: "ملابس",
};

// تحويل أي اسم فئة (عربي أو إنجليزي) للكود اللي بنخزنه
function normCategory(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return null;
  if (CATEGORIES[s]) return s;
  const ar = {
    "المنزل": "home", "منزل": "home", "أدوات منزلية": "home", "ادوات منزلية": "home", "home": "home",
    "إلكترونيات": "electronics", "الكترونيات": "electronics", "electronics": "electronics", "تكنولوجيا": "electronics",
    "الجمال": "beauty", "جمال": "beauty", "بيوتي": "beauty", "beauty": "beauty", "العناية": "beauty", "عناية": "beauty",
    "الأطفال": "kids", "اطفال": "kids", "kids": "kids", "ألعاب": "kids", "العاب": "kids",
    "ملابس": "clothing", "clothing": "clothing", "أزياء": "clothing", "ازياء": "clothing", "clothes": "clothing",
  };
  return ar[s] || null;
}

function imagesOf(p) {
  const arr = Array.isArray(p && p.images) ? p.images.filter(Boolean) : [];
  if (arr.length) return arr;
  return p && p.image_url ? [p.image_url] : [];
}

async function getDb() {
  if (db) return db;
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  db = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  return db;
}

function escapeHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function table(headers, rows, emptyText) {
  if (!rows.length) return `<p class="empty">${emptyText}</p>`;
  const head = headers.map((h) => `<th>${h}</th>`).join("");
  const body = rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

const views = {
  async orders() {
    const client = await getDb();
    const { data, error } = await client
      .from("orders")
      .select("id,order_no,customer_name,phone,email,city,address,items,total,status,method,proof_path,is_priority,cod_fee,created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return table(
      ["رقم الطلب", "العميل", "الموبايل", "المنتجات", "الإجمالي", "الدفع", "الحالة", "التاريخ"],
      (data || []).map((o) => [
        `<strong>${escapeHtml(o.order_no)}</strong>`,
        escapeHtml(o.customer_name) + `<br><span class="muted small">${escapeHtml(o.city || "")} · ${escapeHtml(o.address)}</span>` +
          (o.email ? `<br><a class="muted small" href="mailto:${escapeHtml(o.email)}" dir="ltr">${escapeHtml(o.email)}</a>` : ""),
        `<a href="tel:${escapeHtml(o.phone)}" dir="ltr">${escapeHtml(o.phone)}</a>`,
        (Array.isArray(o.items) ? o.items : []).map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join("<br>"),
        price(o.total) + (Number(o.cod_fee) > 0 ? `<br><span class="muted small">منها ${price(o.cod_fee)} رسوم</span>` : ""),
        escapeHtml(o.method || "—") +
          (o.proof_path
            ? `<br><button class="linkish" data-proof="${escapeHtml(o.proof_path)}">الإيصال</button>`
            : ""),
        `<select class="status-select" data-order="${o.id}">` +
          Object.entries(STATUS).map(([k, v]) =>
            `<option value="${k}"${k === o.status ? " selected" : ""}>${v}</option>`
          ).join("") +
          `</select>` +
          (o.is_priority ? ' <span class="badge priority">مدفوع مقدماً</span>' : ' <span class="badge cod">عند الاستلام</span>'),
        new Date(o.created_at).toLocaleDateString("ar-EG") +
          `<br><button class="linkish danger" data-del-order="${o.id}" data-no="${escapeHtml(o.order_no)}">حذف</button>`,
      ]),
      "مفيش طلبات لسه."
    );
  },

  async products() {
    const client = await getDb();
    const { data, error } = await client
      .from("products")
      .select("id,name_ar,price,cost,stock,image_url,images,category,code,active")
      .order("sort_order", { ascending: true })
      .limit(100);
    if (error) throw error;
    const rows = (data || []).map((p) => [
      escapeHtml(p.name_ar) + (p.code ? `<br><span class="muted small" dir="ltr">${escapeHtml(p.code)}</span>` : ""),
      p.category ? escapeHtml(CATEGORIES[p.category] || p.category) : '<span class="muted">بدون</span>',
      String(imagesOf(p).length) + " صورة",
      p.stock === null || p.stock === undefined ? '<span class="muted">مش متتبع</span>' : p.stock,
      price(p.cost),
      price(p.price),
      price(p.price - p.cost),
      `<button class="linkish" data-edit="${p.id}">تعديل</button>`,
    ]);
    return `
      <div class="admin-actions">
        <button class="btn" type="button" id="add-product">إضافة منتج</button>
        <label class="btn file-btn">استيراد CSV
          <input type="file" id="csv-input" accept=".csv,text/csv" hidden>
        </label>
        <span id="csv-result" class="muted small"></span>
      </div>
      <p class="muted small">الملف: الأعمدة name, price, cost, category, image — سطر لكل منتج.</p>
      ${table(["المنتج", "الفئة", "الصور", "المخزون", "التكلفة", "السعر", "المكسب", ""], rows, "مفيش منتجات.")}
      <div class="import-box">
        <h3>استيراد دفعة منتجات (JSON + صور)</h3>
        <p class="muted small">
          ملف JSON فيه لستة منتجات، وصور بأسماء بتبدأ بكود المنتج. الاستيراد بيحدّث المنتج لو الكود موجود،
          وبيسيب الصور القديمة لو مفيش صور جديدة للكود ده.
        </p>
        <label>ملف JSON<input type="file" id="json-input" accept=".json,application/json"></label>
        <label>صور المنتجات (تقدر تختار كل الصور مرة واحدة)<input type="file" id="images-input" accept="image/*" multiple></label>
        <button class="btn primary" type="button" id="run-import">ابدأ الاستيراد</button>
        <pre id="import-log" class="import-log" hidden></pre>
      </div>
      <div id="product-form-wrap"></div>`;
  },

  async customers() {
    const client = await getDb();
    const { data, error } = await client
      .from("orders")
      .select("customer_name,phone,email,total,status,created_at")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    const map = new Map();
    for (const o of data || []) {
      const key = (o.email || "").toLowerCase() || o.phone || o.customer_name;
      if (!key) continue;
      const row = map.get(key) || {
        name: o.customer_name, phone: o.phone, email: o.email || "",
        orders: 0, total: 0, first: o.created_at, last: o.created_at,
      };
      row.orders += 1;
      row.total += Number(o.total) || 0;
      if (new Date(o.created_at) > new Date(row.last)) row.last = o.created_at;
      if (new Date(o.created_at) < new Date(row.first)) row.first = o.created_at;
      if (!row.email && o.email) row.email = o.email;
      map.set(key, row);
    }
    const rows = [...map.values()].sort((a, b) => new Date(b.last) - new Date(a.last)).map((c) => [
      `<strong>${escapeHtml(c.name)}</strong>${c.email ? `<br><a class="muted small" href="mailto:${escapeHtml(c.email)}" dir="ltr">${escapeHtml(c.email)}</a>` : '<br><span class="muted small">بدون إيميل</span>'}`,
      `<a href="tel:${escapeHtml(c.phone)}" dir="ltr">${escapeHtml(c.phone)}</a>`,
      String(c.orders),
      price(c.total),
      new Date(c.first).toLocaleDateString("ar-EG"),
      new Date(c.last).toLocaleDateString("ar-EG"),
    ]);
    return table(
      ["العميل", "الموبايل", "عدد الطلبات", "إجمالي الشراء", "أول طلب", "آخر طلب"],
      rows,
      "مفيش عملاء لسه."
    );
  },

  async suppliers() {
    const client = await getDb();
    const { data, error } = await client
      .from("suppliers")
      .select("store_name,owner_name,phone,email,city,category,status,created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return table(
      ["المتجر", "صاحبه", "الموبايل", "المحافظة", "النوع", "الحالة", "التاريخ"],
      (data || []).map((s) => [
        `<strong>${escapeHtml(s.store_name)}</strong>` + (s.email ? `<br><span class="muted small" dir="ltr">${escapeHtml(s.email)}</span>` : ""),
        escapeHtml(s.owner_name),
        `<a href="tel:${escapeHtml(s.phone)}" dir="ltr">${escapeHtml(s.phone)}</a>`,
        escapeHtml(s.city || "—"),
        escapeHtml(s.category || "—"),
        `<span class="badge ${escapeHtml(s.status)}">${escapeHtml(s.status)}</span>`,
        new Date(s.created_at).toLocaleDateString("ar-EG"),
      ]),
      "مفيش موردين مسجلين لسه."
    );
  },

  async supplierProducts() {
    const client = await getDb();
    const { data, error } = await client
      .from("supplier_products")
      .select("name_ar,price,image_url,status,created_at,suppliers(store_name)")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return table(
      ["المنتج", "المتجر", "السعر", "الحالة", "التاريخ"],
      (data || []).map((p) => [
        escapeHtml(p.name_ar),
        escapeHtml(p.suppliers ? p.suppliers.store_name : "—"),
        price(p.price),
        `<span class="badge ${escapeHtml(p.status)}">${escapeHtml(p.status)}</span>`,
        new Date(p.created_at).toLocaleDateString("ar-EG"),
      ]),
      "مفيش منتجات موردين لسه."
    );
  },

  async settings() {
    const client = await getDb();
    const { data, error } = await client.from("settings").select("*").limit(1);
    if (error) throw error;
    const s = (data && data[0]) || {};
    return `
      <form id="settings-form" class="form" style="max-width:520px">
        <label>فودافون كاش
          <input name="vodafone" dir="ltr" value="${escapeHtml(s.vodafone || "")}" placeholder="01xxxxxxxxx">
        </label>
        <label>انستاباي
          <input name="instapay" dir="ltr" value="${escapeHtml(s.instapay || "")}" placeholder="name@instapay">
        </label>
        <label>تحويل بنكي
          <input name="bank" value="${escapeHtml(s.bank || "")}" placeholder="اسم البنك — رقم الحساب — اسم صاحب الحساب">
        </label>
        <button class="btn primary" type="submit">حفظ</button>
        <p id="settings-msg" class="muted small" hidden></p>
      </form>`;
  },
};

async function renderTab(tab) {
  currentTab = tab;
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const wrap = el("table-wrap");
  wrap.innerHTML = '<p class="empty">بيتحمّل…</p>';
  try {
    wrap.innerHTML = await views[tab]();
    wireTab(tab);
  } catch (err) {
    console.error(err);
    wrap.innerHTML = `<p class="empty">تعذر التحميل: ${escapeHtml(err.message || "خطأ")}</p>`;
  }
}

function wireTab(tab) {
  const wrap = el("table-wrap");

  if (tab === "password") { wirePassword(); return; }

  wrap.querySelectorAll("[data-order]").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const client = await getDb();
      const { error } = await client.from("orders").update({ status: sel.value }).eq("id", sel.dataset.order);
      if (error) { alert("تعذر تغيير الحالة: " + error.message); return; }
      sel.classList.add("saved");
      setTimeout(() => sel.classList.remove("saved"), 1200);
    });
  });

  wrap.querySelectorAll("[data-del-order]").forEach((b) => {
    b.addEventListener("click", async () => {
      const no = b.dataset.no;
      if (!confirm(`تحذف الطلب ${no} نهائي؟ مش هينفع ترجعه.`)) return;
      const client = await getDb();
      const { error } = await client.from("orders").delete().eq("id", b.dataset.delOrder);
      if (error) { alert("تعذر الحذف: " + error.message); return; }
      b.closest("tr").remove();
    });
  });

  wrap.querySelectorAll("[data-proof]").forEach((b) => {
    b.addEventListener("click", async () => {
      const client = await getDb();
      const { data, error } = await client.storage.from("payment-proofs").createSignedUrl(b.dataset.proof, 120);
      if (error) { alert("تعذر فتح الإيصال: " + error.message); return; }
      window.open(data.signedUrl, "_blank");
    });
  });

  if (tab === "products") {
    wrap.querySelectorAll("[data-edit]").forEach((b) => {
      b.addEventListener("click", () => openProductForm(b.dataset.edit));
    });
    el("add-product").addEventListener("click", () => openProductForm(null));
    el("csv-input").addEventListener("change", importCsv);
    el("run-import").addEventListener("click", runImport);
  }

  if (tab === "settings") {
    el("settings-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      const client = await getDb();
      const payload = {
        vodafone: f.vodafone.value.trim() || null,
        instapay: f.instapay.value.trim() || null,
        bank: f.bank.value.trim() || null,
      };
      const { error } = await client.from("settings").update(payload).eq("id", 1);
      const msg = el("settings-msg");
      msg.hidden = false;
      msg.textContent = error ? "تعذر الحفظ: " + error.message : "اتحفظ.";
    });
  }
}

async function openProductForm(id) {
  const client = await getDb();
  let p = { name_ar: "", price: "", cost: "", image_url: "", images: [], category: null, code: "", active: true, stock: null, short_desc: "", long_desc: "", delivery_days: 3 };
  if (id) {
    const { data } = await client.from("products").select("*").eq("id", id).single();
    if (data) p = data;
  }
  let gallery = imagesOf(p);
  const wrap = el("product-form-wrap");
  wrap.innerHTML = `
    <form id="product-form" class="form" style="max-width:560px;margin-top:18px">
      <h3 style="margin:0;font-size:.95rem">${id ? "تعديل منتج" : "منتج جديد"}</h3>
      <div class="two">
        <label>كود المنتج (كود المورد)<input name="code" dir="ltr" value="${escapeHtml(p.code || "")}"></label>
        <label>الفئة
          <select name="category">
            <option value="">بدون فئة</option>
            ${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}"${p.category === k ? " selected" : ""}>${v}</option>`).join("")}
          </select>
        </label>
      </div>
      <label>اسم المنتج<input name="name_ar" value="${escapeHtml(p.name_ar)}" required></label>
      <label>وصف قصير (بيظهر تحت الاسم)<input name="short_desc" value="${escapeHtml(p.short_desc || "")}"></label>
      <label>وصف طويل (بيظهر في صفحة المنتج)<textarea name="long_desc" rows="3">${escapeHtml(p.long_desc || "")}</textarea></label>
      <div class="two">
        <label>التكلفة (ج.م)<input name="cost" type="number" min="0" step="1" value="${p.cost ?? ""}"></label>
        <label>سعر البيع (ج.م)<input name="price" type="number" min="0" step="1" value="${p.price ?? ""}" required></label>
      </div>
      <div class="two">
        <label>المخزون (سيبه فاضي لو مش متتبع)<input name="stock" type="number" min="0" step="1" value="${p.stock ?? ""}"></label>
        <label>مدة التوصيل (أيام)<input name="delivery_days" type="number" min="0" step="1" value="${p.delivery_days ?? 3}"></label>
      </div>
      <label>صور المنتج (تقدر تختار كذا صورة مرة واحدة)
        <input type="file" id="image-file" accept="image/*" multiple>
      </label>
      <p class="muted small" id="image-status">${gallery.length ? gallery.length + " صورة محفوظة" : "مفيش صور لسه"}</p>
      <div id="gallery" class="gallery"></div>
      <label>أو لينك صورة<input name="image_url" dir="ltr" value="${escapeHtml(p.image_url || "")}"></label>
      <div style="display:flex;gap:8px">
        <button class="btn primary" type="submit">حفظ</button>
        ${id ? '<button class="btn" type="button" id="del-product">حذف</button>' : ""}
        <button class="btn" type="button" id="cancel-product">إلغاء</button>
      </div>
      <p id="product-msg" class="muted small" hidden></p>
    </form>`;

  function renderGallery() {
    const box = el("gallery");
    if (!box) return;
    box.innerHTML = gallery.map((u, i) => `
      <figure class="thumb">
        <img src="${escapeHtml(u)}" alt="" loading="lazy">
        ${i === 0 ? '<span class="thumb-tag">الرئيسية</span>' : ""}
        <button type="button" class="thumb-rm" data-rm="${escapeHtml(u)}" aria-label="شيل الصورة">✕</button>
      </figure>`).join("");
    box.querySelectorAll("[data-rm]").forEach((b) => {
      b.addEventListener("click", () => {
        gallery = gallery.filter((u) => u !== b.dataset.rm);
        el("image-status").textContent = gallery.length ? gallery.length + " صورة" : "مفيش صور";
        renderGallery();
      });
    });
  }
  renderGallery();

  el("cancel-product").addEventListener("click", () => { wrap.innerHTML = ""; });

  el("image-file").addEventListener("change", async (ev) => {
    const files = [...ev.target.files];
    if (!files.length) return;
    const status = el("image-status");
    let done = 0;
    for (const file of files) {
      status.textContent = `بيرفع ${done + 1} من ${files.length}…`;
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().slice(0, 5);
      const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await client.storage.from("product-images").upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type || "image/jpeg",
      });
      if (error) { status.textContent = "تعذر الرفع: " + error.message; return; }
      const { data } = client.storage.from("product-images").getPublicUrl(path);
      gallery.push(data.publicUrl);
      done++;
      renderGallery();
    }
    status.textContent = `${gallery.length} صورة جاهزة — متنساش تضغط حفظ`;
  });

  if (id) {
    el("del-product").addEventListener("click", async () => {
      if (!confirm("تحذف المنتج ده؟")) return;
      const { error } = await client.from("products").delete().eq("id", id);
      if (error) { alert("تعذر الحذف: " + error.message); return; }
      renderTab("products");
    });
  }
  el("product-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const stockRaw = f.stock.value.trim();
    const linkUrl = f.image_url.value.trim();
    if (linkUrl && !gallery.includes(linkUrl)) gallery.unshift(linkUrl);
    const payload = {
      code: f.code.value.trim() || null,
      category: normCategory(f.category.value),
      name_ar: f.name_ar.value.trim(),
      short_desc: f.short_desc.value.trim() || null,
      long_desc: f.long_desc.value.trim() || null,
      cost: Number(f.cost.value) || 0,
      price: Number(f.price.value) || 0,
      stock: stockRaw === "" ? null : Number(stockRaw),
      delivery_days: Number(f.delivery_days.value) || 3,
      images: gallery,
      image_url: gallery[0] || null,
      active: true,
    };
    const q = id
      ? client.from("products").update(payload).eq("id", id)
      : client.from("products").insert(payload);
    const { error } = await q;
    const msg = el("product-msg");
    msg.hidden = false;
    if (error) { msg.textContent = "تعذر الحفظ: " + error.message; return; }
    renderTab("products");
  });
}

async function importCsv(e) {
  const file = e.target.files[0];
  if (!file) return;
  const out = el("csv-result");
  const text = await file.text();
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) { out.textContent = "الملف فاضي."; return; }

  const header = lines[0].toLowerCase();
  const hasHeader = /name|price|cost/.test(header);
  const rows = (hasHeader ? lines.slice(1) : lines).map((line) => {
    const cells = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    return {
      name_ar: cells[0],
      price: Number(cells[1]) || 0,
      cost: Number(cells[2]) || 0,
      description_ar: cells[3] || null,
      image_url: cells[4] || null,
      active: true,
    };
  }).filter((r) => r.name_ar && r.price > 0);

  if (!rows.length) { out.textContent = "مفيش صفوف صالحة. تأكد إن أول عمود اسم المنتج والتاني السعر."; return; }

  const client = await getDb();
  const { error } = await client.from("products").insert(rows);
  if (error) { out.textContent = "تعذر الاستيراد: " + error.message; return; }
  out.textContent = `اتضاف ${rows.length} منتج.`;
  renderTab("products");
}

function pickField(obj, keys) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== "") return obj[k];
  }
  return null;
}

async function runImport() {
  const log = el("import-log");
  log.hidden = false;
  log.textContent = "";
  const say = (m) => { log.textContent += m + "\n"; };
  const jsonFile = el("json-input").files[0];
  if (!jsonFile) { say("اختار ملف JSON الأول."); return; }
  let raw;
  try { raw = JSON.parse(await jsonFile.text()); }
  catch (err) { say("الملف مش JSON صالح: " + err.message); return; }
  const list = Array.isArray(raw) ? raw : (raw.products || raw.items || raw.data || []);
  if (!Array.isArray(list) || !list.length) { say("مفيش منتجات في الملف."); return; }

  const client = await getDb();
  const btn = el("run-import");
  btn.disabled = true;
  const files = [...el("images-input").files].sort((a, b) => a.name.localeCompare(b.name, "en"));

  const items = list.map((r) => {
    const stockRaw = pickField(r, ["stock", "quantity", "qty", "available"]);
    return {
      code: String(pickField(r, ["code", "sku", "product_code", "id"]) || "").trim(),
      name_ar: String(pickField(r, ["name_ar", "name", "title", "arabic_name", "product_name"]) || "").trim(),
      category: normCategory(pickField(r, ["category", "cat", "type", "category_ar", "الفئة"])),
      cost: Number(pickField(r, ["cost", "cost_price", "purchase_price", "supplier_price"]) || 0),
      price: Number(pickField(r, ["price", "selling_price", "sale_price", "sell_price", "price_egp"]) || 0),
      stock: stockRaw === null ? null : Number(stockRaw),
      long_desc: pickField(r, ["description_ar", "description", "long_desc", "long_description", "desc", "details"]),
      short_desc: pickField(r, ["short_desc", "short_description", "summary"]),
      images: [],
    };
  }).filter((it) => it.name_ar);

  say(`الملف فيه ${list.length} سطر، ${items.length} منهم باسم صالح، و${files.length} صورة.`);
  const noPrice = items.filter((it) => !(it.price > 0)).map((it) => it.code || it.name_ar);
  if (noPrice.length) say("منتجات من غير سعر بيع (هتتدخل بسعر صفر، راجعها): " + noPrice.join(", "));

  // توزيع الصور على المنتجات بكود المنتج في أول اسم الملف
  const byCode = items.filter((it) => it.code).slice().sort((a, b) => b.code.length - a.code.length);
  let uploaded = 0, unmatched = [];
  for (const file of files) {
    const base = file.name.replace(/\.[^.]+$/, "");
    const owner = byCode.find((it) => base === it.code || base.startsWith(it.code + "-") || base.startsWith(it.code + "_") || base.startsWith(it.code + " "));
    if (!owner) { unmatched.push(file.name); continue; }
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().slice(0, 5);
    const path = `products/${owner.code}/${uploaded + 1}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const { error } = await client.storage.from("product-images").upload(path, file, {
      cacheControl: "3600", upsert: false, contentType: file.type || "image/jpeg",
    });
    if (error) { say(`تعذر رفع ${file.name}: ${error.message}`); continue; }
    const { data } = client.storage.from("product-images").getPublicUrl(path);
    owner.images.push(data.publicUrl);
    uploaded++;
  }
  if (unmatched.length) say("صور ملقيتلهاش كود مطابق: " + unmatched.join(", "));

  let created = 0, updated = 0, failed = 0;
  for (const it of items) {
    const payload = {
      name_ar: it.name_ar,
      code: it.code || null,
      category: it.category,
      cost: it.cost,
      price: it.price,
      stock: Number.isFinite(it.stock) ? it.stock : null,
      long_desc: it.long_desc,
      short_desc: it.short_desc,
      active: true,
    };
    let existing = null;
    if (it.code) {
      const { data } = await client.from("products").select("id,images,image_url").eq("code", it.code).limit(1);
      existing = data && data[0];
    }
    if (it.images.length) {
      payload.images = it.images;
      payload.image_url = it.images[0];
    } else if (existing) {
      payload.images = existing.images || [];
      payload.image_url = existing.image_url;
    }
    const q = existing
      ? client.from("products").update(payload).eq("id", existing.id)
      : client.from("products").insert(payload);
    const { error } = await q;
    if (error) { failed++; say(`تعذر ${existing ? "تحديث" : "إضافة"} ${it.name_ar}: ${error.message}`); }
    else if (existing) updated++; else created++;
  }
  say(`خلصنا: ${created} جديد، ${updated} اتحدّث، ${failed} فشل، ${uploaded} صورة اترفعت.`);
  btn.disabled = false;
  renderTab("products");
}

function showPanel(id) {
  for (const p of ["setup-panel", "signin-panel", "dashboard"]) el(p).hidden = p !== id;
}

async function boot() {
  el("year").textContent = new Date().getFullYear();

  if (!configured) {
    showPanel("setup-panel");
    return;
  }

  const client = await getDb();
  const { data: { session } } = await client.auth.getSession();
  if (!session) {
    showPanel("signin-panel");
    return;
  }

  const { data: adminRow } = await client.from("admins").select("email").limit(1);
  if (!adminRow || !adminRow.length) {
    showPanel("signin-panel");
    el("signin-msg").hidden = false;
    el("signin-msg").textContent = "الإيميل ده مش مسجل كإدارة.";
    await client.auth.signOut();
    return;
  }

  el("signout").hidden = false;
  showPanel("dashboard");
  renderTab(currentTab);
}

el("signin-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const fd = new FormData(form);
  const email = String(fd.get("email") || "").trim();
  const password = String(fd.get("password") || "");
  const btn = el("signin-btn");
  const msg = el("signin-msg");
  btn.disabled = true;
  btn.textContent = "بندخل…";
  try {
    const client = await getDb();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    location.reload();
  } catch (err) {
    msg.hidden = false;
    msg.textContent = "مقدرناش ندخلك: " + (err.message || "الإيميل أو كلمة السر غلط");
    btn.disabled = false;
    btn.textContent = "دخول";
  }
});

// تغيير كلمة سر الإدارة (تاب في اللوحة)
const passView = async () => `
  <form id="pass-form" class="form" style="max-width:420px">
    <label>كلمة السر الجديدة
      <input name="password" type="password" required minlength="8" autocomplete="new-password" dir="ltr">
    </label>
    <button id="pass-btn" class="btn primary" type="submit">حفظ كلمة السر</button>
    <p id="pass-msg" class="muted small center" hidden></p>
  </form>`;

views.password = passView;

async function wirePassword() {
  const form = document.getElementById("pass-form");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pwd = String(new FormData(form).get("password") || "");
    const btn = document.getElementById("pass-btn");
    const msg = document.getElementById("pass-msg");
    if (pwd.length < 8) { msg.hidden = false; msg.textContent = "كلمة السر ٨ حروف على الأقل."; return; }
    btn.disabled = true;
    btn.textContent = "بنحفظ…";
    try {
      const client = await getDb();
      const { error } = await client.auth.updateUser({ password: pwd });
      if (error) throw error;
      msg.hidden = false;
      msg.textContent = "تم حفظ كلمة السر. استخدمها في الدخول من أي جهاز.";
    } catch (err) {
      msg.hidden = false;
      msg.textContent = "مقدرناش نحفظ كلمة السر: " + (err.message || "خطأ");
    } finally {
      btn.disabled = false;
      btn.textContent = "حفظ كلمة السر";
    }
  });
}

el("signout").addEventListener("click", async () => {
  const client = await getDb();
  await client.auth.signOut();
  location.reload();
});

document.querySelectorAll(".tab").forEach((b) => {
  b.addEventListener("click", () => renderTab(b.dataset.tab));
});

boot();
