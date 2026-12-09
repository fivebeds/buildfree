using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;

namespace BuildFree.Api;

// Spreadsheets (CSV) for QuickBooks Online, so the office doesn't type
// invoices in twice. Owner and office only.
//
// - Customers: every client, in the layout of QuickBooks' customer import.
// - Invoices: sent invoices (not drafts or void ones) issued between two
//   dates, in the layout of QuickBooks' invoice import: one row per line,
//   with the invoice number, customer, dates and amount on every row.
//   QuickBooks takes up to 100 invoices and 1,000 rows per file.
// - Payments: QuickBooks can't import payments, so this is a list to go by
//   when recording them in QuickBooks (+ New, Receive payment).
//
// In QuickBooks: Settings, Import data, then Customers or Invoices. To keep
// BuildFree's invoice numbers, turn on "Custom transaction numbers" first.
public static class QuickBooks
{
    const int MaxInvoices = 100;
    const int MaxRows = 1000;
    const int MaxRangeDays = 366;
    static readonly CultureInfo US = CultureInfo.GetCultureInfo("en-US");

    public static void MapQuickBooks(this WebApplication app)
    {
        var qb = app.MapGroup("/api/quickbooks").RequireAuthorization().AddEndpointFilter(OfficeOnly);

        qb.MapGet("/customers", async (HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            var clients = await db.Clients.Where(c => c.AccountId == me.AccountId).OrderBy(c => c.Name).ToListAsync();
            var csv = new StringBuilder();
            Row(csv, "Name", "Email", "Phone");
            // QuickBooks needs each customer name once.
            var rows = clients.GroupBy(c => Customer(c.Name), StringComparer.OrdinalIgnoreCase).Select(g => g.First()).ToList();
            if (rows.Count > MaxRows) return Bad($"That's {rows.Count} customers. QuickBooks takes up to {MaxRows} at a time.");
            foreach (var c in rows) Row(csv, Customer(c.Name), c.Email ?? "", c.Phone ?? "");
            return CsvFile(csv, "quickbooks-customers.csv");
        });

        qb.MapGet("/invoices", async (DateOnly? from, DateOnly? to, HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            if (!Range(from, to, out var start, out var end, out var error)) return Bad(error);
            var invoices = await db.Invoices
                .Where(i => i.AccountId == me.AccountId && i.Status == InvoiceStatus.Sent && i.IssueDate >= start && i.IssueDate <= end)
                .OrderBy(i => i.Number).ToListAsync();
            if (invoices.Count > MaxInvoices)
                return Bad($"That's {invoices.Count} invoices. QuickBooks takes up to {MaxInvoices} at a time, so pick fewer days.");
            var ids = invoices.Select(i => i.Id).ToList();
            var lines = (await db.InvoiceLines.Where(l => ids.Contains(l.InvoiceId)).ToListAsync())
                .GroupBy(l => l.InvoiceId).ToDictionary(g => g.Key, g => g.OrderBy(l => l.Position).ToList());
            var names = await CustomerNames(db, me.AccountId, invoices.Select(i => i.ProjectId));

            var csv = new StringBuilder();
            Row(csv, "InvoiceNo", "Customer", "InvoiceDate", "DueDate", "Memo", "ItemDescription", "ItemAmount");
            var rows = 0;
            foreach (var i in invoices)
            {
                var (customer, job) = names[i.ProjectId];
                var memo = job is null ? i.Title : $"{job} · {i.Title}";
                var date = i.IssueDate.ToString("MM/dd/yyyy", US);
                var due = (i.DueDate ?? i.IssueDate).ToString("MM/dd/yyyy", US);
                var list = lines.GetValueOrDefault(i.Id) ?? new();
                // QuickBooks can't import negative lines (like a discount), so
                // an invoice with one becomes one line with the invoice total.
                var items = list.Any(l => l.Amount < 0)
                    ? new List<(string, decimal)> { (Trim($"{i.Title}: " + string.Join("; ", list.Select(l => $"{l.Description} {Money(l.Amount)}")), 4000), list.Sum(l => l.Amount)) }
                    : list.Select(l => (l.Description, l.Amount)).ToList();
                foreach (var (description, amount) in items)
                {
                    Row(csv, i.Number.ToString(US), customer, date, due, memo, description, amount.ToString("0.00", US));
                    rows++;
                }
            }
            if (rows > MaxRows) return Bad($"That's {rows} invoice lines. QuickBooks takes up to {MaxRows} at a time, so pick fewer days.");
            return CsvFile(csv, $"quickbooks-invoices-{start:yyyy-MM-dd}-to-{end:yyyy-MM-dd}.csv");
        });

        qb.MapGet("/payments", async (DateOnly? from, DateOnly? to, HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            if (!Range(from, to, out var start, out var end, out var error)) return Bad(error);
            var payments = await db.Payments
                .Where(p => p.AccountId == me.AccountId && p.Date >= start && p.Date <= end)
                .OrderBy(p => p.Date).ThenBy(p => p.CreatedAt).ToListAsync();
            var invoiceIds = payments.Select(p => p.InvoiceId).Distinct().ToList();
            var invoices = await db.Invoices.Where(i => invoiceIds.Contains(i.Id)).ToDictionaryAsync(i => i.Id);
            var names = await CustomerNames(db, me.AccountId, invoices.Values.Select(i => i.ProjectId));

            var csv = new StringBuilder();
            Row(csv, "Date", "Customer", "Invoice number", "Amount", "Method", "Reference", "Recorded by");
            foreach (var p in payments)
            {
                var invoice = invoices[p.InvoiceId];
                Row(csv, p.Date.ToString("MM/dd/yyyy", US), names[invoice.ProjectId].Customer, invoice.Number.ToString(US),
                    p.Amount.ToString("0.00", US), Method(p.Method), p.Reference ?? "", p.RecordedBy);
            }
            return CsvFile(csv, $"quickbooks-payments-{start:yyyy-MM-dd}-to-{end:yyyy-MM-dd}.csv");
        });
    }

