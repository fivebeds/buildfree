// A trial day on one job, run in real browsers against a running BuildFree.
//
// Five people, each on their own device:
//   Ana     owner, sets the company up (through the API, to save time)
//   José    foreman, on an iPhone (Safari's engine, WebKit): joins from his
//           invite link, clocks in, posts daily logs with photos, loses signal,
//           keeps working, and everything is sent when signal comes back
//   Luis    crew, on an Android phone (Chrome), in Spanish: joins, clocks in,
//           checks off a to-do, then forgets his password and resets it
//           from the email (when a test inbox is running; see MAILPIT)
//   Laura   office, on a computer: logs in and approves the crew's time
//   María   the homeowner, on her iPhone: opens the customer portal and
//           approves the estimate
//
// Every step is checked against what the API actually saved. Screenshots go
// to tests/e2e/out, and a report to tests/e2e/out/report.md (and the GitHub
// job summary when run there).
//
//   BASE=http://localhost:8080 node tests/e2e/crew-day.mjs
import { chromium, webkit, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import fs from 'node:fs'
import path from 'node:path'

const BASE = (process.env.BASE || 'http://localhost:8080').replace(/\/$/, '')
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), 'out')
fs.mkdirSync(OUT, { recursive: true })
const PHOTO = path.join(OUT, 'site-photo.png')
// A small real PNG to upload as a job-site photo.
fs.writeFileSync(PHOTO, Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAHklEQVR4nGNgGAWjYBSMglEwCkbBKBgFo2AUDCYAAHggAAGcI5WWAAAAAElFTkSuQmCC', 'base64'))

const results = []
let shotNo = 0
function check(who, what, ok, detail = '') {
  results.push({ who, what, ok: !!ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${who}] ${what}${detail ? ' — ' + detail : ''}`)
}
async function shot(page, name) {
  const file = `${String(++shotNo).padStart(2, '0')}-${name}.png`
  await page.screenshot({ path: path.join(OUT, file) }).catch(() => {})
  return file
}

/* ---------- The API, for setting up and for checking what was saved ---------- */
async function api(token, method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${text.slice(0, 200)}`)
  return data
}
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
const run = Date.now().toString(36)

/* ---------- Browsers ---------- */
const errorsFor = new Map()
async function device(browser, options, who, lang = 'en') {
  const context = await browser.newContext({ ...options, baseURL: BASE })
  await context.addInitScript((l) => { try { localStorage.setItem('bf_lang', l) } catch {} }, lang)
  const page = await context.newPage()
  const errors = []
  errorsFor.set(who, errors)
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|fonts\.g/i.test(m.text())) errors.push(m.text())
  })
  page.on('dialog', (d) => d.accept().catch(() => {}))
  // Outside fonts can't load in CI and don't matter here.
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
  return { context, page }
}
async function step(who, what, fn, page) {
  try { await fn() }
  catch (ex) {
    const file = page ? await shot(page, 'error-' + who.toLowerCase()) : ''
    check(who, what, false, String(ex.message || ex).split('\n')[0] + (file ? ` (screenshot ${file})` : ''))
  }
}

const wk = await webkit.launch()
const cr = await chromium.launch()

/* ---------- Ana (owner) sets up the company ---------- */
const ana = await api(null, 'POST', '/api/auth/signup', {
  companyName: 'Trial Construction ' + run, name: 'Ana Owner', email: `ana.${run}@example.com`, password: 'trial-pass-123',
})
const A = ana.token
const client = await api(A, 'POST', '/api/clients', { name: 'María López', email: 'maria@example.com', phone: '619-555-0100' })
const job = await api(A, 'POST', '/api/projects', { name: 'Kitchen remodel', address: '123 Main St, National City, CA', clientId: client.id, startDate: today() })
await api(A, 'PUT', `/api/projects/${job.id}/status`, { status: 1 })
const jobName = `#${job.number} Kitchen remodel`
const todo = await api(A, 'POST', `/api/projects/${job.id}/todos`, { title: 'Pick up tile from supplier' })
const inviteJose = await api(A, 'POST', '/api/team/invites', { name: 'José Foreman', email: `jose.${run}@example.com`, role: 2 })
const inviteLuis = await api(A, 'POST', '/api/team/invites', { name: 'Luis Crew', email: `luis.${run}@example.com`, role: 2 })
const inviteLaura = await api(A, 'POST', '/api/team/invites', { name: 'Laura Office', email: `laura.${run}@example.com`, role: 1 })
const laura = await api(null, 'POST', '/api/auth/accept-invite', { code: inviteLaura.code, name: 'Laura Office', password: 'trial-pass-123' })
const estimate = await api(A, 'POST', `/api/projects/${job.id}/estimates`, {
  title: 'Kitchen remodel', markupPercent: 20, taxPercent: 7.75, notes: 'Cabinets, counters and tile.',
  items: [
    { description: 'Demo and haul away', category: 0, quantity: 1, unit: 'job', unitCost: 1800 },
    { description: 'Cabinets', category: 1, quantity: 12, unit: 'ea', unitCost: 450 },
  ],
})
await api(A, 'PUT', `/api/estimates/${estimate.id}/status`, { status: 1 })
const portal = await api(A, 'POST', `/api/projects/${job.id}/portal`, {})
check('Ana', 'Company, job, client, to-do, invites, estimate and customer link set up', true, jobName)

