using System.Collections.Concurrent;
using System.Net;
using System.Net.Mail;
using System.Threading.Channels;

namespace BuildFree.Api;

// Email from BuildFree: password reset links and team invites.
//
// Email is on when Email:Smtp:Host is set (see "Email" in the README). Any
// email service that takes SMTP works, for example Azure Communication
// Services, SendGrid, Amazon SES or a Gmail/Microsoft 365 mailbox. Without it,
// BuildFree works as before: the owner copies links and texts them.
//
// Messages are handed to a background sender and the request returns right
// away, so a slow mail server never holds up the app, and "forgot password"
// takes the same time whether or not the email has an account.
public sealed record EmailMessage(string To, string Subject, string Text);

public interface IEmailSender
{
    bool Enabled { get; }
    // The web app's public address, for links in emails (App:Url).
    string AppUrl { get; }
    // Queues the message. Returns false when email is off.
    bool Queue(EmailMessage message);
}

public static class EmailSetup
{
    // Reads the Email:* and App:Url settings and registers the sender.
    public static void AddEmail(this WebApplicationBuilder builder)
    {
        var c = builder.Configuration;
        var host = c["Email:Smtp:Host"];
        if (string.IsNullOrWhiteSpace(host))
        {
            builder.Services.AddSingleton<IEmailSender>(new NoEmail());
            return;
        }
        var appUrl = (c["App:Url"] ?? "").Trim().TrimEnd('/');
        if (!Uri.TryCreate(appUrl, UriKind.Absolute, out var u) || u.Scheme is not ("https" or "http"))
            throw new InvalidOperationException("Set App:Url (or App__Url) to the web app's address, like https://app.buildfree.org, so links in emails work.");
        var from = c["Email:From"];
        if (string.IsNullOrWhiteSpace(from) || !MailAddress.TryCreate(from, out _))
            throw new InvalidOperationException("Set Email:From (or Email__From) to the address emails come from, like no-reply@buildfree.org.");

        var smtp = new SmtpSettings(
            host.Trim(),
            c.GetValue("Email:Smtp:Port", 587),
            c["Email:Smtp:Username"],
            c["Email:Smtp:Password"],
            // STARTTLS on port 587 by default; a local test inbox runs without it.
            c.GetValue("Email:Smtp:UseTls", true),
            new MailAddress(from.Trim(), c["Email:FromName"] is { Length: > 0 } name ? name : "BuildFree"));
        var sender = new SmtpEmail(smtp, appUrl);
        builder.Services.AddSingleton<IEmailSender>(sender);
        builder.Services.AddHostedService(sp => new EmailWorker(sender, sp.GetRequiredService<ILogger<EmailWorker>>()));
    }
}

public sealed record SmtpSettings(string Host, int Port, string? Username, string? Password, bool UseTls, MailAddress From);

sealed class NoEmail : IEmailSender
{
    public bool Enabled => false;
    public string AppUrl => "";
    public bool Queue(EmailMessage message) => false;
}

sealed class SmtpEmail(SmtpSettings settings, string appUrl) : IEmailSender
{
    // Holds messages until the background worker sends them. If the mail server
    // is down for a long time, the oldest are dropped rather than using up memory.
    readonly Channel<EmailMessage> queue = Channel.CreateBounded<EmailMessage>(
        new BoundedChannelOptions(1000) { FullMode = BoundedChannelFullMode.DropOldest });
    public SmtpSettings Settings => settings;
    public ChannelReader<EmailMessage> Reader => queue.Reader;
    public bool Enabled => true;
    public string AppUrl => appUrl;
    public bool Queue(EmailMessage message) => queue.Writer.TryWrite(message);
}

sealed class EmailWorker(SmtpEmail email, ILogger<EmailWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var s = email.Settings;
        await foreach (var message in email.Reader.ReadAllAsync(stop))
        {
            // Tries three times, a few seconds apart, then gives up and logs it.
            for (var attempt = 1; attempt <= 3; attempt++)
            {
                try
                {
                    using var client = new SmtpClient(s.Host, s.Port) { EnableSsl = s.UseTls, Timeout = 30_000 };
                    if (!string.IsNullOrEmpty(s.Username))
                        client.Credentials = new NetworkCredential(s.Username, s.Password);
                    using var mail = new MailMessage { From = s.From, Subject = message.Subject, Body = message.Text, IsBodyHtml = false };
                    mail.To.Add(message.To);
                    await client.SendMailAsync(mail, stop);
                    logger.LogInformation("Sent \"{Subject}\" to {To}", message.Subject, message.To);
                    break;
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    if (attempt == 3) logger.LogError(ex, "Couldn't send \"{Subject}\" to {To}", message.Subject, message.To);
                    else await Task.Delay(TimeSpan.FromSeconds(5 * attempt), stop);
                }
            }
        }
    }
}

// How often one email address can be sent a "forgot password" link: 3 an
// hour, so nobody can fill someone's inbox. Kept in memory, like LoginGuard.
public static class ResetEmailGuard
{
    const int MaxPerHour = 3;
    static readonly ConcurrentDictionary<string, (int Count, DateTime First)> sent = new();

