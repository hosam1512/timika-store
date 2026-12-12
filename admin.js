const cfg = window.TIMIKA_CONFIG || {};
const configured = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
const el = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("en-EG", { maximumFractionDigits: 0 });
const price = (n) => `${money.format(Number(n) || 0)} ج.م`;

let db = null;
let currentTab = "orders";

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
      .select("order_no,customer_name,phone,city,address,items,total,status,created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return table(
      ["رقم الطلب", "العميل", "الموبايل", "المحافظة", "المنتجات", "الإجمالي", "الحالة", "التاريخ"],
      (data || []).map((o) => [
        `<strong>${escapeHtml(o.order_no)}</strong>`,
        escapeHtml(o.customer_name) + `<br><span class="muted small">${escapeHtml(o.address)}</span>`,
        `<a href="tel:${escapeHtml(o.phone)}" dir="ltr">${escapeHtml(o.phone)}</a>`,
        escapeHtml(o.city || "—"),
        (Array.isArray(o.items) ? o.items : []).map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join("<br>"),
        price(o.total),
        `<span class="badge ${escapeHtml(o.status)}">${escapeHtml(o.status)}</span>`,
        new Date(o.created_at).toLocaleDateString("ar-EG"),
      ]),
      "مفيش طلبات لسه."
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

  async products() {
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
};

async function renderTab(tab) {
  currentTab = tab;
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const wrap = el("table-wrap");
  wrap.innerHTML = '<p class="empty">بيتحمّل…</p>';
  try {
    wrap.innerHTML = await views[tab]();
  } catch (err) {
    console.error(err);
    wrap.innerHTML = `<p class="empty">تعذر التحميل: ${escapeHtml(err.message || "خطأ")}</p>`;
  }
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
  const email = new FormData(form).get("email");
  const btn = el("signin-btn");
  const msg = el("signin-msg");
  btn.disabled = true;
  btn.textContent = "بيبعت…";
  try {
    const client = await getDb();
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.href },
    });
    if (error) throw error;
    msg.hidden = false;
    msg.textContent = "بعتنالك رابط دخول على " + email + ". افتحه من نفس الجهاز.";
  } catch (err) {
    msg.hidden = false;
    msg.textContent = "تعذر إرسال الرابط: " + (err.message || "خطأ");
  } finally {
    btn.disabled = false;
    btn.textContent = "ابعتلي رابط الدخول";
  }
});

el("signout").addEventListener("click", async () => {
  const client = await getDb();
  await client.auth.signOut();
  location.reload();
});

document.querySelectorAll(".tab").forEach((b) => {
  b.addEventListener("click", () => renderTab(b.dataset.tab));
});

boot();
