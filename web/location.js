// Location at clock in and out (see ClockLocations.cs). Loaded after the main
// script in index.html and uses its helpers (h, api, me, refresh, dialog, ...).
//
// When the owner turns it on, the phone's location is taken at the moment
// someone clocks in, clocks out or switches jobs, never in between. The first
// time, they see a notice saying so and can still clock in without location.
// The office sees each spot on the timesheet, flagged when it's more than a
// quarter mile from the job site pin.

const LOC_FAR = 400;   // meters, about a quarter mile; same as ClockLocations.FarMeters

(function () {
  const css = `
  .tcplace { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; font-size: 13px; }
  .tcplace a, .tcplace span { white-space: nowrap; }
  .tcplace a { color: var(--muted); text-decoration: underline; text-decoration-color: var(--line-strong); text-underline-offset: 3px; }
  .tcplace a:hover { color: var(--text); }
  .tcplace a.far { color: #b45309; font-weight: 600; text-decoration-color: currentColor; }
  @media (prefers-color-scheme: dark) { .tcplace a.far { color: #f5a524; } }
  .locnote { font-size: 14px; line-height: 1.5; }
  .locnote ul { margin: 6px 0 0; padding-left: 18px; }`;
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
})();

// "85 m", "0.4 mi", "12 mi".
function locDistance(m) {
  if (m < 1000) return m + " m";
  const mi = m / 1609.344;
  return (mi < 10 ? mi.toFixed(1) : String(Math.round(mi))) + " mi";
}

const locMapUrl = (lat, lng) => "https://www.google.com/maps/search/?api=1&query=" + lat + "," + lng;

// Far from the job, counting how unsure the phone was.
const locFar = (distance, accuracy) => distance != null && distance - (accuracy || 0) > LOC_FAR;

