// The job's Files: plans, permits, contracts and other paperwork. Loaded
// after the main script in index.html and uses its helpers and job data
// (h, api, API, token, jobFiles, canManage, dialog, refresh, fmtDate).
//
// The owner and office upload, edit and delete files, and choose whether the
// field crew can see each one. Field crew see only the files shared with them,
// and can open or download them.

(function () {
  const css = `
  .fl-row { display: grid; grid-template-columns: 44px 1fr auto; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid var(--line); }
  .fl-row:first-child { border-top: 0; }
  .fl-type { width: 44px; height: 44px; border-radius: 8px; background: var(--bg); border: 1px solid var(--line); display: grid; place-items: center;
    font: 600 11px/1 var(--mono, monospace); letter-spacing: .02em; color: var(--muted); }
  .fl-name { font: inherit; font-weight: 600; text-align: left; background: none; border: 0; padding: 0; cursor: pointer; color: inherit; word-break: break-word; }
  .fl-name:hover { text-decoration: underline; }
  .fl-meta { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .fl-notes { font-size: 13px; margin-top: 4px; white-space: pre-wrap; }
  .fl-tag { display: inline-block; font-size: 11px; padding: 1px 7px; border-radius: 99px; border: 1px solid var(--line-strong); color: var(--muted); margin-left: 6px; vertical-align: 1px; }
  .fl-tools { display: flex; gap: 12px; flex-wrap: wrap; justify-content: flex-end; }
  #job-files .err:empty { display: none; }
  .fl-tabs { display: flex; gap: 6px; flex-wrap: wrap; margin: 4px 0 8px; }
  .fl-tabs .tab { font-size: 13px; }
  .fl-tabs .tab .n { color: var(--muted); margin-left: 4px; font-size: 12px; }
  @media (max-width: 560px) { .fl-row { grid-template-columns: 36px 1fr; } .fl-type { width: 36px; height: 36px; font-size: 10px; } .fl-tools { grid-column: 2; justify-content: flex-start; } }`;
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
})();

const FILE_CATEGORIES = ["Plans", "Permits", "Contracts", "Other"];
const FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.gif,.webp,.heic,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.dwg,.dxf,.zip";
let flView = "all";   // which category tab is showing: "all" or 0-3

function flSize(n) {
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return Math.round(n / 1024) + " KB";
  return (n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0) + " MB";
}
function flExt(name) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name || "");
  return m ? m[1].toUpperCase() : "FILE";
}

