using Microsoft.EntityFrameworkCore;

namespace BuildFree.Api;

// What field crew can see. A crew member only sees the jobs they work on:
// jobs where they're on the crew list, manage the job, or have something on
// its schedule. Everything about any other job (the job itself, its logs,
// photos, to-dos and schedule) answers "not found" for them, as if it didn't
// exist. The owner and office see every job.
//
// Guard does this in one place for every address that names a job or
// something on a job; the lists (jobs, to-dos, schedule, activity, clients,
// team) are filtered where they're read.
public static class Crew
{
    public static bool IsCrew(User me) => me.Role == UserRole.Field;

    // The ids of the jobs a crew member works on.
    public static IQueryable<Guid> JobIds(AppDbContext db, User me) =>
        db.Projects.Where(p => p.AccountId == me.AccountId &&
                (p.CrewIds.Contains(me.Id) || p.ManagerIds.Contains(me.Id) ||
                 db.ScheduleItems.Any(i => i.ProjectId == p.Id && i.AssigneeIds.Contains(me.Id))))
            .Select(p => p.Id);

    // True when this person can see the job: always for the owner and office.
    public static async Task<bool> CanSeeJob(AppDbContext db, User me, Guid projectId) =>
        !IsCrew(me) || await JobIds(db, me).AnyAsync(id => id == projectId);

    // Runs on every request after the person is known. For field crew, an
    // address like /api/projects/{id}/..., /api/logs/{id}, /api/photos/{id},
    // /api/todos/{id}, /api/schedule/{id} or /api/files/{id} on a job they're not on gets 404.
    public static async Task Guard(HttpContext ctx, Func<Task> next)
    {
        if (ctx.Items["me"] is User me && IsCrew(me))
        {
            var parts = (ctx.Request.Path.Value ?? "").Split('/', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length >= 3 && parts[0] == "api" && Guid.TryParse(parts[2], out var id))
            {
                var db = ctx.RequestServices.GetRequiredService<AppDbContext>();
                Guid? jobId = parts[1] switch
                {
                    "projects" => id,
                    "logs" => await db.Logs.Where(l => l.Id == id && l.AccountId == me.AccountId).Select(l => (Guid?)l.ProjectId).FirstOrDefaultAsync(),
                    "photos" => await db.Photos.Where(p => p.Id == id && p.AccountId == me.AccountId).Select(p => (Guid?)p.ProjectId).FirstOrDefaultAsync(),
                    "todos" => await db.Todos.Where(t => t.Id == id && t.AccountId == me.AccountId).Select(t => (Guid?)t.ProjectId).FirstOrDefaultAsync(),
                    "schedule" => await db.ScheduleItems.Where(i => i.Id == id && i.AccountId == me.AccountId).Select(i => (Guid?)i.ProjectId).FirstOrDefaultAsync(),
                    "files" => await db.JobFiles.Where(f => f.Id == id && f.AccountId == me.AccountId).Select(f => (Guid?)f.ProjectId).FirstOrDefaultAsync(),
                    _ => null
                };
                if (jobId is Guid job && !await CanSeeJob(db, me, job))
                {
                    ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                    return;
                }
            }
        }
        await next();
    }
}
