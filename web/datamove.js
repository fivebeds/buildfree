// Moving data in and out: "Bring in your jobs" from Buildertrend or any
// spreadsheet (Excel .xlsx or .csv), and "Download everything" (owner only).
// Loaded after the main script in index.html and uses its helpers (h, api,
// API, token, me, canManage, refresh).
//
// The file is read here in the browser: we find the header row, guess which
// column is which from common names (Buildertrend's included), let the person
// fix the matches, ask the server what would happen (a dry run), then import.

(function () {
  const css = `
  .dm-map { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
  .dm-map label { font-size: 13px; }
  .dm-table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .dm-table th, .dm-table td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--line); white-space: nowrap; max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
  .dm-scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: 8px; }
  .dm-sum { font-size: 14px; }
  .dm-skips { font-size: 13px; max-height: 140px; overflow: auto; margin: 4px 0 0; padding-left: 18px; }
  dialog.dm-wide { max-width: 760px; width: calc(100vw - 32px); }`;
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
})();

// ---------- Reading spreadsheets ----------

// Reads a .csv or .xlsx file into rows of text cells.
async function dmReadFile(file) {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  if (head[0] === 0x50 && head[1] === 0x4B) return dmReadXlsx(buf);   // a ZIP: Excel
  if (/\.xls$/i.test(file.name)) throw new Error("That's an old Excel file (.xls). Open it in Excel and save it as .xlsx or .csv, then try again.");
  return dmReadCsv(new TextDecoder("utf-8").decode(buf));
}

