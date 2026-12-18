using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace GroupExpenseManager.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddExpenseEditAudit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "EditCount",
                table: "Expenses",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "LastEditNote",
                table: "Expenses",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "UpdatedAt",
                table: "Expenses",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "UpdatedByName",
                table: "Expenses",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "UpdatedByUserId",
                table: "Expenses",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ExpenseEditLogs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ExpenseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EditedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    EditedByName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    EditedByUsername = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    EditReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    PreviousSummary = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    NewSummary = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    EditedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExpenseEditLogs", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ExpenseEditLogs_Expenses_ExpenseId",
                        column: x => x.ExpenseId,
                        principalTable: "Expenses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ExpenseEditLogs_ExpenseId_EditedAt",
                table: "ExpenseEditLogs",
                columns: new[] { "ExpenseId", "EditedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ExpenseEditLogs");

            migrationBuilder.DropColumn(
                name: "EditCount",
                table: "Expenses");

            migrationBuilder.DropColumn(
                name: "LastEditNote",
                table: "Expenses");

            migrationBuilder.DropColumn(
                name: "UpdatedAt",
                table: "Expenses");

            migrationBuilder.DropColumn(
                name: "UpdatedByName",
                table: "Expenses");

            migrationBuilder.DropColumn(
                name: "UpdatedByUserId",
                table: "Expenses");
        }
    }
}