// Asks the phone where it is. Resolves { latitude, longitude, accuracy }, or
// { missing } with "denied", "unavailable" or "timeout"; never fails.
function locAsk() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ missing: "unavailable" });
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    // The browser's own timeout doesn't count the time the permission question
    // is on screen, so give up after 30 seconds either way.
    setTimeout(() => finish({ missing: "timeout" }), 30000);
    navigator.geolocation.getCurrentPosition(
      (pos) => finish({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => finish({ missing: err.code === 1 ? "denied" : err.code === 3 ? "timeout" : "unavailable" }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
}

// The location to send with a clock in, clock out or switch: null when the
// company doesn't use it. The first time, shows the notice. btn (optional)
// shows that the phone is being asked.
async function tcWhere(btn) {
  if (!me || !me.clockLocation) return null;
  if (!me.locationNoticeAt) {
    const ok = await locNotice();
    if (!ok) return { missing: "denied" };   // asked again next time
  }
  if (btn) btn.textContent = "Finding your location…";
  return locAsk();
}

// The notice, once per person. Resolves true when they accept it.
function locNotice() {
  return new Promise((resolve) => {
    let answer = false;
    const dlg = h("dialog", {});
    const form = h("form", { class: "dlg", method: "dialog", onsubmit: async (e) => {
      e.preventDefault();
      answer = true;
      try { const out = await api("/api/me/location-notice", "POST"); me.locationNoticeAt = (out && out.locationNoticeAt) || new Date().toISOString(); }
      catch { me.locationNoticeAt = new Date().toISOString(); }   // offline: it's sent when the signal comes back
      dlg.close();
    } },
      h("h2", {}, "Your location at clock in and out"),
      h("div", { class: "locnote" },
        h("p", { style: "margin:0" }, (me.company || "Your company") + " records where your phone is when you clock in, clock out or switch jobs."),
        h("ul", {},
          h("li", {}, "Only at that moment. Your location is never tracked during the day."),
          h("li", {}, "The office sees it with your time, to check you were at the job."),
          h("li", {}, "Your phone will ask to share your location. If you say no, you can still clock in; the office sees “No location”."))),
      h("div", { class: "actions" },
        h("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Clock in without location"),
        h("button", { class: "btn", type: "submit" }, "OK, continue")));
    dlg.append(form);
    dlg.addEventListener("close", () => { dlg.remove(); resolve(answer); });
    document.body.append(dlg); dlg.showModal();
  });
}

// Where someone clocked in and out, for a shift on the timesheet.
function tcPlace(e) {
  const side = (label, lat, lng, accuracy, distance, missing) => {
    if (lat != null) {
      const far = locFar(distance, accuracy);
      const text = label + ": " + (distance == null ? "see map" : far ? locDistance(distance) + " from the job" : "at the job");
      return h("a", { href: locMapUrl(lat, lng), target: "_blank", rel: "noopener", class: far ? "far" : "",
        title: accuracy ? "Accurate to about " + locDistance(accuracy) : null }, text);
    }
    if (missing) return h("span", { class: "sub", title: missing === "denied" ? "They said no to sharing their location" : "Their phone couldn’t find its location" },
      label + ": no location");
    return null;
  };
  const parts = [
    side("In", e.inLatitude, e.inLongitude, e.inAccuracy, e.inDistance, e.inLocationMissing),
    e.clockOut ? side("Out", e.outLatitude, e.outLongitude, e.outAccuracy, e.outDistance, e.outLocationMissing) : null
  ].filter(Boolean);
  return parts.length ? h("div", { class: "tcplace" }, parts) : null;
}

/* ---------- The job site pin (owner and office) ---------- */
function sitePanel(p) {
  const err = h("p", { class: "err", role: "alert" });
  const save = async (lat, lng) => {
    err.textContent = "";
    try { await api("/api/projects/" + p.id + "/site", "PUT", lat == null ? {} : { latitude: lat, longitude: lng }); await refresh(); }
    catch (ex) { err.textContent = ex.message; }
  };
  const here = async (e) => {
    const btn = e.currentTarget, label = btn.textContent;
    btn.disabled = true; btn.textContent = "Finding your location…"; err.textContent = "";
    const loc = await locAsk();
    btn.disabled = false; btn.textContent = label;
    if (loc.missing) { err.textContent = loc.missing === "denied" ? "Your browser isn’t allowed to share your location. Allow it in the browser’s settings, or enter the spot instead." : "Your phone couldn’t find its location. Try again outside, or enter the spot instead."; return; }
    if (loc.accuracy > 200) { err.textContent = "Your location is only accurate to about " + locDistance(Math.round(loc.accuracy)) + ". Try again outside, or enter the spot instead."; return; }
    save(loc.latitude, loc.longitude);
  };
  const lastClockIn = async (e) => {
    const btn = e.currentTarget; btn.disabled = true; err.textContent = "";
    try {
      const from = plusDays(todayStr(), -60);
      const data = await api("/api/time?" + new URLSearchParams({ from, to: todayStr(), projectId: p.id }));
      const last = data.entries.filter(x => x.inLatitude != null).pop();
      if (!last) { err.textContent = "Nobody has clocked in here with a location in the last 2 months."; btn.disabled = false; return; }
      await save(last.inLatitude, last.inLongitude);
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
  };
  const enter = () => dialog("Enter the job site", [
    h("p", { class: "sub", style: "margin:0" }, "Paste a Google Maps link to the spot, or its latitude and longitude, like 32.6767, -117.1009. In Google Maps, press and hold the spot to see them."),
    h("label", {}, "Link or latitude, longitude", h("input", { name: "spot", required: true, placeholder: "32.6767, -117.1009" }))
  ], "Save", async (f) => {
    const spot = locParse(f.spot);
    if (!spot) throw new Error("That doesn’t look like a Google Maps link or a latitude and longitude.");
    await api("/api/projects/" + p.id + "/site", "PUT", { latitude: spot[0], longitude: spot[1] });
  });
  const set = p.siteLatitude != null;
  return h("div", { class: "panel" },
    h("h2", {}, "Job site pin"),
    set ? h("p", { class: "sub", style: "margin:0" }, "Clock-ins more than a quarter mile from the pin are flagged on the timesheet. ",
          h("a", { href: locMapUrl(p.siteLatitude, p.siteLongitude), target: "_blank", rel: "noopener" }, "See it on a map"))
        : h("p", { class: "sub", style: "margin:0" }, "Set where the job is, so the timesheet can show whether people clocked in at the job."),
    h("div", { class: "quick" },
      h("button", { class: "btn sm", type: "button", onclick: here }, set ? "Move it to where I am" : "I’m at the job: use my location"),
      h("button", { class: "btn sm ghost", type: "button", onclick: lastClockIn }, "Use the last clock-in here"),
      h("button", { class: "btn sm ghost", type: "button", onclick: enter }, "Enter it"),
      set && h("button", { class: "link danger", type: "button", onclick: () => save(null) }, "Remove")),
    err);
}

// "32.6767, -117.1009", or a Google Maps link with "@lat,lng" or "q=lat,lng".
function locParse(text) {
  const m = String(text || "").match(/(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 ? [lat, lng] : null;
}

/* ---------- The owner's setting (Team page) ---------- */
function clockLocationPanel() {
  const owner = me && me.role === 0;
  const err = h("p", { class: "err", role: "alert" });
  const box = h("input", { type: "checkbox", checked: me.clockLocation ? "" : false, disabled: owner ? false : "", onchange: async (e) => {
    err.textContent = ""; e.target.disabled = true;
    try { await api("/api/clock-location", "PUT", { on: e.target.checked }); await refresh(); }
    catch (ex) { err.textContent = ex.message; e.target.checked = !e.target.checked; e.target.disabled = false; }
  } });
  return h("div", { class: "group" },
    h("h2", {}, "Location at clock in and out"),
    h("div", { class: "panel" },
      h("label", { class: "check" }, box, "Record where phones are when people clock in, clock out or switch jobs"),
      h("p", { class: "sub", style: "margin:0" },
        "Only at that moment, never during the day. Each person sees a notice the first time and can still clock in if they say no. " +
        "The timesheet shows each spot and flags clock-ins more than a quarter mile from the job site pin (set on each job). " +
        "In California, tell your crew in writing that you do this; have your lawyer check the wording."),
      !owner && h("p", { class: "sub", style: "margin:0" }, "Only the owner can change this."),
      err));
}
