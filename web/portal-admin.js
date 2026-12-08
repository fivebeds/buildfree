// The customer portal panel on a job (owner and office only). Loaded by
// index.html, and uses its helpers (h, api, refresh, clients, me). The portal
// itself is portal.html, which the customer opens from the link made here.
//
// The link's code is only shown once, right after it's made, because the API
// keeps just a fingerprint of it. A lost link is replaced by making a new one,
// which turns the old one off.

function portalLink(code) {
  // The portal page is served from the same address as the app (or the API
  // running on this computer, when the app was opened straight from disk).
  return (API || location.origin) + "/portal.html#" + code;
}

const fmtWhen = (d) => new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

function portalPanel(p) {
  const info = portalInfo || { enabled: false, showLogs: true };
  const err = h("p", { class: "err", role: "alert" });
  const act = (fn) => async (e) => {
    const btn = e && e.currentTarget; if (btn) btn.disabled = true;
    err.textContent = "";
    try { await fn(); }
    catch (ex) { err.textContent = ex.message; if (btn) btn.disabled = false; }
  };

  const makeLink = act(async () => {
    if (info.enabled && !confirm("Make a new link? The link you sent before will stop working.")) return;
    const out = await api("/api/projects/" + p.id + "/portal", "POST", { showLogs: info.showLogs });
    await refresh();
    shareDialog(p, portalLink(out.code));
  });

  if (!info.enabled) {
    return h("div", { class: "panel" },
      h("h2", {}, "Customer portal"),
      h("p", { class: "sub", style: "margin:0" }, "Give your customer a private page for this job: progress, schedule, photos, invoices, and estimates and change orders they can approve online. No account needed."),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: "", id: "portal-logs-new" }), "Share daily logs and photos"),
      err,
      h("div", {}, h("button", { class: "btn", type: "button", onclick: act(async () => {
        const showLogs = document.getElementById("portal-logs-new").checked;
        const out = await api("/api/projects/" + p.id + "/portal", "POST", { showLogs });
        await refresh();
        shareDialog(p, portalLink(out.code));
      }) }, "Turn on and get link")));
  }

  return h("div", { class: "panel" },
    h("div", { class: "todorow" }, h("h2", {}, "Customer portal"),
      h("span", { class: "badge sub", style: "--c:var(--b-active)" }, "On")),
    h("p", { class: "sub", style: "margin:0" },
      "Link made by " + info.createdBy + " on " + fmtWhen(info.createdAt) + ". " +
      (info.lastViewedAt ? "Customer last opened it " + fmtWhen(info.lastViewedAt) + "." : "Your customer hasn’t opened it yet.")),
    h("label", { class: "check" },
      h("input", { type: "checkbox", checked: info.showLogs ? "" : false, onchange: act(async () => {
        await api("/api/projects/" + p.id + "/portal", "PUT", { showLogs: !info.showLogs });
        await refresh();
      }) }),
      "Share daily logs and photos"),
    h("p", { class: "sub", style: "margin:0;font-size:13px" }, "Your customer sees sent estimates, change orders and invoices (never drafts, costs or markup) and can approve or decline estimates and change orders. Lost the link? Make a new one; the old one stops working."),
    err,
    h("div", { class: "actions", style: "justify-content:flex-start" },
      h("button", { class: "btn ghost", type: "button", onclick: makeLink }, "Make a new link"),
      h("button", { class: "link danger", type: "button", onclick: act(async () => {
        if (!confirm("Turn off the customer portal? The link stops working right away.")) return;
        await api("/api/projects/" + p.id + "/portal", "DELETE");
        await refresh();
      }) }, "Turn off")));
}

// Shows the new link with ways to send it. It can't be shown again later.
function shareDialog(p, link) {
  const client = clients.find(c => c.id === p.clientId);
  const company = (me && me.company) || "your contractor";
  const hello = client ? "Hi " + client.name.split(/\s+/)[0] + ", here" : "Here";
  const message = hello + "’s your private page for " + p.name + ": " + link +
    " You can see progress and photos, and approve estimates and change orders there. – " + company;
  const copied = h("span", { class: "sub", role: "status" });
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); copied.textContent = "Copied."; }
    catch { copied.textContent = "Couldn’t copy. Select the link and copy it yourself."; }
  };
  const dlg = h("dialog", { "aria-label": "Customer portal link" },
    h("div", { class: "dlg" },
      h("h2", {}, "Send this link to your customer"),
      h("p", { class: "sub", style: "margin:0" }, "Anyone with the link can see this job’s portal, so send it only to your customer. Copy it now: for safety it isn’t shown again."),
      h("p", { class: "sharelink" }, link),
      h("div", { class: "actions", style: "justify-content:flex-start" },
        h("button", { class: "btn", type: "button", onclick: () => copy(link) }, "Copy link"),
        h("button", { class: "btn ghost", type: "button", onclick: () => copy(message) }, "Copy message"),
        client && client.phone && h("a", { class: "btn ghost", href: "sms:" + client.phone + "?&body=" + encodeURIComponent(message) }, "Text"),
        client && client.email && h("a", { class: "btn ghost", href: "mailto:" + client.email + "?subject=" + encodeURIComponent("Your project: " + p.name) + "&body=" + encodeURIComponent(message) }, "Email"),
        h("a", { class: "btn ghost", href: link, target: "_blank", rel: "noopener" }, "Open")),
      copied,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => dlg.close() }, "Done"))));
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}
