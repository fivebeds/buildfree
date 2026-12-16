using Microsoft.EntityFrameworkCore;

namespace BuildFree.Api;

// Location at clock in and out. When the owner turns it on, the app records
// where someone's phone is at the moment they clock in, clock out or switch
// jobs; never in between, and never when it's off (anything sent then is
// thrown away). Before a phone is asked for its location, its person sees a
// notice explaining this and accepts it once. Saying no to location never
// stops anyone clocking in; the office just sees "No location".
//
// The office sets a pin for each job site, standing at the job or from where
// the crew clocked in, so each clock in and out shows how far it was from
// the job. More than FarMeters away is flagged on the timesheet.
public static class ClockLocations
{
    public const int FarMeters = 400;   // about a quarter mile
    static readonly HashSet<string> MissingReasons = new() { "denied", "unavailable", "timeout" };

    public static void MapClockLocations(this WebApplication app)
    {
        var api = app.MapGroup("/api").RequireAuthorization();

        // The owner turns location at clock in and out on or off for the company.
        api.MapPut("/clock-location", async (ClockLocationSettingRequest r, HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            if (me.Role != UserRole.Owner)
                return Results.Json(new { error = "Only the owner can turn location on or off." }, statusCode: StatusCodes.Status403Forbidden);
            var account = await db.Accounts.FirstAsync(a => a.Id == me.AccountId);
            if (account.ClockLocation != r.On)
            {
                account.ClockLocation = r.On;
                Feed.Add(db, me, "time", r.On ? "turned on location at clock in and out" : "turned off location at clock in and out", officeOnly: true);
                await db.SaveChangesAsync();
            }
            return Results.Ok(new { clockLocation = account.ClockLocation });
        });

        // Someone read the notice about location and accepted it.
        api.MapPost("/me/location-notice", async (HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            var user = await db.Users.FirstAsync(u => u.Id == me.Id);
            // Rounded to the microsecond, as the database keeps it, so every answer shows the same time.
            var now = DateTime.UtcNow;
            user.LocationNoticeAt ??= new DateTime(now.Ticks - now.Ticks % 10, DateTimeKind.Utc);
            await db.SaveChangesAsync();
            return Results.Ok(new { locationNoticeAt = user.LocationNoticeAt });
        });

        // The job site pin (owner and office). Both empty clears it.
        api.MapPut("/projects/{id:guid}/site", async (Guid id, JobSiteRequest r, HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            if (me.Role == UserRole.Field)
                return Results.Json(new { error = "Only the owner or office staff can do that." }, statusCode: StatusCodes.Status403Forbidden);
            var job = await db.Projects.FirstOrDefaultAsync(p => p.Id == id && p.AccountId == me.AccountId);
            if (job is null) return Results.NotFound();
            if (r.Latitude is null && r.Longitude is null)
            {
                job.SiteLatitude = job.SiteLongitude = null;
                Feed.Add(db, me, "job", "removed the job site pin", job, officeOnly: true);
            }
            else
            {
                if (!Valid(r.Latitude, r.Longitude)) return Bad("That location isn't valid.");
                job.SiteLatitude = Math.Round(r.Latitude!.Value, 6);
                job.SiteLongitude = Math.Round(r.Longitude!.Value, 6);
                Feed.Add(db, me, "job", "set the job site pin", job, officeOnly: true);
            }
            await db.SaveChangesAsync();
            return Results.Ok(job);
        });
    }

    // Checks a location sent with a clock in or out. Null is fine (older apps
    // and the office don't send one).
    public static IResult? Check(ClockLocation? loc)
    {
        if (loc is null) return null;
        if (loc.Latitude is null && loc.Longitude is null)
            return loc.Missing is string m && MissingReasons.Contains(m) ? null : Bad("That location isn't valid.");
        if (!Valid(loc.Latitude, loc.Longitude) || loc.Accuracy is < 0 or > 1_000_000) return Bad("That location isn't valid.");
        return null;
    }

    // Is location on for this company? Asked once per clock in or out.
    public static Task<bool> IsOn(AppDbContext db, Guid accountId) =>
        db.Accounts.Where(a => a.Id == accountId).Select(a => a.ClockLocation).FirstAsync();

    // Saves where a clock in or clock out happened on the entry, and how far
    // that was from the job's pin.
    public static void Record(TimeEntry entry, bool clockIn, ClockLocation? loc, Project? job)
    {
        if (loc is null) return;
        double? lat = null, lng = null;
        int? accuracy = null, distance = null;
        string? missing = null;
        if (loc.Latitude is double la && loc.Longitude is double lo)
        {
            lat = Math.Round(la, 6);
            lng = Math.Round(lo, 6);
            accuracy = loc.Accuracy is double a ? (int)Math.Round(a) : null;
            if (job?.SiteLatitude is double sla && job.SiteLongitude is double slo)
                distance = (int)Math.Round(Meters(la, lo, sla, slo));
        }
        else missing = loc.Missing;

        if (clockIn)
        {
            entry.InLatitude = lat; entry.InLongitude = lng; entry.InAccuracy = accuracy;
            entry.InDistance = distance; entry.InLocationMissing = missing;
        }
        else
        {
            entry.OutLatitude = lat; entry.OutLongitude = lng; entry.OutAccuracy = accuracy;
            entry.OutDistance = distance; entry.OutLocationMissing = missing;
        }
    }

    // For the timesheet spreadsheet: "32.712340, -117.161230 (85 m from the job)",
    // "No location (denied)", or empty.
    public static string Describe(double? lat, double? lng, int? distance, string? missing)
    {
        if (lat is double la && lng is double lo)
        {
            var where = la.ToString("0.000000", System.Globalization.CultureInfo.InvariantCulture) + ", " +
                        lo.ToString("0.000000", System.Globalization.CultureInfo.InvariantCulture);
            return distance is int d ? $"{where} ({Distance(d)} from the job)" : where;
        }
        return missing is null ? "" : $"No location ({missing})";
    }

    // "85 m", "0.4 mi", "12 mi".
    public static string Distance(int meters)
    {
        if (meters < 1000) return $"{meters} m";
        var miles = meters / 1609.344;
        return miles < 10
            ? miles.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + " mi"
            : miles.ToString("0", System.Globalization.CultureInfo.InvariantCulture) + " mi";
    }

    // Distance between two points on the earth, in meters.
    public static double Meters(double lat1, double lng1, double lat2, double lng2)
    {
        const double r = 6_371_000;
        double rad(double d) => d * Math.PI / 180;
        var dLat = rad(lat2 - lat1);
        var dLng = rad(lng2 - lng1);
        var h = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                Math.Cos(rad(lat1)) * Math.Cos(rad(lat2)) * Math.Sin(dLng / 2) * Math.Sin(dLng / 2);
        return 2 * r * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    static bool Valid(double? lat, double? lng) =>
        lat is double la && lng is double lo && double.IsFinite(la) && double.IsFinite(lo) &&
        la is >= -90 and <= 90 && lo is >= -180 and <= 180;

    static User Me(HttpContext ctx) => (User)ctx.Items["me"]!;
    static IResult Bad(string message) => Results.BadRequest(new { error = message });
}
