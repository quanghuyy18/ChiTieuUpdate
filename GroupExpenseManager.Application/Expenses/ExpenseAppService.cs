using GroupExpenseManager.Application.Common;
using GroupExpenseManager.Application.Common.Exceptions;
using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Application.Settlements;
using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Expenses
{
    public class ExpenseAppService : IExpenseAppService
    {
        private readonly IApplicationDbContext _context;
        private readonly ICurrentUserService _currentUser;
        private readonly ISettlementAppService _settlementService;

        public ExpenseAppService(
            IApplicationDbContext context,
            ICurrentUserService currentUser,
            ISettlementAppService settlementService)
        {
            _context = context;
            _currentUser = currentUser;
            _settlementService = settlementService;
        }

        public async Task<Guid> CreateExpenseAsync(CreateExpenseDto dto)
        {
            if (!_currentUser.IsAdmin)
            {
                throw new ForbiddenException("Chỉ Admin mới có quyền thêm khoản chi mới.");
            }

            if (dto.Splits == null || dto.Splits.Count == 0)
            {
                throw new BadRequestException("Phải có ít nhất một người tham gia để chia tiền.");
            }

            await GroupAccessHelper.EnsureGroupAccessAsync(_context, _currentUser, dto.GroupId);

            var entity = new Expense
            {
                Title = dto.Title,
                Amount = dto.Amount,
                Date = dto.Date,
                GroupId = dto.GroupId,
                PaidById = dto.PaidById,
                ImagePath = dto.ImagePath,
                CreatedByUserId = _currentUser.UserId,
                Splits = dto.Splits.Select(s => new ExpenseSplit
                {
                    UserId = s.UserId,
                    OwedAmount = s.OwedAmount
                }).ToList()
            };

            _context.Expenses.Add(entity);
            _context.ActivityLogs.Add(new ActivityLog
            {
                ActorUserId = _currentUser.UserId,
                ActorUsername = _currentUser.Username ?? "system",
                Action = "EXPENSE_CREATED",
                TargetType = "Expense",
                TargetId = entity.Id.ToString(),
                Detail = $"Tạo khoản chi {entity.Amount:N0} đ trong nhóm {entity.GroupId}.",
                CreatedAt = DateTime.UtcNow
            });
            await _context.SaveChangesAsync(default);

            return entity.Id;
        }

        public async Task<List<ExpenseDto>> GetExpensesAsync(Guid groupId, DateTime? date = null)
        {
            await GroupAccessHelper.EnsureGroupAccessAsync(_context, _currentUser, groupId);

            var query = _context.Expenses
                .AsNoTracking()
                .Include(x => x.PaidBy)
                .Include(x => x.Splits)
                    .ThenInclude(s => s.User)
                .Where(x => x.GroupId == groupId && !x.IsDeleted);

            if (date.HasValue)
            {
                query = query.Where(x => x.Date.Date == date.Value.Date);
            }

            return await query
                .Select(x => new ExpenseDto
                {
                    Id = x.Id,
                    Title = x.Title,
                    Amount = x.Amount,
                    Date = x.Date,
                    PaidById = x.PaidById,
                    PaidByName = x.PaidBy != null ? x.PaidBy.Name : "N/A",
                    ImagePath = x.ImagePath,
                    IsDeleted = x.IsDeleted,
                    DeleteReason = x.DeleteReason,
                    CreatedByUserId = x.CreatedByUserId ?? x.PaidById,
                    EditCount = x.EditCount,
                    UpdatedAt = x.UpdatedAt,
                    UpdatedByName = x.UpdatedByName,
                    LastEditNote = x.LastEditNote,
                    Splits = x.Splits
                        .Where(s => s.User != null && s.User.IsDelete == 0) // Chỉ lấy người chưa xóa
                        .Select(s => new ExpenseSplitDto
                        {
                            UserName = s.User != null ? s.User.Name : "N/A",
                            OwedAmount = s.OwedAmount
                        }).ToList()
                })
                .ToListAsync();
        }

        public async Task UpdateExpenseAsync(Guid id, UpdateExpenseDto dto)
        {
            if (dto.Splits == null || dto.Splits.Count == 0)
            {
                throw new BadRequestException("Phải có ít nhất một người tham gia để chia tiền.");
            }

            var entity = await _context.Expenses
                .Include(x => x.PaidBy)
                .Include(x => x.Splits)
                    .ThenInclude(s => s.User)
                .FirstOrDefaultAsync(x => x.Id == id);

            if (entity == null || entity.IsDeleted)
            {
                throw new NotFoundException($"Không tìm thấy khoản chi {id} hoặc khoản chi đã bị xóa.");
            }

            await GroupAccessHelper.EnsureGroupAccessAsync(_context, _currentUser, entity.GroupId);

            if (!_currentUser.IsAdmin)
            {
                bool isOwner = _currentUser.UserId.HasValue &&
                    (entity.CreatedByUserId == _currentUser.UserId.Value || entity.PaidById == _currentUser.UserId.Value);

                if (!isOwner)
                {
                    throw new ForbiddenException("Bạn chỉ có quyền sửa bill do chính mình điền hoặc chi trả.");
                }
            }

            var usersLookup = await _context.Users
                .AsNoTracking()
                .ToDictionaryAsync(u => u.Id, u => u.Name);

            string oldPayerName = entity.PaidBy?.Name ?? (usersLookup.TryGetValue(entity.PaidById, out var op) ? op : "N/A");
            string previousSummary = BuildExpenseAuditSummary(entity.Title, entity.Amount, oldPayerName, entity.Splits.Select(s => (s.User?.Name ?? (usersLookup.TryGetValue(s.UserId, out var un) ? un : "N/A"), s.OwedAmount)));

            // If user edits their own bill, keep ownership intact even if PaidBy changes
            var effectivePaidById = dto.PaidById != Guid.Empty ? dto.PaidById : entity.PaidById;
            if (!usersLookup.ContainsKey(effectivePaidById))
            {
                throw new BadRequestException("Người trả không hợp lệ.");
            }

            entity.Title = dto.Title;
            entity.Amount = dto.Amount;
            if (dto.Date.HasValue && dto.Date.Value != default)
            {
                entity.Date = dto.Date.Value;
            }
            entity.PaidById = effectivePaidById;

            if (dto.ClearImage)
            {
                entity.ImagePath = null;
            }
            else if (!string.IsNullOrWhiteSpace(dto.ImagePath))
            {
                entity.ImagePath = dto.ImagePath.Trim();
            }

            if (entity.CreatedByUserId == null && _currentUser.UserId.HasValue)
            {
                entity.CreatedByUserId = _currentUser.UserId.Value;
            }

            _context.ExpenseSplits.RemoveRange(entity.Splits);
            var newSplits = dto.Splits.Select(s => new ExpenseSplit
            {
                ExpenseId = entity.Id,
                UserId = s.UserId,
                OwedAmount = s.OwedAmount
            }).ToList();
            foreach (var sp in newSplits)
            {
                _context.ExpenseSplits.Add(sp);
            }

            string newPayerName = usersLookup.TryGetValue(entity.PaidById, out var np) ? np : "N/A";
            string newSummary = BuildExpenseAuditSummary(entity.Title, entity.Amount, newPayerName, newSplits.Select(s => (usersLookup.TryGetValue(s.UserId, out var un) ? un : "N/A", s.OwedAmount)));

            var now = DateTime.UtcNow;
            string editorName = (_currentUser.UserId.HasValue && usersLookup.TryGetValue(_currentUser.UserId.Value, out var edName))
                ? edName
                : (_currentUser.Username ?? "system");
            string editorUsername = _currentUser.Username ?? "system";
            string? reason = string.IsNullOrWhiteSpace(dto.EditReason) ? null : dto.EditReason.Trim();

            entity.UpdatedAt = now;
            entity.UpdatedByUserId = _currentUser.UserId;
            entity.UpdatedByName = $"{editorName} (@{editorUsername})";
            entity.EditCount += 1;
            entity.LastEditNote = reason ?? $"Sửa lần {entity.EditCount} lúc {now.ToLocalTime():HH:mm dd/MM/yyyy}";

            _context.ExpenseEditLogs.Add(new ExpenseEditLog
            {
                Id = Guid.NewGuid(),
                ExpenseId = entity.Id,
                EditedByUserId = _currentUser.UserId,
                EditedByName = editorName,
                EditedByUsername = editorUsername,
                EditReason = reason,
                PreviousSummary = previousSummary,
                NewSummary = newSummary,
                EditedAt = now
            });

            _context.ActivityLogs.Add(new ActivityLog
            {
                ActorUserId = _currentUser.UserId,
                ActorUsername = editorUsername,
                Action = "EXPENSE_UPDATED",
                TargetType = "Expense",
                TargetId = entity.Id.ToString(),
                Detail = $"Chỉnh sửa bill ({newPayerName}, {entity.Amount:N0} đ).{(reason != null ? $" Lý do: {reason}" : "")}",
                CreatedAt = now
            });

            await _context.SaveChangesAsync(default);
        }

        public async Task<List<ExpenseEditLogDto>> GetExpenseEditLogsAsync(
            Guid? expenseId = null,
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

            var query = _context.ExpenseEditLogs
                .AsNoTracking()
                .Include(l => l.Expense)
                .AsQueryable();

            if (expenseId.HasValue)
            {
                query = query.Where(l => l.ExpenseId == expenseId.Value);
            }

            if (groupId.HasValue)
            {
                query = query.Where(l => l.Expense != null && l.Expense.GroupId == groupId.Value);
            }
            else
            {
                var ids = accessibleGroups.Keys.ToList();
                query = query.Where(l => l.Expense != null && ids.Contains(l.Expense.GroupId));
            }

            if (fromDate.HasValue)
            {
                var start = fromDate.Value.Date;
                query = query.Where(l => l.EditedAt >= start);
            }

            if (toDate.HasValue)
            {
                var endExclusive = toDate.Value.Date.AddDays(1);
                query = query.Where(l => l.EditedAt < endExclusive);
            }

            var rows = await query
                .OrderByDescending(l => l.EditedAt)
                .ToListAsync();

            var results = rows.Select(l => new ExpenseEditLogDto
            {
                Id = l.Id,
                ExpenseId = l.ExpenseId,
                GroupId = l.Expense?.GroupId ?? Guid.Empty,
                GroupName = (l.Expense != null && accessibleGroups.TryGetValue(l.Expense.GroupId, out var gName)) ? gName : "Nhóm",
                EditedByName = l.EditedByName,
                EditedByUsername = l.EditedByUsername,
                EditReason = l.EditReason,
                PreviousSummary = l.PreviousSummary,
                NewSummary = l.NewSummary,
                EditedAt = l.EditedAt
            }).ToList();

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = VietnameseTextHelper.NormalizeForComparison(search);
                results = results.Where(r =>
                    VietnameseTextHelper.NormalizeForComparison(r.EditedByName).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.EditedByUsername).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.EditReason).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.PreviousSummary).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.NewSummary).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.GroupName).Contains(term)
                ).ToList();
            }

            return results;
        }

        private static string BuildExpenseAuditSummary(
            string titleJson,
            decimal amount,
            string payerName,
            IEnumerable<(string Name, decimal Owed)> splits)
        {
            string itemsDesc = titleJson;
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(titleJson);
                if (doc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Array)
                {
                    var parts = new List<string>();
                    foreach (var el in doc.RootElement.EnumerateArray())
                    {
                        var n = el.TryGetProperty("name", out var np) ? np.GetString() : "";
                        var p = el.TryGetProperty("price", out var pp) ? pp.GetDecimal() : 0m;
                        parts.Add($"{n} ({p:N0} đ)");
                    }
                    if (parts.Count > 0)
                    {
                        itemsDesc = string.Join(", ", parts);
                    }
                }
            }
            catch { }

            var splitDesc = string.Join(", ", splits.Select(s => $"{s.Name}: {s.Owed:N0} đ"));
            var summary = $"Người trả: {payerName} | Tổng: {amount:N0} đ | Đồ: {itemsDesc} | Chia: {splitDesc}";
            return summary.Length > 1950 ? summary[..1950] + "..." : summary;
        }

        public async Task<List<DeletedExpenseHistoryDto>> GetDeletedHistoryAsync(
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

            var query = _context.Expenses
                .AsNoTracking()
                .Include(x => x.PaidBy)
                .Include(x => x.Splits)
                    .ThenInclude(s => s.User)
                .Where(x => x.IsDeleted);

            if (groupId.HasValue)
            {
                query = query.Where(x => x.GroupId == groupId.Value);
            }
            else
            {
                var ids = accessibleGroups.Keys.ToList();
                query = query.Where(x => ids.Contains(x.GroupId));
            }

            if (fromDate.HasValue)
            {
                var start = fromDate.Value.Date;
                query = query.Where(x => (x.DeletedAt ?? x.Date) >= start);
            }

            if (toDate.HasValue)
            {
                var endExclusive = toDate.Value.Date.AddDays(1);
                query = query.Where(x => (x.DeletedAt ?? x.Date) < endExclusive);
            }

            var deletedExpenses = await query
                .OrderByDescending(x => x.DeletedAt ?? x.Date)
                .ThenByDescending(x => x.Date)
                .ToListAsync();

            var usersLookup = await _context.Users
                .AsNoTracking()
                .ToDictionaryAsync(u => u.Id, u => new { u.Name, u.Username, u.Role });

            var results = deletedExpenses.Select(x =>
            {
                string deletedByName = "Không rõ";
                string deletedByRole = string.Empty;
                if (x.DeletedByUserId.HasValue && usersLookup.TryGetValue(x.DeletedByUserId.Value, out var deleter))
                {
                    deletedByName = deleter.Name;
                    deletedByRole = deleter.Role;
                }

                return new DeletedExpenseHistoryDto
                {
                    Id = x.Id,
                    GroupId = x.GroupId,
                    GroupName = accessibleGroups.TryGetValue(x.GroupId, out var gName) ? gName : "Nhóm",
                    Title = x.Title,
                    Amount = x.Amount,
                    ExpenseDate = x.Date,
                    DeletedAt = x.DeletedAt,
                    PaidByName = x.PaidBy != null ? x.PaidBy.Name : "N/A",
                    DeletedByName = deletedByName,
                    DeletedByRole = deletedByRole,
                    DeleteReason = string.IsNullOrWhiteSpace(x.DeleteReason) ? "Không có lý do" : x.DeleteReason,
                    ImagePath = x.ImagePath,
                    Splits = x.Splits
                        .Where(s => s.User != null)
                        .Select(s => new ExpenseSplitDto
                        {
                            UserName = s.User != null ? s.User.Name : "N/A",
                            OwedAmount = s.OwedAmount
                        }).ToList()
                };
            }).ToList();

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = VietnameseTextHelper.NormalizeForComparison(search);
                results = results.Where(r =>
                    VietnameseTextHelper.NormalizeForComparison(r.Title).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.DeleteReason).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.PaidByName).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.DeletedByName).Contains(term) ||
                    VietnameseTextHelper.NormalizeForComparison(r.GroupName).Contains(term)
                ).ToList();
            }

            return results;
        }

        public async Task DeleteExpenseAsync(Guid id, string reason)
        {
            if (!_currentUser.IsAdmin)
            {
                throw new ForbiddenException("Chỉ Admin mới có quyền xóa khoản chi.");
            }

            if (string.IsNullOrWhiteSpace(reason))
            {
                throw new BadRequestException("Vui lòng nhập lý do xóa.");
            }

            var entity = await _context.Expenses
                .FirstOrDefaultAsync(x => x.Id == id);

            if (entity == null)
            {
                throw new NotFoundException($"Không tìm thấy khoản chi {id}.");
            }

            entity.IsDeleted = true;
            entity.DeleteReason = reason.Trim();
            entity.DeletedByUserId = _currentUser.UserId;
            entity.DeletedAt = DateTime.UtcNow;

            _context.ActivityLogs.Add(new ActivityLog
            {
                ActorUserId = _currentUser.UserId,
                ActorUsername = _currentUser.Username ?? "system",
                Action = "EXPENSE_DELETED",
                TargetType = "Expense",
                TargetId = entity.Id.ToString(),
                Detail = $"Xóa mềm khoản chi {entity.Amount:N0} đ. Lý do: {entity.DeleteReason}",
                CreatedAt = DateTime.UtcNow
            });

            await _context.SaveChangesAsync(default);
        }

        public async Task<List<SettlementDto>> GetSettlementsAsync(Guid groupId)
        {
            return await _settlementService.GetOutstandingSettlementsAsync(groupId);
        }

        public async Task SettleAllExpensesAsync(Guid groupId)
        {
            var outstanding = await _settlementService.GetOutstandingSettlementsAsync(groupId);
            if (outstanding.Count == 0)
            {
                return;
            }

            await _settlementService.RecordSettlementsAsync(new CreateSettlementBatchDto
            {
                GroupId = groupId,
                Note = "Tất toán toàn bộ công nợ nhóm",
                Items = outstanding.Select(s => new CreateSettlementItemDto
                {
                    FromUserId = s.FromUserId,
                    ToUserId = s.ToUserId,
                    Amount = s.Amount
                }).ToList()
            });
        }
    }
}
