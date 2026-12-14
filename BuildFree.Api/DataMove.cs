using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace BuildFree.Api;

// Moving a company's data in and out of BuildFree.
//
// Export: the owner downloads everything in one ZIP: every table as JSON,
// the main lists as spreadsheets (CSV), and every photo and job file in
// folders by job. Nobody is locked in.
//
// Import: the owner or office brings in jobs (with their clients) or clients
// from another app, like Buildertrend, from rows the web app read out of an
// Excel or CSV file. Rows already in BuildFree are skipped, so importing the
// same file twice doesn't make copies. With ?dryRun=true nothing is saved and
// the answer says what would happen.
public static class DataMove
{
    const int MaxImportRows = 2000;
    static readonly CultureInfo US = CultureInfo.GetCultureInfo("en-US");

    public static void MapDataMove(this WebApplication app)
    {
        var data = app.MapGroup("/api").RequireAuthorization();

        data.MapGet("/export", async (HttpContext ctx, AppDbContext db, IPhotoStore store, ILogger<AppDbContext> logger,
            Microsoft.Extensions.Options.IOptions<Microsoft.AspNetCore.Http.Json.JsonOptions> json) =>
        {
            var me = Me(ctx);
            if (me.Role != UserRole.Owner)
                return Results.Json(new { error = "Only the owner can download all of the company's data." }, statusCode: StatusCodes.Status403Forbidden);
            var path = Path.Combine(Path.GetTempPath(), $"buildfree-export-{Guid.NewGuid():N}.zip");
            try
            {
                await WriteExport(path, me.AccountId, db, store, logger, json.Value.SerializerOptions);
            }
            catch
            {
                File.Delete(path);
                throw;
            }
            Feed.Add(db, me, "export", "downloaded all of the company's data", officeOnly: true);
            await db.SaveChangesAsync();
            var company = await db.Accounts.Where(a => a.Id == me.AccountId).Select(a => a.Name).FirstAsync();
            var name = $"buildfree-{Slug(company)}-{DateTime.UtcNow:yyyy-MM-dd}.zip";
            ctx.Response.Headers.CacheControl = "private, no-store";
            // The temp file is deleted as soon as the download stream closes.
            var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None, 81920, FileOptions.DeleteOnClose | FileOptions.Asynchronous);
            return Results.Stream(stream, "application/zip", fileDownloadName: name);
        });

