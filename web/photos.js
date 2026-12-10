// The job's Photos section: every photo on the job, from daily logs and from
// folders like "Walk", "Demo" or "Final", to look back at how the job went
// and to go over the job with the customer. Loaded after the main script in
// index.html and uses its helpers (h, api, photos, logs, photoImg, photoUrl,
// photoViewer, shrinkPhoto, fmtDate, canManage, canChange, refresh).
//
// Everyone on the team can upload. Field crew can move, recaption or delete
// only the photos they added; the owner and office can also rename folders.
// Photos in folders stay with the team (the customer page only shows daily
// log photos, when the job shares them).

const pv = { job: null, view: "all", selecting: false, chosen: new Set(), newFolders: new Map() };

(function () {
  const css = `
  .ph-tabs { display: flex; gap: 4px; flex-wrap: wrap; margin: 4px 0 12px; }
  .ph-tabs .tab { border: 1px solid var(--line); }
  .ph-tabs .tab .n { color: var(--muted); font-weight: 400; margin-left: 6px; font-size: 12px; }
  .ph-bar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 12px; }
  .ph-bar .spacer { flex: 1; }
  .ph-day { margin: 16px 0 8px; font-size: 13px; color: var(--muted); font-weight: 500; }
  .ph-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .ph-card { position: relative; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--surface, #fff); }
  .ph-card .thumb { width: 100%; border: 0; border-radius: 0; display: block; }
  .ph-card .cap { padding: 6px 8px; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ph-card .pick { position: absolute; top: 6px; left: 6px; width: 22px; height: 22px; margin: 0; accent-color: var(--text); cursor: pointer; }
  .ph-card.on { outline: 3px solid var(--text); outline-offset: -3px; }
  .ph-card.pending { opacity: .6; }
  @media (max-width: 520px) { .ph-grid { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 6px; } }`;
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
})();

