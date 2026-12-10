// Keeps BuildFree working on a job site with bad signal or none.
//
// Reading: every answer from the API is kept on this phone or computer,
// separately for each login, and shown when the connection is down. That's
// what the person saw last time they had signal.
//
// Saving: daily logs and job photos, to-dos and clocking in and out are put in
// an outbox on the device when they can't be sent. The app shows them right
// away, marked as waiting, and they're sent in the same order as soon as the
// connection comes back. Clock-ins and clock-outs are sent with the time they
// happened, so time worked is right. Everything else (estimates, invoices,
// the team) needs a connection, as before.
//
// It works by standing in front of fetch() for /api/ addresses, so the rest
// of the app doesn't need to know. A bar at the bottom of the screen says
// when the app is offline and how many changes are waiting.
(function () {
  if (!window.isSecureContext || !("indexedDB" in window) || !("caches" in window)) return;

  // The app's own files, so it opens without signal (see sw.js).
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

  const realFetch = window.fetch.bind(window);
  const DATA = "buildfree-data";
  const es = () => typeof window.bfLang === "function" && window.bfLang() === "es";
  const say = (en, sp) => (es() ? sp : en);

  /* ---------- Who's logged in ---------- */
  const token = () => { try { return localStorage.getItem("bf_token"); } catch { return null; } };
  function who(t) {
    try {
      const p = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return { id: p.userId, name: p.name };
    } catch { return null; }
  }

  /* ---------- The outbox (IndexedDB) ---------- */
  let dbp = null;
  function db() {
    dbp = dbp || new Promise((resolve, reject) => {
      const req = indexedDB.open("buildfree-offline", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("outbox", { keyPath: "n", autoIncrement: true });
        req.result.createObjectStore("ids");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => resolve(out && "result" in out ? out.result : undefined);
      t.onerror = () => reject(t.error);
    });
  }
  const outbox = async () => {
    const me = who(token() || "");
    const all = (await tx("outbox", "readonly", (s) => s.getAll())) || [];
    return me ? all.filter((i) => i.user === me.id) : [];
  };
  const addItem = (item) => tx("outbox", "readwrite", (s) => s.add(item));
  const removeItem = (n) => tx("outbox", "readwrite", (s) => s.delete(n));
  const setId = (fake, real) => tx("ids", "readwrite", (s) => s.put(real, fake));
  const getId = (fake) => tx("ids", "readonly", (s) => s.get(fake));

  // Things made offline get an id like "offline-…" until the server gives them a real one.
  const fakeId = () => "offline-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  async function realIds(text) {
    const fakes = text.match(/offline-[a-z0-9]+-[a-z0-9]+/g) || [];
    for (const f of fakes) { const real = await getId(f); if (real) text = text.split(f).join(real); }
    return text;
  }

  /* ---------- Copies of what the API said ---------- */
  const key = (user, path) => location.origin + "/__saved/" + user + path;
  async function save(path, res) {
    const me = who(token() || "");
    if (!me || !res.ok) return;
    const c = await caches.open(DATA);
    await c.put(key(me.id, path), res);
  }
  async function saved(path) {
    const me = who(token() || "");
    if (!me) return null;
    const c = await caches.open(DATA);
    return c.match(key(me.id, path));
  }
  // A new login on this device starts from a clean slate.
  const forgetSaved = () => caches.delete(DATA).catch(() => {});

  // When the API can't be reached at all, these are better than an error.
  const EMPTY = { "/api/todos": [], "/api/clients": [], "/api/projects": [], "/api/time/current": { entry: null },
    "/api/work-calendar": { workDays: [1, 2, 3, 4, 5], nonWorkdays: [] } };

  /* ---------- Showing waiting changes as if they were sent ---------- */
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
  const today = () => new Date().toLocaleDateString("en-CA");
  let lastProjects = [];

  async function overlay(path, data) {
    const items = await outbox();
    if (!items.length) return data;
    const m = (re) => path.match(re);
    let r;
    if ((r = m(/^\/api\/projects\/([^/?]+)\/logs$/)) && Array.isArray(data)) {
      return items.filter((i) => i.kind === "log" && i.projectId === r[1]).map((i) => i.shown).reverse().concat(data);
    }
    if ((r = m(/^\/api\/projects\/([^/?]+)\/photos$/)) && Array.isArray(data)) {
      return items.filter((i) => i.kind === "photos" && i.projectId === r[1]).flatMap((i) => i.shown).concat(data);
    }
    if (path === "/api/todos" && Array.isArray(data)) {
      let list = data.concat(items.filter((i) => i.kind === "todo").map((i) => i.shown));
      for (const i of items.filter((x) => x.kind === "toggle"))
        list = list.map((t) => (t.id === i.todoId ? { ...t, done: !t.done } : t));
      return list;
    }
    if (path === "/api/time/current" && data) {
      let entry = data.entry;
      for (const i of items.filter((x) => x.kind === "clock")) entry = i.shown;
      return { entry };
    }
    return data;
  }

  /* ---------- What can be saved for later ---------- */
  // Returns the outbox entry for a request, and what to show meanwhile; null
  // if the request needs a connection.
  async function forLater(method, path, init) {
    if (method !== "POST") return null;
    const me = who(token() || "");
    if (!me) return null;
    const at = new Date().toISOString();
    const base = { user: me.id, method, path, made: at };
    const body = typeof init.body === "string" ? JSON.parse(init.body || "{}") : null;
    let r;
    if ((r = path.match(/^\/api\/projects\/([^/]+)\/logs$/)) && body) {
      const id = fakeId();
      const shown = { id, projectId: r[1], date: body.date || today(), notes: body.notes, crewCount: body.crewCount ?? null,
        author: me.name + " · " + say("waiting to send", "por enviar"), authorId: me.id, createdAt: at, pending: true };
      return { ...base, kind: "log", projectId: r[1], fake: id, json: init.body, shown, label: say("Daily log", "Reporte diario") + " · " + shown.date };
    }
    const jobPhotos = path.match(/^\/api\/projects\/([^/]+)\/photos$/);
    if (((r = path.match(/^\/api\/logs\/([^/]+)\/photos$/)) || jobPhotos) && init.body instanceof FormData) {
      const files = [], fields = {};
      for (const [name, value] of init.body.entries()) {
        // Kept as plain bytes: Safari can't store a photo file in the outbox in some cases (like
        // private browsing), but it can always store its bytes.
        if (value instanceof Blob) files.push({ name, bytes: await value.arrayBuffer(), type: value.type || "image/jpeg", filename: value.name || "photo.jpg" });
        else fields[name] = value;
      }
      // Straight to the job (a photo folder), or to a daily log.
      const projectId = jobPhotos ? jobPhotos[1] : await projectOfLog(r[1]);
      const shown = files.map((f) => ({ id: fakeId(), logId: jobPhotos ? null : r[1], folder: fields.folder || null, projectId, caption: fields.caption || null,
        uploadedBy: me.name, uploadedById: me.id, createdAt: at, contentType: f.type, fileName: f.filename, pending: true }));
      return { ...base, kind: "photos", projectId, files, fields, fakes: shown.map((p) => p.id), shown,
        label: files.length + " " + say(files.length === 1 ? "photo" : "photos", files.length === 1 ? "foto" : "fotos") };
    }
    if ((r = path.match(/^\/api\/projects\/([^/]+)\/todos$/)) && body) {
      const id = fakeId();
      const shown = { id, projectId: r[1], title: body.title, dueDate: body.dueDate || null, done: false, createdAt: at, pending: true };
      return { ...base, kind: "todo", fake: id, json: init.body, shown, label: say("To-do", "Pendiente") + " · " + body.title };
    }
    if ((r = path.match(/^\/api\/todos\/([^/]+)\/toggle$/))) {
      return { ...base, kind: "toggle", todoId: r[1], shown: {}, label: say("To-do checked off", "Pendiente marcado") };
    }
    if ((r = path.match(/^\/api\/time\/(clock-in|clock-out|switch)$/))) {
      const sent = { ...(body || {}), at };
      const job = lastProjects.find((p) => p.id === sent.projectId);
      const id = fakeId();
      const shown = r[1] === "clock-out" ? null : { id, userId: me.id, userName: me.name, projectId: sent.projectId,
        jobName: job ? (job.number != null ? "#" + job.number + " " : "") + job.name : "", clockIn: at, clockOut: null,
        breakMinutes: 0, minutes: null, notes: sent.notes || null, pending: true };
      const label = { "clock-in": say("Clock in", "Marcar entrada"), "clock-out": say("Clock out", "Marcar salida"), switch: say("Switch job", "Cambiar de trabajo") }[r[1]];
      return { ...base, kind: "clock", fake: shown && id, json: JSON.stringify(sent), shown,
        label: label + " · " + new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) };
    }
    return null;
  }
  const answerFor = (item) => (item.kind === "clock" ? item.shown || {} : item.shown);

  const logProjects = new Map(); // daily log id -> job id, from the logs the app has loaded
  async function projectOfLog(logId) {
    if (logProjects.has(logId)) return logProjects.get(logId);
    const pending = (await outbox()).find((i) => i.kind === "log" && i.fake === logId);
    return pending ? pending.projectId : null;
  }

  /* ---------- Standing in front of fetch ---------- */
  function withTimeout(ms, init) {
    if (!ms || init.signal) return { init, done: () => {} };
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    return { init: { ...init, signal: ctl.signal }, done: () => clearTimeout(t) };
  }

  window.fetch = async function (input, init = {}) {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return realFetch(input, init);
    const method = (init.method || (typeof input === "string" ? "GET" : input.method) || "GET").toUpperCase();
    const path = url.pathname + url.search;

    // A brand new login: what was saved for anyone before isn't needed.
    if (method === "POST" && /^\/api\/auth\//.test(url.pathname)) await forgetSaved();

    if (method === "GET") {
      // Photos that are still waiting to be sent come from the outbox.
      const p = url.pathname.match(/^\/api\/photos\/(offline-[a-z0-9]+-[a-z0-9]+)$/);
      if (p) {
        const item = (await outbox()).find((i) => i.kind === "photos" && i.fakes.includes(p[1]));
        const f = item && item.files[item.fakes.indexOf(p[1])];
        return f ? new Response(new Blob([f.bytes], { type: f.type }), { headers: { "Content-Type": f.type } }) : new Response(null, { status: 404 });
      }
      const t = withTimeout(12000, init);
      try {
        const res = await realFetch(input, t.init);
        t.done();
        if (res.ok) {
          save(path, res.clone()).catch(() => {});
          setOnline(true);
          if (!(res.headers.get("Content-Type") || "").includes("json")) return res;
          const data = await res.clone().json();
          remember(url.pathname, data);
          return json(await overlay(url.pathname, data), res.status);
        }
        return res;
      } catch (ex) {
        t.done();
        setOnline(false);
        const copy = await saved(path);
        if (copy) {
          if (!(copy.headers.get("Content-Type") || "").includes("json")) return copy;
          const data = await copy.json();
          remember(url.pathname, data);
          return json(await overlay(url.pathname, data));
        }
        const me = who(token() || "");
        if (me && url.pathname in EMPTY) return json(await overlay(url.pathname, EMPTY[url.pathname]));
        // Nothing saved yet for this login: enough to open the app instead of logging out.
        if (me && url.pathname === "/api/me") return json({ id: me.id, name: me.name, email: "", role: 2, company: "" });
        if (me && url.pathname === "/api/team") return json({ members: [{ id: me.id, name: me.name, email: "", role: 2 }], invites: [] });
        throw ex;
      }
    }

    // Saving something. Send it now if possible; otherwise keep it for later.
    const later = await forLater(method, url.pathname, init).catch(() => null);
    if (!later) return realFetch(input, init);
    if (navigator.onLine !== false && !(await outbox()).length) {
      const t = withTimeout(later.kind === "photos" ? 0 : 20000, init);
      try { const res = await realFetch(input, t.init); t.done(); setOnline(true); return res; }
      catch { t.done(); setOnline(false); }
    }
    await addItem(later);
    show();
    if (online) setTimeout(send, 0);
    return json(answerFor(later));
  };

  function remember(pathname, data) {
    if (pathname === "/api/projects" && Array.isArray(data)) lastProjects = data;
    const r = pathname.match(/^\/api\/projects\/([^/]+)\/logs$/);
    if (r && Array.isArray(data)) data.forEach((l) => logProjects.set(l.id, r[1]));
  }

  /* ---------- Sending what's waiting ---------- */
  let sending = false, problems = [], justSent = 0;
  async function send() {
    if (sending || navigator.onLine === false || !token()) return;
    // Taken before anything is awaited: coming back online can start two sends
    // at once (the browser's "online" event and a request that just worked),
    // and both would send the same changes.
    sending = true;
    const items = await outbox().catch(() => []);
    if (!items.length) { sending = false; return; }
    show();
    let sent = 0;
    try {
      for (const item of items) {
        const path = await realIds(item.path);
        if (path.includes("offline-")) { // what it belonged to couldn't be sent
          await removeItem(item.n);
          problems.push(item.label + ": " + say("what it belonged to wasn't saved.", "no se guardó aquello a lo que pertenecía."));
          continue;
        }
        let body, headers = { Authorization: "Bearer " + token() };
        if (item.files) {
          body = new FormData();
          for (const f of item.files) body.append(f.name, new Blob([f.bytes], { type: f.type }), f.filename);
          for (const [k, v] of Object.entries(item.fields || {})) body.append(k, v);
        } else if (item.json) {
          body = await realIds(item.json);
          headers["Content-Type"] = "application/json";
        }
        let res;
        try { res = await realFetch(path, { method: item.method, headers, body }); }
        catch { setOnline(false); break; }                  // still no connection: try again later
        setOnline(true);
        if (res.status === 401 || res.status === 429 || res.status >= 500) break;
        const out = await res.json().catch(() => null);
        if (res.ok) {
          if (item.fake && out && out.id) await setId(item.fake, out.id);
          if (item.fakes && Array.isArray(out)) for (let i = 0; i < item.fakes.length && i < out.length; i++) await setId(item.fakes[i], out[i].id);
          await removeItem(item.n);
          sent++;
        } else {
          const msg = (out && out.error) || "(" + res.status + ")";
          problems.push(item.label + ": " + (MESSAGES[msg] && es() ? MESSAGES[msg] : window.bfT ? window.bfT(msg) : msg));
          await removeItem(item.n);
        }
      }
    } finally {
      sending = false; // even if something above failed, so sending isn't stuck
    }
    justSent += sent;
    show();
    if ((sent || problems.length) && token() && typeof window.refresh === "function") window.refresh().catch(() => {});
  }
  // Messages from the API that only come up when sending later.
  const MESSAGES = {
    "That's before your last clock-out. Ask the office to fix your time instead.": "Es antes de tu última salida. Pídele a la oficina que corrija tus horas.",
    "Switching has to be after you clocked in.": "El cambio tiene que ser después de tu entrada.",
    "That was more than 3 days ago. Ask the office to add the time instead.": "Fue hace más de 3 días. Pídele a la oficina que agregue las horas."
  };

  /* ---------- The bar at the bottom ---------- */
  let online = navigator.onLine !== false, bar = null, hideTimer = null;
  function setOnline(v) { if (online !== v) { online = v; show(); if (v) send(); } }
  async function show() {
    const waiting = (await outbox().catch(() => [])).length;
    let text = "", tone = "";
    if (problems.length) { text = say("Couldn’t send: ", "No se pudo enviar: ") + problems.join(" · "); tone = "err"; }
    else if (sending) text = say("Sending " + waiting + " saved " + (waiting === 1 ? "change" : "changes") + "…", "Enviando " + waiting + (waiting === 1 ? " cambio guardado" : " cambios guardados") + "…");
    else if (!online && waiting) text = say("Offline · " + waiting + (waiting === 1 ? " change is" : " changes are") + " saved on this device and will send when you have signal.",
      "Sin conexión · " + waiting + (waiting === 1 ? " cambio guardado" : " cambios guardados") + " en este dispositivo. Se enviarán cuando tengas señal.");
    else if (!online) text = say("Offline · showing what was saved on this device.", "Sin conexión · mostrando lo guardado en este dispositivo.");
    else if (waiting) text = say(waiting + (waiting === 1 ? " change" : " changes") + " waiting to send.", waiting + (waiting === 1 ? " cambio por enviar." : " cambios por enviar."));
    else if (justSent) { text = say("All saved changes were sent.", "Se enviaron todos los cambios guardados."); tone = "ok"; }
    if (!bar) {
      bar = document.createElement("div");
      bar.setAttribute("role", "status");
      bar.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);max-width:calc(100vw - 24px);z-index:1000;" +
        "background:#171717;color:#fff;border-radius:10px;padding:10px 14px;font:13px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25);display:none;gap:10px;align-items:center";
      document.body.append(bar);
    }
    clearTimeout(hideTimer);
    if (!text) { bar.style.display = "none"; document.body.style.paddingBottom = ""; return; }
    bar.style.display = "flex";
    document.body.style.paddingBottom = "88px"; // so the bar never covers the bottom of the page
    bar.style.background = tone === "err" ? "#b42318" : tone === "ok" ? "#18794e" : "#171717";
    const close = document.createElement("button");
    close.type = "button"; close.textContent = "×"; close.setAttribute("aria-label", say("Close", "Cerrar"));
    close.style.cssText = "background:none;border:0;color:inherit;font-size:18px;line-height:1;cursor:pointer;padding:0 2px";
    close.onclick = () => { problems = []; justSent = 0; show(); };
    const span = document.createElement("span"); span.textContent = text;
    bar.replaceChildren(span, ...(problems.length || justSent ? [close] : []));
    if (justSent && !problems.length && !waiting) hideTimer = setTimeout(() => { justSent = 0; show(); }, 4000);
  }

  window.addEventListener("online", () => { online = true; show(); send(); });
  window.addEventListener("offline", () => setOnline(false));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) send(); });
  setInterval(() => send(), 20000);
  const begin = () => { show(); send(); };
  if (document.body) begin(); else document.addEventListener("DOMContentLoaded", begin);
})();