function dmReadCsv(text) {
  text = text.replace(/^\uFEFF/, "");
  // Semicolons or tabs instead of commas, when the first line says so.
  const first = text.split(/\r?\n/, 1)[0] || "";
  const sep = [",", ";", "\t"].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Just enough of the Excel format to read the first sheet's text and numbers:
// unzip with the browser's own decompressor, then read the sheet's XML.
async function dmReadXlsx(buf) {
  const files = await dmUnzip(buf, (name) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(name));
  const xml = (name) => files[name] ? new DOMParser().parseFromString(files[name], "application/xml") : null;
  const all = (doc, tag) => doc ? [...doc.getElementsByTagNameNS("*", tag)] : [];

  // The first sheet in the workbook, and where its XML lives.
  const sheet = all(xml("xl/workbook.xml"), "sheet")[0];
  const rid = sheet && (sheet.getAttribute("r:id") || [...sheet.attributes].find(a => a.localName === "id")?.value);
  const rel = all(xml("xl/_rels/workbook.xml.rels"), "Relationship").find(r => r.getAttribute("Id") === rid);
  let path = rel ? "xl/" + rel.getAttribute("Target").replace(/^\/?xl\//, "").replace(/^\//, "") : "xl/worksheets/sheet1.xml";
  if (!files[path]) path = Object.keys(files).find(k => k.startsWith("xl/worksheets/"));
  if (!path) throw new Error("Couldn't find a sheet in that Excel file.");

  const shared = all(xml("xl/sharedStrings.xml"), "si").map(si => all(si, "t").map(t => t.textContent).join(""));
  // Which cell styles are dates, so date cells come out as dates, not numbers.
  const styles = xml("xl/styles.xml");
  const customDate = new Set(all(styles, "numFmt").filter(f => /[dmy]/i.test((f.getAttribute("formatCode") || "").replace(/"[^"]*"|\[[^\]]*\]/g, ""))).map(f => f.getAttribute("numFmtId")));
  const xfs = all(all(styles, "cellXfs")[0], "xf").map(x => {
    const id = x.getAttribute("numFmtId");
    return (+id >= 14 && +id <= 22) || (+id >= 45 && +id <= 47) || customDate.has(id);
  });

  const rows = [];
  for (const r of all(xml(path), "row")) {
    const row = [];
    for (const c of all(r, "c")) {
      const col = dmColIndex(c.getAttribute("r")) ?? row.length;
      const t = c.getAttribute("t"), v = all(c, "v")[0]?.textContent ?? "";
      let val;
      if (t === "s") val = shared[+v] ?? "";
      else if (t === "inlineStr") val = all(c, "t").map(x => x.textContent).join("");
      else if (t === "b") val = v === "1" ? "TRUE" : "FALSE";
      else if (t === "str" || t === "e") val = v;
      else if (v !== "" && xfs[+(c.getAttribute("s") || 0)]) val = dmExcelDate(+v);
      else val = v;
      row[col] = val;
    }
    rows[(+r.getAttribute("r") || rows.length + 1) - 1] = Array.from(row, x => x ?? "");
  }
  return Array.from(rows, x => x || []);
}

function dmColIndex(ref) {
  const m = /^([A-Z]+)/.exec(ref || "");
  if (!m) return null;
  return [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
}

// Excel stores dates as days since 1899-12-30.
function dmExcelDate(n) {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000));
  return isNaN(d) ? String(n) : d.toISOString().slice(0, 10);
}

// Reads the ZIP's table of contents and unpacks the files we want.
async function dmUnzip(buf, want) {
  const v = new DataView(buf), bytes = new Uint8Array(buf);
  let end = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("That Excel file looks damaged. Try saving it again, or as .csv.");
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const out = {}, dec = new TextDecoder("utf-8");
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    if (method === 0) out[name] = dec.decode(data);
    else if (method === 8) out[name] = dec.decode(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  }
  return out;
}

// ---------- Matching columns ----------

// What BuildFree needs, and the column names other apps (Buildertrend,
// spreadsheets) use for it, best match first.
const DM_FIELDS = {
  jobs: [
    ["name", "Job name", ["job name", "job title", "project name", "job", "project", "title", "name"], true],
    ["number", "Job number", ["job number", "job #", "job no", "job id", "project number", "number"]],
    ["street", "Address", ["street address", "job address", "address", "street", "address 1", "address line 1", "location"]],
    ["city", "City", ["city", "job city"]],
    ["state", "State", ["state", "job state", "province"]],
    ["zip", "ZIP", ["zip", "zip code", "postal code", "zipcode"]],
    ["status", "Job status", ["job status", "status", "stage"]],
    ["startDate", "Start date", ["projected start", "actual start", "start date", "start", "begin date"]],
    ["endDate", "End date", ["projected completion", "actual completion", "projected end", "end date", "completion date", "finish date", "end"]],
    ["clientName", "Client name", ["client name", "client", "customer name", "customer", "owner name", "owner", "homeowner", "contact name", "contact"]],
    ["clientEmail", "Client email", ["client email", "customer email", "owner email", "email", "e-mail", "email address"]],
    ["clientPhone", "Client phone", ["client phone", "customer phone", "owner phone", "cell phone", "cell", "mobile", "phone", "phone number"]],
  ],
  clients: [
    ["name", "Client name", ["display name", "client name", "customer name", "contact name", "full name", "name", "client", "customer"], true],
    ["first", "First name", ["first name", "first"]],
    ["last", "Last name", ["last name", "last", "surname"]],
    ["email", "Email", ["email", "e-mail", "email address", "primary email"]],
    ["phone", "Phone", ["cell phone", "mobile", "cell", "phone", "phone number", "primary phone", "home phone"]],
  ],
};

const dmNorm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim();

// The header row is the first row with at least two filled cells (exports
// sometimes start with a title line).
function dmHeaderRow(rows) {
  const i = rows.findIndex(r => r.filter(c => String(c).trim()).length >= 2);
  return i < 0 ? 0 : i;
}

function dmGuess(kind, header) {
  const used = new Set(), map = {};
  const names = header.map(dmNorm);
  for (const [key, , words] of DM_FIELDS[kind]) {
    let found = -1;
    for (const w of words) { found = names.findIndex((n, i) => !used.has(i) && n === w); if (found >= 0) break; }
    if (found < 0) for (const w of words.filter(w => w.length > 3)) { found = names.findIndex((n, i) => !used.has(i) && n.includes(w)); if (found >= 0) break; }
    if (found >= 0) { used.add(found); map[key] = found; }
  }
  return map;
}

function dmRowsFor(kind, rows, headerAt, map) {
  const cell = (r, key) => map[key] == null ? "" : String(r[map[key]] ?? "").trim();
  return rows.slice(headerAt + 1).filter(r => r.some(c => String(c).trim())).map(r => {
    if (kind === "clients") {
      const name = cell(r, "name") || [cell(r, "first"), cell(r, "last")].filter(Boolean).join(" ");
      return { name, email: cell(r, "email"), phone: cell(r, "phone") };
    }
    const cityLine = [cell(r, "city"), [cell(r, "state"), cell(r, "zip")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return {
      name: cell(r, "name"), number: cell(r, "number"),
      address: [cell(r, "street"), cityLine].filter(Boolean).join(", "),
      status: cell(r, "status"), startDate: cell(r, "startDate"), endDate: cell(r, "endDate"),
      clientName: cell(r, "clientName"), clientEmail: cell(r, "clientEmail"), clientPhone: cell(r, "clientPhone"),
    };
  });
}

// ---------- Screens ----------

function dataMovePanel() {
  if (!canManage()) return null;
  const err = h("p", { class: "err", role: "alert" });
  const owner = me && me.role === 0;
  return h("div", { class: "group" },
    h("h2", {}, "Move your data"),
    h("div", { class: "panel" },
      h("p", { class: "sub", style: "margin:0" },
        "Coming from Buildertrend or a spreadsheet? Export your jobs or customer contacts to Excel there, then bring them in here. " +
        "Rows already in BuildFree are skipped, so it's safe to import the same file again."),
      h("div", { class: "quick" },
        h("button", { class: "btn", type: "button", onclick: () => dmImportDialog("jobs") }, "Import jobs"),
        h("button", { class: "btn ghost", type: "button", onclick: () => dmImportDialog("clients") }, "Import clients")),
      owner && h("p", { class: "sub", style: "margin:12px 0 0" },
        "Download everything: all your jobs, clients, logs, time, estimates and invoices as spreadsheets and data files, plus every photo and file, in one ZIP. It's your data; take it anywhere."),
      owner && h("div", { class: "quick" },
        h("button", { class: "btn ghost", type: "button", onclick: (e) => dmExport(e.currentTarget, err) }, "Download everything")),
      err));
}

async function dmExport(btn, err) {
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = "Getting your data ready…"; err.textContent = "";
  try {
    const res = await fetch(API + "/api/export", { headers: { Authorization: "Bearer " + token } });
    if (!res.ok) throw new Error(((await res.json().catch(() => null)) || {}).error || "The download didn’t work (" + res.status + ").");
    const name = ((res.headers.get("Content-Disposition") || "").match(/filename="?([^";]+)"?/) || [])[1] || "buildfree-export.zip";
    const url = URL.createObjectURL(await res.blob());
    const a = h("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (ex) { err.textContent = ex.message; }
  btn.disabled = false; btn.textContent = label;
}

function dmImportDialog(kind) {
  const fields = DM_FIELDS[kind];
  let rows = [], headerAt = 0, header = [], map = {}, checked = null;
  const err = h("p", { class: "err", role: "alert" });
  const body = h("div", { style: "display:grid;gap:12px" });
  const go = h("button", { class: "btn", type: "submit", disabled: true }, "Import");
  const picker = h("input", { type: "file", accept: ".xlsx,.csv,.txt", onchange: async () => {
    err.textContent = ""; body.replaceChildren(); go.disabled = true; go.hidden = false;
    const file = picker.files[0];
    if (!file) return;
    try {
      rows = await dmReadFile(file);
      headerAt = dmHeaderRow(rows);
      header = (rows[headerAt] || []).map(c => String(c).trim());
      if (rows.length <= headerAt + 1) throw new Error("That file has no rows under its column names.");
      map = dmGuess(kind, header);
      draw();
    } catch (ex) { err.textContent = ex.message; }
  } });

  // Column matches, a preview, and what the server says will happen.
  function draw() {
    const pick = (key) => h("select", { "data-key": key, onchange: (e) => { const v = e.target.value; if (v === "") delete map[key]; else map[key] = +v; draw(); } },
      h("option", { value: "" }, "(none)"),
      header.map((name, i) => h("option", { value: i, translate: "no", selected: map[key] === i ? "" : false }, name || "#" + (i + 1))));
    const list = dmRowsFor(kind, rows, headerAt, map);
    const cols = kind === "jobs" ? [["name", "Job name"], ["address", "Address"], ["clientName", "Client"], ["status", "Status"], ["startDate", "Start"]]
      : [["name", "Client name"], ["email", "Email"], ["phone", "Phone"]];
    const summary = h("div", { class: "dm-sum" }, "Checking…");
    body.replaceChildren(
      h("p", { class: "sub", style: "margin:0" }, "Match the columns. We guessed from the column names; change any that are wrong."),
      h("div", { class: "dm-map" }, fields.map(([key, label]) => h("label", {}, label, pick(key)))),
      h("div", { class: "dm-scroll", translate: "no" }, h("table", { class: "dm-table" },
        h("thead", {}, h("tr", {}, cols.map(([, l]) => h("th", {}, l)))),
        h("tbody", {}, list.slice(0, 5).map(r => h("tr", {}, cols.map(([k]) => h("td", { title: r[k] }, r[k] || "—"))))))),
      h("p", { class: "sub", style: "margin:0;font-size:13px" }, list.length > 5 ? "First 5 of " + list.length + " rows." : list.length + " rows."),
      summary);
    go.disabled = true;
    const needs = fields.filter(f => f[3]).map(f => f[0]);
    const named = kind === "clients" ? (map.name != null || map.first != null || map.last != null) : needs.every(k => map[k] != null);
    if (!named) { summary.textContent = kind === "jobs" ? "Pick the column with the job name." : "Pick the column with the client name."; return; }
    const ask = checked = {};
    api("/api/import/" + kind + "?dryRun=true", "POST", { rows: list }).then(res => {
      if (ask !== checked) return;   // the matches changed while we were checking
      summary.replaceChildren(dmSummary(kind, res, true));
      go.disabled = res.added === 0;
      go.textContent = kind === "jobs" ? (res.added === 1 ? "Import 1 job" : "Import " + res.added + " jobs") : (res.added === 1 ? "Import 1 client" : "Import " + res.added + " clients");
    }).catch(ex => { if (ask === checked) summary.textContent = ex.message; });
  }

  const dlg = h("dialog", { class: "dm-wide" });
  const form = h("form", { class: "dlg", onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ""; go.disabled = true;
    const label = go.textContent; go.textContent = "Importing…";
    try {
      const res = await api("/api/import/" + kind, "POST", { rows: dmRowsFor(kind, rows, headerAt, map) });
      checked = null;
      body.replaceChildren(h("div", { class: "dm-sum" }, dmSummary(kind, res, false)));
      picker.value = ""; go.textContent = label; go.hidden = true;
      form.querySelector(".actions .ghost").textContent = "Done";
      await refresh();
    } catch (ex) { err.textContent = ex.message; go.disabled = false; go.textContent = label; }
  } },
    h("h2", {}, kind === "jobs" ? "Import jobs" : "Import clients"),
    h("p", { class: "sub", style: "margin:0;font-size:13px" }, kind === "jobs"
      ? "In Buildertrend, open your Jobs list and export it to Excel. Any spreadsheet with a job name column works too. Clients in the file are added or matched by email and name."
      : "In Buildertrend, open Customer Contacts and export it to Excel (add the Email column to the view first). Any spreadsheet with a name column works too."),
    h("label", { class: "filebtn" }, picker, "Choose Excel or CSV file"),
    body, err,
    h("div", { class: "actions" },
      h("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Cancel"), go));
  dlg.append(form);
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}

// "12 jobs will be added (3 new clients). 2 rows skipped:" and the reasons.
function dmSummary(kind, res, before) {
  const what = kind === "jobs" ? (res.added === 1 ? "1 job" : res.added + " jobs") : (res.added === 1 ? "1 client" : res.added + " clients");
  const lines = [h("strong", {}, what + (before ? " will be added" : " added"))];
  if (kind === "jobs" && res.clientsAdded) lines.push(" ", res.clientsAdded === 1 ? "(and 1 new client)." : "(and " + res.clientsAdded + " new clients).");
  else lines.push(".");
  const out = [h("div", {}, lines)];
  if (res.skipped.length) {
    out.push(h("div", { class: "sub", style: "margin-top:6px" }, res.skipped.length === 1 ? "1 row skipped:" : res.skipped.length + " rows skipped:"));
    out.push(h("ul", { class: "dm-skips" }, res.skipped.slice(0, 50).map(s => h("li", {},
      "Row " + s.row, s.name ? [" (", h("span", { translate: "no" }, s.name), ")"] : null, ": ", s.reason))));
  }
  return h("div", {}, out);
}
