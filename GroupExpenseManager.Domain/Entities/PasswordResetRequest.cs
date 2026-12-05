using System;

namespace GroupExpenseManager.Domain.Entities
{
    public class PasswordResetRequest
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public Guid? UserId { get; set; }
        public string RequestedUsername { get; set; } = string.Empty;
        public string RequestedName { get; set; } = string.Empty;
        public string RequestedPhone { get; set; } = string.Empty;
        public string Status { get; set; } = "Pending";
        public string? AdminNote { get; set; }
        public Guid? ResolvedByUserId { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? ResolvedAt { get; set; }
    }
}