// Gets the file with the login token (a plain link can't send it), then
// opens it in a new tab (PDFs and photos) or saves it.
async function flGet(f, save) {
  const res = await fetch(API + "/api/files/" + f.id, { headers: { Authorization: "Bearer " + token } });
  if (!res.ok) throw new Error(res.status === 404 ? "That file is gone." : "Couldn't get the file. Try again.");
  const url = URL.createObjectURL(await res.blob());
  const viewable = /^(application\/pdf|image\/(jpeg|png|gif|webp))$/.test(f.contentType);
  if (!save && viewable) {
    const win = window.open(url, "_blank");
    if (!win) location.href = url;   // pop-ups blocked: open it here instead
  } else {
    const a = h("a", { href: url, download: f.fileName });
    document.body.append(a); a.click(); a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function jobFilesPanel(p) {
  const office = canManage();
  const err = h("p", { class: "err", role: "alert" });
  const run = (fn) => async () => { err.textContent = ""; try { await fn(); } catch (ex) { err.textContent = ex.message; } };
  const counts = FILE_CATEGORIES.map((_, i) => jobFiles.filter(f => f.category === i).length);
  if (flView !== "all" && !counts[flView]) flView = "all";
  const shown = flView === "all" ? jobFiles : jobFiles.filter(f => f.category === flView);
  const tab = (id, label, n) => h("button", { class: "tab", type: "button", "aria-current": flView === id ? "page" : false,
    onclick: () => { flView = id; refreshFiles(); } }, label, h("span", { class: "n" }, String(n)));

  const row = (f) => h("div", { class: "fl-row" },
    h("div", { class: "fl-type", "aria-hidden": "true" }, flExt(f.fileName)),
    h("div", {},
      h("button", { class: "fl-name", type: "button", title: "Open", onclick: run(() => flGet(f, false)) }, f.fileName),
      office && !f.crewCanSee && h("span", { class: "fl-tag" }, "Office only"),
      // Separate pieces, so the category can be translated by itself.
      h("div", { class: "fl-meta" }, [FILE_CATEGORIES[f.category], flSize(f.sizeBytes), fmtDate(new Date(f.createdAt).toLocaleDateString("en-CA")), f.uploadedBy]
        .flatMap((t, i) => i ? [" · ", t] : [t])),
      f.notes && h("div", { class: "fl-notes" }, f.notes)),
    h("div", { class: "fl-tools" },
      h("button", { class: "link", type: "button", onclick: run(() => flGet(f, true)) }, "Download"),
      office && h("button", { class: "link", type: "button", onclick: () => flEditDialog(f) }, "Edit"),
      office && h("button", { class: "link danger", type: "button", onclick: () => confirmDelete("Delete “" + f.fileName + "”? This can’t be undone.", "/api/files/" + f.id) }, "Delete")));

  const panel = h("div", { class: "panel", id: "job-files", style: "margin-top:20px" },
    h("div", { class: "panelhead" }, h("h2", {}, "Files"),
      office && h("button", { class: "btn", type: "button", onclick: () => flUploadDialog(p) }, "Upload files")),
    jobFiles.length > 0 && h("div", { class: "fl-tabs" }, tab("all", "All", jobFiles.length),
      FILE_CATEGORIES.map((c, i) => counts[i] ? tab(i, c, counts[i]) : null)),
    err,
    shown.length ? h("div", {}, shown.map(row))
      : h("p", { class: "sub" }, office ? "No files yet. Keep plans, permits, contracts and other paperwork here." : "No files shared with you yet."));
  return panel;

  // Redraws just this panel when the tab changes.
  function refreshFiles() { const next = jobFilesPanel(p); panel.replaceWith(next); }
}

function flCrewBox(checked) {
  return h("label", { class: "minebox", style: "margin:0" },
    h("input", { type: "checkbox", name: "crewCanSee", checked: checked ? "" : false }), "Field crew on this job can see it");
}

function flUploadDialog(p) {
  let files = [];
  const note = h("span", { class: "sub" });
  const err = h("p", { class: "err", role: "alert" });
  const picker = h("input", { type: "file", multiple: true, accept: FILE_ACCEPT, onchange: () => {
    files = [...picker.files];
    note.textContent = files.length ? files.length + " file" + (files.length === 1 ? "" : "s") + " ready" : "";
  } });
  const startCat = flView === "all" ? 0 : flView;
  const crew = flCrewBox(startCat !== 2);
  // Contracts start as office only; the other kinds start shared with the crew.
  const cat = h("select", { name: "category", onchange: () => { crew.querySelector("input").checked = +cat.value !== 2; } },
    FILE_CATEGORIES.map((c, i) => h("option", { value: i, selected: i === startCat ? "" : false }, c)));
  const dlg = h("dialog", {});
  const form = h("form", { class: "dlg", onsubmit: async (e) => {
    e.preventDefault(); err.textContent = "";
    if (!files.length) { err.textContent = "Choose at least one file."; return; }
    const big = files.find(f => f.size > 25 * 1024 * 1024);
    if (big) { err.textContent = "“" + big.name + "” is larger than 25 MB."; return; }
    const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
    try {
      // Up to 10 files per request.
      for (let i = 0; i < files.length; i += 10) {
        btn.textContent = "Uploading " + Math.min(i + 10, files.length) + " of " + files.length + "…";
        const body = new FormData();
        files.slice(i, i + 10).forEach(f => body.append("files", f));
        body.append("category", cat.value);
        body.append("crewCanSee", crew.querySelector("input").checked ? "true" : "false");
        const notes = form.querySelector("[name=notes]").value.trim();
        if (notes) body.append("notes", notes);
        await api("/api/projects/" + p.id + "/files", "POST", body);
      }
      flView = +cat.value;
      dlg.close(); await refresh();
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = "Upload"; await refresh(); }
  } },
    h("h2", {}, "Upload files"),
    h("label", { class: "filebtn" }, picker, "Choose files"), note,
    h("p", { class: "sub", style: "margin:0;font-size:13px" }, "PDF, photos, Word, Excel, PowerPoint, CSV, text, DWG/DXF drawings or ZIP, up to 25 MB each."),
    h("label", {}, "Category", cat),
    crew,
    h("label", {}, "Notes (optional, for all of them)", h("textarea", { name: "notes", rows: 2, maxlength: 500 })),
    err,
    h("div", { class: "actions" },
      h("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Cancel"),
      h("button", { class: "btn", type: "submit" }, "Upload")));
  dlg.append(form);
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}

function flEditDialog(f) {
  const notes = h("textarea", { name: "notes", rows: 3, maxlength: 500 });
  notes.value = f.notes || "";
  dialog("Edit file", [
    h("label", {}, "Name", h("input", { name: "fileName", required: true, maxlength: 200, value: f.fileName })),
    h("label", {}, "Category", h("select", { name: "category" },
      FILE_CATEGORIES.map((c, i) => h("option", { value: i, selected: i === f.category ? "" : false }, c)))),
    flCrewBox(f.crewCanSee),
    h("label", {}, "Notes", notes)
  ], "Save changes", (v) => api("/api/files/" + f.id, "PUT",
    { fileName: v.fileName, category: +v.category, notes: v.notes || "", crewCanSee: v.crewCanSee === "on" }));
}