        data.MapPost("/import/jobs", async (ImportJobsRequest r, bool? dryRun, HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            var rows = r.Rows ?? new();
            if (rows.Count == 0) return Bad("There are no rows to import.");
            if (rows.Count > MaxImportRows) return Bad($"Import up to {MaxImportRows:N0} rows at a time.");

            var existingJobs = await db.Projects.Where(p => p.AccountId == me.AccountId)
                .Select(p => new { p.Name, p.Address, p.Number }).ToListAsync();
            var seen = existingJobs.Select(j => JobKey(j.Name, j.Address)).ToHashSet();
            var usedNumbers = existingJobs.Where(j => j.Number != null).Select(j => j.Number!.Value).ToHashSet();
            var next = await JobNumbers.Next(db, me.AccountId);
            var clients = new ClientBook(await db.Clients.Where(c => c.AccountId == me.AccountId).ToListAsync());
            var inFile = new HashSet<string>();
            var skipped = new List<object>();
            var added = new List<Project>();
            var clientsAdded = 0;

            for (var i = 0; i < rows.Count; i++)
            {
                var row = rows[i];
                var name = Clean(row.Name);
                var address = Clean(row.Address);
                string? reason = null;
                DateOnly? start = null, end = null;
                if (name is null) reason = "No job name";
                else if (name.Length > 200) reason = "Job name is too long";
                else if (address is { Length: > 300 }) reason = "Address is too long";
                else if (!TryDate(row.StartDate, out start)) reason = "The start date isn't a date";
                else if (!TryDate(row.EndDate, out end)) reason = "The end date isn't a date";
                else if (start is DateOnly s && end is DateOnly e && e < s) reason = "The end date is before the start date";
                else if (CheckClientRow(row.ClientName, row.ClientEmail, row.ClientPhone) is string bad) reason = bad;
                else if (seen.Contains(JobKey(name, address))) reason = "Already in BuildFree";
                else if (!inFile.Add(JobKey(name, address))) reason = "In the file twice";
                if (reason is not null) { skipped.Add(new { row = i + 1, name = name ?? "", reason }); continue; }

                Client? client = null;
                if (Clean(row.ClientName) is string clientName)
                {
                    client = clients.Find(clientName, Clean(row.ClientEmail));
                    if (client is null)
                    {
                        client = new Client { AccountId = me.AccountId, Name = clientName, Email = Clean(row.ClientEmail)?.ToLowerInvariant(), Phone = Clean(row.ClientPhone) };
                        clients.Add(client);
                        db.Clients.Add(client);
                        clientsAdded++;
                    }
                }

                // Keep the job's own number when it has a free one; otherwise the next one.
                int number;
                if (int.TryParse(Clean(row.Number)?.TrimStart('#'), NumberStyles.None, US, out var own) && own is >= 1 and <= JobNumbers.Max && usedNumbers.Add(own))
                    number = own;
                else
                {
                    while (usedNumbers.Contains(next)) next++;
                    number = next;
                    usedNumbers.Add(next);
                }

                var job = new Project
                {
                    AccountId = me.AccountId, Name = name!, Address = address, ClientId = client?.Id,
                    StartDate = start, EndDate = end, Status = StatusFrom(row.Status), Number = number
                };
                db.Projects.Add(job);
                added.Add(job);
            }

            if (dryRun != true && added.Count > 0)
            {
                Feed.Add(db, me, "job", added.Count == 1 ? $"imported the job {JobNumbers.Label(added[0])}" : $"imported {added.Count} jobs");
                try { await db.SaveChangesAsync(); }
                catch (DbUpdateException)
                {
                    return Results.Json(new { error = "Someone added a job at the same time. Try the import again; jobs already in BuildFree are skipped." }, statusCode: StatusCodes.Status409Conflict);
                }
            }
            return Results.Ok(new { added = added.Count, clientsAdded, skipped, dryRun = dryRun == true });
        }).AddEndpointFilter(OfficeOnly);