// "2026-12-08" for grouping photos by day: the daily log's date, or the day
// the photo was added.
function phDay(ph) {
  const log = ph.logId && logs.find(l => l.id === ph.logId);
  if (log) return log.date;
  const d = new Date(ph.createdAt);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function phFolders(jobId) {
  const names = new Set(photos.filter(ph => ph.folder).map(ph => ph.folder));
  for (const n of pv.newFolders.get(jobId) || []) if (![...names].some(x => x.toLowerCase() === n.toLowerCase())) names.add(n);
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function phShown() {
  const v = pv.view;
  const list = v === "all" ? photos
    : v === "logs" ? photos.filter(ph => ph.logId)
    : v === "none" ? photos.filter(ph => !ph.logId && !ph.folder)
    : photos.filter(ph => ph.folder === v.slice(2));
  return [...list].sort((a, b) => phDay(b).localeCompare(phDay(a)) || b.createdAt.localeCompare(a.createdAt));
}

// Uploads in groups of 10 (the API's limit per upload), shrinking each first.
async function phUpload(jobId, folder, caption, files, onProgress) {
  const list = [...files];
  for (let i = 0; i < list.length; i += 10) {
    const form = new FormData();
    const group = await Promise.all(list.slice(i, i + 10).map(shrinkPhoto));
    group.forEach(f => form.append("photos", f, f.name));
    if (folder) form.append("folder", folder);
    if (caption) form.append("caption", caption);
    if (onProgress) onProgress(Math.min(i + 10, list.length), list.length);
    await api("/api/projects/" + jobId + "/photos", "POST", form);
  }
}

function phFolderInput(jobId, value, name) {
  const id = "ph-folders-" + Math.random().toString(36).slice(2);
  return [
    h("input", { name: name || "folder", list: id, maxlength: 100, value: value || "", placeholder: "Like Walk, Demo or Final", autocomplete: "off" }),
    h("datalist", { id }, phFolders(jobId).map(f => h("option", { value: f })))
  ];
}

function phUploadDialog(p) {
  const here = pv.view.startsWith("f:") ? pv.view.slice(2) : "";
  let files = [];
  const note = h("span", { class: "sub" });
  const err = h("p", { class: "err", role: "alert" });
  const picker = h("input", { type: "file", accept: "image/*", multiple: true, onchange: () => {
    files = [...picker.files].slice(0, 200);
    note.textContent = files.length ? files.length + " photo" + (files.length === 1 ? "" : "s") + " ready" : "";
  } });
  const dlg = h("dialog", {});
  const form = h("form", { class: "dlg", onsubmit: async (e) => {
    e.preventDefault(); err.textContent = "";
    if (!files.length) { err.textContent = "Choose at least one photo."; return; }
    const f = Object.fromEntries(new FormData(form));
    const folder = (f.folder || "").trim();
    const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
    try {
      await phUpload(p.id, folder, (f.caption || "").trim(), files, (done, total) => { btn.textContent = "Uploading " + done + " of " + total + "…"; });
      pv.view = folder ? "f:" + (photos.find(ph => ph.folder && ph.folder.toLowerCase() === folder.toLowerCase())?.folder || folder) : "none";
      dlg.close(); await refresh();
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = "Upload"; await refresh(); }
  } },
    h("h2", {}, "Upload photos"),
    h("label", { class: "filebtn" }, picker, "Choose photos"), note,
    h("label", {}, "Folder", ...phFolderInput(p.id, here)),
    h("label", {}, "Caption (optional, for all of them)", h("input", { name: "caption", maxlength: 500 })),
    err,
    h("div", { class: "actions" },
      h("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Cancel"),
      h("button", { class: "btn", type: "submit" }, "Upload")));
  dlg.append(form);
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}

function phNewFolder(p) {
  dialog("New folder", [
    h("label", {}, "Folder name", h("input", { name: "name", required: true, maxlength: 100, placeholder: "Like Walk, Demo or Final" })),
    h("p", { class: "sub", style: "margin:0" }, "The folder is kept once photos are in it.")
  ], "Create folder", async (f) => {
    const name = f.name.trim();
    const existing = phFolders(p.id).find(x => x.toLowerCase() === name.toLowerCase());
    if (!existing) pv.newFolders.set(p.id, [...(pv.newFolders.get(p.id) || []), name]);
    pv.view = "f:" + (existing || name);
  });
}

function phMoveDialog(p) {
  const ids = [...pv.chosen];
  dialog("Move " + ids.length + " photo" + (ids.length === 1 ? "" : "s"), [
    h("label", {}, "To folder", ...phFolderInput(p.id, "")),
    h("p", { class: "sub", style: "margin:0" }, "Leave it empty to take them out of their folder. Daily log photos stay in their log too.")
  ], "Move", async (f) => {
    const folder = (f.folder || "").trim();
    await api("/api/projects/" + p.id + "/photos/move", "POST", { photoIds: ids, folder: folder || null });
    pv.chosen.clear(); pv.selecting = false;
    pv.view = folder ? "f:" + folder : "none";
  });
}

function phRenameDialog(p, from) {
  dialog("Rename folder", [
    h("label", {}, "New name", h("input", { name: "to", required: true, maxlength: 100, value: from }))
  ], "Rename", async (f) => {
    const out = await api("/api/projects/" + p.id + "/photo-folders/rename", "POST", { from, to: f.to });
    pv.view = "f:" + out.folder;
  });
}

// Saves the chosen photos to this computer or phone, one file each.
async function phDownload(list) {
  for (const ph of list) {
    const url = await photoUrl(ph.id);
    if (!url) continue;
    const a = h("a", { href: url, download: ph.fileName || "photo.jpg" });
    document.body.append(a); a.click(); a.remove();
    await new Promise(r => setTimeout(r, 300));
  }
}

function jobPhotosPanel(p) {
  if (pv.job !== p.id) { pv.job = p.id; pv.view = "all"; pv.selecting = false; pv.chosen.clear(); }
  const folders = phFolders(p.id);
  if (pv.view.startsWith("f:") && !folders.includes(pv.view.slice(2))) pv.view = "all";
  const loose = photos.filter(ph => !ph.logId && !ph.folder).length;
  const fromLogs = photos.filter(ph => ph.logId).length;
  if ((pv.view === "none" && !loose) || (pv.view === "logs" && !fromLogs)) pv.view = "all";

  const redraw = () => { const old = document.getElementById("job-photos"); if (old) old.replaceWith(jobPhotosPanel(p)); };
  const tab = (id, label, n) => h("button", { class: "tab", type: "button", "aria-current": pv.view === id ? "page" : false,
    onclick: () => { pv.view = id; redraw(); } }, label, h("span", { class: "n" }, String(n)));

  const shown = phShown();
  const chosen = shown.filter(ph => pv.chosen.has(ph.id));
  const folder = pv.view.startsWith("f:") ? pv.view.slice(2) : null;

  const days = [];
  for (const ph of shown) {
    const d = phDay(ph);
    if (!days.length || days[days.length - 1].day !== d) days.push({ day: d, list: [] });
    days[days.length - 1].list.push(ph);
  }

  const card = (ph) => {
    const on = pv.chosen.has(ph.id);
    const log = ph.logId && logs.find(l => l.id === ph.logId);
    const label = ph.caption || (pv.view === "all" || pv.view === "logs" ? (ph.folder || (log ? "Daily log" : ph.fileName)) : ph.fileName) || "";
    return h("div", { class: "ph-card" + (on ? " on" : "") + (ph.pending ? " pending" : "") },
      h("button", { class: "thumb", type: "button", title: ph.caption || "Open photo",
        onclick: () => pv.selecting ? (on ? pv.chosen.delete(ph.id) : pv.chosen.add(ph.id), redraw()) : photoViewer(shown, shown.indexOf(ph)) },
        photoImg(ph)),
      pv.selecting && h("input", { class: "pick", type: "checkbox", checked: on ? "" : false, "aria-label": "Choose this photo",
        onchange: (e) => { e.target.checked ? pv.chosen.add(ph.id) : pv.chosen.delete(ph.id); redraw(); } }),
      h("div", { class: "cap" }, label));
  };

  const canMove = chosen.length && chosen.every(ph => canChange(ph.uploadedById) && !ph.pending);
  return h("div", { class: "panel", id: "job-photos" },
    h("h2", {}, "Photos"),
    h("div", { class: "ph-bar" },
      h("button", { class: "btn", type: "button", onclick: () => phUploadDialog(p) }, folder ? "Upload to " + folder : "Upload photos"),
      h("button", { class: "btn ghost", type: "button", onclick: () => phNewFolder(p) }, "New folder"),
      folder && canManage() && photos.some(ph => ph.folder === folder) && h("button", { class: "btn ghost", type: "button", onclick: () => phRenameDialog(p, folder) }, "Rename folder"),
      h("span", { class: "spacer" }),
      shown.length > 0 && h("button", { class: "btn ghost", type: "button", onclick: () => { pv.selecting = !pv.selecting; pv.chosen.clear(); redraw(); } },
        pv.selecting ? "Done" : "Select")),
    pv.selecting && h("div", { class: "ph-bar" },
      h("span", { class: "sub" }, chosen.length + " chosen"),
      h("button", { class: "link", type: "button", onclick: () => { shown.forEach(ph => pv.chosen.add(ph.id)); redraw(); } }, "Choose all"),
      chosen.length > 0 && h("button", { class: "link", type: "button", onclick: () => { pv.chosen.clear(); redraw(); } }, "Clear"),
      h("span", { class: "spacer" }),
      h("button", { class: "btn ghost", type: "button", disabled: canMove ? false : "", title: canMove ? "" : "Field crew can only move photos they added",
        onclick: () => phMoveDialog(p) }, "Move to folder"),
      h("button", { class: "btn ghost", type: "button", disabled: chosen.length ? false : "", onclick: () => phDownload(chosen) }, "Download")),
    h("div", { class: "ph-tabs" },
      tab("all", "All", photos.length),
      folders.map(f => tab("f:" + f, f, photos.filter(ph => ph.folder === f).length)),
      fromLogs > 0 && tab("logs", "Daily logs", fromLogs),
      loose > 0 && tab("none", "Not in a folder", loose)),
    shown.length
      ? days.flatMap(d => [
          h("p", { class: "ph-day" }, fmtDate(d.day) + " · " + d.list.length + " photo" + (d.list.length === 1 ? "" : "s")),
          h("div", { class: "ph-grid" }, d.list.map(card))])
      : h("p", { class: "sub" }, folder
          ? "No photos in " + folder + " yet. Use Upload to add them."
          : "No photos yet. Upload walk-through photos before an estimate, and progress photos as the job goes, to look back on and go over with the customer."));
}