// Ana puts someone on the job's crew: field crew only see the jobs they're on.
async function addToCrew(name) {
  const team = await api(A, 'GET', '/api/team')
  const id = team.members.find((m) => m.name === name).id
  const j = await api(A, 'GET', `/api/projects/${job.id}`)
  await api(A, 'PUT', `/api/projects/${job.id}`, { name: j.name, address: j.address, clientId: j.clientId, startDate: j.startDate, endDate: j.endDate, crewIds: [...j.crewIds, id] })
}

/* ---------- José (foreman) on an iPhone ---------- */
const jose = await device(wk, devices['iPhone 15'], 'José')
const J = jose.page
await step('José', 'Joins from his invite link', async () => {
  await J.goto('/#join=' + inviteJose.code)
  await J.getByRole('button', { name: 'Join team' }).waitFor()
  await J.getByLabel('Choose a password').fill('trial-pass-123')
  await J.getByRole('button', { name: 'Join team' }).click()
  await J.locator('.top').waitFor({ timeout: 15000 })
  await shot(J, 'jose-joined-iphone')
  check('José', 'Joins from his invite link on an iPhone', true)
}, J)

await step('José', 'Sees only his own jobs and the crew tabs', async () => {
  const tabs = (await J.locator('.tabs').first().innerText()).replace(/\s+/g, ' ')
  const before = await J.locator('.jobbtn').count()
  const empty = await J.getByText("You're not on any jobs yet.", { exact: true }).count()
  check('José', 'Gets only My jobs, Time and Account (no Clients or Team), and no jobs before he\'s on a crew',
    /My jobs/.test(tabs) && /Account/.test(tabs) && !/Clients|Team/.test(tabs) && before === 0 && empty === 1, `tabs: ${tabs}, ${before} jobs`)
  await addToCrew('José Foreman')
  await J.reload()
  await J.locator('.jobbtn', { hasText: 'Kitchen remodel' }).first().waitFor({ timeout: 15000 })
  const clients = await api((await api(null, 'POST', '/api/auth/login', { email: `jose.${run}@example.com`, password: 'trial-pass-123' })).token, 'GET', '/api/clients')
  check('José', 'Once Ana puts him on the crew, the job shows up; the customer\'s phone and email don\'t',
    clients.length === 1 && clients[0].phone === undefined && clients[0].email === undefined, JSON.stringify(clients))
}, J)

await step('José', 'Phone-app setup (home screen)', async () => {
  const head = await J.evaluate(() => ({
    manifest: document.querySelector('link[rel=manifest]')?.getAttribute('href'),
    appleIcon: document.querySelector('link[rel=apple-touch-icon]')?.getAttribute('href'),
    capable: document.querySelector('meta[name=apple-mobile-web-app-capable]')?.content,
  }))
  const manifest = await (await fetch(BASE + '/' + head.manifest)).json()
  const icons = await Promise.all([...manifest.icons.map((i) => i.src), head.appleIcon].map(async (src) => {
    const r = await fetch(BASE + '/' + src)
    const bytes = new Uint8Array(await r.arrayBuffer())
    return r.ok && bytes[0] === 0x89 && bytes[1] === 0x50 // a real PNG
  }))
  check('José', 'Home-screen icon, name and full-screen settings are there', manifest.display === 'standalone' && icons.every(Boolean) && head.capable === 'yes',
    `manifest "${manifest.name}", ${icons.filter(Boolean).length}/${icons.length} icons are real images`)
  const sw = await J.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active).catch(() => false))
  check('José', 'The offline helper (service worker) is running on the iPhone', sw)
}, J)

