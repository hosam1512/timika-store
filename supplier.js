const cfg = window.TIMIKA_CONFIG || {};
const configured = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
const el = (id) => document.getElementById(id);

async function getDb() {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  return createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: "timika-customer" },
  });
}

el("year").textContent = new Date().getFullYear();

el("supplier-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const errBox = el("supplier-error");
  errBox.hidden = true;

  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  const fd = new FormData(form);
  const supplier = {
    id: crypto.randomUUID(),
    store_name: String(fd.get("store_name") || "").trim(),
    owner_name: String(fd.get("owner_name") || "").trim(),
    phone: String(fd.get("phone") || "").trim(),
    email: String(fd.get("email") || "").trim() || null,
    city: String(fd.get("city") || "").trim(),
    category: String(fd.get("category") || "").trim(),
    description: String(fd.get("description") || "").trim() || null,
    status: "pending",
  };

  const pName = String(fd.get("p_name") || "").trim();
  const pPrice = Number(fd.get("p_price") || 0);
  const pImage = String(fd.get("p_image") || "").trim() || null;
  const hasProduct = pName.length > 1 && pPrice > 0;

  const btn = el("supplier-submit");
  btn.disabled = true;
  btn.textContent = "بيبعت…";

  try {
    if (configured) {
      const db = await getDb();
      const { error } = await db.from("suppliers").insert(supplier);
      if (error) throw error;
      if (hasProduct) {
        const { error: pErr } = await db.from("supplier_products").insert({
          supplier_id: supplier.id,
          name_ar: pName,
          price: pPrice,
          image_url: pImage,
          status: "pending",
        });
        if (pErr) throw pErr;
      }
    } else {
      const all = JSON.parse(localStorage.getItem("timika_suppliers") || "[]");
      all.push({ ...supplier, product: hasProduct ? { name_ar: pName, price: pPrice, image_url: pImage } : null, created_at: new Date().toISOString() });
      localStorage.setItem("timika_suppliers", JSON.stringify(all));
    }

    el("supplier-ref").textContent = "SUP-" + supplier.id.slice(0, 5).toUpperCase();
    el("done-summary").innerHTML =
      `<strong>${escapeHtml(supplier.store_name)}</strong> — ${escapeHtml(supplier.category)}<br>` +
      `${escapeHtml(supplier.city)} · ${escapeHtml(supplier.phone)}` +
      (hasProduct ? `<br>المنتج المرفق: ${escapeHtml(pName)} — ${pPrice} ج.م` : "");

    el("form-panel").hidden = true;
    el("done-panel").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    console.error(err);
    errBox.textContent = "حصلت مشكلة وإحنا بنسجل الطلب. جرب تاني بعد شوية.";
    errBox.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "إرسال طلب التسجيل";
  }
});

function escapeHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}
