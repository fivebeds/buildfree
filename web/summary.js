// "At a glance" on the job page: what needs attention on this job, in one
// row at the top, so nobody has to scroll the whole page to find it. Each
// box jumps to the part of the page (or the Time tab) it's about. Loaded
// after the main script in index.html and uses its helpers and job data
// (h, todos, jobSchedule, estimates, changeOrders, billing, clockEntry,
// jobNow, jobUnapproved, canManage, fmtDate, money, todayStr, render).
//
// Everyone sees who's on the clock, to-dos and this week's schedule. The
// owner and office also see time to approve, what's waiting on the customer
// and what's owed. Red means something is late: a to-do or schedule item
// past its date, or an invoice past due.

(function () {
  const css = `
  .glance { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin: 18px 0 20px; }
  .glance .box { text-align: left; border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; background: var(--surface, #fff);
    cursor: pointer; font: inherit; color: inherit; display: flex; flex-direction: column; gap: 2px; min-height: 92px; }
  .glance .box:hover { border-color: var(--text); }
  .glance .k { font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); font-weight: 500; }
  .glance .v { font-size: 22px; font-weight: 600; line-height: 1.2; }
  .glance .d { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
  .glance .box.warn { border-color: var(--err); }
  .glance .box.warn .v { color: var(--err); }
  .glance .box.ok .v { color: var(--b-active, #18794e); }
  @media (max-width: 520px) { .glance { grid-template-columns: 1fr 1fr; gap: 8px; } .glance .box { min-height: 84px; padding: 10px 12px; } }`;
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
})();

// A day as "yyyy-mm-dd", n days from today.
function glanceDay(n) {
  const d = new Date(); d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
}

// A detail line from one or more pieces, " · " between them. Each piece is
// its own text so Spanish can translate it on its own.
function glanceJoin(parts) {
  return (Array.isArray(parts) ? parts : [parts]).flatMap((t, i) => i ? [" · ", t] : [t]);
}

function glanceJump(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function jobGlance(p) {
  const t0 = todayStr(), week = glanceDay(6);
  const office = canManage();
  const box = (key, value, detail, opts = {}) => h("button", { type: "button", class: "box" + (opts.tone ? " " + opts.tone : ""),
    onclick: opts.onclick || (() => {}) }, h("span", { class: "k" }, key), h("span", { class: "v" }, value), detail && h("span", { class: "d" }, glanceJoin(detail)));

  // Who's on the clock on this job. The office sees everyone; field crew see themselves.
  const here = office ? (jobNow || []).filter(e => e.projectId === p.id)
    : clockEntry && clockEntry.projectId === p.id ? [clockEntry] : [];
  const names = here.map(e => (e.userName || "").split(" ")[0]).filter(Boolean);
  const clock = box("On the clock", String(here.length),
    here.length ? names.slice(0, 3).join(", ") + (names.length > 3 ? " +" + (names.length - 3) : "") : "Nobody right now",
    { tone: here.length ? "ok" : "", onclick: () => { if (office) { view = "time"; render(); } else glanceJump("job-clock"); } });

  // To-dos on this job.
  const open = todos.filter(t => t.projectId === p.id && !t.done);
  const late = open.filter(t => t.dueDate && t.dueDate < t0).length;
  const dueToday = open.filter(t => t.dueDate === t0).length;
  const todo = box("To-dos", String(open.length),
    late || dueToday ? [late && late + " past due", dueToday && dueToday + " due today"].filter(Boolean) : open.length ? "None due yet" : "All caught up",
    { tone: late ? "warn" : "", onclick: () => glanceJump("job-todos") });

  // What's on the schedule in the next 7 days (anything not done that overlaps them).
  const coming = jobSchedule.filter(i => !i.done && i.startDate <= week && i.endDate >= t0)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const lateItems = jobSchedule.filter(i => !i.done && i.endDate < t0).length;
  const next = coming[0];
  const sched = box("This week", String(coming.length),
    next || lateItems ? [next && next.title, next && (next.startDate <= t0 ? "Now" : fmtDate(next.startDate)), lateItems && lateItems + " behind schedule"].filter(Boolean) : "Nothing scheduled",
    { tone: lateItems ? "warn" : "", onclick: () => glanceJump("job-schedule") });

  const boxes = [clock, todo, sched];
  if (office) {
    // Shifts from the last two weeks that are finished but not approved yet.
    const toApprove = (jobUnapproved || []).filter(e => e.projectId === p.id && e.clockOut && !e.approved);
    const hours = toApprove.reduce((s, e) => s + Math.max(0, (new Date(e.clockOut) - new Date(e.clockIn)) / 60000 - (e.breakMinutes || 0)), 0) / 60;
    boxes.push(box("Time to approve", toApprove.length ? hours.toFixed(1) + " h" : "0",
      toApprove.length ? (toApprove.length === 1 ? "1 shift" : toApprove.length + " shifts") + " in the last 2 weeks" : "All approved",
      { onclick: () => { view = "time"; render(); } }));

    // Estimates and change orders sent and not answered yet.
    const waiting = [...estimates, ...changeOrders].filter(e => e.status === 1);
    boxes.push(box("Waiting on customer", String(waiting.length),
      waiting.length ? waiting.map(e => e.title || "Untitled").slice(0, 2).join(", ") + (waiting.length > 2 ? " +" + (waiting.length - 2) : "") : "Nothing waiting",
      { onclick: () => glanceJump("job-estimates") }));

    // What the customer owes on sent invoices.
    const b = billing || {};
    boxes.push(box("Owed", money(b.balanceDue || 0),
      b.overdueCount ? (b.overdueCount === 1 ? "1 invoice" : b.overdueCount + " invoices") + " past due" : (b.balanceDue || 0) > 0 ? "None past due" : "Nothing owed",
      { tone: b.overdueCount ? "warn" : "", onclick: () => glanceJump("job-invoices") }));
  }
  return h("div", { class: "glance", "aria-label": "At a glance" }, boxes);
}