await step('José', 'Clocks in on the job', async () => {
  await J.locator('.jobbtn', { hasText: 'Kitchen remodel' }).first().click()
  await J.getByRole('button', { name: 'Clock in here' }).click()
  await J.getByRole('button', { name: 'Clock out' }).first().waitFor()
  const now = await api(laura.token, 'GET', '/api/time/now')
  check('José', 'Clocks in on the job from his phone', now.some((e) => e.userName === 'José Foreman' && e.projectId === job.id))
}, J)

await step('José', 'Posts a daily log with a photo', async () => {
  await J.locator('textarea[name=notes]').fill('Demo done, haul-away truck came at 10.')
  await J.locator('.photo-pick input[type=file]').setInputFiles(PHOTO)
  await J.getByRole('button', { name: 'Add log' }).click()
  await J.waitForTimeout(2500)
  const logs = await api(A, 'GET', `/api/projects/${job.id}/logs`)
  const photos = await api(A, 'GET', `/api/projects/${job.id}/photos`)
  await shot(J, 'jose-log-posted')
  check('José', 'Posts a daily log with a photo', logs.length === 1 && photos.length === 1, `${logs.length} log, ${photos.length} photo saved`)
}, J)

await step('José', 'Loses signal and keeps working', async () => {
  await jose.context.setOffline(true)
  await J.reload()
  await J.locator('.top').waitFor({ timeout: 15000 })
  check('José', 'The app opens on the iPhone with no signal', true)
  await J.locator('.jobbtn', { hasText: 'Kitchen remodel' }).first().click()
  await J.locator('textarea[name=notes]').waitFor()
  await J.locator('textarea[name=notes]').fill('Framing the soffit. No signal in the back yard.')
  await J.locator('.photo-pick input[type=file]').setInputFiles(PHOTO)
  await J.getByRole('button', { name: 'Add log' }).click()
  await J.waitForTimeout(1200)
  await J.locator('input[name=title]').fill('Order more drywall screws')
  await J.locator('.todoform button[type=submit]').click()
  await J.waitForTimeout(800)
  const waiting = await J.getByText('waiting to send').count()
  const bar = await J.locator('[role=status]').last().innerText().catch(() => '')
  await shot(J, 'jose-offline')
  const logs = await api(A, 'GET', `/api/projects/${job.id}/logs`)
  check('José', 'A daily log, photo and to-do made with no signal show as waiting', waiting > 0 && /Offline/.test(bar) && logs.length === 1,
    `bar: "${bar.trim()}"; server still has ${logs.length} log`)

  await jose.context.setOffline(false)
  await J.evaluate(() => window.dispatchEvent(new Event('online')))
  let logsAfter = [], photosAfter = [], todos = []
  for (let i = 0; i < 20; i++) {
    await J.waitForTimeout(1000)
    logsAfter = await api(A, 'GET', `/api/projects/${job.id}/logs`)
    photosAfter = await api(A, 'GET', `/api/projects/${job.id}/photos`)
    todos = await api(A, 'GET', '/api/todos')
    if (logsAfter.length === 2 && photosAfter.length === 2 && todos.some((t) => t.title === 'Order more drywall screws')) break
  }
  const barAfter = await J.locator('[role=status]').last().innerText().catch(() => '')
  await shot(J, 'jose-back-online')
  check('José', 'Everything made offline is sent when signal comes back',
    logsAfter.length === 2 && photosAfter.length === 2 && todos.some((t) => t.title === 'Order more drywall screws'),
    `${logsAfter.length} logs, ${photosAfter.length} photos on the server; bar: "${barAfter.trim()}"`)
}, J)

await step('José', 'Clocks out', async () => {
  await J.getByRole('button', { name: 'Clock out' }).first().click()
  await J.locator('dialog[open] button[type=submit]').click()
  await J.waitForTimeout(1500)
  const week = await api(A, 'GET', '/api/time')
  const mine = week.entries.filter((e) => e.userName === 'José Foreman')
  check('José', 'Clocks out', mine.length === 1 && mine[0].clockOut, `${mine.length} shift, clock-out ${mine[0]?.clockOut ? 'saved' : 'missing'}`)
}, J)

