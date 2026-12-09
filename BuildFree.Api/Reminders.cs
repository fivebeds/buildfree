using System.Globalization;
using Microsoft.EntityFrameworkCore;

namespace BuildFree.Api;

// "Still clocked in?" emails. When someone has been on the clock for 12 hours
// (usually because they forgot to clock out), BuildFree emails them and the
// company's owners and office once for that shift, so the hours get fixed
// before payroll instead of showing up as an 18-hour day.
//
// Runs only when email is on. Checks every 5 minutes. Both can be changed
// with Reminders__ClockedInHours and Reminders__CheckSeconds.
public sealed class ClockReminders(IServiceScopeFactory scopes, IEmailSender email, IConfiguration config, ILogger<ClockReminders> logger)
    : BackgroundService
{
    const int MaxPerCheck = 200;

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (!email.Enabled) return;
        var after = TimeSpan.FromHours(Math.Clamp(config.GetValue("Reminders:ClockedInHours", 12.0), 0.01, 24 * 7));
        var every = TimeSpan.FromSeconds(Math.Clamp(config.GetValue("Reminders:CheckSeconds", 300), 1, 3600));
        using var timer = new PeriodicTimer(every);
        do
        {
            try { await Check(after, stop); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Couldn't check for people still clocked in");
            }
        } while (await timer.WaitForNextTickAsync(stop));
    }

    async Task Check(TimeSpan after, CancellationToken stop)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = DateTime.UtcNow;
        var cutoff = now - after;
        var due = await db.TimeEntries
            .Where(e => e.ClockOut == null && e.ReminderSentAt == null && e.ClockIn <= cutoff)
            .OrderBy(e => e.ClockIn).Take(MaxPerCheck).ToListAsync(stop);
        if (due.Count == 0) return;

        var accountIds = due.Select(e => e.AccountId).Distinct().ToList();
        var users = await db.Users.Where(u => accountIds.Contains(u.AccountId)).ToListAsync(stop);
        var link = email.AppUrl + "/";
        foreach (var entry in due)
        {
            var team = users.Where(u => u.AccountId == entry.AccountId).ToList();
            var person = team.FirstOrDefault(u => u.Id == entry.UserId);
            if (person is not null)
                email.Queue(Emails.StillClockedIn(person.Email, person.Name, entry.JobName, entry.ClockIn, link));
            foreach (var office in team.Where(u => u.Role != UserRole.Field && u.Id != entry.UserId))
                email.Queue(Emails.StillClockedInOffice(office.Email, office.Name, entry.UserName, entry.JobName, entry.ClockIn, link));
            entry.ReminderSentAt = now;
        }
        await db.SaveChangesAsync(stop);
        logger.LogInformation("Sent still-clocked-in reminders for {Count} shift(s)", due.Count);
    }
}

// The reminder emails. The app's language is kept on each phone, not on the
// server, so these are in English with Spanish below.
public static class ReminderText
{
    static readonly CultureInfo En = CultureInfo.GetCultureInfo("en-US");
    // Spelled out here so it doesn't depend on the server having Spanish installed.
    static readonly string[] DaysEs = { "dom", "lun", "mar", "mié", "jue", "vie", "sáb" };
    static readonly string[] MonthsEs = { "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic" };

    // "Tue, Dec 8 at 6:02 AM" / "mar 8 de dic a las 6:02 a. m."
    public static string When(DateTime clockInUtc, bool spanish)
    {
        var t = Clock.ToPacific(clockInUtc);
        if (!spanish) return t.ToString("ddd, MMM d", En) + " at " + t.ToString("h:mm tt", En);
        var hour = t.Hour % 12 == 0 ? 12 : t.Hour % 12;
        return $"{DaysEs[(int)t.DayOfWeek]} {t.Day} de {MonthsEs[t.Month - 1]} a las {hour}:{t.Minute:00} {(t.Hour < 12 ? "a. m." : "p. m.")}";
    }

    public static string OneLine(string s) => string.Join(' ', s.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries));
}