    public static bool Allow(string email)
    {
        var now = DateTime.UtcNow;
        var entry = sent.AddOrUpdate(email, _ => (1, now),
            (_, e) => e.First.AddHours(1) <= now ? (1, now) : (e.Count + 1, e.First));
        if (sent.Count > 10_000)
            foreach (var (key, e) in sent)
                if (e.First.AddHours(1) <= now) sent.TryRemove(key, out _);
        return entry.Count <= MaxPerHour;
    }
}

// The emails themselves, in English or Spanish. Plain text, so they read the
// same in every mail app and are less likely to land in spam.
public static class Emails
{
    static bool Es(string? lang) => string.Equals(lang, "es", StringComparison.OrdinalIgnoreCase);

    public static EmailMessage PasswordReset(string to, string name, string? company, string link, string? lang) => Es(lang)
        ? new(to, "Restablece tu contraseña de BuildFree",
            $"Hola {name}:\n\n" +
            $"Alguien pidió restablecer la contraseña de tu cuenta de BuildFree{(company is null ? "" : " en " + company)}. " +
            "Para elegir una nueva, abre este enlace en las próximas 24 horas:\n\n" +
            $"{link}\n\n" +
            "Si no fuiste tú, ignora este correo. Tu contraseña no cambia.\n\n" +
            "BuildFree")
        : new(to, "Reset your BuildFree password",
            $"Hi {name},\n\n" +
            $"Someone asked to reset the password for your BuildFree login{(company is null ? "" : " at " + company)}. " +
            "To pick a new one, open this link within 24 hours:\n\n" +
            $"{link}\n\n" +
            "If it wasn't you, ignore this email. Your password stays the same.\n\n" +
            "BuildFree");

    public static EmailMessage Invite(string to, string name, string invitedBy, string? company, string role, string link, string? lang)
    {
        // Names go in the subject line, which can't have line breaks.
        invitedBy = OneLine(invitedBy);
        company = company is null ? null : OneLine(company);
        return InviteText(to, name, invitedBy, company, role, link, lang);
    }

    static string OneLine(string s) => string.Join(' ', s.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries));

    static EmailMessage InviteText(string to, string name, string invitedBy, string? company, string role, string link, string? lang) => Es(lang)
        ? new(to, $"{invitedBy} te invitó a {company ?? "su equipo"} en BuildFree",
            $"Hola {name}:\n\n" +
            $"{invitedBy} te invitó a unirte a {company ?? "su equipo"} en BuildFree como {RoleEs(role)}. " +
            "Crea tu cuenta con este enlace (funciona una vez y vence en 7 días):\n\n" +
            $"{link}\n\n" +
            "Si no esperabas esta invitación, ignora este correo.\n\n" +
            "BuildFree")
        : new(to, $"{invitedBy} invited you to {company ?? "their team"} on BuildFree",
            $"Hi {name},\n\n" +
            $"{invitedBy} invited you to join {company ?? "their team"} on BuildFree as {role}. " +
            "Set up your login with this link (it works once and expires in 7 days):\n\n" +
            $"{link}\n\n" +
            "If you weren't expecting this, ignore this email.\n\n" +
            "BuildFree");

    static string RoleEs(string role) => role switch { "Owner" => "Dueño", "Office" => "Oficina", _ => "Campo" };

    // "Still clocked in?" (see ClockReminders). English with Spanish below.
    public static EmailMessage StillClockedIn(string to, string name, string job, DateTime clockInUtc, string link) =>
        new(to, "You're still clocked in · Sigues con la entrada marcada",
            $"Hi {name},\n\n" +
            $"You've been clocked in to {job} since {ReminderText.When(clockInUtc, false)}. " +
            "If you're done for the day, clock out in BuildFree. If you forgot to clock out earlier, clock out now " +
            "and tell the office when you really stopped, so they can fix your time.\n\n" +
            $"{link}\n\n" +
            "---\n\n" +
            $"Hola {name}:\n\n" +
            $"Tienes la entrada marcada en {job} desde el {ReminderText.When(clockInUtc, true)}. " +
            "Si ya terminaste, marca tu salida en BuildFree. Si se te olvidó marcarla antes, márcala ahora " +
            "y avisa a la oficina a qué hora paraste de verdad, para que corrijan tus horas.\n\n" +
            "BuildFree");

    public static EmailMessage StillClockedInOffice(string to, string name, string worker, string job, DateTime clockInUtc, string link)
    {
        worker = ReminderText.OneLine(worker);
        return new(to, $"{worker} is still clocked in · {worker} sigue con la entrada marcada",
            $"Hi {name},\n\n" +
            $"{worker} has been clocked in to {job} since {ReminderText.When(clockInUtc, false)}. " +
            "They may have forgotten to clock out. Check with them, then fix the time on the Time tab before you approve it.\n\n" +
            $"{link}\n\n" +
            "---\n\n" +
            $"Hola {name}:\n\n" +
            $"{worker} tiene la entrada marcada en {job} desde el {ReminderText.When(clockInUtc, true)}. " +
            "Puede que se le haya olvidado marcar la salida. Confírmalo y corrige las horas en la pestaña Horas antes de aprobarlas.\n\n" +
            "BuildFree");
    }
}
