using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;

namespace BuildFree.Api;

// Every contractor company is one Account. Everything else carries an
// AccountId so one company can never see another company's data.
public class Account
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // The days of the week the company works, one bit per day: Sunday is bit
    // 0, Monday bit 1 ... Saturday bit 6. Monday to Friday by default.
    public int WorkDays { get; set; } = WorkWeek.MondayToFriday;

    // Whether phones record where they are when someone clocks in, clocks out
    // or switches jobs (only at that moment, never in between). Off until the
    // owner turns it on; see ClockLocations.
    public bool ClockLocation { get; set; }
}

// What a team member is allowed to do. Owner: everything, including the team.
// Office: everything except managing the team. Field: sees jobs, posts daily
// logs and photos, checks off to-dos, and edits only their own logs and photos.
public enum UserRole { Owner, Office, Field }

public class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public string Email { get; set; } = "";
    public string Name { get; set; } = "";
    [JsonIgnore] public string PasswordHash { get; set; } = "";
    public UserRole Role { get; set; } = UserRole.Owner;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // When they read and accepted the notice about location at clock in and
    // out. Their phone isn't asked for its location before that.
    public DateTime? LocationNoticeAt { get; set; }
}

// An invitation for someone to join a company. The owner shares a join link
// that contains a one-time code; only a hash of the code is stored.
public class Invite
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public string Email { get; set; } = "";
    public string Name { get; set; } = "";
    public UserRole Role { get; set; } = UserRole.Field;
    [JsonIgnore] public string CodeHash { get; set; } = "";
    public string InvitedBy { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAt { get; set; } = DateTime.UtcNow.AddDays(7);
}

public class Client
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public string Name { get; set; } = "";
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public enum ProjectStatus { Planning, Active, OnHold, Complete }

public class Project
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid? ClientId { get; set; }
    public string Name { get; set; } = "";
    public string? Address { get; set; }
    public ProjectStatus Status { get; set; } = ProjectStatus.Planning;
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // The job number people use to talk about the job ("job 1042"). Numbered
    // per company, starting at 1001; the office can change it, for example to
    // keep numbers from another system. Every job gets one (see JobNumbers).
    public int? Number { get; set; }

    // The team members who run this job.
    public List<Guid> ManagerIds { get; set; } = new();

    // The field crew who work this job. Field crew only see the jobs they're
    // on: on this list, managing it, or with something on its schedule (see Crew).
    public List<Guid> CrewIds { get; set; } = new();

    // Where the job site is, set by the office, to tell whether someone
    // clocked in at the job (see ClockLocations). Empty until it's set.
    public double? SiteLatitude { get; set; }
    public double? SiteLongitude { get; set; }
}

