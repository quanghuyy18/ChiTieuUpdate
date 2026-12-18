using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Expenses
{
    public interface IExpenseAppService
    {
        Task<Guid> CreateExpenseAsync(CreateExpenseDto dto);
        Task UpdateExpenseAsync(Guid id, UpdateExpenseDto dto);
        Task<List<ExpenseDto>> GetExpensesAsync(Guid groupId, DateTime? date = null);
        Task<List<ExpenseEditLogDto>> GetExpenseEditLogsAsync(Guid? expenseId = null, Guid? groupId = null, string? search = null, DateTime? fromDate = null, DateTime? toDate = null);
        Task<List<DeletedExpenseHistoryDto>> GetDeletedHistoryAsync(Guid? groupId = null, string? search = null, DateTime? fromDate = null, DateTime? toDate = null);
        Task DeleteExpenseAsync(Guid id, string reason);
        Task<List<SettlementDto>> GetSettlementsAsync(Guid groupId);
        Task SettleAllExpensesAsync(Guid groupId);
    }

    public class CreateExpenseDto
    {
        public string Title { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public DateTime Date { get; set; }
        public Guid GroupId { get; set; }
        public Guid PaidById { get; set; }
        public string? ImagePath { get; set; }
        
        public List<CreateExpenseSplitDto> Splits { get; set; } = new List<CreateExpenseSplitDto>();
    }

    public class CreateExpenseSplitDto
    {
        public Guid UserId { get; set; }
        public decimal OwedAmount { get; set; }
    }

    public class UpdateExpenseDto
    {
        public string Title { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public DateTime? Date { get; set; }
        public Guid PaidById { get; set; }
        public string? ImagePath { get; set; }
        public bool ClearImage { get; set; }
        public string? EditReason { get; set; }
        public List<CreateExpenseSplitDto> Splits { get; set; } = new List<CreateExpenseSplitDto>();
    }

    public class ExpenseDto
    {
        public Guid Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public DateTime Date { get; set; }
        public Guid PaidById { get; set; }
        public string PaidByName { get; set; } = string.Empty;
        public string? ImagePath { get; set; }
        public bool IsDeleted { get; set; }
        public string? DeleteReason { get; set; }
        public Guid? CreatedByUserId { get; set; }
        public int EditCount { get; set; }
        public DateTime? UpdatedAt { get; set; }
        public string? UpdatedByName { get; set; }
        public string? LastEditNote { get; set; }
        public List<ExpenseSplitDto> Splits { get; set; } = new List<ExpenseSplitDto>();
    }

    public class ExpenseEditLogDto
    {
        public Guid Id { get; set; }
        public Guid ExpenseId { get; set; }
        public Guid GroupId { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public string EditedByName { get; set; } = string.Empty;
        public string EditedByUsername { get; set; } = string.Empty;
        public string? EditReason { get; set; }
        public string PreviousSummary { get; set; } = string.Empty;
        public string NewSummary { get; set; } = string.Empty;
        public DateTime EditedAt { get; set; }
    }

    public class ExpenseSplitDto
    {
        public string UserName { get; set; } = string.Empty;
        public decimal OwedAmount { get; set; }
    }

    public class SettlementDto
    {
        public Guid FromUserId { get; set; }
        public string FromUserName { get; set; } = string.Empty;
        public Guid ToUserId { get; set; }
        public string ToUserName { get; set; } = string.Empty;
        public decimal Amount { get; set; }
    }

    public class DeletedExpenseHistoryDto
    {
        public Guid Id { get; set; }
        public Guid GroupId { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public DateTime ExpenseDate { get; set; }
        public DateTime? DeletedAt { get; set; }
        public string PaidByName { get; set; } = string.Empty;
        public string DeletedByName { get; set; } = string.Empty;
        public string DeletedByRole { get; set; } = string.Empty;
        public string DeleteReason { get; set; } = string.Empty;
        public string? ImagePath { get; set; }
        public List<ExpenseSplitDto> Splits { get; set; } = new List<ExpenseSplitDto>();
    }
}
