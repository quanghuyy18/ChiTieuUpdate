using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Groups
{
    public interface IGroupAppService
    {
        Task<Guid> CreateGroupAsync(CreateGroupDto dto);
        Task<List<GroupDto>> GetAllGroupsAsync(string? search);
        Task<GroupOverviewDto> GetGroupsOverviewAsync(string? search, string? status = "active");
        Task<GroupDetailDto> GetGroupDetailAsync(Guid id, string? transactionType = "all");
        Task UpdateGroupAsync(Guid id, UpdateGroupDto dto);
        Task AddGroupMembersAsync(Guid id, List<Guid> memberIds);
        Task RemoveGroupMemberAsync(Guid id, Guid userId);
        Task DeleteGroupAsync(Guid id);
    }

    public class CreateGroupDto
    {
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public Guid? ContributorId { get; set; }
        public List<Guid>? MemberIds { get; set; }
    }

    public class UpdateGroupDto
    {
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public Guid? ContributorId { get; set; }
        public List<Guid>? MemberIds { get; set; }
    }

    public class UpdateGroupMembersDto
    {
        public List<Guid> MemberIds { get; set; } = new List<Guid>();
    }

    public class GroupMemberDto
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? PhoneNumber { get; set; }
    }

    public class GroupDto
    {
        public Guid Id { get; set; }
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public decimal TotalCollected { get; set; }
        public decimal TotalSpent { get; set; }
        public decimal Balance { get; set; }
        public bool IsActive { get; set; }
        public string StatusLabel { get; set; } = string.Empty;
        public Guid? ContributorId { get; set; }
        public string? ContributorName { get; set; }
        public int MemberCount { get; set; }
        public List<GroupMemberDto> Members { get; set; } = new List<GroupMemberDto>();
    }

    public class GroupsSummaryDto
    {
        public int TotalGroups { get; set; }
        public decimal TotalBalance { get; set; }
        public decimal TotalCollected { get; set; }
        public decimal TotalSpent { get; set; }
    }

    public class GroupOverviewDto
    {
        public GroupsSummaryDto Summary { get; set; } = new GroupsSummaryDto();
        public List<GroupDto> Groups { get; set; } = new List<GroupDto>();
    }

    public class GroupMemberContributionDto
    {
        public Guid UserId { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? PhoneNumber { get; set; }
        public bool IsContributor { get; set; }
        public decimal ContributedToFund { get; set; }
        public decimal ExpensePaid { get; set; }
        public decimal ExpenseShare { get; set; }
    }

    public class GroupTransactionDto
    {
        public Guid Id { get; set; }
        public string Type { get; set; } = string.Empty; // INCOME | EXPENSE
        public string Title { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public DateTime Date { get; set; }
        public string? ActorName { get; set; }
        public bool IsSettled { get; set; }
    }

    public class GroupDetailDto
    {
        public Guid Id { get; set; }
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public decimal Balance { get; set; }
        public decimal TotalCollected { get; set; }
        public decimal TotalSpent { get; set; }
        public bool IsActive { get; set; }
        public string StatusLabel { get; set; } = string.Empty;
        public Guid? ContributorId { get; set; }
        public string? ContributorName { get; set; }
        public int MemberCount { get; set; }
        public List<GroupMemberContributionDto> Members { get; set; } = new List<GroupMemberContributionDto>();
        public List<GroupTransactionDto> Transactions { get; set; } = new List<GroupTransactionDto>();
    }
}
