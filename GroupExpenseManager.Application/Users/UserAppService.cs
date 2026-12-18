using GroupExpenseManager.Application.Auth;
using GroupExpenseManager.Application.Common;
using GroupExpenseManager.Application.Common.Exceptions;
using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Users
{
    public class UserAppService : IUserAppService
    {
        private readonly IApplicationDbContext _context;
        private readonly IPasswordHashingService _passwordHasher;

        public UserAppService(IApplicationDbContext context, IPasswordHashingService passwordHasher)
        {
            _context = context;
            _passwordHasher = passwordHasher;
        }

        public async Task<Guid> CreateUserAsync(CreateUserDto dto, Guid? actorId = null)
        {
            var name = (dto.Name ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(name))
            {
                throw new BadRequestException("Tên thành viên không được để trống.");
            }

            var requestedUsername = (dto.Username ?? string.Empty).Trim().ToLowerInvariant();
            string finalUsername;

            if (!string.IsNullOrWhiteSpace(requestedUsername))
            {
                finalUsername = VietnameseTextHelper.ToUsernameBase(requestedUsername);
                bool exists = await _context.Users.AnyAsync(u => u.Username.ToLower() == finalUsername);
                if (exists)
                {
                    throw new BadRequestException($"Username '{finalUsername}' đã tồn tại trong hệ thống.");
                }
            }
            else
            {
                var baseUsername = VietnameseTextHelper.ToUsernameBase(name);
                var existingSet = new HashSet<string>(
                    await _context.Users.Select(u => u.Username.ToLower()).ToListAsync(),
                    StringComparer.OrdinalIgnoreCase);

                finalUsername = baseUsername;
                int suffix = 1;
                while (existingSet.Contains(finalUsername))
                {
                    finalUsername = $"{baseUsername}{suffix}";
                    suffix++;
                }
            }

            var role = string.Equals(dto.Role, "Admin", StringComparison.OrdinalIgnoreCase) ? "Admin" : "User";
            var initialPassword = string.IsNullOrWhiteSpace(dto.InitialPassword) ? "123456" : dto.InitialPassword;

            var entity = new User
            {
                Name = name,
                Username = finalUsername,
                PhoneNumber = string.IsNullOrWhiteSpace(dto.PhoneNumber) ? null : dto.PhoneNumber.Trim(),
                Role = role,
                AccountStatus = "Active",
                MustChangePassword = true,
                CreatedAt = DateTime.UtcNow,
                IsDelete = 0
            };
            entity.PasswordHash = _passwordHasher.HashPassword(entity, initialPassword);

            _context.Users.Add(entity);
            await LogActorActionAsync(actorId, "USER_CREATED", "User", entity.Id.ToString(), $"Tạo tài khoản '{entity.Username}' ({entity.Role}).");
            await _context.SaveChangesAsync(default);

            return entity.Id;
        }

        public async Task<PagedUsersDto> GetUsersAsync(UserQueryDto queryDto)
        {
            var page = Math.Max(1, queryDto.Page);
            var pageSize = Math.Clamp(queryDto.PageSize, 5, 100);

            var baseQuery = _context.Users
                .AsNoTracking()
                .Where(x => x.IsDelete == 0);

            var allActive = await baseQuery.ToListAsync();
            var summary = new UserSummaryDto
            {
                Total = allActive.Count,
                Active = allActive.Count(u => u.AccountStatus == "Active"),
                Locked = allActive.Count(u => u.AccountStatus == "Locked"),
                Admins = allActive.Count(u => u.Role == "Admin"),
                MustChange = allActive.Count(u => u.MustChangePassword)
            };

            IEnumerable<User> filtered = allActive;

            if (!string.IsNullOrWhiteSpace(queryDto.Search))
            {
                var term = queryDto.Search.Trim().ToLowerInvariant();
                filtered = filtered.Where(u =>
                    u.Name.ToLowerInvariant().Contains(term) ||
                    u.Username.ToLowerInvariant().Contains(term) ||
                    (!string.IsNullOrEmpty(u.PhoneNumber) && u.PhoneNumber.ToLowerInvariant().Contains(term)));
            }

            if (!string.IsNullOrWhiteSpace(queryDto.Role) && !string.Equals(queryDto.Role, "all", StringComparison.OrdinalIgnoreCase))
            {
                filtered = filtered.Where(u => string.Equals(u.Role, queryDto.Role.Trim(), StringComparison.OrdinalIgnoreCase));
            }

            if (!string.IsNullOrWhiteSpace(queryDto.Status) && !string.Equals(queryDto.Status, "all", StringComparison.OrdinalIgnoreCase))
            {
                filtered = filtered.Where(u => string.Equals(u.AccountStatus, queryDto.Status.Trim(), StringComparison.OrdinalIgnoreCase));
            }

            if (!string.IsNullOrWhiteSpace(queryDto.MustChangePassword) && !string.Equals(queryDto.MustChangePassword, "all", StringComparison.OrdinalIgnoreCase))
            {
                bool mustChange = string.Equals(queryDto.MustChangePassword, "true", StringComparison.OrdinalIgnoreCase);
                filtered = filtered.Where(u => u.MustChangePassword == mustChange);
            }

            var ordered = filtered
                .OrderByDescending(u => u.Role == "Admin")
                .ThenBy(u => u.CreatedAt)
                .ThenBy(u => u.Name)
                .ToList();

            var items = ordered
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(x => new UserDto
                {
                    Id = x.Id,
                    Name = x.Name,
                    Username = x.Username,
                    PhoneNumber = x.PhoneNumber,
                    Role = x.Role,
                    AccountStatus = x.AccountStatus,
                    MustChangePassword = x.MustChangePassword,
                    CreatedAt = x.CreatedAt,
                    UpdatedAt = x.UpdatedAt
                })
                .ToList();

            return new PagedUsersDto
            {
                Items = items,
                TotalCount = ordered.Count,
                Page = page,
                PageSize = pageSize,
                Summary = summary
            };
        }

        public async Task<List<UserDirectoryDto>> GetUserDirectoryAsync()
        {
            return await _context.Users
                .AsNoTracking()
                .Where(x => x.IsDelete == 0 && x.Username.ToLower() != "admin")
                .OrderBy(x => x.Name)
                .Select(x => new UserDirectoryDto
                {
                    Id = x.Id,
                    Name = x.Name,
                    Username = x.Username
                })
                .ToListAsync();
        }

        public async Task UpdateUserAsync(Guid id, UpdateUserDto dto, Guid actorId, bool actorIsAdmin)
        {
            if (!actorIsAdmin && id != actorId)
            {
                throw new ForbiddenException("Bạn không có quyền chỉnh sửa tài khoản của người khác.");
            }

            var entity = await _context.Users
                .FirstOrDefaultAsync(x => x.Id == id && x.IsDelete == 0);

            if (entity == null)
            {
                throw new NotFoundException($"Không tìm thấy người dùng {id}.");
            }

            if (!actorIsAdmin)
            {
                if (!string.IsNullOrWhiteSpace(dto.Role) && !string.Equals(dto.Role.Trim(), entity.Role, StringComparison.OrdinalIgnoreCase))
                {
                    throw new ForbiddenException("Bạn không có quyền tự thay đổi vai trò (Role) của mình.");
                }

                if (!string.IsNullOrWhiteSpace(dto.AccountStatus) && !string.Equals(dto.AccountStatus.Trim(), entity.AccountStatus, StringComparison.OrdinalIgnoreCase))
                {
                    throw new ForbiddenException("Bạn không có quyền thay đổi trạng thái tài khoản.");
                }
            }

            var name = (dto.Name ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(name))
            {
                throw new BadRequestException("Tên không được để trống.");
            }

            entity.Name = name;
            entity.PhoneNumber = string.IsNullOrWhiteSpace(dto.PhoneNumber) ? null : dto.PhoneNumber.Trim();

            if (actorIsAdmin)
            {
                if (!string.IsNullOrWhiteSpace(dto.Username))
                {
                    var normalizedUsername = VietnameseTextHelper.ToUsernameBase(dto.Username);
                    bool duplicate = await _context.Users.AnyAsync(u => u.Id != id && u.Username.ToLower() == normalizedUsername);
                    if (duplicate)
                    {
                        throw new BadRequestException($"Username '{normalizedUsername}' đã tồn tại.");
                    }
                    entity.Username = normalizedUsername;
                }

                if (!string.IsNullOrWhiteSpace(dto.Role))
                {
                    var targetRole = string.Equals(dto.Role.Trim(), "Admin", StringComparison.OrdinalIgnoreCase) ? "Admin" : "User";
                    if (entity.Role == "Admin" && targetRole != "Admin")
                    {
                        int otherActiveAdmins = await _context.Users.CountAsync(u =>
                            u.Id != id && u.IsDelete == 0 && u.Role == "Admin" && u.AccountStatus == "Active");
                        if (otherActiveAdmins == 0)
                        {
                            throw new BadRequestException("Không thể hạ quyền Admin cuối cùng trong hệ thống.");
                        }
                    }
                    entity.Role = targetRole;
                }
            }

            entity.UpdatedAt = DateTime.UtcNow;

            await LogActorActionAsync(actorId, "USER_UPDATED", "User", entity.Id.ToString(), $"Cập nhật thông tin tài khoản '{entity.Username}' (Role: {entity.Role}).");
            await _context.SaveChangesAsync(default);
        }

        public async Task UpdateUserStatusAsync(Guid id, string status, Guid actorId)
        {
            var normalized = string.Equals(status?.Trim(), "Locked", StringComparison.OrdinalIgnoreCase) ? "Locked" : "Active";

            var entity = await _context.Users
                .FirstOrDefaultAsync(x => x.Id == id && x.IsDelete == 0);

            if (entity == null)
            {
                throw new NotFoundException($"Không tìm thấy người dùng {id}.");
            }

            if (normalized == "Locked")
            {
                if (entity.Id == actorId)
                {
                    throw new BadRequestException("Không thể tự khóa tài khoản của chính mình.");
                }

                if (entity.Role == "Admin")
                {
                    int otherActiveAdmins = await _context.Users.CountAsync(u =>
                        u.Id != id && u.IsDelete == 0 && u.Role == "Admin" && u.AccountStatus == "Active");
                    if (otherActiveAdmins == 0)
                    {
                        throw new BadRequestException("Không thể khóa Admin cuối cùng đang hoạt động.");
                    }
                }
            }

            entity.AccountStatus = normalized;
            entity.UpdatedAt = DateTime.UtcNow;

            await LogActorActionAsync(actorId, normalized == "Locked" ? "USER_LOCKED" : "USER_UNLOCKED", "User", entity.Id.ToString(),
                $"{(normalized == "Locked" ? "Khóa" : "Mở khóa")} tài khoản '{entity.Username}'.");
            await _context.SaveChangesAsync(default);
        }

        public async Task<AdminResetPasswordResultDto> AdminResetPasswordAsync(Guid id, AdminResetPasswordDto dto, Guid actorId)
        {
            var entity = await _context.Users
                .FirstOrDefaultAsync(x => x.Id == id && x.IsDelete == 0);

            if (entity == null)
            {
                throw new NotFoundException($"Không tìm thấy người dùng {id}.");
            }

            var mode = string.Equals(dto.Mode?.Trim(), "issue_otp", StringComparison.OrdinalIgnoreCase)
                ? "issue_otp"
                : "temp_password";

            if (mode == "issue_otp")
            {
                var oldOtps = await _context.PasswordResetOtps
                    .Where(o => o.UserId == entity.Id && !o.IsUsed)
                    .ToListAsync();
                foreach (var old in oldOtps) old.IsUsed = true;

                var otp = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
                _context.PasswordResetOtps.Add(new PasswordResetOtp
                {
                    UserId = entity.Id,
                    OtpHash = AuthService.HashOtp(otp),
                    ExpiresAt = DateTime.UtcNow.AddMinutes(10),
                    FailedAttempts = 0,
                    IsUsed = false,
                    CreatedAt = DateTime.UtcNow
                });

                await LogActorActionAsync(actorId, "ADMIN_ISSUE_OTP", "User", entity.Id.ToString(), $"Admin cấp mã OTP hỗ trợ cho '{entity.Username}'.");
                await _context.SaveChangesAsync(default);

                return new AdminResetPasswordResultDto
                {
                    Mode = "issue_otp",
                    Message = $"Đã tạo mã OTP hỗ trợ (hiệu lực 10 phút) cho '{entity.Username}'.",
                    GeneratedOtp = otp,
                    ExpiresMinutes = 10
                };
            }

            var tempPassword = string.IsNullOrWhiteSpace(dto.TemporaryPassword) ? "123456" : dto.TemporaryPassword.Trim();
            entity.PasswordHash = _passwordHasher.HashPassword(entity, tempPassword);
            entity.MustChangePassword = true;
            entity.UpdatedAt = DateTime.UtcNow;

            var pendingReqs = await _context.PasswordResetRequests
                .Where(r => r.UserId == entity.Id && r.Status == "Pending")
                .ToListAsync();
            foreach (var req in pendingReqs)
            {
                req.Status = "Completed";
                req.ResolvedByUserId = actorId;
                req.ResolvedAt = DateTime.UtcNow;
                req.AdminNote = "Admin đã reset mật khẩu tạm và yêu cầu đổi mật khẩu khi đăng nhập.";
            }

            await LogActorActionAsync(actorId, "ADMIN_RESET_PASSWORD", "User", entity.Id.ToString(), $"Admin đặt lại mật khẩu tạm cho '{entity.Username}'.");
            await _context.SaveChangesAsync(default);

            return new AdminResetPasswordResultDto
            {
                Mode = "temp_password",
                Message = $"Đã đặt lại mật khẩu tạm cho '{entity.Username}'. Người dùng sẽ buộc phải đổi mật khẩu ở lần đăng nhập tới."
            };
        }

        public async Task DeleteUserAsync(Guid id, Guid? actorId = null)
        {
            var entity = await _context.Users
                .FirstOrDefaultAsync(x => x.Id == id && x.IsDelete == 0);

            if (entity == null)
            {
                throw new NotFoundException($"Không tìm thấy người dùng {id}.");
            }

            if (actorId.HasValue && entity.Id == actorId.Value)
            {
                throw new BadRequestException("Không thể xóa tài khoản của chính bạn.");
            }

            if (entity.Role == "Admin")
            {
                int otherActiveAdmins = await _context.Users.CountAsync(u =>
                    u.Id != id && u.IsDelete == 0 && u.Role == "Admin" && u.AccountStatus == "Active");
                if (otherActiveAdmins == 0)
                {
                    throw new BadRequestException("Không thể xóa Admin cuối cùng trong hệ thống.");
                }
            }

            entity.IsDelete = 1;
            entity.AccountStatus = "Locked";
            entity.UpdatedAt = DateTime.UtcNow;

            await LogActorActionAsync(actorId, "USER_DELETED", "User", entity.Id.ToString(), $"Xóa mềm tài khoản '{entity.Username}'.");
            await _context.SaveChangesAsync(default);
        }

        private async Task LogActorActionAsync(Guid? actorId, string action, string targetType, string? targetId, string detail)
        {
            string actorUsername = "system";
            if (actorId.HasValue)
            {
                var actor = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == actorId.Value);
                if (actor != null) actorUsername = actor.Username;
            }

            _context.ActivityLogs.Add(new ActivityLog
            {
                ActorUserId = actorId,
                ActorUsername = actorUsername,
                Action = action,
                TargetType = targetType,
                TargetId = targetId,
                Detail = detail,
                CreatedAt = DateTime.UtcNow
            });
        }
    }
}