    // Each job's customer in QuickBooks: its client, or the job itself when it
    // has none (QuickBooks can add new customers while importing). Also the job
    // label, for the invoice memo.
    static async Task<Dictionary<Guid, (string Customer, string? Job)>> CustomerNames(AppDbContext db, Guid accountId, IEnumerable<Guid> projectIds)
    {
        var ids = projectIds.Distinct().ToList();
        var jobs = await db.Projects.Where(p => p.AccountId == accountId && ids.Contains(p.Id)).ToListAsync();
        var clientIds = jobs.Where(p => p.ClientId != null).Select(p => p.ClientId!.Value).Distinct().ToList();
        var clients = await db.Clients.Where(c => c.AccountId == accountId && clientIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Name);
        var names = new Dictionary<Guid, (string, string?)>();
        foreach (var id in ids)
        {
            var job = jobs.FirstOrDefault(p => p.Id == id);
            var label = job is null ? null : JobNumbers.Label(job);
            var client = job?.ClientId is Guid cid ? clients.GetValueOrDefault(cid) : null;
            names[id] = (Customer(client ?? label ?? "BuildFree customer"), label);
        }
        return names;
    }

    // QuickBooks customer names are one line.
    static string Customer(string name) =>
        Trim(string.Join(' ', name.Split(new[] { '\r', '\n', '\t' }, StringSplitOptions.RemoveEmptyEntries)).Trim(), 100);

    static string Trim(string s, int max) => s.Length <= max ? s : s[..(max - 1)] + "…";

    static string Money(decimal amount) => (amount < 0 ? "-$" : "$") + Math.Abs(amount).ToString("#,0.00", US);

    static string Method(PaymentMethod m) => m switch
    {
        PaymentMethod.BankTransfer => "Bank transfer",
        _ => m.ToString()
    };

    // Between two days: this month so far, unless asked.
    static bool Range(DateOnly? from, DateOnly? to, out DateOnly start, out DateOnly end, out string error)
    {
        var today = Clock.Today();
        start = from ?? new DateOnly(today.Year, today.Month, 1);
        end = to ?? today;
        error = end < start ? "\"to\" can't be before \"from\"."
            : end.DayNumber - start.DayNumber >= MaxRangeDays ? $"Pick up to {MaxRangeDays} days at a time." : "";
        return error.Length == 0;
    }

    static IResult CsvFile(StringBuilder csv, string name)
    {
        var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv.ToString())).ToArray();
        return Results.File(bytes, "text/csv; charset=utf-8", name);
    }

    // One CSV row. A cell starting with = + - or @ gets a leading apostrophe so
    // spreadsheet apps don't run it as a formula (amounts are never negative here).
    static void Row(StringBuilder csv, params string[] cells) =>
        csv.AppendLine(string.Join(",", cells.Select(c =>
        {
            if (c.Length > 0 && "=+-@\t\r".Contains(c[0])) c = "'" + c;
            return c.IndexOfAny(new[] { ',', '"', '\n', '\r' }) >= 0 ? "\"" + c.Replace("\"", "\"\"") + "\"" : c;
        })));

    static async ValueTask<object?> OfficeOnly(EndpointFilterInvocationContext ctx, EndpointFilterDelegate next)
    {
        var me = ctx.HttpContext.Items["me"] as User;
        if (me is null || me.Role == UserRole.Field)
            return Results.Json(new { error = "Only the owner or office staff can do that." }, statusCode: StatusCodes.Status403Forbidden);
        return await next(ctx);
    }

    static User Me(HttpContext ctx) => (User)ctx.Items["me"]!;
    static IResult Bad(string message) => Results.BadRequest(new { error = message });
}