public class DailyLog
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid ProjectId { get; set; }
    public string Author { get; set; } = "";
    public Guid? AuthorId { get; set; }
    public DateOnly Date { get; set; }
    public string Notes { get; set; } = "";
    public int? CrewCount { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class TodoItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid ProjectId { get; set; }
    public string Title { get; set; } = "";
    public DateOnly? DueDate { get; set; }
    public bool Done { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

// A file kept with a job (see JobFiles): plans, permits, contracts or other.
public enum FileCategory { Plans, Permits, Contracts, Other }

public class JobFile
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid ProjectId { get; set; }
    public FileCategory Category { get; set; } = FileCategory.Other;
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long SizeBytes { get; set; }
    public string? Notes { get; set; }
    // Whether field crew on the job can see and download it.
    public bool CrewCanSee { get; set; } = true;
    [JsonIgnore] public string StorageKey { get; set; } = "";
    public string UploadedBy { get; set; } = "";
    public Guid? UploadedById { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

// Left-out (null) fields keep what the file already has.
public record FileRequest(string? FileName, int? Category, string? Notes, bool? CrewCanSee);

// A job photo. It's added to a daily log (LogId), or straight to the job's
// photos in a folder like "Walk" or "Demo" (Folder), and a daily log photo can
// also be filed in a folder. The image file is kept in the photo store (see
// PhotoStore.cs); StorageKey says where, and is never sent to the browser.
public class LogPhoto
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid ProjectId { get; set; }
    public Guid? LogId { get; set; }
    public string? Folder { get; set; }
    [JsonIgnore] public string StorageKey { get; set; } = "";
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long SizeBytes { get; set; }
    public string? Caption { get; set; }
    public string UploadedBy { get; set; } = "";
    public Guid? UploadedById { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public enum EstimateStatus { Draft, Sent, Approved, Declined }
public enum EstimateCategory { Labor, Materials, Subcontractor, Equipment, Other }
public enum EstimateKind { Estimate, ChangeOrder }

// A priced estimate or change order for a job. Line items are entered at cost;
// the customer price is cost plus MarkupPercent. TaxPercent applies to
// materials only. Change orders use the same table, with Kind = ChangeOrder,
// their own numbering, optional DaysAdded, and credit lines (negative cost).
public class Estimate
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid ProjectId { get; set; }
    public EstimateKind Kind { get; set; } = EstimateKind.Estimate;
    public int Number { get; set; }
    public int? DaysAdded { get; set; }
    public string Title { get; set; } = "";
    public EstimateStatus Status { get; set; } = EstimateStatus.Draft;
    public string? Notes { get; set; }
    public decimal MarkupPercent { get; set; }
    public decimal TaxPercent { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // Set when the customer approves or declines it in the homeowner portal:
    // the name they typed, when, the network address it came from, and an
    // optional note (like why they declined). Cleared when the office changes
    // the status itself.
    public string? RespondedBy { get; set; }
    public DateTime? RespondedAt { get; set; }
    [JsonIgnore] public string? RespondedFrom { get; set; }
    public string? ResponseNote { get; set; }
}

public class EstimateItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid EstimateId { get; set; }
    public int Position { get; set; }
    public string Description { get; set; } = "";
    public EstimateCategory Category { get; set; }
    public decimal Quantity { get; set; }
    public string? Unit { get; set; }
    public decimal UnitCost { get; set; }
}

public enum InvoiceStatus { Draft, Sent, Void }
public enum PaymentMethod { Check, Card, Cash, Zelle, BankTransfer, Other }

// A bill sent to the customer for part or all of the job: a deposit, a
// progress payment or the final balance. The total is the sum of its lines.
// Whether it's paid, partly paid or overdue comes from its payments.
public class Invoice
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid ProjectId { get; set; }
    public int Number { get; set; }
    public string Title { get; set; } = "";
    public InvoiceStatus Status { get; set; } = InvoiceStatus.Draft;
    public DateOnly IssueDate { get; set; }
    public DateOnly? DueDate { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class InvoiceLine
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid InvoiceId { get; set; }
    public int Position { get; set; }
    public string Description { get; set; } = "";
    public decimal Amount { get; set; }
}

// Money received against an invoice.
public class Payment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid InvoiceId { get; set; }
    public decimal Amount { get; set; }
    public DateOnly Date { get; set; }
    public PaymentMethod Method { get; set; }
    public string? Reference { get; set; }
    public string RecordedBy { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

// Something on a job's schedule: framing, an inspection, a delivery. It runs
// from StartDate to EndDate (the same day for one-day items) and can be
// assigned to team members. Anyone can check it off; the office plans it.
public class ScheduleItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid ProjectId { get; set; }
    public string Title { get; set; } = "";
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public List<Guid> AssigneeIds { get; set; } = new();
    public bool Done { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

// A day the company doesn't work on top of its weekly days off, like a holiday.
public class NonWorkday
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public DateOnly Date { get; set; }
    public string Name { get; set; } = "";
}

// Time someone worked on a job, from the time clock or added by the office.
// ClockOut is empty while they're still on the clock (one open entry per
// person). The person's and job's names are kept too, so payroll records still
// read right after someone leaves the team or a job is deleted. Approved time
// is locked until it's unapproved.
public class TimeEntry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid UserId { get; set; }
    public string UserName { get; set; } = "";
    public Guid? ProjectId { get; set; }
    public string JobName { get; set; } = "";
    public DateTime ClockIn { get; set; }
    public DateTime? ClockOut { get; set; }
    public int BreakMinutes { get; set; }
    public string? Notes { get; set; }
    public bool Approved { get; set; }
    public string? ApprovedBy { get; set; }
    public DateTime? ApprovedAt { get; set; }
    // Who last added or changed it by hand (the office), if anyone.
    public string? EditedBy { get; set; }
    // When the "still clocked in" email went out, so it's sent once per shift (see ClockReminders).
    public DateTime? ReminderSentAt { get; set; }

    // Where the phone was at clock in and at clock out, when the company has
    // location turned on (see ClockLocations): the spot, how sure the phone was
    // (meters) and how far it was from the job site pin (meters, when the job
    // has one). When the phone gave no location, *LocationMissing says why:
    // "denied", "unavailable" or "timeout". All empty for time added by hand.
    public double? InLatitude { get; set; }
    public double? InLongitude { get; set; }
    public int? InAccuracy { get; set; }
    public int? InDistance { get; set; }
    public string? InLocationMissing { get; set; }
    public double? OutLatitude { get; set; }
    public double? OutLongitude { get; set; }
    public int? OutAccuracy { get; set; }
    public int? OutDistance { get; set; }
    public string? OutLocationMissing { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // The Pacific day the shift started on; the whole shift counts on that day.
    [NotMapped] public DateOnly Day => Clock.PacificDay(ClockIn);

    // Minutes worked, after the break. Empty while still on the clock.
    [NotMapped] public int? Minutes => ClockOut is DateTime o ? Math.Max(0, (int)Math.Round((o - ClockIn).TotalMinutes) - BreakMinutes) : null;
}

// One line in the recent activity feed: who did what, on which job, and when.
// The job's name is kept too, so the line still reads right after the job is
// deleted. OfficeOnly lines (estimates, invoices, payments) are hidden from
// field crew, who can't see those.
public class Activity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid? ProjectId { get; set; }
    public string? JobName { get; set; }
    public Guid? UserId { get; set; }
    public string UserName { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Text { get; set; } = "";
    public bool OfficeOnly { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

// The private link a homeowner uses to follow their job in the homeowner
// portal (see Portal.cs). One per job. The link holds a random code; only a
// hash of the code is stored, so a lost link can't be shown again, and making
// a new one turns the old one off. ShowLogs shares daily logs and photos.
public class PortalLink
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Guid ProjectId { get; set; }
    [JsonIgnore] public string CodeHash { get; set; } = "";
    public bool ShowLogs { get; set; } = true;
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? LastViewedAt { get; set; }
}

// Request shapes (what the API accepts). Strings can arrive as null when a
// field is left out of the JSON, so the endpoints check them before use.
public record SignupRequest(string? CompanyName, string? Name, string? Email, string? Password);
public record LoginRequest(string? Email, string? Password);
public record ClientRequest(string? Name, string? Email, string? Phone);
// Number, ManagerIds and CrewIds left out (null) keep what the job already
// has; a new job left without a number gets the next one.
public record ProjectRequest(string? Name, string? Address, Guid? ClientId, DateOnly? StartDate, DateOnly? EndDate = null,
    int? Number = null, List<Guid>? ManagerIds = null, List<Guid>? CrewIds = null);
public record StatusRequest(int Status);
public record LogRequest(string? Notes, int? CrewCount, DateOnly? Date);
public record TodoRequest(string? Title, DateOnly? DueDate);
public record PhotoRequest(string? Caption);
public record MovePhotosRequest(List<Guid>? PhotoIds, string? Folder);
public record RenameFolderRequest(string? From, string? To);
// SendEmail also emails the join link (when email is on), in Lang: "en" or "es".
public record InviteRequest(string? Name, string? Email, int Role, bool SendEmail = false, string? Lang = null);
public record ForgotPasswordRequest(string? Email, string? Lang);
public record RoleRequest(int Role);
public record AcceptInviteRequest(string? Code, string? Name, string? Password);
public record EstimateItemRequest(string? Description, int Category, decimal Quantity, string? Unit, decimal UnitCost);
public record EstimateRequest(string? Title, string? Notes, decimal? MarkupPercent, decimal? TaxPercent, List<EstimateItemRequest>? Items, int? DaysAdded = null);
public record InvoiceLineRequest(string? Description, decimal Amount);
public record InvoiceRequest(string? Title, DateOnly? IssueDate, DateOnly? DueDate, string? Notes, List<InvoiceLineRequest>? Lines);
public record PaymentRequest(decimal Amount, DateOnly? Date, int Method, string? Reference);
public record ScheduleRequest(string? Title, DateOnly? StartDate, DateOnly? EndDate, List<Guid>? AssigneeIds, string? Notes);
// WorkDays: 0 = Sunday ... 6 = Saturday, like JavaScript's getDay().
public record WorkCalendarRequest(List<int>? WorkDays, List<NonWorkdayRequest>? NonWorkdays);
public record NonWorkdayRequest(DateOnly? Date, string? Name);
// Clocking in, or switching jobs (BreakMinutes then goes on the job being left).
// At is when it happened, for a clock-in or clock-out saved on a phone without
// signal and sent later. Left out, it's now.
public record ClockInRequest(Guid? ProjectId, string? Notes, int? BreakMinutes = null, DateTime? At = null, ClockLocation? Location = null);
public record ClockOutRequest(int? BreakMinutes, string? Notes, DateTime? At = null, ClockLocation? Location = null);
// Where the phone was when clocking in or out, or why it couldn't say
// (Missing: "denied", "unavailable" or "timeout"). Accuracy is in meters.
public record ClockLocation(double? Latitude, double? Longitude, double? Accuracy, string? Missing);
public record ClockLocationSettingRequest(bool On);
// A job site pin; both empty clears it.
public record JobSiteRequest(double? Latitude, double? Longitude);
// Time added or fixed by the office. ClockOut can be left empty only on time
// that's still on the clock.
public record TimeEntryRequest(Guid? UserId, Guid? ProjectId, DateTime? ClockIn, DateTime? ClockOut, int? BreakMinutes, string? Notes);
public record ApproveTimeRequest(List<Guid>? EntryIds, bool Approved = true);
// Turning the homeowner portal on or changing what it shares.
public record PortalSettingsRequest(bool? ShowLogs);
// A homeowner approving or declining an estimate or change order. UpdatedAt is
// the version they were looking at; Agree is the "I approve" checkbox.
public record PortalResponseRequest(string? Name, DateTime? UpdatedAt, string? Note, bool Agree = false);
