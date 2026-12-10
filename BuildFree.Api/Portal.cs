using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;

namespace BuildFree.Api;

// The homeowner portal: a private page where the customer follows their job
// without an account. The owner or office turns it on for a job and gets a
// link to text or email; anyone with the link can see the page, so it only
// shows what's meant for the customer:
//
//   - the job's status, dates and schedule (titles and dates, not notes or crew)
//   - daily logs and photos, unless the office turns that off for the job
//   - estimates and change orders that were sent (never drafts), with prices
//     only: no cost, markup or profit
//   - invoices that were sent, with payments received and the balance
//   - the contract total: the approved estimate plus approved change orders
//
// The customer can approve or decline a sent estimate or change order by
// typing their name. That's recorded on it (who, when, from where) and shows
// in the office's activity feed. If the office changed it after the customer
// opened the page, the answer is refused so nobody approves an old version.
//
// Only a hash of the link's code is stored. Making a new link turns the old
// one off, and turning the portal off stops the link right away.
public static class Portal
{
    const int MaxLogs = 200;
    static readonly TimeSpan ViewedEvery = TimeSpan.FromMinutes(5);

    public static void MapPortal(this WebApplication app)
    {
        // ---------- For the owner and office ----------

        var jobs = app.MapGroup("/api/projects").RequireAuthorization().AddEndpointFilter(OfficeOnly);

        // Whether the job's portal is on, what it shares and when the customer last looked.
        jobs.MapGet("/{id:guid}/portal", async (Guid id, ClaimsPrincipal me, AppDbContext db) =>
        {
            var accountId = AccountId(me);
            if (!await db.Projects.AnyAsync(p => p.Id == id && p.AccountId == accountId)) return Results.NotFound();
            var link = await db.PortalLinks.FirstOrDefaultAsync(l => l.ProjectId == id && l.AccountId == accountId);
            return Results.Ok(Settings(link));
        });

        // Turns the portal on, or makes a new link (the old one stops working).
        // The code is only returned here, so the office copies the link right away.
        jobs.MapPost("/{id:guid}/portal", async (Guid id, PortalSettingsRequest r, ClaimsPrincipal me, HttpContext ctx, AppDbContext db) =>
        {
            var accountId = AccountId(me);
            var job = await db.Projects.FirstOrDefaultAsync(p => p.Id == id && p.AccountId == accountId);
            if (job is null) return Results.NotFound();
            var old = await db.PortalLinks.FirstOrDefaultAsync(l => l.ProjectId == id && l.AccountId == accountId);
            if (old is not null)
            {
                db.PortalLinks.Remove(old);
                await db.SaveChangesAsync(); // frees the job's one link before the new one is added
            }
            var code = NewCode();
            var link = new PortalLink
            {
                AccountId = accountId,
                ProjectId = id,
                CodeHash = Hash(code),
                ShowLogs = r.ShowLogs ?? old?.ShowLogs ?? true,
                CreatedBy = Me(ctx).Name
            };
            db.PortalLinks.Add(link);
            Feed.Add(db, Me(ctx), "portal", old is null ? "turned on the customer portal" : "made a new customer portal link (the old one stopped working)", job, officeOnly: true);
            await db.SaveChangesAsync();
            return Results.Ok(new { code, portal = Settings(link) });
        });

        jobs.MapPut("/{id:guid}/portal", async (Guid id, PortalSettingsRequest r, ClaimsPrincipal me, HttpContext ctx, AppDbContext db) =>
        {
            var accountId = AccountId(me);
            var job = await db.Projects.FirstOrDefaultAsync(p => p.Id == id && p.AccountId == accountId);
            if (job is null) return Results.NotFound();
            var link = await db.PortalLinks.FirstOrDefaultAsync(l => l.ProjectId == id && l.AccountId == accountId);
            if (link is null) return Results.NotFound(new { error = "The customer portal is off for this job. Turn it on first." });
            if (r.ShowLogs is bool show && show != link.ShowLogs)
            {
                link.ShowLogs = show;
                Feed.Add(db, Me(ctx), "portal", show ? "started sharing daily logs and photos in the customer portal" : "stopped sharing daily logs and photos in the customer portal", job, officeOnly: true);
                await db.SaveChangesAsync();
            }
            return Results.Ok(Settings(link));
        });

        // Turns the portal off; the link stops working right away.
        jobs.MapDelete("/{id:guid}/portal", async (Guid id, ClaimsPrincipal me, HttpContext ctx, AppDbContext db) =>
        {
            var accountId = AccountId(me);
            var job = await db.Projects.FirstOrDefaultAsync(p => p.Id == id && p.AccountId == accountId);
            if (job is null) return Results.NotFound();
            var link = await db.PortalLinks.FirstOrDefaultAsync(l => l.ProjectId == id && l.AccountId == accountId);
            if (link is null) return Results.NoContent();
            db.PortalLinks.Remove(link);
            Feed.Add(db, Me(ctx), "portal", "turned off the customer portal", job, officeOnly: true);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        // ---------- For the customer (no login, just the link) ----------

        var portal = app.MapGroup("/api/portal").RequireRateLimiting("portal");

        // Everything the portal page shows, in one request.
        portal.MapGet("/{code}", async (string code, AppDbContext db) =>
        {
            var found = await Find(db, code);
            if (found is null) return LinkBroken();
            var (link, job) = found.Value;

            if (link.LastViewedAt is null || link.LastViewedAt < DateTime.UtcNow - ViewedEvery)
            {
                link.LastViewedAt = DateTime.UtcNow;
                await db.SaveChangesAsync();
            }

            var accountId = job.AccountId;
            var company = await db.Accounts.Where(a => a.Id == accountId).Select(a => a.Name).FirstAsync();
            var client = job.ClientId is Guid cid
                ? await db.Clients.Where(c => c.Id == cid && c.AccountId == accountId).Select(c => c.Name).FirstOrDefaultAsync()
                : null;

            // Sent, approved and declined estimates and change orders. Drafts stay private.
            var docs = await db.Estimates
                .Where(e => e.ProjectId == job.Id && e.AccountId == accountId && e.Status != EstimateStatus.Draft)
                .OrderByDescending(e => e.Number).ToListAsync();
            var docIds = docs.Select(e => e.Id).ToList();
            var items = await db.EstimateItems.Where(i => docIds.Contains(i.EstimateId)).ToListAsync();
            object Doc(Estimate e) => Estimates.CustomerView(e, items.Where(i => i.EstimateId == e.Id));

            // Invoices that went out. Drafts and void ones stay private.
            var invoices = await db.Invoices
                .Where(i => i.ProjectId == job.Id && i.AccountId == accountId && i.Status == InvoiceStatus.Sent)
                .OrderByDescending(i => i.Number).ToListAsync();
            var invoiceIds = invoices.Select(i => i.Id).ToList();
            var lines = await db.InvoiceLines.Where(l => invoiceIds.Contains(l.InvoiceId)).ToListAsync();
            var payments = await db.Payments.Where(p => invoiceIds.Contains(p.InvoiceId)).ToListAsync();
            var invoiced = lines.Sum(l => l.Amount);
            var paid = payments.Sum(p => p.Amount);

            var contract = await Estimates.Contract(db, job.Id, accountId);

            var schedule = await db.ScheduleItems.Where(i => i.ProjectId == job.Id && i.AccountId == accountId)
                .OrderBy(i => i.StartDate).ThenBy(i => i.EndDate).ThenBy(i => i.Title)
                .Select(i => new { i.Id, i.Title, i.StartDate, i.EndDate, i.Done }).ToListAsync();

            object logs = Array.Empty<object>();
            if (link.ShowLogs)
            {
                var logList = await db.Logs.Where(l => l.ProjectId == job.Id && l.AccountId == accountId)
                    .OrderByDescending(l => l.Date).ThenByDescending(l => l.CreatedAt).Take(MaxLogs).ToListAsync();
                var logIds = logList.Select(l => l.Id).ToList();
                var photos = await db.Photos.Where(p => p.LogId != null && logIds.Contains(p.LogId.Value) && p.AccountId == accountId)
                    .OrderBy(p => p.CreatedAt).Select(p => new { p.Id, p.LogId, p.Caption }).ToListAsync();
                logs = logList.Select(l => new
                {
                    l.Id, l.Date, l.Notes, l.Author, l.CrewCount,
                    Photos = photos.Where(p => p.LogId == l.Id).Select(p => new { p.Id, p.Caption }).ToList()
                }).ToList();
            }

            return Results.Ok(new
            {
                Company = company,
                Job = new { job.Number, job.Name, job.Address, job.Status, job.StartDate, job.EndDate },
                Client = client,
                link.ShowLogs,
                Contract = new
                {
                    HasContract = contract!.Original is not null,
                    contract.Original,
                    contract.ApprovedChanges,
                    contract.Revised,
                    contract.DaysAdded
                },
                Billing = new { Invoiced = invoiced, Paid = paid, BalanceDue = invoiced - paid },
                Estimates = docs.Where(e => e.Kind == EstimateKind.Estimate).Select(Doc).ToList(),
                ChangeOrders = docs.Where(e => e.Kind == EstimateKind.ChangeOrder).Select(Doc).ToList(),
                Invoices = invoices.Select(i => Invoices.CustomerView(i, lines.Where(l => l.InvoiceId == i.Id), payments.Where(p => p.InvoiceId == i.Id))).ToList(),
                Schedule = schedule,
                Logs = logs
            });
        });

        // A photo from one of the job's daily logs, when the job shares them.
        // Photos only in the job's folders stay with the team.
        portal.MapGet("/{code}/photos/{id:guid}", async (string code, Guid id, AppDbContext db, IPhotoStore store, HttpResponse res) =>
        {
            var found = await Find(db, code);
            if (found is null || !found.Value.Link.ShowLogs) return Results.NotFound();
            var job = found.Value.Job;
            var photo = await db.Photos.FirstOrDefaultAsync(p => p.Id == id && p.LogId != null && p.ProjectId == job.Id && p.AccountId == job.AccountId);
            if (photo is null) return Results.NotFound();
            var stream = await store.OpenAsync(photo.StorageKey);
            if (stream is null) return Results.NotFound();
            res.Headers.CacheControl = "private, max-age=86400";
            res.Headers.XContentTypeOptions = "nosniff";
            return Results.Stream(stream, photo.ContentType);
        });

        portal.MapPost("/{code}/estimates/{id:guid}/approve", (string code, Guid id, PortalResponseRequest r, HttpContext ctx, AppDbContext db) =>
            Respond(db, ctx, code, id, r, approve: true));
        portal.MapPost("/{code}/estimates/{id:guid}/decline", (string code, Guid id, PortalResponseRequest r, HttpContext ctx, AppDbContext db) =>
            Respond(db, ctx, code, id, r, approve: false));
    }

    // The customer's answer on a sent estimate or change order.
    static async Task<IResult> Respond(AppDbContext db, HttpContext ctx, string code, Guid id, PortalResponseRequest r, bool approve)
    {
        var found = await Find(db, code);
        if (found is null) return LinkBroken();
        var job = found.Value.Job;
        var estimate = await db.Estimates.FirstOrDefaultAsync(e =>
            e.Id == id && e.ProjectId == job.Id && e.AccountId == job.AccountId && e.Status != EstimateStatus.Draft);
        if (estimate is null) return Results.NotFound();
        var what = Estimates.Name(estimate.Kind);

        var name = Clean(r.Name);
        if (name is null) return Bad("Type your full name.");
        if (name.Length > 200) return Bad("Name is too long.");
        var note = Clean(r.Note);
        if (note is not null && note.Length > 2000) return Bad("Note is too long.");
        if (approve && !r.Agree) return Bad($"Check the box to approve this {what}.");

        if (estimate.Status != EstimateStatus.Sent)
            return Results.Conflict(new { error = $"This {what} was already {estimate.Status.ToString().ToLowerInvariant()}. Reload the page to see the latest." });
        // The customer answers the version they saw. If the office changed it
        // since, they reload and look again first.
        if (r.UpdatedAt is not DateTime seen || Math.Abs((Clock.AsUtc(seen) - estimate.UpdatedAt).TotalMilliseconds) >= 1)
            return Results.Conflict(new { error = $"This {what} was changed since you opened it. Reload the page to see the latest version." });

        var items = await db.EstimateItems.Where(i => i.EstimateId == estimate.Id).ToListAsync();
        var total = Estimates.CustomerTotal(estimate, items);
        estimate.Status = approve ? EstimateStatus.Approved : EstimateStatus.Declined;
        estimate.RespondedBy = name;
        estimate.RespondedAt = DateTime.UtcNow;
        estimate.RespondedFrom = ctx.Connection.RemoteIpAddress?.ToString();
        estimate.ResponseNote = note;
        estimate.UpdatedAt = DateTime.UtcNow;
        var verb = approve ? "approved" : "declined";
        Feed.AddCustomer(db, job, name, Estimates.FeedKind(estimate.Kind),
            $"{verb} {what} #{estimate.Number} · {estimate.Title} ({Feed.Money(total)}) in the customer portal" + (note is null ? "" : $": \"{note}\""));
        await db.SaveChangesAsync();
        return Results.Ok(Estimates.CustomerView(estimate, items));
    }

    // ---------- Helpers ----------

    static object Settings(PortalLink? link) => link is null
        ? new { Enabled = false, ShowLogs = true, CreatedBy = (string?)null, CreatedAt = (DateTime?)null, LastViewedAt = (DateTime?)null }
        : new { Enabled = true, link.ShowLogs, CreatedBy = (string?)link.CreatedBy, CreatedAt = (DateTime?)link.CreatedAt, link.LastViewedAt };

    // 32 random bytes, written so they fit in a link (base64url, no padding).
    static string NewCode() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    static string Hash(string code) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(code)));