/* ---------- Luis (crew) on an Android phone, in Spanish ---------- */
const luis = await device(cr, devices['Pixel 7'], 'Luis', 'es')
const L = luis.page
await step('Luis', 'Joins in Spanish', async () => {
  await L.goto('/#join=' + inviteLuis.code)
  await L.getByRole('button', { name: 'Unirme al equipo' }).waitFor()
  await L.getByLabel('Elige una contraseña').fill('trial-pass-123')
  await L.getByRole('button', { name: 'Unirme al equipo' }).click()
  await L.locator('.top').waitFor({ timeout: 15000 })
  await addToCrew('Luis Crew')
  await L.reload()
  await L.locator('.jobbtn', { hasText: 'Kitchen remodel' }).first().waitFor({ timeout: 15000 })
  const tabs = await L.locator('.tabs').first().innerText()
  await shot(L, 'luis-joined-android-es')
  check('Luis', 'Joins on an Android phone and the app is in Spanish', /trabajos/i.test(tabs) && /Horas/.test(tabs), `tabs: ${tabs.replace(/\s+/g, ' ')}`)
}, L)

// Ana turns on location at clock in and out and pins the job site. Luis's
// phone is about 45 m from the pin and lets the app use its location.
await step('Ana', 'Turns on location at clock in and out', async () => {
  await api(A, 'PUT', '/api/clock-location', { on: true })
  await api(A, 'PUT', `/api/projects/${job.id}/site`, { latitude: 32.6781, longitude: -117.0992 })
  await luis.context.grantPermissions(['geolocation'])
  await luis.context.setGeolocation({ latitude: 32.6785, longitude: -117.0992, accuracy: 10 })
  await L.reload()
  await L.locator('.jobbtn', { hasText: 'Kitchen remodel' }).first().waitFor({ timeout: 15000 })
  check('Ana', 'Turns on location at clock in and out and pins the job site', true)
})

await step('Luis', 'Clocks in and checks off a to-do', async () => {
  await L.locator('.jobbtn', { hasText: 'Kitchen remodel' }).first().click()
  await L.getByRole('button', { name: 'Marcar entrada aquí' }).click()
  // The first time, the notice about location, in Spanish.
  const notice = L.locator('dialog[open]', { hasText: 'Tu ubicación al marcar entrada y salida' })
  await notice.waitFor({ timeout: 10000 })
  await shot(L, 'luis-location-notice-es')
  await notice.getByRole('button', { name: 'De acuerdo, continuar' }).click()
  await L.getByRole('button', { name: 'Marcar salida' }).first().waitFor()
  const mine = (await api(laura.token, 'GET', '/api/time/now')).find((e) => e.userName === 'Luis Crew')
  check('Luis', 'Sees the location notice in Spanish, accepts it, and clocks in at the job (about 45 m from the pin)',
    mine && mine.inLatitude != null && mine.inDistance > 20 && mine.inDistance < 80, mine ? `${mine.inDistance} m from the pin` : 'not on the clock')
  await L.locator('label', { hasText: 'Pick up tile from supplier' }).locator('input[type=checkbox]').check()
  await L.waitForTimeout(1500)
  const now = await api(laura.token, 'GET', '/api/time/now')
  const todos = await api(A, 'GET', '/api/todos')
  await shot(L, 'luis-clocked-in-es')
  check('Luis', 'Clocks in (Marcar entrada) and checks off a to-do', now.some((e) => e.userName === 'Luis Crew') && todos.find((t) => t.id === todo.id)?.done)
  await L.getByRole('button', { name: 'Marcar salida' }).first().click()
  await L.locator('dialog[open] button[type=submit]').click()
  await L.waitForTimeout(1500)
  const week = await api(laura.token, 'GET', '/api/time')
  const shift = week.entries.find((e) => e.userName === 'Luis Crew' && e.clockOut)
  check('Luis', 'Clocks out with his location too, without seeing the notice again', shift && shift.outLatitude != null && shift.outDistance < 80,
    shift ? `out ${shift.outDistance} m from the pin` : 'no shift')
}, L)

