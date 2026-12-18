using GroupExpenseManager.Application.Expenses;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Settlements
{
    public interface ISettlementAppService
    {
        Task<List<SettlementDto>> GetOutstandingSettlementsAsync(Guid groupId);
        Task<List<SettlementHistoryDto>> RecordSettlementsAsync(CreateSettlementBatchDto dto);
        Task<List<SettlementHistoryDto>> GetSettlementHistoryAsync(
            Guid? groupId = null,
            string? search = null,
            DateTime? fromDate = null,
            DateTime? toDate = null);
    }

    public class CreateSettlementBatchDto
    {
        public Guid GroupId { get; set; }
        public string? Note { get; set; }
        public List<CreateSettlementItemDto> Items { get; set; } = new();
    }

    public class CreateSettlementItemDto
    {
        public Guid FromUserId { get; set; }
        public Guid ToUserId { get; set; }
        public decimal Amount { get; set; }
    }

    public class SettlementHistoryDto
    {
        public Guid Id { get; set; }
        public Guid GroupId { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public Guid FromUserId { get; set; }
        public string FromUserName { get; set; } = string.Empty;
        public Guid ToUserId { get; set; }
        public string ToUserName { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public DateTime SettledAt { get; set; }
        public string CreatedBy { get; set; } = string.Empty;
        public string? Note { get; set; }
    }
}
