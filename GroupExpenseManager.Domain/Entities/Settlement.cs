using System;

namespace GroupExpenseManager.Domain.Entities
{
    public class Settlement
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public Guid GroupId { get; set; }
        public Guid FromUserId { get; set; }
        public Guid ToUserId { get; set; }
        public decimal Amount { get; set; }
        public DateTime SettledAt { get; set; } = DateTime.UtcNow;
        public string CreatedBy { get; set; } = string.Empty;
        public Guid? CreatedByUserId { get; set; }
        public string? Note { get; set; }

        // Navigation properties
        public Group Group { get; set; } = null!;
        public User FromUser { get; set; } = null!;
        public User ToUser { get; set; } = null!;
    }
}