    // The link and its job, if the code is a live portal link.
    static async Task<(PortalLink Link, Project Job)?> Find(AppDbContext db, string code)
    {
        if (string.IsNullOrWhiteSpace(code) || code.Length > 100) return null;
        var hash = Hash(code.Trim());
        var link = await db.PortalLinks.FirstOrDefaultAsync(l => l.CodeHash == hash);
        if (link is null) return null;
        var job = await db.Projects.FirstOrDefaultAsync(p => p.Id == link.ProjectId && p.AccountId == link.AccountId);
        return job is null ? null : (link, job);
    }

    static IResult LinkBroken() =>
        Results.NotFound(new { error = "This link doesn't work anymore. Ask your contractor for a new one." });

    static async ValueTask<object?> OfficeOnly(EndpointFilterInvocationContext ctx, EndpointFilterDelegate next)
    {
        var me = ctx.HttpContext.Items["me"] as User;
        if (me is null || me.Role == UserRole.Field)
            return Results.Json(new { error = "Only the owner or office staff can manage the customer portal." }, statusCode: StatusCodes.Status403Forbidden);
        return await next(ctx);
    }

    static User Me(HttpContext ctx) => (User)ctx.Items["me"]!;
    static Guid AccountId(ClaimsPrincipal p) => Guid.Parse(p.FindFirstValue("accountId")!);
    static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    static IResult Bad(string message) => Results.BadRequest(new { error = message });
}
