using GroupExpenseManager.Application.Common;
using GroupExpenseManager.Application.Common.Exceptions;
using GroupExpenseManager.Application.Expenses;
using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Settlements
{
    public class SettlementAppService : ISettlementAppService
    {
        private readonly IApplicationDbContext _context;
        private readonly ICurrentUserService _currentUser;

        public SettlementAppService(IApplicationDbContext context, ICurrentUserService currentUser)
        {
            _context = context;
            _currentUser = currentUser;
        }

        public async Task<List<SettlementDto>> GetOutstandingSettlementsAsync(Guid groupId)
        {
            await GroupAccessHelper.EnsureGroupAccessAsync(_context, _currentUser, groupId);

            var activeUsers = await _context.Users
                .AsNoTracking()
                .Where(x => x.IsDelete == 0)
                .ToDictionaryAsync(x => x.Id, x => x.Name);

            var activeUserIds = activeUsers.Keys.ToHashSet();

            // 1. Tính tổng nợ theo cặp từ các chi tiêu hiện có (tuyệt đối không sửa bản ghi Expense)
            var expenses = await _context.Expenses
                .AsNoTracking()
                .Include(x => x.Splits)
                .Where(x => x.GroupId == groupId && !x.IsDeleted && !x.IsSettled)
                .ToListAsync();

            var debts = new Dictionary<(Guid FromId, Guid ToId), decimal>();

            foreach (var exp in expenses)
            {
                Guid payerId = exp.PaidById;
                if (payerId == Guid.Empty || !activeUserIds.Contains(payerId)) continue;

                foreach (var split in exp.Splits)
                {
                    Guid debtorId = split.UserId;
                    if (!activeUserIds.Contains(debtorId) || debtorId == payerId) continue;

                    var key = (debtorId, payerId);
                    debts[key] = debts.TryGetValue(key, out var cur) ? cur + split.OwedAmount : split.OwedAmount;
                }
            }

            // 2. Trừ đi tổng các bản ghi thanh toán trong bảng Settlement
            var settledRows = await _context.Settlements
                .AsNoTracking()
                .Where(s => s.GroupId == groupId)
                .ToListAsync();

            foreach (var s in settledRows)
            {
                if (!activeUserIds.Contains(s.FromUserId) || !activeUserIds.Contains(s.ToUserId) || s.FromUserId == s.ToUserId)
                {
                    continue;
                }

                // Khi FromUser trả ToUser số tiền s.Amount -> giảm nợ chiều (From -> To)
                var key = (s.FromUserId, s.ToUserId);
                debts[key] = debts.TryGetValue(key, out var cur) ? cur - s.Amount : -s.Amount;
            }

            // 3. Cấn trừ ròng từng cặp (A nợ B vs B nợ A)
            var settlements = new List<SettlementDto>();
            var processedPairs = new HashSet<(Guid, Guid)>();

            foreach (var key in debts.Keys.ToList())
            {
                var (u1, u2) = key;
                if (processedPairs.Contains((u1, u2)) || processedPairs.Contains((u2, u1)))
                {
                    continue;
                }

                decimal net1To2 = debts.TryGetValue((u1, u2), out var d12) ? d12 : 0m;
                decimal net2To1 = debts.TryGetValue((u2, u1), out var d21) ? d21 : 0m;
                decimal diff = net1To2 - net2To1;

                if (diff > 0.01m)
                {
                    settlements.Add(new SettlementDto
                    {
                        FromUserId = u1,
                        FromUserName = activeUsers.TryGetValue(u1, out var n1) ? n1 : "N/A",
                        ToUserId = u2,
                        ToUserName = activeUsers.TryGetValue(u2, out var n2) ? n2 : "N/A",
                        Amount = Math.Round(diff, 2)
                    });
                }
                else if (diff < -0.01m)
                {
                    settlements.Add(new SettlementDto
                    {
                        FromUserId = u2,
                        FromUserName = activeUsers.TryGetValue(u2, out var n2) ? n2 : "N/A",
                        ToUserId = u1,
                        ToUserName = activeUsers.TryGetValue(u1, out var n1) ? n1 : "N/A",
                        Amount = Math.Round(-diff, 2)
                    });
                }

                processedPairs.Add((u1, u2));
            }

            return settlements
                .OrderByDescending(s => s.Amount)
                .ToList();
        }

        public async Task<List<SettlementHistoryDto>> RecordSettlementsAsync(CreateSettlementBatchDto dto)
        {
            if (dto == null || dto.GroupId == Guid.Empty)
            {
                throw new BadRequestException("Vui lòng chọn nhóm quyết toán hợp lệ.");
            }

            await GroupAccessHelper.EnsureGroupAccessAsync(_context, _currentUser, dto.GroupId);

            if (dto.Items == null || dto.Items.Count == 0)
            {
                throw new BadRequestException("Không có khoản thanh toán nào được chọn.");
            }

            var outstanding = await GetOutstandingSettlementsAsync(dto.GroupId);
            var outstandingByPair = outstanding.ToDictionary(x => (x.FromUserId, x.ToUserId), x => x.Amount);

            var group = await _context.Groups.AsNoTracking().FirstAsync(g => g.Id == dto.GroupId);
            var usersMap = await _context.Users.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.Name);

            string actorDisplay = _currentUser.Username ?? "system";
            if (_currentUser.UserId.HasValue && usersMap.TryGetValue(_currentUser.UserId.Value, out var fullName))
            {
                actorDisplay = $"{fullName} (@{_currentUser.Username})";
            }

            var now = DateTime.UtcNow;
            var normalizedNote = string.IsNullOrWhiteSpace(dto.Note) ? null : dto.Note.Trim();
            var entities = new List<Settlement>();

            // Gộp các item trùng cặp (nếu có) và xác thực so với công nợ hiện tại
            var groupedItems = dto.Items
                .GroupBy(i => (i.FromUserId, i.ToUserId))
                .Select(g => new CreateSettlementItemDto
                {
                    FromUserId = g.Key.FromUserId,
                    ToUserId = g.Key.ToUserId,
                    Amount = g.Sum(x => x.Amount)
                })
                .ToList();

            foreach (var item in groupedItems)
            {
                if (item.FromUserId == Guid.Empty || item.ToUserId == Guid.Empty || item.FromUserId == item.ToUserId)
                {
                    throw new BadRequestException("Cặp người trả và người nhận không hợp lệ.");
                }

                if (item.Amount <= 0)
                {
                    throw new BadRequestException("Số tiền thanh toán phải lớn hơn 0.");
                }

                if (!outstandingByPair.TryGetValue((item.FromUserId, item.ToUserId), out var currentOwed) || currentOwed <= 0.01m)
                {
                    var fromName = usersMap.TryGetValue(item.FromUserId, out var fn) ? fn : item.FromUserId.ToString();
                    var toName = usersMap.TryGetValue(item.ToUserId, out var tn) ? tn : item.ToUserId.ToString();
                    throw new BadRequestException($"Công nợ giữa {fromName} và {toName} đã được cân bằng trước đó.");
                }

                if (item.Amount > currentOwed + 1m)
                {
                    throw new BadRequestException($"Số tiền thanh toán ({item.Amount:N0} đ) vượt quá công nợ hiện tại ({currentOwed:N0} đ).");
                }

                var finalAmount = Math.Min(item.Amount, currentOwed);
                var settlement = new Settlement
                {
                    Id = Guid.NewGuid(),
                    GroupId = dto.GroupId,
                    FromUserId = item.FromUserId,
                    ToUserId = item.ToUserId,
                    Amount = finalAmount,
                    SettledAt = now,
                    CreatedBy = actorDisplay,
                    CreatedByUserId = _currentUser.UserId,
                    Note = normalizedNote
                };

                entities.Add(settlement);
                _context.Settlements.Add(settlement);
            }

            var totalSettled = entities.Sum(e => e.Amount);
            _context.ActivityLogs.Add(new ActivityLog
            {
                ActorUserId = _currentUser.UserId,
                ActorUsername = _currentUser.Username ?? "system",
                Action = "SETTLEMENT_RECORDED",
                TargetType = "Group",
                TargetId = dto.GroupId.ToString(),
                Detail = $"Thanh toán & lưu trữ {entities.Count} giao dịch (Tổng {totalSettled:N0} đ) trong nhóm '{group.Name}'.",
                CreatedAt = now
            });

            await _context.SaveChangesAsync(default);

            return entities.Select(e => new SettlementHistoryDto
            {
                Id = e.Id,
                GroupId = e.GroupId,
                GroupName = group.Name,
                FromUserId = e.FromUserId,
                FromUserName = usersMap.TryGetValue(e.FromUserId, out var fn) ? fn : "N/A",
                ToUserId = e.ToUserId,
                ToUserName = usersMap.TryGetValue(e.ToUserId, out var tn) ? tn : "N/A",
                Amount = e.Amount,
                SettledAt = e.SettledAt,
                CreatedBy = e.CreatedBy,
                Note = e.Note
            }).ToList();
        }

        public async Task<List<SettlementHistoryDto>> GetSettlementHistoryAsync(
            Guid? groupId = null,
            string? search = null,
            DateTime? fromDate = null,
            DateTime? toDate = null)
        {
            if (groupId.HasValue)
            {
                await GroupAccessHelper.EnsureGroupAccessAsync(_context, _currentUser, groupId.Value);
            }

            var accessibleGroups = await GroupAccessHelper.GetAccessibleGroupNamesAsync(_context, _currentUser);

            var query = _context.Settlements
                .AsNoTracking()
                .Include(s => s.FromUser)
                .Include(s => s.ToUser)
                .AsQueryable();

            if (groupId.HasValue)
            {
                query = query.Where(s => s.GroupId == groupId.Value);
            }
            else
            {
                var ids = accessibleGroups.Keys.ToList();
                query = query.Where(s => ids.Contains(s.GroupId));
            }

            if (fromDate.HasValue)
            {
                var start = fromDate.Value.Date;
                query = query.Where(s => s.SettledAt >= start);
            }

            if (toDate.HasValue)
            {
                var endExclusive = toDate.Value.Date.AddDays(1);
                query = query.Where(s => s.SettledAt < endExclusive);
            }

            var rows = await query
                .OrderByDescending(s => s.SettledAt)
                .ToListAsync();

            var results = rows.Select(s => new SettlementHistoryDto
            {
                Id = s.Id,
                GroupId = s.GroupId,
                GroupName = accessibleGroups.TryGetValue(s.GroupId, out var gName) ? gName : "Nhóm",
                FromUserId = s.FromUserId,
                FromUserName = s.FromUser?.Name ?? "N/A",
                ToUserId = s.ToUserId,
                ToUserName = s.ToUser?.Name ?? "N/A",
                Amount = s.Amount,
                SettledAt = s.SettledAt,
                CreatedBy = s.CreatedBy,
                Note = s.Note
            }).ToList();

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = VietnameseTextHelper.NormalizeForComparison(search);
                results = results.Where(r =>
                    VietnameseTextHelper.NormalizeForComparison(r.FromUserName).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.ToUserName).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.CreatedBy).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.Note).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.GroupName).Contains(term)
                ).ToList();
            }

            return results;
        }
    }
}
