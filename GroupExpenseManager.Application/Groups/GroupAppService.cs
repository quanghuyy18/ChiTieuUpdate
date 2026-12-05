using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Groups
{
    public class GroupAppService : IGroupAppService
    {
        private readonly IApplicationDbContext _context;

        public GroupAppService(IApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<Guid> CreateGroupAsync(CreateGroupDto dto)
        {
            var generatedCode = string.IsNullOrWhiteSpace(dto.Code)
                ? $"QUY-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}"
                : dto.Code.Trim();
            var name = (dto.Name ?? string.Empty).Trim();
            var description = (dto.Description ?? string.Empty).Trim();

            var entity = new Group
            {
                Code = generatedCode,
                Name = name,
                Description = description,
                Amount = dto.Amount,
                ContributorId = dto.ContributorId,
                IsDelete = 0,
                TextSearch = $"{generatedCode} {name} {description}".ToLower()
            };

            var targetMemberIds = BuildTargetMemberIds(dto.MemberIds, dto.ContributorId);
            if (targetMemberIds.Count > 0)
            {
                var users = await _context.Users
                    .Where(u => targetMemberIds.Contains(u.Id) && u.IsDelete == 0)
                    .ToListAsync();
                foreach (var user in users)
                {
                    entity.Members.Add(user);
                }
            }

            _context.Groups.Add(entity);
            await _context.SaveChangesAsync(default);

            return entity.Id;
        }

        public async Task<List<GroupDto>> GetAllGroupsAsync(string? search)
        {
            var overview = await GetGroupsOverviewAsync(search, "active");
            return overview.Groups;
        }

        public async Task<GroupOverviewDto> GetGroupsOverviewAsync(string? search, string? status = "active")
        {
            var normalizedStatus = (status ?? "active").Trim().ToLowerInvariant();
            var query = _context.Groups
                .AsNoTracking()
                .Include(x => x.Contributor)
                .Include(x => x.Members)
                .AsQueryable();

            if (normalizedStatus == "inactive")
            {
                query = query.Where(x => x.IsDelete != 0);
            }
            else if (normalizedStatus != "all")
            {
                query = query.Where(x => x.IsDelete == 0);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                string searchLower = search.Trim().ToLower();
                query = query.Where(x => x.TextSearch.Contains(searchLower)
                    || x.Code.ToLower().Contains(searchLower)
                    || x.Name.ToLower().Contains(searchLower));
            }

            var groups = await query
                .OrderBy(x => x.IsDelete)
                .ThenByDescending(x => x.CreatedAt)
                .ThenBy(x => x.Name)
                .ToListAsync();

            var spentByGroup = await _context.Expenses
                .AsNoTracking()
                .Where(e => !e.IsDeleted)
                .GroupBy(e => e.GroupId)
                .Select(g => new { GroupId = g.Key, TotalSpent = g.Sum(x => x.Amount) })
                .ToDictionaryAsync(x => x.GroupId, x => x.TotalSpent);

            var groupDtos = groups.Select(x =>
            {
                var totalCollected = x.Amount;
                var totalSpent = spentByGroup.TryGetValue(x.Id, out var spent) ? spent : 0m;
                var balance = totalCollected - totalSpent;
                var isActive = x.IsDelete == 0;
                var activeContributor = x.Contributor != null && x.Contributor.IsDelete == 0
                    ? x.Contributor
                    : null;

                var members = x.Members
                    .Where(m => m.IsDelete == 0)
                    .OrderBy(m => m.Name)
                    .Select(m => new GroupMemberDto
                    {
                        Id = m.Id,
                        Name = m.Name,
                        PhoneNumber = m.PhoneNumber
                    })
                    .ToList();

                return new GroupDto
                {
                    Id = x.Id,
                    Code = x.Code,
                    Name = x.Name,
                    Description = x.Description,
                    Amount = x.Amount,
                    TotalCollected = totalCollected,
                    TotalSpent = totalSpent,
                    Balance = balance,
                    IsActive = isActive,
                    StatusLabel = isActive ? "Đang hoạt động" : "Ngừng hoạt động",
                    ContributorId = activeContributor?.Id,
                    ContributorName = activeContributor?.Name,
                    MemberCount = members.Count,
                    Members = members
                };
            }).ToList();

            var summary = new GroupsSummaryDto
            {
                TotalGroups = groupDtos.Count,
                TotalCollected = groupDtos.Sum(g => g.TotalCollected),
                TotalSpent = groupDtos.Sum(g => g.TotalSpent),
                TotalBalance = groupDtos.Sum(g => g.Balance)
            };

            return new GroupOverviewDto
            {
                Summary = summary,
                Groups = groupDtos
            };
        }

        public async Task<GroupDetailDto> GetGroupDetailAsync(Guid id, string? transactionType = "all")
        {
            var group = await _context.Groups
                .AsNoTracking()
                .Include(x => x.Contributor)
                .Include(x => x.Members)
                .FirstOrDefaultAsync(x => x.Id == id);

            if (group == null)
            {
                throw new Exception($"Group with id {id} not found.");
            }

            var expenses = await _context.Expenses
                .AsNoTracking()
                .Include(e => e.PaidBy)
                .Include(e => e.Splits)
                .Where(e => e.GroupId == id && !e.IsDeleted)
                .OrderByDescending(e => e.Date)
                .ToListAsync();

            var totalCollected = group.Amount;
            var totalSpent = expenses.Sum(e => e.Amount);
            var balance = totalCollected - totalSpent;
            var isActive = group.IsDelete == 0;
            var activeContributor = group.Contributor != null && group.Contributor.IsDelete == 0
                ? group.Contributor
                : null;

            var paidByUser = expenses
                .GroupBy(e => e.PaidById)
                .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));

            var shareByUser = expenses
                .SelectMany(e => e.Splits)
                .GroupBy(s => s.UserId)
                .ToDictionary(g => g.Key, g => g.Sum(x => x.OwedAmount));

            var memberDetails = group.Members
                .Where(m => m.IsDelete == 0)
                .OrderBy(m => m.Name)
                .Select(m => new GroupMemberContributionDto
                {
                    UserId = m.Id,
                    Name = m.Name,
                    PhoneNumber = m.PhoneNumber,
                    IsContributor = activeContributor != null && activeContributor.Id == m.Id,
                    ContributedToFund = activeContributor != null && activeContributor.Id == m.Id ? group.Amount : 0m,
                    ExpensePaid = paidByUser.TryGetValue(m.Id, out var paid) ? paid : 0m,
                    ExpenseShare = shareByUser.TryGetValue(m.Id, out var share) ? share : 0m
                })
                .ToList();

            var transactions = new List<GroupTransactionDto>();

            if (group.Amount > 0)
            {
                transactions.Add(new GroupTransactionDto
                {
                    Id = group.Id,
                    Type = "INCOME",
                    Title = "Thu quỹ ban đầu",
                    Amount = group.Amount,
                    Date = group.CreatedAt,
                    ActorName = activeContributor?.Name,
                    IsSettled = false
                });
            }

            foreach (var exp in expenses)
            {
                transactions.Add(new GroupTransactionDto
                {
                    Id = exp.Id,
                    Type = "EXPENSE",
                    Title = FormatExpenseTitle(exp.Title),
                    Amount = exp.Amount,
                    Date = exp.Date,
                    ActorName = exp.PaidBy != null && exp.PaidBy.IsDelete == 0 ? exp.PaidBy.Name : null,
                    IsSettled = exp.IsSettled
                });
            }

            var normalizedTxType = (transactionType ?? "all").Trim().ToLowerInvariant();
            IEnumerable<GroupTransactionDto> filteredTx = transactions.OrderByDescending(t => t.Date);
            if (normalizedTxType == "income")
            {
                filteredTx = filteredTx.Where(t => t.Type == "INCOME");
            }
            else if (normalizedTxType == "expense")
            {
                filteredTx = filteredTx.Where(t => t.Type == "EXPENSE");
            }

            return new GroupDetailDto
            {
                Id = group.Id,
                Code = group.Code,
                Name = group.Name,
                Description = group.Description,
                Balance = balance,
                TotalCollected = totalCollected,
                TotalSpent = totalSpent,
                IsActive = isActive,
                StatusLabel = isActive ? "Đang hoạt động" : "Ngừng hoạt động",
                ContributorId = activeContributor?.Id,
                ContributorName = activeContributor?.Name,
                MemberCount = memberDetails.Count,
                Members = memberDetails,
                Transactions = filteredTx.ToList()
            };
        }

        public async Task UpdateGroupAsync(Guid id, UpdateGroupDto dto)
        {
            var entity = await _context.Groups
                .Include(x => x.Members)
                .FirstOrDefaultAsync(x => x.Id == id && x.IsDelete == 0);

            if (entity == null)
            {
                throw new Exception($"Group with id {id} not found.");
            }

            entity.Name = dto.Name.Trim();
            entity.Description = (dto.Description ?? string.Empty).Trim();
            entity.Amount = dto.Amount;
            entity.ContributorId = dto.ContributorId;
            entity.TextSearch = $"{entity.Code} {entity.Name} {entity.Description}".ToLower();

            if (dto.MemberIds != null)
            {
                var targetMemberIds = BuildTargetMemberIds(dto.MemberIds, dto.ContributorId);
                var targetUsers = await _context.Users
                    .Where(u => targetMemberIds.Contains(u.Id) && u.IsDelete == 0)
                    .ToListAsync();

                entity.Members.Clear();
                foreach (var user in targetUsers)
                {
                    entity.Members.Add(user);
                }
            }
            else if (dto.ContributorId.HasValue && entity.Members.All(m => m.Id != dto.ContributorId.Value))
            {
                var contributor = await _context.Users
                    .FirstOrDefaultAsync(u => u.Id == dto.ContributorId.Value && u.IsDelete == 0);
                if (contributor != null)
                {
                    entity.Members.Add(contributor);
                }
            }

            await _context.SaveChangesAsync(default);
        }

        public async Task AddGroupMembersAsync(Guid id, List<Guid> memberIds)
        {
            var entity = await _context.Groups
                .Include(x => x.Members)
                .FirstOrDefaultAsync(x => x.Id == id && x.IsDelete == 0);

            if (entity == null)
            {
                throw new Exception($"Group with id {id} not found.");
            }

            var distinctIds = (memberIds ?? new List<Guid>()).Distinct().ToList();
            if (distinctIds.Count == 0)
            {
                return;
            }

            var existingIds = entity.Members.Select(m => m.Id).ToHashSet();
            var usersToAdd = await _context.Users
                .Where(u => distinctIds.Contains(u.Id) && !existingIds.Contains(u.Id) && u.IsDelete == 0)
                .ToListAsync();

            foreach (var user in usersToAdd)
            {
                entity.Members.Add(user);
            }

            await _context.SaveChangesAsync(default);
        }

        public async Task RemoveGroupMemberAsync(Guid id, Guid userId)
        {
            var entity = await _context.Groups
                .Include(x => x.Members)
                .FirstOrDefaultAsync(x => x.Id == id && x.IsDelete == 0);

            if (entity == null)
            {
                throw new Exception($"Group with id {id} not found.");
            }

            var member = entity.Members.FirstOrDefault(m => m.Id == userId);
            if (member != null)
            {
                entity.Members.Remove(member);
                await _context.SaveChangesAsync(default);
            }
        }

        public async Task DeleteGroupAsync(Guid id)
        {
            var entity = await _context.Groups
                .FirstOrDefaultAsync(x => x.Id == id && x.IsDelete == 0);

            if (entity == null)
            {
                throw new Exception($"Group with id {id} not found.");
            }

            // Soft delete
            entity.IsDelete = 1;

            await _context.SaveChangesAsync(default);
        }

        private static HashSet<Guid> BuildTargetMemberIds(List<Guid>? memberIds, Guid? contributorId)
        {
            var set = new HashSet<Guid>();
            if (memberIds != null)
            {
                foreach (var id in memberIds)
                {
                    if (id != Guid.Empty) set.Add(id);
                }
            }

            if (contributorId.HasValue && contributorId.Value != Guid.Empty)
            {
                set.Add(contributorId.Value);
            }

            return set;
        }

        private static string FormatExpenseTitle(string rawTitle)
        {
            if (string.IsNullOrWhiteSpace(rawTitle))
            {
                return "Khoản chi không có tiêu đề";
            }

            try
            {
                using var doc = JsonDocument.Parse(rawTitle);
                if (doc.RootElement.ValueKind == JsonValueKind.Array)
                {
                    var names = new List<string>();
                    foreach (var item in doc.RootElement.EnumerateArray())
                    {
                        if (item.TryGetProperty("name", out var nameProp))
                        {
                            var name = nameProp.GetString()?.Trim();
                            if (!string.IsNullOrEmpty(name))
                            {
                                names.Add(name);
                            }
                        }
                    }

                    if (names.Count > 0)
                    {
                        return string.Join(", ", names);
                    }
                }
            }
            catch (JsonException)
            {
                // Plain text title
            }

            return rawTitle.Trim();
        }
    }
}
