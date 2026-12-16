# BuildFree (working name)

Free, hosted project management software for small contractors in San Diego, built for Contractors Helping Contractors Organization (https://www.chcorg.net/).

## Why this exists

Contractors Helping Contractors Organization (CHCO) is a 501(c)(3) public charity in National City, CA that supports local contractors and tradespeople in the San Diego region. Tools like Procore and Buildertrend are built for big companies and priced accordingly, which leaves many small contractors running jobs out of text messages and spreadsheets. This project is a free, hosted project management tool for those contractors: projects, clients, estimates, change orders, daily logs with photos, and a way for homeowners to see progress and approve changes.

I'm building it in public while I learn to code. Weekly notes live in the `devlog` folder.

## Milestone 1

Sign up and log in, create clients and projects, and post daily logs with job photos. Good enough to run on one real job. All of this works now: sign up, log in, clients, jobs, daily logs with photos, job photos in folders, to-dos, team members with roles, estimates, change orders, invoices with payments, a schedule, a time clock with timesheets, and a customer portal where homeowners follow the job and approve estimates and change orders online. The app works in English or Spanish, installs on a phone's home screen, and keeps working on job sites with bad signal.

## Later

Online payments, and syncing with QuickBooks directly (today it's a file export and import).

## Try it in your browser

Nothing to install. On this repository's GitHub page, click **Code**, then the **Codespaces** tab, then **Create codespace on main**. GitHub builds a private copy with its own database (the first time takes about 5 minutes), and BuildFree opens in a new browser tab with a sample company, Demo Contracting: two jobs, clients, to-dos, daily logs, a schedule, an estimate, an invoice and a week of time. If the tab doesn't open, go to the **Ports** tab at the bottom and click the globe next to port 5000.

| Log in as | Email | Password |
|---|---|---|
| Owner | `demo@buildfree.test` | `demo12345` |
| Office | `office@buildfree.test` | `demo12345` |
| Field crew | `crew@buildfree.test` | `demo12345` |

The link only works for you, logged in to GitHub (on a phone too, after logging in to GitHub in its browser), and nothing is online for anyone else. Emails are off. Changes are kept until the codespace is deleted. GitHub gives personal accounts some free Codespaces time each month, and a codespace stops by itself after 30 minutes without use; to stop or delete one, go to github.com/codespaces.

The setup is in `.devcontainer` and the sample company in `scripts/demo-data.sh`, which the checks on every pull request run too.

## Stack

The backend is C# with ASP.NET Core Web API and Entity Framework Core. The database is PostgreSQL. Photos are saved through a small storage interface (`BuildFree.Api/PhotoStore.cs`): in a folder on disk, or in S3-compatible storage such as Cloudflare R2 once online. The frontend starts as plain JavaScript pages calling the REST API and will move to React later. Docker Compose runs the database locally.

## Run locally

You need the .NET SDK and Docker Desktop installed.

```
docker compose up -d
cd BuildFree.Api
dotnet run
```

The API starts at http://localhost:5000. Try it:

```
curl -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"companyName":"Test Contracting","name":"Kyle","email":"kyle@example.com","password":"changeme123"}'
```

That returns a token. Send it as `Authorization: Bearer <token>` to `/api/projects` and `/api/clients`.

## Run the web app

With the API running, go to http://localhost:5000. The API serves the web app from the `web` folder, so the app and the API share one address (online too). Create an account on the sign up screen, then add clients and projects. Opening `web/index.html` straight from disk also works; it then talks to the API at `http://localhost:5000`.

## API

All endpoints except sign up and log in need `Authorization: Bearer <token>`. Every company only ever sees its own data.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | No login needed. 200 when the API is up and can reach the database, 503 when it can't (for the host's health check). Also says which `version` is running: the commit the container image was built from, or `dev` |
| GET | `/api/settings` | No login needed. `{ email }`: whether BuildFree can send email (the log in screen shows "Forgot password?" when it can) |
| POST | `/api/auth/signup` | Create a company and its first user, returns a token |
| POST | `/api/auth/login` | Log in, returns a token |
| GET, POST | `/api/clients` | List or add clients. Field crew get only their jobs' clients, names only |
| PUT, DELETE | `/api/clients/{id}` | Edit or delete a client (their jobs are kept) |
| GET, POST | `/api/projects` | List or add jobs. Each job has a `number` (per company, starting at 1001; leave it out for the next one), `managerIds` (its project managers) and `crewIds` (its field crew). Field crew get only the jobs they're on |
| GET, PUT, DELETE | `/api/projects/{id}` | Get, edit or delete a job. Deleting removes its logs, photos, to-dos and drafts; a job with approved or sent documents can't be deleted |
| PUT | `/api/projects/{id}/status` | Set status: 0 Planning, 1 Active, 2 On hold, 3 Complete |
| GET | `/api/activity` | Recent activity, newest first: who did what on which job. Optional `projectId`, `userId`, `limit` (up to 100) and `before` (a `createdAt` from the last line, for older lines). Field crew see only their jobs, without estimate, invoice or payment lines |
| GET, POST | `/api/projects/{id}/schedule` | A job's schedule in date order, or add an item (owner and office): title, start and end date, assignees, notes |
| PUT, DELETE | `/api/schedule/{id}` | Owner and office only. Edit or delete a schedule item |
| POST | `/api/schedule/{id}/toggle` | Mark a schedule item done or not done (anyone on the team) |
| GET | `/api/schedule` | The agenda across all jobs: items between `from` and `to` (up to 62 days; this week Monday to Sunday by default), optionally for one `userId`, plus the workdays and days off in that range |
| GET | `/api/time/current` | `{ entry }`: your time clock entry while you're on the clock, or null |
| POST | `/api/time/clock-in` | Clock in to a job (`projectId`, optional `notes`, and `location`, see "Location at clock in and out"). 409 if you're already on the clock |
| POST | `/api/time/clock-out` | Clock out, with optional `breakMinutes` (unpaid), `notes` and `location` |
| POST | `/api/time/switch` | Clock out of the current job and into `projectId` at the same moment (optional `breakMinutes` for the job being left) |
| GET | `/api/time` | Time between `from` and `to` (up to 62 days; this week Monday to Sunday by default), optionally for one `userId` or `projectId`, with each person's totals (regular, overtime, double time, approved) and hours by job. Field crew get only their own |
| GET | `/api/time/now` | Owner and office only. Who's on the clock right now |
| GET | `/api/time/export` | Owner and office only. The same time as a CSV file for payroll, with where each clock in and out happened |
| PUT | `/api/clock-location` | Owner only. Turn location at clock in and out on or off for the company (`on`) |
| POST | `/api/me/location-notice` | Records that you read and accepted the notice about location at clock in and out (kept from the first time) |
| PUT | `/api/projects/{id}/site` | Owner and office only. The job site pin: `latitude` and `longitude`, or neither to remove it |
| POST | `/api/time` | Owner and office only. Add time by hand: `userId`, `projectId`, `clockIn`, `clockOut`, `breakMinutes`, `notes` |
| PUT, DELETE | `/api/time/{id}` | Owner and office only. Fix or delete time (not once it's approved) |
| POST | `/api/time/approve` | Owner and office only. Approve `entryIds`, or unapprove them with `"approved": false` |
| GET | `/api/quickbooks/customers` | Owner and office only. Every client, as a CSV file QuickBooks Online can import |
| GET | `/api/export` | Owner only. Everything the company has in BuildFree, as one ZIP (see "Moving your data") |
| POST | `/api/import/jobs` | Owner and office. Add jobs (and their clients) from spreadsheet rows: `rows` of `name`, `number`, `address`, `status`, `startDate`, `endDate`, `clientName`, `clientEmail`, `clientPhone`, all text. Up to 2,000 rows; with `?dryRun=true` nothing is saved. Returns `added`, `clientsAdded` and `skipped` (row and reason) |
| POST | `/api/import/clients` | Owner and office. Add clients from rows of `name`, `email`, `phone`, the same way |
| GET | `/api/quickbooks/invoices` | Owner and office only. Sent invoices issued between `from` and `to` (this month so far by default), as a CSV file QuickBooks Online can import; up to 100 invoices |
| GET | `/api/quickbooks/payments` | Owner and office only. Payments between `from` and `to`, as a CSV list for recording them in QuickBooks |
| GET, PUT | `/api/work-calendar` | The weekdays the company works (0 Sunday to 6 Saturday) and its days off. Changing it is owner and office only; it replaces the whole list |
| GET, POST | `/api/projects/{id}/logs` | List or add daily logs for a job |
| PUT, DELETE | `/api/logs/{id}` | Edit or delete a daily log (deleting removes its photos, except ones also filed in a folder) |
| GET, POST | `/api/logs/{id}/photos` | List a log's photos, or upload photos (form upload, files in a field named `photos`, optional `caption`) |
| GET, POST | `/api/projects/{id}/photos` | Every photo on a job (from daily logs and folders), newest first; or upload photos straight to the job, like a daily log upload plus an optional `folder` |
| POST | `/api/projects/{id}/photos/move` | Move `photoIds` into `folder`, or out of their folder with `"folder": null`. Field crew only their own photos |
| POST | `/api/projects/{id}/photo-folders/rename` | Owner and office only. Rename folder `from` to `to` (or merge it into another folder) |
| GET | `/api/photos/{id}` | The image itself (needs the token like every other call) |
| GET, POST | `/api/projects/{id}/files` | A job's files, newest first (field crew get only the ones shared with them); or upload up to 10 files (owner and office, form field `files`, plus optional `category` 0 Plans, 1 Permits, 2 Contracts, 3 Other, `crewCanSee` and `notes`) |
| GET | `/api/files/{id}` | The file itself, as a download with its name |
| PUT, DELETE | `/api/files/{id}` | Owner and office. Change a file's `fileName` (it keeps its extension), `category`, `notes` or `crewCanSee`, or delete it |
| PUT, DELETE | `/api/photos/{id}` | Change a photo's caption, or delete it |
| POST | `/api/projects/{id}/todos` | Add a to-do to a job |
| GET | `/api/todos` | All to-dos for the company |
| PUT, DELETE | `/api/todos/{id}` | Edit or delete a to-do |
| POST | `/api/todos/{id}/toggle` | Mark a to-do done or not done |
| GET, PUT | `/api/projects/{id}/portal` | Owner and office only. Whether the job's customer portal is on, what it shares (`showLogs`) and when the customer last opened it; or change `showLogs` |
| POST | `/api/projects/{id}/portal` | Owner and office only. Turn the portal on, or make a new link (the old one stops working). Returns the link's `code`, shown only this once |
| DELETE | `/api/projects/{id}/portal` | Owner and office only. Turn the portal off; the link stops working right away |
| GET | `/api/portal/{code}` | No login, just the link's code. Everything the customer's page shows (see "Customer portal") |
| GET | `/api/portal/{code}/photos/{id}` | No login. A photo from the job's daily logs, when the job shares them |
| POST | `/api/portal/{code}/estimates/{id}/approve` | No login. The customer approves a sent estimate or change order: `name`, `agree: true` and the `updatedAt` they were looking at |
| POST | `/api/portal/{code}/estimates/{id}/decline` | No login. The customer declines it: `name`, optional `note`, and `updatedAt` |
| GET | `/api/me` | Who is logged in: name, email, role and company, whether the company records location at clock in and out (`clockLocation`) and when they accepted the notice about it (`locationNoticeAt`) |
| GET | `/api/team` | Everyone on the team, plus invites that haven't been used yet. Field crew get only names and roles |
| POST | `/api/team/invites` | Owner only. Invite someone by name, email and role; returns a one-time join code. With `sendEmail: true` (and email on) the join link is also emailed, in `lang` `en` or `es`; `emailed` says whether it was |
| DELETE | `/api/team/invites/{id}` | Owner only. Cancel an invite |
| PUT | `/api/team/{userId}/role` | Owner only. Change someone's role: 0 Owner, 1 Office, 2 Field |
| DELETE | `/api/team/{userId}` | Owner only. Remove someone; they're locked out right away, clocked out if they're on the clock, and their logs, photos and time stay |
| GET | `/api/invites/{code}` | No login needed. What the join screen shows: company, name, email, role |
| POST | `/api/auth/accept-invite` | No login needed. Set a name and password from an invite code; returns a token |
| PUT | `/api/me/password` | Change your own password (current and new password). Returns a new token and logs you out on every other device |
| POST | `/api/team/{userId}/reset-link` | Owner only. Make a password reset code for someone on the team; it works once and expires in 24 hours |
| GET | `/api/password-resets/{code}` | No login needed. What the reset screen shows: company, name, email |
| POST | `/api/auth/forgot-password` | No login needed. Emails a reset link to `email`, in `lang` `en` or `es`. Same answer whether or not the email has an account; at most 3 emails an hour to one address. 501 when email is off |
| POST | `/api/auth/reset-password` | No login needed. Set a new password from a reset code; returns a token |
| GET, POST | `/api/projects/{id}/estimates` | Owner and office only. List a job's estimates with totals, or create one |
| GET, PUT, DELETE | `/api/estimates/{id}` | Owner and office only. Get, save (details plus the full list of line items) or delete an estimate |
| PUT | `/api/estimates/{id}/status` | Set status: 0 Draft, 1 Sent, 2 Approved, 3 Declined |
| POST | `/api/estimates/{id}/copy` | Make a new draft with the same details and line items |
| GET, POST | `/api/projects/{id}/change-orders` | Owner and office only. List a job's change orders, or create one. Get, save, status, copy and delete use the `/api/estimates/{id}` endpoints above |
| GET | `/api/projects/{id}/contract` | Owner and office only. Original contract (latest approved estimate), approved and pending changes, revised total and days added |
| GET, POST | `/api/projects/{id}/invoices` | Owner and office only. List a job's invoices (with lines, payments and balance), or create one |
| GET | `/api/projects/{id}/billing` | Owner and office only. Contract total, invoiced, paid, balance due, left to bill, drafts and overdue invoices |
| GET, PUT, DELETE | `/api/invoices/{id}` | Get, save (details plus the full list of lines) or delete an invoice. Not allowed once it has payments |
| PUT | `/api/invoices/{id}/status` | Set status: 0 Draft, 1 Sent, 2 Void |
| POST | `/api/invoices/{id}/payments` | Record a payment: amount, date, method (0 Check, 1 Card, 2 Cash, 3 Zelle, 4 Bank transfer, 5 Other) and an optional reference |
| DELETE | `/api/payments/{id}` | Delete a payment entered by mistake |

## Job at a glance

The top of every job shows what needs attention, so nobody has to scroll the whole page: who's on the clock there now, open to-dos (and how many are past due or due today), what's on the schedule in the next 7 days, and, for the owner and office, hours waiting for approval from the last 2 weeks, estimates and change orders sent and waiting on the customer, and what the customer owes. A box turns red when something is late (a to-do, a schedule item or an invoice). Tap a box to jump to that part of the job, or to the Time tab. Field crew see their own clock, to-dos and the schedule.

## Photos

Every job has a Photos section with all its photos, from daily logs and straight uploads, newest first and grouped by day. Photos can go in folders like "Walk" (before an estimate), "Demo" or "Final": upload into a folder, make a new one, select photos to move them or download them, and (owner and office) rename a folder. A daily log photo can also be filed in a folder, and stays there if its log is deleted. Folder names are kept as the job first spelled them, so "walk" goes into "Walk". Folder photos stay with the team: the customer portal only shows daily log photos.

The API accepts JPEG, PNG, GIF and WebP, checked by the file's contents rather than its name. Limits: 10 MB per photo, 10 photos per upload, 30 per daily log, 5,000 per job, and folder names up to 100 characters. The web app shrinks phone photos to at most 2,000 pixels on the long side before uploading (usually a few hundred KB), turns them upright, and uploads them in groups of 10.

Uploaded files go in `BuildFree.Api/photo-uploads/` by default (ignored by git). Set `Photos:Path` in configuration, or the `Photos__Path` environment variable, to use another folder. Online, keep them in S3-compatible storage instead; see "Going online". If your local database was created before photos existed, reset it once with `docker compose down -v` then `docker compose up -d` so the photos table gets created.

## Files

Every job has a Files section for plans, permits, contracts and other paperwork: PDFs, photos, Word, Excel and PowerPoint files, CSV and text, DWG and DXF drawings, and ZIP files, up to 25 MB each and 10 at a time (2,000 per job). Each file is filed under Plans, Permits, Contracts or Other, can have a note ("Use rev B"), and opens or downloads from the job page.

The owner and office upload, rename, re-file and delete files, and choose for each one whether the field crew on that job can see it. New files are shared with the crew, except contracts, which start as office only. Field crew see and download only the files shared with them, on the jobs they're on. Files go in the same storage as photos (see "Photos" and "Going online"), under `files/`. A file's type is checked by its extension and, where the type has one, by the start of the file, so a web page or program can't be stored as a PDF. Deleting a job deletes its files.

## Moving your data

**Coming from Buildertrend or a spreadsheet.** On the Clients tab, **Import jobs** or **Import clients** takes an Excel (.xlsx) or CSV file. In Buildertrend, export the Jobs list or Customer Contacts to Excel first (for contacts, add the Email column to the view). The file is read in the browser: BuildFree finds the header row (skipping a title line), guesses which column is the job name, address, city, state, ZIP, status, start and end dates, client name, email and phone from common names (Buildertrend's included), and shows the matches and the first rows so you can fix anything before importing. It then says what will happen ("12 jobs will be added (and 5 new clients). 2 rows skipped:" and why) before anything is saved.

- Jobs already in BuildFree (same name and address) and rows repeated in the file are skipped, so importing the same file twice adds nothing.
- Clients are matched by email, then by name, so a customer with several jobs becomes one client.
- A job keeps its number from the file when it's free; otherwise it gets the next one.
- Statuses are read from other apps' words: Open or In progress is Active, Presale or Lead is Planning, On hold is On hold, Closed or Completed is Complete.
- Dates can be Excel dates, 2026-12-31, 12/31/2026 or Dec 31, 2026.

**Download everything.** The owner can download the whole company in one ZIP from the Clients tab: `spreadsheets/` (jobs, clients, to-dos and time as CSV for Excel or Google Sheets), `photos/` and `files/` (every photo and job file in a folder per job), and `data/` (every list as JSON: company, team, clients, jobs, daily logs, photos, files, to-dos, schedule, days off, estimates and change orders with their lines, invoices with lines and payments, time, and activity). Passwords and sign-in codes are never included. The download is noted in the activity feed (office only).

## Estimates

Each job can have estimates, numbered per company (#1, #2, #3...). Line items have a description, a category (labor, materials, subcontractor, equipment or other), a quantity, a unit and a unit cost. One markup applies to the whole estimate: the customer's unit price is cost plus markup, rounded to the cent. Sales tax applies to materials lines only.

The API returns each line's price and amount, plus the subtotal, tax, total, cost, profit and margin. The customer copy in the web app shows only prices, never cost or markup. Field crew can't see estimates.

An approved estimate is locked. To change it, make a copy, which starts a new draft. Deleting a job deletes its estimates.

## Change orders

Change orders cover work added or taken out after the estimate is approved. They work like estimates (same line items, markup, tax and print layout) with their own numbering (CO #1, #2...). A change order can add or remove days from the schedule, and a negative unit cost gives the customer a credit.

The job's contract total is the latest approved estimate plus every approved change order. Drafts and sent change orders show as waiting on approval. A printed change order shows the original contract, earlier approved changes, this change and the new contract total, with lines to sign.

## Invoices and payments

Each job can have invoices, numbered per company (#1, #2...). An invoice is a list of lines, such as a deposit, a percent of the contract or the remaining balance, and its total is the sum of the lines. Lines can be negative (for a credit) as long as the total is more than $0.

Payments are recorded against an invoice and can't be more than what's still owed. An invoice shows as draft, sent, partial, paid, overdue (sent, not fully paid and past its due date, in Pacific time) or void. Recording a payment on a draft marks it sent. Once an invoice has payments it can't be edited, voided or deleted; delete the payment first if it was entered by mistake.

The job's billing summary compares the revised contract (approved estimate plus approved change orders) with what's been invoiced and paid. Drafts and void invoices don't count as invoiced. The printed invoice shows the lines, payments received and the balance due. Field crew can't see invoices.

## QuickBooks

So the office doesn't type invoices in twice, the Clients tab has a QuickBooks section (owner and office) with three downloads for QuickBooks Online:

- **Customers:** every client, with email and phone.
- **Invoices:** the sent invoices issued between two dates (this month so far to start), not drafts or void ones. One row per line, with BuildFree's invoice number, the customer (the job's client, or the job itself when it has none), invoice and due date (the invoice date when there's no due date), and the job and title as the memo. QuickBooks can't import negative lines, so an invoice with a credit becomes one line with its total, and the lines are listed in the description.
- **Payments:** QuickBooks can't import payments, so this is a list (date, customer, invoice number, amount, method, reference) to go by when recording them in QuickBooks with + New, Receive payment.

In QuickBooks, go to Settings, Import data and import the customers first, then the invoices. To keep BuildFree's invoice numbers, turn on Custom transaction numbers in QuickBooks first. QuickBooks takes up to 100 invoices and 1,000 rows a file, and doesn't import invoices this way once sales tax is set up in it. Dates are month/day/year, as US QuickBooks expects.

## Schedule

Each job has a schedule: the work, inspections and deliveries, each with a start and end date (one day if the end is left blank), the people assigned and notes. The owner and office plan it; anyone can check an item off. An item that isn't done after its end date shows as late, and items running more than a day show how many workdays they take.

The Today page shows the week's agenda across every job, Monday to Sunday, with arrows for other weeks and a switch for only what's assigned to you. Days off are marked, and items running through a day off aren't repeated on it. Under each item is the job's address; tapping it (or the address on the job's page) opens directions in the phone's maps app: Apple Maps on iPhones and iPads, Google Maps elsewhere.

The work calendar on the Team page sets which weekdays the company works (Monday to Friday by default) and its holidays and other days off. Deleting a job deletes its schedule, and removing someone from the team takes them off their schedule items.

## Time clock

Everyone clocks in and out of jobs from the Today page, a job's page or the Time tab, on a phone or a computer. Clocking out asks for an unpaid break, and "Switch job" moves you to another job without a gap. You can only be on the clock once at a time, even if you tap twice.

The Time tab shows a week of time, Monday to Sunday: your own, or for the owner and office, everyone's, with a filter by person. Each person gets totals split California-style: over 8 hours a day or 40 a week is overtime, and over 12 hours a day is double time (payroll should still check special cases, like a 7th day in a row). Days over 8 hours and shifts over 12 hours are flagged, including someone who seems to have forgotten to clock out.

The owner and office see who's on the clock now, add time someone forgot, fix mistakes (fixed time is marked "edited"), approve each person's week and download the week as a CSV file for payroll. Approved time is locked until it's unapproved. Days and weeks are Pacific time, and a whole shift counts on the day it started. Field crew see only their own time and can't change it after clocking out; the office fixes it.

Clocking in or out on a phone without signal is saved on the phone and sent when signal comes back, with the time it really happened (see "Phone app and bad signal"). The API accepts that time if it's not in the future and no more than 3 days old, comes after the clock-in it closes, and isn't before the person's last clock-out. Anything older is for the office to add by hand.

When email is on, anyone still on the clock 12 hours after clocking in (usually because they forgot to clock out) gets a reminder email, and so do the owners and office, once per shift. The email is in English with Spanish below, and asks them to clock out and tell the office when they really stopped. The app shows the same warning on that person's clock and flags them in "On the clock now". `Reminders__ClockedInHours` (12) and `Reminders__CheckSeconds` (300, how often it looks) change it.

Time is a payroll record, so it stays when a job is deleted (it keeps the job's name) and when someone leaves the team (if they were on the clock, they're clocked out then). Clocking in and out, fixes and approvals show in the office's activity feed, not the field crew's.

### Location at clock in and out

Off until the owner turns it on (Team tab). When it's on, the app asks the phone where it is at the moment someone clocks in, clocks out or switches jobs, and saves that spot with the time. Location is never taken at any other time, and while it's off the API throws away any location it's sent.

- **The notice.** The first time someone clocks in after it's turned on, they see a notice (English or Spanish) explaining what's recorded and why, before their phone asks for permission. They can clock in without location; the office then sees "No location". Accepting is recorded (`locationNoticeAt`).
- **The job site pin.** On each job, the owner or office sets where the job is: standing at the job ("use my location"), from the last clock-in there, or by pasting a Google Maps link or latitude and longitude.
- **What the office sees.** Each shift on the Time tab shows where it was clocked in and out ("at the job", or how far from the pin, linked to a map). More than a quarter mile from the pin (allowing for how accurate the phone was) is flagged, and "On the clock now" marks anyone who clocked in away from the job. The payroll download has a clock-in and clock-out location column. Field crew see only their own.
- **No location** says why: the person turned it down, or the phone couldn't find its location. Time added by hand by the office has none.

In California, tell workers in writing that location is recorded at clock in and out, and why; have a lawyer check the wording. The location is a payroll record like the rest of the time and is included in "Download everything".

## Phone app and bad signal

BuildFree is a web app that installs like a phone app: on an iPhone, open it in Safari, tap Share, then "Add to Home Screen"; on Android, open it in Chrome, tap the ⋮ menu, then "Install app". It then opens full screen with its own icon. This needs the site on https, so it works once BuildFree is online (or on `localhost` while testing).

On a job site with bad signal or none:

- The app still opens (`web/sw.js` keeps a copy of the app's own files) and shows what the person saw the last time they had signal. Those copies are kept separately for each login and cleared when someone logs in on the device.
- Daily logs with photos, photos uploaded to a job's folders, to-dos, checking off to-dos, and clocking in, out or switching jobs are saved in an outbox on the device (`web/offline.js`). They show right away, marked "waiting to send", and are sent in the same order as soon as signal comes back. Something made offline (a log, then photos on it) gets its real id when it's sent.
- A bar at the bottom says when the app is offline and how many changes are waiting, then "All saved changes were sent." If the API turns something down when it's finally sent, the bar says what and why.
- Estimates, invoices, the schedule and the team still need a connection.

The app icons are kept in `web/icons` as text (`.b64`) and turned back into images when the Docker image is built.

## English and Spanish

The app has an EN/ES switch and remembers the choice on each device (`web/i18n.js`). The Spanish text covers the app's screens, buttons and messages, including the customer portal; what people type (job names, notes, line items) stays as they wrote it. Have a native Spanish speaker review the wording before promoting it widely.

## Customer portal

The owner or office turns on the customer portal from the job's page and gets a private link to text or email the customer (the app has Copy, Text and Email buttons). The customer needs no account. The page is `portal.html`, and the link's code goes after the `#`, so it isn't sent to the server with the page itself.

What the customer sees:

- The job's name, number, address, status and dates, and who it's for
- The schedule: titles, dates and what's done. Never notes or who's assigned
- Daily logs and photos, unless the office unchecks "Share daily logs and photos" for the job
- Estimates and change orders that were sent, approved or declined. Never drafts, and prices only: no cost, markup, profit or categories
- Invoices that were sent, with payments received (amount, date and method) and the balance. Never drafts, void invoices, references or who recorded a payment
- The contract total (approved estimate plus approved change orders) and what's been invoiced and paid

The customer can approve or decline a sent estimate or change order. Approving needs their typed name and a checked "I approve" box; declining takes an optional note. The answer is saved on the document with the name, time and network address, the office sees "Approved by Maria Lopez in the customer portal" on it, and it shows in the office's activity feed (not field crew's). If the office changed the document after the customer opened the page, the answer is refused and the customer is asked to reload, so nobody approves an old version. When the office changes the status itself, the customer's answer is cleared.

Only a fingerprint (SHA-256 hash) of each link's code is stored, so a lost link can't be shown again. Making a new link turns the old one off, and turning the portal off stops the link right away. Each job has at most one link, and deleting the job deletes it. The job page shows when the customer last opened it. One network gets 300 portal requests a minute (`RateLimits:PortalPerMinute`); a page load is one request plus one per photo.

## Team members

Each person gets their own login. Whoever signs up is the company's owner. The owner invites people from the Team tab by name, email and role, and gets a join link to text or email them. When email is on (see "Email"), "Email the link to them" sends it too. The link works once and expires after 7 days. Only a fingerprint (SHA-256 hash) of the code is stored, so a lost link can't be shown again; the owner makes a new one instead.

| Role | Can do |
|---|---|
| Owner | Everything, including inviting people, changing roles and removing people |
| Office | Jobs, clients, daily logs, photos, to-dos and everyone's time. Can't manage the team |
| Field | Only the jobs they're on (see below). Clocks in and out, adds daily logs, photos and to-dos, edits or deletes only the logs and photos they added, and sees the job files shared with them |

### What field crew see

Field crew get a simpler app made for the job site: **My jobs**, **Time** and **Account** tabs. The Today screen shows where they're going this week (each job's schedule with a map link), their time clock and their to-dos. A job's page has its address and dates, its project managers and crew, the time clock, daily logs, schedule, to-dos, photos and the files shared with them. They don't see clients' phone numbers or emails, estimates, change orders, invoices, the customer portal, the team's emails or invites, or the team's activity feed.

They only see the jobs they work on: jobs where the office put them on the **Crew** (in Edit job), jobs they manage, and jobs where they're assigned something on the schedule. The API enforces this, not just the screens: any job they're not on, and its logs, photos, to-dos and schedule, answers "not found" for them, they can't clock in on it, and the job, to-do, schedule, client and activity lists leave it out. The client list gives them only the names of their jobs' clients, and the team list gives only names and roles.

The API checks the user on every request, so a role change or removal takes effect immediately, even though the old login token hasn't expired. A company always keeps at least one owner. Daily logs and photos record who added them.

If your local database was created before team members existed, reset it once with `docker compose down -v` then `docker compose up -d` so the new tables and columns get created.

## Security

- **Password guessing:** after 5 wrong passwords for one email in 15 minutes, logins for that email are refused until the 15 minutes are up. On top of that, one network gets 60 tries a minute at logging in, signing up, invite and reset links, and changing passwords (`RateLimits:AuthPerMinute`). Both reset when the API restarts.
- **Passwords:** 8 to 72 characters (BCrypt, which stores them, only uses the first 72 bytes). Logins take the same time whether or not the email is registered.
- **Forgotten passwords:** with email on, anyone (owners included) taps "Forgot password?" on the log in screen and gets a reset link by email. The answer is the same whether or not the email has an account, so nobody can use it to find out who's registered, and one address gets at most 3 of these emails an hour. The owner can also open the Team tab, click Reset password next to the person, and text or email them the link. Either way it works once and expires in 24 hours. Without email, an owner who forgets their own password needs another owner.
- **Changing a password** (Team tab, Change password next to your name) or resetting it logs that person out on every other device. Every login token carries a fingerprint of the password, and the API checks it on each request.
- **Which websites can call the API:** set `Cors:Origins` to the web app's address. Outside development with nothing set, no other website can call it.
- Every response tells browsers not to guess file types, not to show the API inside another site, and not to send the page address along.

Behind a hosting provider's proxy, set `Proxy:TrustForwardedHeaders` to `true` so the API sees each visitor's real address (see "Going online"). Without it, every visitor shares one network limit.

## Email

BuildFree emails password reset links ("Forgot password?"), team invites when the owner asks, and a reminder to anyone still clocked in after 12 hours (see "Time clock"). Emails are plain text, in English or Spanish (whichever the person's app is set to; the clock reminder has both). Email is off until `Email__Smtp__Host` is set; without it everything works as before and links are copied and texted.

Any email service that takes SMTP works: Azure Communication Services (included with Microsoft's nonprofit grant), SendGrid, Amazon SES, or a Microsoft 365 or Gmail mailbox.

| Setting | Value |
|---|---|
| `Email__Smtp__Host` | The service's SMTP server, for example `smtp.azurecomm.net` |
| `Email__Smtp__Port` | `587` (the default) |
| `Email__Smtp__Username`, `Email__Smtp__Password` | The service's SMTP login |
| `Email__From` | The address emails come from, for example `no-reply@chcorg.net`. The service has to allow sending from it (usually by verifying the domain) |
| `Email__FromName` | The name people see, `BuildFree` by default |
| `App__Url` | The web app's public address, like `https://app.chcorg.net`, used for links in emails. Required when email is on |

The API refuses to start if `Email__Smtp__Host` is set without `Email__From` or `App__Url`. Emails are sent in the background (three tries, then the failure is in the API log), so a slow mail server never holds up the app. `Email__Smtp__UseTls` is `true` by default (STARTTLS); set it to `false` only for a local test inbox.

The checks on every pull request turn email on with [Mailpit](https://mailpit.axllent.org) as a test inbox and read what arrives: the reset link works once, Spanish emails are in Spanish, an address with no account gets nothing, invites have the same link the owner sees, and someone clocked in 13 hours ago gets one reminder, as do the owner and office. The crew trial day has a crew member reset a forgotten password from the email on his phone.

## Tests

`tests/smoke.sh` runs through every endpoint against a running API, using two test companies to check that one can never see or change the other's data. With the API running:

```
bash tests/smoke.sh
```

It needs `curl` and `jq`. GitHub runs it automatically on every pull request (see `.github/workflows/ci.yml`): it builds the API, starts it with a real PostgreSQL database, and runs the script. A green check on the pull request means everything passed.

## Database migrations

The project has migrations (in `BuildFree.Api/Migrations`), so the API upgrades the database on startup and keeps existing data. Every change to the data model needs a new migration; the regular checks fail without one.

**Create a migration on GitHub (no .NET needed on your computer):** go to the Actions tab, pick "Create database migration", click "Run workflow", choose the branch with your model changes, type a name (`InitialCreate` for the first one, then names like `AddSchedule`), and run it. It generates the migration, starts the API with it on an empty PostgreSQL database, runs `tests/smoke.sh`, then pushes the files to a new branch and opens a pull request. If GitHub won't let the workflow open the pull request, turn on Settings > Actions > General > "Allow GitHub Actions to create and approve pull requests", or open one yourself from the branch it printed. Pull requests opened by the workflow don't start the regular checks by themselves; the workflow already ran them.

**Or on your computer:**

```
dotnet tool install --global dotnet-ef
cd BuildFree.Api
dotnet ef migrations add InitialCreate
```

The regular checks on every pull request fail if a model changed without a new migration, so the online database can always be upgraded. If your local database was created before migrations, reset it once with `docker compose down -v` then `docker compose up -d`.

## Keeping records safe

- A job with an approved estimate or change order, or an invoice that went out (sent, paid or void), can't be deleted. Mark it Complete instead. Jobs with only drafts can still be deleted.
- Approved estimates and change orders can't be deleted, and sent invoices can't be deleted (void them instead). Invoices with payments can't be edited, voided or deleted.
- An estimate or change order the customer approved in the portal is locked like any approved one, and keeps who approved it and when.
- Approved time can't be changed or deleted until it's unapproved, and time stays when its job is deleted or the person leaves the team.
- Estimate, change order and invoice numbers stay unique even when two people create one at the same moment; the API quietly picks the next number and tries again.
- Unexpected errors come back as a short message (`{"error": "..."}`) and the details go to the API log. Requests the API can't read, like broken JSON, get a clear 400.

## Configuration

`Jwt:Key` in `appsettings.json` is a sample for local development only. Outside development the API refuses to start with it; set a real random key of 32+ characters with the `Jwt__Key` environment variable. Changing the key logs everyone out and makes every reset link stop working.

`Cors:Origins` (or `Cors__Origins`) lists the web addresses allowed to call the API, separated by commas, for example `https://app.buildfree.org`. It's only needed when the web app is hosted somewhere other than the API. `RateLimits:AuthPerMinute` (or `RateLimits__AuthPerMinute`) changes the per-network limit on login and password tries (60 by default). `Web:Path` points the API at a different folder for the web app. The rest of the settings for running online are under "Going online".

## Going online

**On Azure (CHCO's setup):** `infra/azure` sets up everything in one go and GitHub deploys every change merged into `main`. Step by step: [docs/azure.md](docs/azure.md). The rest of this section is for any other host.

BuildFree runs online as one Docker container (see `Dockerfile`) plus a PostgreSQL database. The container serves the web app and the API from the same address, listens on port **8080**, and has a health check at `/api/health`. Most hosts that run Docker containers work, for example Render, Railway, Fly.io, DigitalOcean App Platform or Azure Container Apps. The host gives you https.

**1. A database.** Use the host's managed PostgreSQL (version 16 or newer), which also takes daily backups; check that backups are turned on and how long they're kept. Give the API its address in one of two ways:

- `DATABASE_URL`, like `postgres://user:password@host:5432/buildfree?sslmode=require` (what most hosts hand out), or
- `ConnectionStrings__Default`, like `Host=...;Port=5432;Database=buildfree;Username=...;Password=...;SSL Mode=Require`.

The API creates and upgrades the tables itself on startup (see "Database migrations").

**2. Photo storage.** Many hosts wipe the container's disk on every deploy, so keep photos in S3-compatible storage. With Cloudflare R2: create a bucket (for example `buildfree-photos`, kept private), then create an R2 API token with read and write access to that bucket, and set:

| Setting | Value |
|---|---|
| `Photos__Storage` | `S3` |
| `Photos__S3__ServiceUrl` | `https://<your account id>.r2.cloudflarestorage.com` |
| `Photos__S3__Bucket` | the bucket name |
| `Photos__S3__AccessKey` | the token's access key ID |
| `Photos__S3__SecretKey` | the token's secret access key |

Other S3-compatible services work too (set `Photos__S3__Region` if they need a region other than `auto`). On a host with a lasting disk you can skip this and mount a volume at `/data` instead; photos are saved in `/data/photos`.

Azure Blob Storage works too (`infra/azure` sets it up): set `Photos__Storage` to `Azure`, `Photos__Azure__Container` to the container's name (`photos` by default; it must exist), and either `Photos__Azure__AccountUrl` (`https://<account>.blob.core.windows.net`, with the app's managed identity given the "Storage Blob Data Contributor" role, so no key is needed) or `Photos__Azure__ConnectionString`. Job files are kept in the same storage as photos.

**3. The other settings.**

| Setting | Value |
|---|---|
| `Jwt__Key` | A long random secret, 32+ characters. Generate one once and keep it (changing it logs everyone out) |
| `Proxy__TrustForwardedHeaders` | `true`, since the host's proxy sits in front of the container |
| `Cors__Origins` | Leave empty. Only needed if the web app is hosted at a different address from the API |
| `App__Url` and `Email__*` | To turn on email (reset links, invites and clock reminders); see "Email" |

Never commit these to git. Put them in the host's settings or secrets screen.

**4. After it's up.** Open the address the host gives you and sign up; whoever signs up first owns that company. If the host offers a health check setting, point it at `/api/health`. GitHub's checks build and test this same container image on every pull request (the "docker" check), so a green check means it starts and passes the end-to-end tests.

## Status

Early. Milestone 1 is feature complete, in English and Spanish, with the phone app, and ready to host. Microsoft approved CHCO's nonprofit grant; the Azure setup and automatic deploys are ready (see docs/azure.md) for when the Azure credit is active. Email (reset links, invites and clock reminders) is built and tested with a test inbox, and switches on with the email settings. Invoices and customers export to QuickBooks Online. After going online: a trial on one real job and a test on a real iPhone and Android phone.
