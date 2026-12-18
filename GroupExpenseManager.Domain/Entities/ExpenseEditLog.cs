using System;

namespace GroupExpenseManager.Domain.Entities
{
    public class ExpenseEditLog
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public Guid ExpenseId { get; set; }
        public Guid? EditedByUserId { get; set; }
        public string EditedByName { get; set; } = string.Empty;
        public string EditedByUsername { get; set; } = string.Empty;
        public string? EditReason { get; set; }
        public string PreviousSummary { get; set; } = string.Empty;
        public string NewSummary { get; set; } = string.Empty;
        public DateTime EditedAt { get; set; } = DateTime.UtcNow;

        public Expense Expense { get; set; } = null!;
    }
}