await step('Luis', 'Forgets his password and resets it from the email', async () => {
  const MAILPIT = process.env.MAILPIT
  if (!MAILPIT) { check('Luis', 'Forgot-password email (skipped: no test inbox)', true); return }
  const wide = await L.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check('Luis', 'Nothing runs off the side of the phone screen, in Spanish', wide <= 1, wide > 1 ? `${wide}px too wide` : '')
  await L.getByRole('button', { name: 'Cerrar sesión', exact: true }).first().click()
  await L.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click()
  await L.locator('input[name=email]').fill(`luis.${run}@example.com`)
  await L.getByRole('button', { name: 'Enviar enlace' }).click()
  await L.getByText('Revisa tu correo').waitFor()
  await shot(L, 'luis-forgot-password-es')
  let mail = null
  for (let i = 0; i < 30 && !mail; i++) {
    await L.waitForTimeout(500)
    const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:luis.${run}@example.com`)}`)).json()
    if (found.messages?.length) mail = await (await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}`)).json()
  }
  if (!mail) throw new Error('no email arrived in the test inbox')
  const link = (mail.Text.match(/https?:\/\/\S+#reset=[A-Za-z0-9_-]+/) || [])[0]
  check('Luis', 'Gets the reset email in Spanish with a link', mail.Subject === 'Restablece tu contraseña de BuildFree' && link, `"${mail.Subject}"`)
  await L.goto(link)
  await L.getByRole('button', { name: 'Guardar e iniciar sesión' }).waitFor()
  await L.locator('input[name=password]').fill('brand-new-pass-456')
  await L.locator('input[name=confirm]').fill('brand-new-pass-456')
  await L.getByRole('button', { name: 'Guardar e iniciar sesión' }).click()
  await L.locator('.top').waitFor({ timeout: 15000 })
  await shot(L, 'luis-new-password-es')
  const login = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `luis.${run}@example.com`, password: 'brand-new-pass-456' }) })
  check('Luis', 'Opens the link on his phone, picks a new password and is logged in', login.ok)
}, L)

/* ---------- Laura (office) on a computer ---------- */
const office = await device(cr, { viewport: { width: 1366, height: 860 } }, 'Laura')
const O = office.page
await step('Laura', 'Logs in and approves the crew’s time', async () => {
  await O.goto('/')
  await O.locator('input[name=email]').fill(`laura.${run}@example.com`)
  await O.locator('input[name=password]').fill('trial-pass-123')
  await O.locator('button[type=submit]').first().click()
  await O.locator('.top').waitFor({ timeout: 15000 })
  await O.locator('.tabs').first().getByRole('button', { name: 'Time' }).click()
  await O.getByRole('button', { name: 'Approve', exact: true }).first().waitFor()
  await shot(O, 'laura-timesheet')
  const places = await O.locator('.tcplace').allInnerTexts()
  check('Laura', 'Sees where Luis clocked in and out (at the job, linked to a map)',
    places.some((t) => /In: at the job/.test(t) && /Out: at the job/.test(t)) && await O.locator('.tcplace a[href*="google.com/maps"]').count() >= 2,
    places.join(' | ') || 'no locations shown')
  // exact: "Unapprove" also contains "approve"
  for (let i = 0; i < 3 && await O.getByRole('button', { name: 'Approve', exact: true }).count(); i++) {
    await O.getByRole('button', { name: 'Approve', exact: true }).first().click()
    await O.waitForTimeout(1500)
  }
  const week = await api(A, 'GET', '/api/time')
  const approved = week.entries.filter((e) => e.approved).length
  check('Laura', 'Logs in on a computer and approves the week’s time', approved === week.entries.length && approved >= 2, `${approved} of ${week.entries.length} shifts approved`)
  const csv = await fetch(BASE + '/api/time/export', { headers: { Authorization: 'Bearer ' + laura.token } }).then((r) => r.text())
  check('Laura', 'Downloads the payroll spreadsheet, with clock-in locations', /José Foreman/.test(csv) && /Luis Crew/.test(csv) && /m from the job\)/.test(csv))
  await O.locator('.tabs').first().getByRole('button', { name: 'Clients' }).click()
  const [qb] = await Promise.all([O.waitForEvent('download'), O.getByRole('button', { name: 'Customers', exact: true }).click()])
  const qbText = await readFile(await qb.path(), 'utf8')
  check('Laura', 'Downloads the customer list for QuickBooks from the Clients tab', qb.suggestedFilename() === 'quickbooks-customers.csv' &&
    qbText.includes('Name,Email,Phone') && qbText.includes('María López,maria@example.com,619-555-0100'), qb.suggestedFilename())
}, O)

await step('Laura', 'Uploads walk-through photos to a folder', async () => {
  await O.locator('.tabs').first().getByRole('button', { name: 'Jobs' }).click()
  await O.locator('.jobbtn', { hasText: 'Kitchen remodel' }).first().click()
  const panel = O.locator('#job-photos')
  await panel.waitFor()
  // The "at a glance" row: the crew has clocked out and Laura just approved their time.
  const glance = O.locator('.glance')
  const boxes = await glance.locator('.box').count()
  const text = (await glance.innerText()).replace(/\s+/g, ' ')
  check('Laura', 'Sees the job at a glance: nobody on the clock, all time approved', boxes === 6 && /Nobody right now/.test(text) && /All approved/.test(text), text)
  await panel.getByRole('button', { name: 'Upload photos' }).click()
  const dlg = O.locator('dialog[open]')
  await dlg.locator('input[type=file]').setInputFiles(PHOTO)
  await dlg.locator('input[name=folder]').fill('Walk')
  await dlg.getByRole('button', { name: 'Upload', exact: true }).click()
  await panel.locator('.ph-tabs .tab[aria-current=page]', { hasText: 'Walk' }).waitFor({ timeout: 20000 })
  await shot(O, 'laura-photos-walk')
  const list = await api(A, 'GET', `/api/projects/${job.id}/photos`)
  const walk = list.filter((p) => p.folder === 'Walk')
  check('Laura', 'Uploads a walk-through photo into the job’s Walk folder', walk.length === 1 && walk[0].logId === null &&
    await panel.locator('.ph-card').count() === 1, `${walk.length} in Walk`)
}, O)

await step('Laura', 'Uploads the plans and the contract', async () => {
  const panel = O.locator('#job-files')
  const upload = async (name, category) => {
    await panel.getByRole('button', { name: 'Upload files' }).click()
    const dlg = O.locator('dialog[open]')
    await dlg.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% ' + name + '\n%%EOF\n') })
    await dlg.locator('select[name=category]').selectOption({ label: category })
    await dlg.getByRole('button', { name: 'Upload', exact: true }).click()
    await panel.locator('.fl-row', { hasText: name }).waitFor({ timeout: 15000 })
  }
  await upload('Kitchen plans.pdf', 'Plans')
  await upload('Signed contract.pdf', 'Contracts')
  await shot(O, 'laura-files')
  const office = await api(A, 'GET', `/api/projects/${job.id}/files`)
  const contract = office.find((f) => f.fileName === 'Signed contract.pdf')
  check('Laura', 'Uploads the plans and the contract; the contract starts as office only',
    office.length === 2 && contract && contract.crewCanSee === false && await panel.locator('.fl-tag', { hasText: 'Office only' }).count() === 1, `${office.length} files`)
  const joseToken = (await api(null, 'POST', '/api/auth/login', { email: `jose.${run}@example.com`, password: 'trial-pass-123' })).token
  const crewList = await api(joseToken, 'GET', `/api/projects/${job.id}/files`)
  check('José', 'Gets the plans but not the contract', crewList.length === 1 && crewList[0].fileName === 'Kitchen plans.pdf', crewList.map((f) => f.fileName).join(', '))
}, O)

await step('Laura', 'Imports jobs from a Buildertrend-style spreadsheet', async () => {
  await O.locator('.tabs').first().getByRole('button', { name: 'Clients' }).click()
  await O.getByRole('button', { name: 'Import jobs', exact: true }).click()
  const dlg = O.locator('dialog[open]')
  // A title line, then Buildertrend-like column names; María is already a client (matched by email).
  const csv = 'Jobs List\r\nJob Name,Job Status,Street Address,City,State,Zip,Projected Start,Owner,Owner Email\r\n' +
    'Bathroom refresh,Open,77 Palm Ave,National City,CA,91950,01/12/2027,María López,maria@example.com\r\n' +
    '"Fence, back yard",Presale,12 Elm St,Chula Vista,CA,91910,,Pat Green,pat@example.com\r\n'
  await dlg.locator('input[type=file]').setInputFiles({ name: 'jobs.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  const go = dlg.getByRole('button', { name: 'Import 2 jobs' })
  await go.waitFor({ timeout: 15000 })
  const preview = (await dlg.locator('.dm-sum').innerText()).replace(/\s+/g, ' ')
  await shot(O, 'laura-import')
  await go.click()
  await dlg.getByText('2 jobs added').waitFor({ timeout: 15000 })
  await dlg.getByRole('button', { name: 'Done' }).click()
  const jobs = await api(A, 'GET', '/api/projects')
  const clients = await api(A, 'GET', '/api/clients')
  const bath = jobs.find((j) => j.name === 'Bathroom refresh'), fence = jobs.find((j) => j.name === 'Fence, back yard')
  const maria = clients.find((c) => c.email === 'maria@example.com')
  check('Laura', 'Imports 2 jobs from a spreadsheet: columns matched, María reused, Pat added',
    /2 jobs will be added \(and 1 new client\)/.test(preview) && bath && fence && bath.clientId === maria?.id && bath.startDate === '2027-01-12' &&
    bath.status === 1 && fence.address === '12 Elm St, Chula Vista, CA 91910' && clients.some((c) => c.name === 'Pat Green'), preview)
}, O)

/* ---------- María (homeowner) on her iPhone ---------- */
const maria = await device(wk, devices['iPhone 15'], 'María')
const M = maria.page
await step('María', 'Approves the estimate in the customer portal', async () => {
  await M.goto('/portal.html#' + portal.code)
  await M.getByText('Kitchen remodel').first().waitFor({ timeout: 15000 })
  await shot(M, 'maria-portal')
  const sawLogs = await M.getByText('Demo done, haul-away truck came at 10.').count()
  check('María', 'Opens the customer portal and sees the job’s daily logs', sawLogs > 0)
  await M.locator('.attention .rowbtn').first().click() // "Review and approve or decline"
  await M.locator('dialog[open]').getByRole('button', { name: 'Approve', exact: true }).click()
  await M.locator('form.answer input[name=name]').fill('María López')
  await M.locator('form.answer input[name=agree]').check()
  await M.locator('form.answer').getByRole('button', { name: 'Approve', exact: true }).click()
  // The answer closes the window and reloads the page; any problem shows in the window instead.
  await M.locator('dialog[open]').waitFor({ state: 'detached', timeout: 10000 }).catch(async () => {
    throw new Error('the portal said: ' + await M.locator('dialog[open] .err').innerText().catch(() => '(nothing)'))
  })
  let saved = null
  for (let i = 0; i < 10 && saved?.status !== 2; i++) {
    await M.waitForTimeout(500)
    saved = await api(A, 'GET', `/api/estimates/${estimate.id}`)
  }
  await M.locator('.rowbtn', { hasText: 'Kitchen remodel' }).filter({ hasText: 'Approved' }).first().waitFor({ timeout: 5000 }).catch(() => {})
  await shot(M, 'maria-approved')
  check('María', 'Approves the estimate on her iPhone; the office sees who approved it', saved.status === 2 && saved.respondedBy === 'María López')
}, M)

/* ---------- Ana checks the day ---------- */
await step('Ana', 'Sees the day in the activity feed', async () => {
  const feed = await api(A, 'GET', '/api/activity?limit=100')
  const people = new Set(feed.map((a) => a.userName))
  check('Ana', 'The activity feed shows the whole crew’s day', ['José Foreman', 'Luis Crew', 'Laura Office'].every((n) => people.has(n)),
    `${feed.length} entries from ${[...people].join(', ')}`)
})

/* ---------- Errors on any page ---------- */
for (const [who, errors] of errorsFor) {
  check(who, 'No errors on the page', errors.length === 0, errors.slice(0, 3).join(' | '))
}

await wk.close()
await cr.close()

/* ---------- Report ---------- */
const failed = results.filter((r) => !r.ok)
const lines = [
  `## Crew trial day: ${results.length - failed.length} of ${results.length} checks passed`,
  '',
  '| | Who | Check | Details |',
  '|---|---|---|---|',
  ...results.map((r) => `| ${r.ok ? '✅' : '❌'} | ${r.who} | ${r.what} | ${String(r.detail).replace(/\|/g, '/').replace(/\n/g, ' ')} |`),
  '',
  'Screenshots are in the "crew-trial-screenshots" download on this run.',
]
fs.writeFileSync(path.join(OUT, 'report.md'), lines.join('\n'))
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n')
process.exit(failed.length ? 1 : 0)
