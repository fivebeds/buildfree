using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BuildFree.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddClockLocation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "ClockLocation",
                table: "Accounts",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "LocationNoticeAt",
                table: "Users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "SiteLatitude",
                table: "Projects",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "SiteLongitude",
                table: "Projects",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "InLatitude",
                table: "TimeEntries",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "InLongitude",
                table: "TimeEntries",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "InAccuracy",
                table: "TimeEntries",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "InDistance",
                table: "TimeEntries",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "InLocationMissing",
                table: "TimeEntries",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "OutLatitude",
                table: "TimeEntries",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "OutLongitude",
                table: "TimeEntries",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "OutAccuracy",
                table: "TimeEntries",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "OutDistance",
                table: "TimeEntries",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OutLocationMissing",
                table: "TimeEntries",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "ClockLocation", table: "Accounts");
            migrationBuilder.DropColumn(name: "LocationNoticeAt", table: "Users");
            migrationBuilder.DropColumn(name: "SiteLatitude", table: "Projects");
            migrationBuilder.DropColumn(name: "SiteLongitude", table: "Projects");
            migrationBuilder.DropColumn(name: "InLatitude", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "InLongitude", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "InAccuracy", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "InDistance", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "InLocationMissing", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "OutLatitude", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "OutLongitude", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "OutAccuracy", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "OutDistance", table: "TimeEntries");
            migrationBuilder.DropColumn(name: "OutLocationMissing", table: "TimeEntries");
        }
    }
}
