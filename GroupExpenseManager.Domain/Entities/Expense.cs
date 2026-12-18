using System;
using System.Collections.Generic;

namespace GroupExpenseManager.Domain.Entities
{
    public class Expense
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public string Title { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public DateTime Date { get; set; } = DateTime.UtcNow;
        public bool IsSettled { get; set; } = false;
        public string? ImagePath { get; set; }
        public bool IsDeleted { get; set; } = false;
        public string? DeleteReason { get; set; }
        public Guid? CreatedByUserId { get; set; }
        public Guid? DeletedByUserId { get; set; }
        public DateTime? DeletedAt { get; set; }

        // Edit audit trail
        public DateTime? UpdatedAt { get; set; }
        public Guid? UpdatedByUserId { get; set; }
        public string? UpdatedByName { get; set; }
        public int EditCount { get; set; } = 0;
        public string? LastEditNote { get; set; }

        // Foreign keys
        public Guid GroupId { get; set; }
        public Group Group { get; set; } = null!;

        public Guid PaidById { get; set; }
        public User PaidBy { get; set; } = null!;

        public ICollection<ExpenseSplit> Splits { get; set; } = new List<ExpenseSplit>();
        public ICollection<ExpenseEditLog> EditLogs { get; set; } = new List<ExpenseEditLog>();
    }
}