        data.MapPost("/import/clients", async (ImportClientsRequest r, bool? dryRun, HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            var rows = r.Rows ?? new();
            if (rows.Count == 0) return Bad("There are no rows to import.");
            if (rows.Count > MaxImportRows) return Bad($"Import up to {MaxImportRows:N0} rows at a time.");
            var clients = new ClientBook(await db.Clients.Where(c => c.AccountId == me.AccountId).ToListAsync());
            var skipped = new List<object>();
            var added = 0;
            for (var i = 0; i < rows.Count; i++)
            {
                var row = rows[i];
                var name = Clean(row.Name);
                var email = Clean(row.Email)?.ToLowerInvariant();
                var reason = name is null ? "No client name" : CheckClientRow(name, email, row.Phone);
                if (reason is null && clients.Find(name!, email) is not null) reason = "Already in BuildFree";
                if (reason is not null) { skipped.Add(new { row = i + 1, name = name ?? "", reason }); continue; }
                var client = new Client { AccountId = me.AccountId, Name = name!, Email = email, Phone = Clean(row.Phone) };
                clients.Add(client);
                db.Clients.Add(client);
                added++;
            }
            if (dryRun != true && added > 0)
            {
                Feed.Add(db, me, "client", added == 1 ? "imported 1 client" : $"imported {added} clients", officeOnly: true);
                await db.SaveChangesAsync();
            }
            return Results.Ok(new { added, clientsAdded = added, skipped, dryRun = dryRun == true });
        }).AddEndpointFilter(OfficeOnly);
    }

    // ---------- Export ----------

    static async Task WriteExport(string path, Guid accountId, AppDbContext db, IPhotoStore store, ILogger logger, JsonSerializerOptions json)
    {
        var account = await db.Accounts.FirstAsync(a => a.Id == accountId);
        var team = await db.Users.Where(u => u.AccountId == accountId).OrderBy(u => u.CreatedAt).ToListAsync();
        var clients = await db.Clients.Where(c => c.AccountId == accountId).OrderBy(c => c.Name).ToListAsync();
        var jobs = await db.Projects.Where(p => p.AccountId == accountId).OrderBy(p => p.Number).ToListAsync();
        var logs = await db.Logs.Where(l => l.AccountId == accountId).OrderBy(l => l.Date).ToListAsync();
        var photos = await db.Photos.Where(p => p.AccountId == accountId).OrderBy(p => p.CreatedAt).ToListAsync();
        var files = await db.JobFiles.Where(f => f.AccountId == accountId).OrderBy(f => f.CreatedAt).ToListAsync();
        var todos = await db.Todos.Where(t => t.AccountId == accountId).OrderBy(t => t.CreatedAt).ToListAsync();
        var schedule = await db.ScheduleItems.Where(s => s.AccountId == accountId).OrderBy(s => s.StartDate).ToListAsync();
        var daysOff = await db.NonWorkdays.Where(d => d.AccountId == accountId).OrderBy(d => d.Date).ToListAsync();
        var estimates = await db.Estimates.Where(e => e.AccountId == accountId).OrderBy(e => e.CreatedAt).ToListAsync();
        var estimateIds = estimates.Select(e => e.Id).ToList();
        var items = await db.EstimateItems.Where(i => estimateIds.Contains(i.EstimateId)).OrderBy(i => i.Position).ToListAsync();
        var invoices = await db.Invoices.Where(i => i.AccountId == accountId).OrderBy(i => i.Number).ToListAsync();
        var invoiceIds = invoices.Select(i => i.Id).ToList();
        var lines = await db.InvoiceLines.Where(l => invoiceIds.Contains(l.InvoiceId)).OrderBy(l => l.Position).ToListAsync();
        var payments = await db.Payments.Where(p => p.AccountId == accountId).OrderBy(p => p.Date).ToListAsync();
        var time = await db.TimeEntries.Where(t => t.AccountId == accountId).OrderBy(t => t.ClockIn).ToListAsync();
        var activity = await db.Activities.Where(a => a.AccountId == accountId).OrderBy(a => a.CreatedAt).ToListAsync();

        await using var fs = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, FileOptions.Asynchronous);
        using var zip = new ZipArchive(fs, ZipArchiveMode.Create);

        var exported = DateTime.UtcNow;
        Text(zip, "README.txt", Readme(account.Name, exported, jobs.Count, photos.Count, files.Count));

        // Every table, as JSON. Passwords, sign-in codes and storage paths are never included.
        Json(zip, "data/company.json", new { account.Id, account.Name, account.CreatedAt, account.WorkDays, exportedAt = exported }, json);
        Json(zip, "data/team.json", team, json);
        Json(zip, "data/clients.json", clients, json);
        Json(zip, "data/jobs.json", jobs, json);
        Json(zip, "data/daily-logs.json", logs, json);
        Json(zip, "data/photos.json", photos, json);
        Json(zip, "data/files.json", files, json);
        Json(zip, "data/todos.json", todos, json);
        Json(zip, "data/schedule.json", schedule, json);
        Json(zip, "data/days-off.json", daysOff, json);
        Json(zip, "data/estimates.json", estimates.Select(e => new { estimate = e, items = items.Where(i => i.EstimateId == e.Id) }), json);
        Json(zip, "data/invoices.json", invoices.Select(i => new { invoice = i, lines = lines.Where(l => l.InvoiceId == i.Id), payments = payments.Where(p => p.InvoiceId == i.Id) }), json);
        Json(zip, "data/time.json", time, json);
        Json(zip, "data/activity.json", activity, json);

        // The main lists as spreadsheets.
        var clientName = clients.ToDictionary(c => c.Id, c => c.Name);
        var jobName = jobs.ToDictionary(j => j.Id, j => JobNumbers.Label(j));
        Csv(zip, "spreadsheets/jobs.csv", new[] { "Number", "Name", "Address", "Status", "Client", "Start", "End", "Created" },
            jobs.Select(j => new[] { j.Number?.ToString(US) ?? "", j.Name, j.Address ?? "", j.Status.ToString(),
                j.ClientId is Guid c && clientName.TryGetValue(c, out var n) ? n : "", Day(j.StartDate), Day(j.EndDate), Day(DateOnly.FromDateTime(j.CreatedAt)) }));
        Csv(zip, "spreadsheets/clients.csv", new[] { "Name", "Email", "Phone" },
            clients.Select(c => new[] { c.Name, c.Email ?? "", c.Phone ?? "" }));
        Csv(zip, "spreadsheets/todos.csv", new[] { "Job", "To-do", "Due", "Done" },
            todos.Select(t => new[] { jobName.GetValueOrDefault(t.ProjectId, ""), t.Title, Day(t.DueDate), t.Done ? "Yes" : "No" }));
        Csv(zip, "spreadsheets/time.csv", new[] { "Person", "Job", "Clock in (UTC)", "Clock out (UTC)", "Break minutes", "Hours", "Approved", "Notes" },
            time.Select(t => new[] { t.UserName, t.JobName, t.ClockIn.ToString("yyyy-MM-dd HH:mm", US), t.ClockOut?.ToString("yyyy-MM-dd HH:mm", US) ?? "",
                t.BreakMinutes.ToString(US), t.ClockOut is DateTime o ? Math.Max(0, (o - t.ClockIn).TotalHours - t.BreakMinutes / 60.0).ToString("0.00", US) : "",
                t.Approved ? "Yes" : "No", t.Notes ?? "" }));

        // Photos and files, in folders by job. The JSON lists say which is which.
        var taken = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in photos)
        {
            var folder = $"photos/{Folder(jobName.GetValueOrDefault(p.ProjectId, "Deleted job"))}" + (p.Folder is string f ? "/" + Folder(f) : "");
            var name = Unique(taken, $"{folder}/{p.CreatedAt:yyyy-MM-dd} {Folder(Path.GetFileNameWithoutExtension(p.FileName))}{Ext(p.FileName, p.ContentType)}");
            await Copy(zip, name, p.StorageKey, store, logger);
        }
        foreach (var file in files)
        {
            var name = Unique(taken, $"files/{Folder(jobName.GetValueOrDefault(file.ProjectId, "Deleted job"))}/{JobFiles.Label(file.Category)}/{Folder(file.FileName)}");
            await Copy(zip, name, file.StorageKey, store, logger);
        }
    }

    static async Task Copy(ZipArchive zip, string name, string key, IPhotoStore store, ILogger logger)
    {
        await using var source = await store.OpenAsync(key);
        if (source is null) { logger.LogWarning("Export: stored file {Key} is missing", key); return; }
        // Photos and PDFs are already compressed, so they're stored as they are.
        var entry = zip.CreateEntry(name, CompressionLevel.NoCompression);
        await using var target = entry.Open();
        await source.CopyToAsync(target);
    }

    static void Json<T>(ZipArchive zip, string name, T value, JsonSerializerOptions options)
    {
        var pretty = new JsonSerializerOptions(options) { WriteIndented = true };
        using var s = zip.CreateEntry(name, CompressionLevel.Optimal).Open();
        JsonSerializer.Serialize(s, value, pretty);
    }

    static void Text(ZipArchive zip, string name, string text)
    {
        using var s = zip.CreateEntry(name, CompressionLevel.Optimal).Open();
        s.Write(Encoding.UTF8.GetBytes(text.ReplaceLineEndings("\r\n")));
    }

    // A CSV with a byte-order mark so Excel reads accents right. A cell
    // starting with = + - or @ gets a leading apostrophe so spreadsheet apps
    // don't run it as a formula.
    static void Csv(ZipArchive zip, string name, string[] header, IEnumerable<string[]> rows)
    {
        var csv = new StringBuilder();
        void Row(string[] cells) => csv.Append(string.Join(",", cells.Select(c =>
        {
            if (c.Length > 0 && "=+-@\t\r".Contains(c[0])) c = "'" + c;
            return c.IndexOfAny(new[] { ',', '"', '\n', '\r' }) >= 0 ? "\"" + c.Replace("\"", "\"\"") + "\"" : c;
        }))).Append("\r\n");
        Row(header);
        foreach (var r in rows) Row(r);
        using var s = zip.CreateEntry(name, CompressionLevel.Optimal).Open();
        s.Write(Encoding.UTF8.GetPreamble());
        s.Write(Encoding.UTF8.GetBytes(csv.ToString()));
    }

    static string Readme(string company, DateTime at, int jobs, int photos, int files) => $"""
        BuildFree export for {company}
        Downloaded {at:yyyy-MM-dd HH:mm} UTC: {jobs} jobs, {photos} photos, {files} files.

        spreadsheets/  Jobs, clients, to-dos and time, ready to open in Excel or Google Sheets.
        photos/        Every photo, in a folder per job (and per photo folder, like "Walk").
        files/         Every job file, in a folder per job and category (Plans, Permits, Contracts, Other).
        data/          Everything, as JSON: the company, team, clients, jobs, daily logs, photos,
                       files, to-dos, schedule, days off, estimates and change orders with their
                       lines, invoices with lines and payments, time, and the activity feed.
                       Ids link the lists together (a job's clientId is a client's id, and so on).

        Times in data/ and time.csv are in UTC. Passwords and sign-in codes are never exported.
        Keep this file somewhere safe: it has your customers' contact details and your prices.
        """;

    static string Day(DateOnly? d) => d?.ToString("yyyy-MM-dd", US) ?? "";

    // A name that's safe as a folder or file name on Windows, Mac and Linux.
    static string Folder(string name)
    {
        var bad = Path.GetInvalidFileNameChars().Concat(new[] { '/', '\\', ':', '*', '?', '"', '<', '>', '|' }).ToHashSet();
        var clean = new string(name.Select(c => bad.Contains(c) || char.IsControl(c) ? '_' : c).ToArray()).Trim().TrimEnd('.');
        if (clean.Length == 0) clean = "_";
        return clean.Length > 80 ? clean[..80].TrimEnd() : clean;
    }

    static string Ext(string fileName, string contentType)
    {
        var ext = Path.GetExtension(fileName);
        if (ext.Length is > 1 and <= 6) return ext.ToLowerInvariant();
        return contentType switch { "image/png" => ".png", "image/gif" => ".gif", "image/webp" => ".webp", _ => ".jpg" };
    }

    // Adds " (2)", " (3)"... before the extension when a name is already used.
    static string Unique(HashSet<string> taken, string name)
    {
        if (taken.Add(name)) return name;
        var ext = Path.GetExtension(name);
        var stem = name[..^ext.Length];
        for (var n = 2; ; n++)
            if (taken.Add($"{stem} ({n}){ext}")) return $"{stem} ({n}){ext}";
    }

    static string Slug(string s)
    {
        var slug = new string(s.ToLowerInvariant().Select(c => char.IsAsciiLetterOrDigit(c) ? c : '-').ToArray());
        while (slug.Contains("--")) slug = slug.Replace("--", "-");
        slug = slug.Trim('-');
        return slug.Length == 0 ? "company" : slug.Length > 40 ? slug[..40].Trim('-') : slug;
    }

    // ---------- Import ----------

    static string JobKey(string name, string? address) =>
        (name.Trim() + "|" + (address ?? "").Trim()).ToLowerInvariant();

    static string? CheckClientRow(string? name, string? email, string? phone)
    {
        var n = Clean(name);
        var e = Clean(email);
        if (n is null && (e is not null || Clean(phone) is not null)) return "Client email or phone without a client name";
        if (n is { Length: > 200 }) return "Client name is too long";
        if (e is not null && !LooksLikeEmail(e)) return "The client email doesn't look right";
        if (Clean(phone) is { Length: > 40 }) return "Client phone is too long";
        return null;
    }

    static bool LooksLikeEmail(string s) =>
        s.Length <= 254 && System.Net.Mail.MailAddress.TryCreate(s, out var parsed) && string.Equals(parsed.Address, s, StringComparison.OrdinalIgnoreCase);

    // Dates as the web app sends them (yyyy-mm-dd), or as people type them in
    // spreadsheets (12/31/2026, Dec 31 2026, with or without a time).
    static readonly string[] DateFormats = { "yyyy-MM-dd", "M/d/yyyy", "M/d/yy", "M-d-yyyy", "yyyy/M/d", "MMM d, yyyy", "MMMM d, yyyy", "d-MMM-yyyy", "d-MMM-yy" };
    static bool TryDate(string? text, out DateOnly? date)
    {
        date = null;
        var t = Clean(text);
        if (t is null) return true;
        DateOnly d;
        if (DateOnly.TryParseExact(t, DateFormats, US, DateTimeStyles.AllowWhiteSpaces, out var exact)) d = exact;
        else if (DateTime.TryParse(t, US, DateTimeStyles.AllowWhiteSpaces, out var loose)) d = DateOnly.FromDateTime(loose);
        else return false;
        if (d.Year is < 1900 or > 2200) return false;
        date = d;
        return true;
    }

    // Job statuses from other apps, in their words.
    public static ProjectStatus StatusFrom(string? text)
    {
        var s = (Clean(text) ?? "").ToLowerInvariant();
        if (s.Contains("hold") || s.Contains("pause") || s.Contains("suspend")) return ProjectStatus.OnHold;
        if (s.Contains("clos") || s.Contains("complet") || s.Contains("done") || s.Contains("finish") || s.Contains("warranty") || s.Contains("archiv")) return ProjectStatus.Complete;
        if (s.Contains("open") || s.Contains("active") || s.Contains("progress") || s.Contains("started") || s.Contains("construction")) return ProjectStatus.Active;
        return ProjectStatus.Planning;   // presale, lead, bidding, pending or blank
    }

    // Finds a client by email first, then by name (both ignoring case), so
    // the same customer in several rows becomes one client.
    sealed class ClientBook
    {
        readonly Dictionary<string, Client> byEmail = new(StringComparer.OrdinalIgnoreCase);
        readonly Dictionary<string, Client> byName = new(StringComparer.OrdinalIgnoreCase);
        public ClientBook(IEnumerable<Client> existing) { foreach (var c in existing) Add(c); }
        public void Add(Client c)
        {
            if (!string.IsNullOrWhiteSpace(c.Email)) byEmail.TryAdd(c.Email.Trim(), c);
            byName.TryAdd(c.Name.Trim(), c);
        }
        public Client? Find(string name, string? email) =>
            (email is not null && byEmail.TryGetValue(email.Trim(), out var c)) ? c
            : byName.TryGetValue(name.Trim(), out var n) ? n : null;
    }

    static async ValueTask<object?> OfficeOnly(EndpointFilterInvocationContext ctx, EndpointFilterDelegate next)
    {
        var me = ctx.HttpContext.Items["me"] as User;
        if (me is null || me.Role == UserRole.Field)
            return Results.Json(new { error = "Only the owner or office staff can import." }, statusCode: StatusCodes.Status403Forbidden);
        return await next(ctx);
    }

    static User Me(HttpContext ctx) => (User)ctx.Items["me"]!;
    static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    static IResult Bad(string message) => Results.BadRequest(new { error = message });
}

// One row from the spreadsheet, as the web app matched its columns. Every
// value is text, the way it was in the file; the server reads dates,
// numbers and statuses itself.
public record ImportJobRow(string? Name, string? Number, string? Address, string? Status, string? StartDate, string? EndDate,
    string? ClientName, string? ClientEmail, string? ClientPhone);
public record ImportJobsRequest(List<ImportJobRow>? Rows);
public record ImportClientRow(string? Name, string? Email, string? Phone);
public record ImportClientsRequest(List<ImportClientRow>? Rows);
