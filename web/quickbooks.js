// QuickBooks Online export, on the Clients page for the owner and office.
// Loaded after the main script in index.html and uses its helpers (h, API,
// token, canManage).
//
// Three downloads: customers and invoices that QuickBooks can import
// (Settings, Import data), and a list of payments to record by hand, since
// QuickBooks can't import payments. Invoices and payments are for the days
// picked (this month so far to start).

const qbDay = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

function quickbooksPanel() {
  if (!canManage()) return null;
  const today = new Date();
  const from = h("input", { type: "date", name: "qbFrom", value: qbDay(new Date(today.getFullYear(), today.getMonth(), 1)) });
  const to = h("input", { type: "date", name: "qbTo", value: qbDay(today) });
  const err = h("p", { class: "err", role: "alert" });
  const download = (what, dated) => async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true; err.textContent = "";
    try {
      const q = dated ? "?" + new URLSearchParams({ from: from.value, to: to.value }) : "";
      const res = await fetch(API + "/api/quickbooks/" + what + q, { headers: { Authorization: "Bearer " + token } });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) || {}).error || "The download didn’t work (" + res.status + ").");
      const name = ((res.headers.get("Content-Disposition") || "").match(/filename="?([^";]+)"?/) || [])[1] || "quickbooks-" + what + ".csv";
      const url = URL.createObjectURL(await res.blob());
      const a = h("a", { href: url, download: name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (ex) { err.textContent = ex.message; }
    btn.disabled = false;
  };
  return h("div", { class: "group" },
    h("h2", {}, "QuickBooks"),
    h("div", { class: "panel" },
      h("p", { class: "sub", style: "margin:0" },
        "Download files for QuickBooks Online, then import them there (Settings, Import data): customers first, then invoices. " +
        "To keep BuildFree’s invoice numbers, turn on Custom transaction numbers in QuickBooks first."),
      h("div", { class: "inline wrap-sm" }, h("label", { style: "flex:1" }, "From", from), h("label", { style: "flex:1" }, "To", to)),
      h("div", { class: "quick" },
        h("button", { class: "btn", type: "button", onclick: download("invoices", true) }, "Invoices"),
        h("button", { class: "btn ghost", type: "button", onclick: download("customers", false) }, "Customers"),
        h("button", { class: "btn ghost", type: "button", onclick: download("payments", true) }, "Payments")),
      h("p", { class: "sub", style: "margin:0" },
        "Invoices are the sent ones issued on those days (not drafts or void ones), up to 100 at a time. " +
        "QuickBooks can’t import payments, so the payments file is a list to go by when you record them (New, Receive payment)."),
      err));
}
