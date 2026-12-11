using Microsoft.EntityFrameworkCore;

namespace BuildFree.Api;

// Files kept with a job: plans, permits, contracts and anything else, like
// PDFs, drawings, spreadsheets and photos of paperwork. They're saved in the
// same storage as photos (a folder, or S3-compatible storage online) under
// "files/<accountId>/<fileId>".
//
// The owner and office upload, rename, re-file and delete them, and choose for
// each file whether field crew can see it (plans and permits usually yes,
// contracts usually no). Field crew only see the files they're allowed to, on
// the jobs they're on (see Crew), and can download them.
public static class JobFiles
{
    const long MaxFileBytes = 25L * 1024 * 1024;      // 25 MB per file
    const long MaxUploadBytes = 100L * 1024 * 1024;   // 100 MB per upload
    const int MaxFilesPerUpload = 10;
    const int MaxFilesPerJob = 2000;
    const int MaxNotes = 500;

    // The kinds of files we take, by extension, with what each is served as.
    // Anything else is refused, so nobody can store a web page or a program.
    static readonly Dictionary<string, string> Types = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg", [".png"] = "image/png",
        [".gif"] = "image/gif", [".webp"] = "image/webp", [".heic"] = "image/heic",
        [".doc"] = "application/msword",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".xls"] = "application/vnd.ms-excel",
        [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        [".ppt"] = "application/vnd.ms-powerpoint",
        [".pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        [".csv"] = "text/csv", [".txt"] = "text/plain",
        [".dwg"] = "application/acad", [".dxf"] = "application/dxf",
        [".zip"] = "application/zip",
    };

    public static void MapJobFiles(this WebApplication app)
    {
        var jobs = app.MapGroup("/api/projects").RequireAuthorization();
        var files = app.MapGroup("/api/files").RequireAuthorization();

        // A job's files, newest first. Field crew get only the ones they can see.
        jobs.MapGet("/{id:guid}/files", async (Guid id, HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            if (!await db.Projects.AnyAsync(p => p.Id == id && p.AccountId == me.AccountId)) return Results.NotFound();
            var q = db.JobFiles.Where(f => f.ProjectId == id && f.AccountId == me.AccountId);
            if (Crew.IsCrew(me)) q = q.Where(f => f.CrewCanSee);
            return Results.Ok(await q.OrderByDescending(f => f.CreatedAt).ThenBy(f => f.FileName).ToListAsync());
        });

        // Upload up to 10 files (form field "files"), with a category, optional
        // notes, and whether field crew can see them (default: yes, except
        // contracts).
        jobs.MapPost("/{id:guid}/files", async (Guid id, HttpRequest req, HttpContext ctx, AppDbContext db, IPhotoStore store, ILogger<AppDbContext> logger) =>
        {
            var me = Me(ctx);
            var job = await db.Projects.FirstOrDefaultAsync(p => p.Id == id && p.AccountId == me.AccountId);
            if (job is null) return Results.NotFound();
            if (!req.HasFormContentType) return Bad("Send files as a form upload in a field named \"files\".");
            var form = await req.ReadFormAsync();
            var picked = form.Files.GetFiles("files");
            if (picked.Count == 0) return Bad("Choose at least one file.");
            if (picked.Count > MaxFilesPerUpload) return Bad($"Upload up to {MaxFilesPerUpload} files at a time.");
            if (!TryCategory(form["category"], out var category)) return Bad("Pick a category: 0 Plans, 1 Permits, 2 Contracts or 3 Other.");
            var notes = Clean(form["notes"]);
            if (notes is { Length: > MaxNotes }) return Bad("Notes are too long.");
            var crewText = Clean(form["crewCanSee"]);
            if (crewText is not null and not "true" and not "false") return Bad("crewCanSee should be true or false.");
            var crewCanSee = crewText is null ? category != FileCategory.Contracts : crewText == "true";
            var have = await db.JobFiles.CountAsync(f => f.ProjectId == id && f.AccountId == me.AccountId);
            if (have + picked.Count > MaxFilesPerJob) return Bad($"A job can have up to {MaxFilesPerJob:N0} files.");

            var accepted = new List<(IFormFile File, string Name, string Type)>();
            long total = 0;
            foreach (var file in picked)
            {
                var name = SafeName(file.FileName);
                if (file.Length == 0) return Bad($"\"{name}\" is empty.");
                if (file.Length > MaxFileBytes) return Bad($"\"{name}\" is larger than 25 MB.");
                total += file.Length;
                var head = new byte[16];
                int read;
                await using (var peek = file.OpenReadStream())
                    read = await peek.ReadAtLeastAsync(head, head.Length, throwOnEndOfStream: false);
                var type = TypeOf(name, head[..read]);
                if (type is null) return Bad($"\"{name}\" isn't a file type BuildFree keeps. Use PDF, photos, Word, Excel, PowerPoint, CSV, text, DWG/DXF drawings or ZIP.");
                accepted.Add((file, name, type));
            }
            if (total > MaxUploadBytes) return Bad("That upload is too large. Try fewer files at a time.");

            var saved = new List<JobFile>();
            try
            {
                foreach (var (file, name, type) in accepted)
                {
                    var row = new JobFile
                    {
                        AccountId = me.AccountId, ProjectId = id, Category = category, FileName = name, ContentType = type,
                        SizeBytes = file.Length, Notes = notes, CrewCanSee = crewCanSee, UploadedBy = me.Name, UploadedById = me.Id
                    };
                    row.StorageKey = $"files/{me.AccountId}/{row.Id}";
                    await using (var content = file.OpenReadStream())
                        await store.SaveAsync(row.StorageKey, content);
                    saved.Add(row);
                }
                db.JobFiles.AddRange(saved);
                var what = saved.Count == 1 ? saved[0].FileName : $"{saved.Count} files";
                Feed.Add(db, me, "file", $"added {what} to {Label(category)}", job, officeOnly: !crewCanSee);
                await db.SaveChangesAsync();
            }
            catch
            {
                await DeleteStored(saved, store, logger);   // no orphan files if anything failed part way
                throw;
            }
            return Results.Created($"/api/projects/{id}/files", saved);
        }).AddEndpointFilter(OfficeOnly)
          .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(MaxUploadBytes + 1024 * 1024));

        // The file itself, as a download with its name.
        files.MapGet("/{id:guid}", async (Guid id, HttpContext ctx, AppDbContext db, IPhotoStore store, HttpResponse res) =>
        {
            var me = Me(ctx);
            var row = await db.JobFiles.FirstOrDefaultAsync(f => f.Id == id && f.AccountId == me.AccountId);
            if (row is null || (Crew.IsCrew(me) && !row.CrewCanSee)) return Results.NotFound();
            var stream = await store.OpenAsync(row.StorageKey);
            if (stream is null) return Results.NotFound();
            res.Headers.CacheControl = "private, no-store";
            res.Headers.XContentTypeOptions = "nosniff";
            return Results.Stream(stream, row.ContentType, fileDownloadName: row.FileName);
        });

        // Rename, re-file, change notes or who can see it. Left-out fields keep
        // what the file has. A new name keeps the file's extension.
        files.MapPut("/{id:guid}", async (Guid id, FileRequest r, HttpContext ctx, AppDbContext db) =>
        {
            var me = Me(ctx);
            var row = await db.JobFiles.FirstOrDefaultAsync(f => f.Id == id && f.AccountId == me.AccountId);
            if (row is null) return Results.NotFound();
            var changes = new List<string>();
            if (r.FileName is not null)
            {
                var name = SafeName(r.FileName);
                var ext = Path.GetExtension(row.FileName);
                if (!name.EndsWith(ext, StringComparison.OrdinalIgnoreCase)) name += ext;
                if (name.Length > 200) return Bad("File name is too long.");
                if (name != row.FileName) { changes.Add($"renamed {row.FileName} to {name}"); row.FileName = name; }
            }
            if (r.Category is int c)
            {
                if (!Enum.IsDefined(typeof(FileCategory), c)) return Bad("Pick a category: 0 Plans, 1 Permits, 2 Contracts or 3 Other.");
                if ((FileCategory)c != row.Category) { row.Category = (FileCategory)c; changes.Add($"moved {row.FileName} to {Label(row.Category)}"); }
            }
            if (r.Notes is not null)
            {
                var notes = Clean(r.Notes);
                if (notes is { Length: > MaxNotes }) return Bad("Notes are too long.");
                row.Notes = notes;
            }
            if (r.CrewCanSee is bool see && see != row.CrewCanSee)
            {
                row.CrewCanSee = see;
                changes.Add(see ? $"shared {row.FileName} with the field crew" : $"made {row.FileName} office only");
            }
            if (changes.Count > 0) await Feed.Add(db, me, "file", string.Join("; ", changes), row.ProjectId, officeOnly: true);
            await db.SaveChangesAsync();
            return Results.Ok(row);
        }).AddEndpointFilter(OfficeOnly);

        files.MapDelete("/{id:guid}", async (Guid id, HttpContext ctx, AppDbContext db, IPhotoStore store, ILogger<AppDbContext> logger) =>
        {
            var me = Me(ctx);
            var row = await db.JobFiles.FirstOrDefaultAsync(f => f.Id == id && f.AccountId == me.AccountId);
            if (row is null) return Results.NotFound();
            db.JobFiles.Remove(row);
            await Feed.Add(db, me, "file", $"deleted {row.FileName} from {Label(row.Category)}", row.ProjectId, officeOnly: !row.CrewCanSee);
            await db.SaveChangesAsync();
            await DeleteStored(new[] { row }, store, logger);
            return Results.NoContent();
        }).AddEndpointFilter(OfficeOnly);
    }

    // When a job is deleted: its file rows go with it (the caller saves), and
    // the stored files are removed after.
    public static async Task<List<JobFile>> ForJob(AppDbContext db, Guid accountId, Guid projectId)
    {
        var list = await db.JobFiles.Where(f => f.ProjectId == projectId && f.AccountId == accountId).ToListAsync();
        db.JobFiles.RemoveRange(list);
        return list;
    }

    // Removes stored files after their rows are gone. A file that fails to
    // delete is only wasted space, so it never fails the request.
    public static async Task DeleteStored(IEnumerable<JobFile> rows, IPhotoStore store, ILogger logger)
    {
        foreach (var row in rows)
        {
            try { await store.DeleteAsync(row.StorageKey); }
            catch (Exception ex) { logger.LogWarning(ex, "Could not delete job file {Key}", row.StorageKey); }
        }
    }

    public static string Label(FileCategory c) => c switch
    {
        FileCategory.Plans => "Plans", FileCategory.Permits => "Permits", FileCategory.Contracts => "Contracts", _ => "Other"
    };

    static bool TryCategory(string? text, out FileCategory category)
    {
        category = FileCategory.Other;
        if (string.IsNullOrWhiteSpace(text)) return true;
        if (!int.TryParse(text, out var n) || !Enum.IsDefined(typeof(FileCategory), n)) return false;
        category = (FileCategory)n;
        return true;
    }

    // What a file is served as, from its extension, checked against its first
    // bytes where the type has a known signature. Null means we don't take it.
    static string? TypeOf(string name, byte[] head)
    {
        var ext = Path.GetExtension(name);
        if (!Types.TryGetValue(ext, out var type)) return null;
        bool Starts(params byte[] sig) => head.Length >= sig.Length && head.AsSpan(0, sig.Length).SequenceEqual(sig);
        var ok = ext.ToLowerInvariant() switch
        {
            ".pdf" => Starts(0x25, 0x50, 0x44, 0x46),                                   // %PDF
            ".jpg" or ".jpeg" => Starts(0xFF, 0xD8, 0xFF),
            ".png" => Starts(0x89, 0x50, 0x4E, 0x47),
            ".gif" => Starts(0x47, 0x49, 0x46, 0x38),
            ".webp" => Starts(0x52, 0x49, 0x46, 0x46) && head.Length >= 12 && head.AsSpan(8, 4).SequenceEqual("WEBP"u8),
            ".heic" => head.Length >= 8 && head.AsSpan(4, 4).SequenceEqual("ftyp"u8),
            ".docx" or ".xlsx" or ".pptx" or ".zip" => Starts(0x50, 0x4B, 0x03, 0x04),  // a ZIP inside
            ".doc" or ".xls" or ".ppt" => Starts(0xD0, 0xCF, 0x11, 0xE0),               // older Office files
            ".dwg" => Starts(0x41, 0x43),                                                // "AC" then the version
            _ => true                                                                    // csv, txt, dxf: plain text
        };
        return ok ? type : null;
    }

    static string SafeName(string? name)
    {
        var clean = Clean(Path.GetFileName(name ?? ""));
        if (clean is null) return "file";
        clean = new string(clean.Select(ch => char.IsControl(ch) ? '_' : ch).ToArray());
        if (clean.Length <= 200) return clean;
        var ext = Path.GetExtension(clean);
        return clean[..(200 - ext.Length)] + ext;
    }

    static async ValueTask<object?> OfficeOnly(EndpointFilterInvocationContext ctx, EndpointFilterDelegate next)
    {
        var me = ctx.HttpContext.Items["me"] as User;
        if (me is null || me.Role == UserRole.Field)
            return Results.Json(new { error = "Only the owner or office staff can add or change job files." }, statusCode: StatusCodes.Status403Forbidden);
        return await next(ctx);
    }

    static User Me(HttpContext ctx) => (User)ctx.Items["me"]!;
    static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    static IResult Bad(string message) => Results.BadRequest(new { error = message });
}
