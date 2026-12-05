using GroupExpenseManager.Application.Common;
using GroupExpenseManager.Application.Common.Exceptions;
using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Auth
{
    public class AuthService : IAuthService
    {
        private const int OtpExpiryMinutes = 5;
        private const int MaxOtpFailedAttempts = 5;
        private const int MaxOtpRequestsPerWindow = 3;
        private static readonly TimeSpan OtpRateWindow = TimeSpan.FromMinutes(15);

        private readonly IApplicationDbContext _context;
        private readonly IPasswordHashingService _passwordHasher;
        private readonly IJwtTokenService _jwtTokenService;

        public AuthService(
            IApplicationDbContext context,
            IPasswordHashingService passwordHasher,
            IJwtTokenService jwtTokenService)
        {
            _context = context;
            _passwordHasher = passwordHasher;
            _jwtTokenService = jwtTokenService;
        }

        public async Task<AuthResponseDto> LoginAsync(LoginDto dto)
        {
            var username = (dto.Username ?? string.Empty).Trim().ToLowerInvariant();
            var password = dto.Password ?? string.Empty;

            if (string.IsNullOrWhiteSpace(username) || string.IsNullOrEmpty(password))
            {
                throw new BadRequestException("Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.");
            }

            var user = await _context.Users
                .FirstOrDefaultAsync(u => u.Username.ToLower() == username && u.IsDelete == 0);

            if (user == null || string.IsNullOrEmpty(user.PasswordHash) ||
                !_passwordHasher.VerifyPassword(user, user.PasswordHash, password, out var needsRehash))
            {
                await WriteLogAsync(null, username, "LOGIN_FAILED", "User", null, $"Đăng nhập thất bại với username '{username}'.");
                await _context.SaveChangesAsync(default);
                throw new UnauthorizedException("Tên đăng nhập hoặc mật khẩu không chính xác.");
            }

            if (string.Equals(user.AccountStatus, "Locked", StringComparison.OrdinalIgnoreCase))
            {
                await WriteLogAsync(user.Id, user.Username, "LOGIN_LOCKED", "User", user.Id.ToString(), "Tài khoản đang bị khóa thử đăng nhập.");
                await _context.SaveChangesAsync(default);
                throw new ForbiddenException("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Admin.", "ACCOUNT_LOCKED");
            }

            if (needsRehash)
            {
                user.PasswordHash = _passwordHasher.HashPassword(user, password);
                user.UpdatedAt = DateTime.UtcNow;
            }

            await WriteLogAsync(user.Id, user.Username, "LOGIN_SUCCESS", "User", user.Id.ToString(), "Đăng nhập thành công.");
            await _context.SaveChangesAsync(default);

            return new AuthResponseDto
            {
                Token = _jwtTokenService.GenerateToken(user),
                User = MapProfile(user)
            };
        }

        public async Task<UserProfileDto> GetMeAsync(Guid userId)
        {
            var user = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == userId && u.IsDelete == 0);

            if (user == null)
            {
                throw new UnauthorizedException("Phiên đăng nhập không hợp lệ.");
            }

            if (string.Equals(user.AccountStatus, "Locked", StringComparison.OrdinalIgnoreCase))
            {
                throw new ForbiddenException("Tài khoản của bạn đã bị khóa.", "ACCOUNT_LOCKED");
            }

            return MapProfile(user);
        }

        public async Task ChangePasswordAsync(Guid userId, ChangePasswordDto dto)
        {
            var user = await _context.Users
                .FirstOrDefaultAsync(u => u.Id == userId && u.IsDelete == 0);

            if (user == null)
            {
                throw new UnauthorizedException("Không tìm thấy tài khoản.");
            }

            if (string.Equals(user.AccountStatus, "Locked", StringComparison.OrdinalIgnoreCase))
            {
                throw new ForbiddenException("Tài khoản đã bị khóa.", "ACCOUNT_LOCKED");
            }

            if (string.IsNullOrEmpty(dto.CurrentPassword) || string.IsNullOrEmpty(user.PasswordHash) ||
                !_passwordHasher.VerifyPassword(user, user.PasswordHash, dto.CurrentPassword, out _))
            {
                throw new BadRequestException("Mật khẩu hiện tại không đúng.");
            }

            ValidateNewPassword(dto.NewPassword, dto.ConfirmPassword, dto.CurrentPassword);

            user.PasswordHash = _passwordHasher.HashPassword(user, dto.NewPassword);
            user.MustChangePassword = false;
            user.UpdatedAt = DateTime.UtcNow;

            await WriteLogAsync(user.Id, user.Username, "CHANGE_PASSWORD", "User", user.Id.ToString(), "Người dùng tự đổi mật khẩu.");
            await _context.SaveChangesAsync(default);
        }

        public async Task<UserProfileDto> UpdateOwnProfileAsync(Guid userId, UpdateOwnProfileDto dto)
        {
            var user = await _context.Users
                .FirstOrDefaultAsync(u => u.Id == userId && u.IsDelete == 0);

            if (user == null)
            {
                throw new NotFoundException("Không tìm thấy tài khoản.");
            }

            var name = (dto.Name ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(name))
            {
                throw new BadRequestException("Họ tên không được để trống.");
            }

            user.Name = name;
            user.PhoneNumber = string.IsNullOrWhiteSpace(dto.PhoneNumber) ? null : dto.PhoneNumber.Trim();
            user.UpdatedAt = DateTime.UtcNow;

            await WriteLogAsync(user.Id, user.Username, "PROFILE_UPDATED", "User", user.Id.ToString(), "Cập nhật thông tin cá nhân.");
            await _context.SaveChangesAsync(default);

            return MapProfile(user);
        }

        public async Task<ForgotPasswordResponseDto> RequestPasswordResetAsync(ForgotPasswordRequestDto dto)
        {
            var username = (dto.Username ?? string.Empty).Trim().ToLowerInvariant();
            var name = (dto.Name ?? string.Empty).Trim();
            var phone = NormalizePhone(dto.PhoneNumber);

            if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(phone))
            {
                throw new BadRequestException("Vui lòng nhập đầy đủ username, họ tên và số điện thoại đã đăng ký.");
            }

            var windowStart = DateTime.UtcNow.Subtract(OtpRateWindow);
            var recentRequestCount = await _context.PasswordResetRequests
                .CountAsync(r => r.RequestedUsername == username && r.CreatedAt >= windowStart);

            if (recentRequestCount >= MaxOtpRequestsPerWindow)
            {
                throw new BadRequestException("Bạn đã gửi quá nhiều yêu cầu khôi phục. Vui lòng thử lại sau 15 phút.");
            }

            var user = await _context.Users
                .FirstOrDefaultAsync(u => u.Username.ToLower() == username && u.IsDelete == 0);

            bool isMatched = user != null
                && string.Equals(user.AccountStatus, "Active", StringComparison.OrdinalIgnoreCase)
                && !string.IsNullOrWhiteSpace(user.PhoneNumber)
                && VietnameseTextHelper.NormalizeForComparison(user.Name) == VietnameseTextHelper.NormalizeForComparison(name)
                && NormalizePhone(user.PhoneNumber) == phone;

            var resetRequest = new PasswordResetRequest
            {
                UserId = isMatched ? user!.Id : null,
                RequestedUsername = username,
                RequestedName = name,
                RequestedPhone = phone,
                Status = isMatched ? "Pending" : "Rejected",
                AdminNote = isMatched ? "Chờ xác minh OTP hoặc Admin hỗ trợ reset." : "Thông tin không khớp hoặc không hợp lệ.",
                CreatedAt = DateTime.UtcNow
            };
            _context.PasswordResetRequests.Add(resetRequest);

            if (isMatched && user != null)
            {
                var oldOtps = await _context.PasswordResetOtps
                    .Where(o => o.UserId == user.Id && !o.IsUsed)
                    .ToListAsync();
                foreach (var oldOtp in oldOtps)
                {
                    oldOtp.IsUsed = true;
                }

                var otpCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
                var otpEntity = new PasswordResetOtp
                {
                    UserId = user.Id,
                    OtpHash = HashOtp(otpCode),
                    ExpiresAt = DateTime.UtcNow.AddMinutes(OtpExpiryMinutes),
                    FailedAttempts = 0,
                    IsUsed = false,
                    CreatedAt = DateTime.UtcNow
                };
                _context.PasswordResetOtps.Add(otpEntity);

                await WriteLogAsync(user.Id, user.Username, "FORGOT_PASSWORD_REQUEST", "User", user.Id.ToString(), "Yêu cầu khôi phục mật khẩu hợp lệ đã được tạo.");
            }
            else
            {
                await WriteLogAsync(null, username, "FORGOT_PASSWORD_UNMATCHED", "User", null, $"Yêu cầu khôi phục không khớp cho '{username}'.");
            }

            await _context.SaveChangesAsync(default);

            // Never leak whether account exists or matched
            return new ForgotPasswordResponseDto
            {
                Message = "Nếu thông tin trùng khớp với tài khoản đã đăng ký, hệ thống đã ghi nhận yêu cầu. Do hệ thống chưa kết nối cổng SMS, vui lòng liên hệ Admin để nhận mã OTP hoặc được hỗ trợ đặt lại mật khẩu.",
                OtpExpireMinutes = OtpExpiryMinutes,
                SmsConfigured = false
            };
        }

        public async Task ResetPasswordWithOtpAsync(ResetPasswordWithOtpDto dto)
        {
            const string genericOtpError = "Mã OTP không hợp lệ, đã hết hạn hoặc đã vượt quá số lần nhập sai.";

            var username = (dto.Username ?? string.Empty).Trim().ToLowerInvariant();
            var otp = (dto.Otp ?? string.Empty).Trim();

            if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(otp))
            {
                throw new BadRequestException(genericOtpError);
            }

            ValidateNewPassword(dto.NewPassword, dto.ConfirmPassword, currentPassword: null);

            var user = await _context.Users
                .FirstOrDefaultAsync(u => u.Username.ToLower() == username && u.IsDelete == 0);

            if (user == null || string.Equals(user.AccountStatus, "Locked", StringComparison.OrdinalIgnoreCase))
            {
                throw new BadRequestException(genericOtpError);
            }

            var otpEntity = await _context.PasswordResetOtps
                .Where(o => o.UserId == user.Id && !o.IsUsed)
                .OrderByDescending(o => o.CreatedAt)
                .FirstOrDefaultAsync();

            if (otpEntity == null || otpEntity.ExpiresAt <= DateTime.UtcNow || otpEntity.FailedAttempts >= MaxOtpFailedAttempts)
            {
                if (otpEntity != null && !otpEntity.IsUsed && (otpEntity.ExpiresAt <= DateTime.UtcNow || otpEntity.FailedAttempts >= MaxOtpFailedAttempts))
                {
                    otpEntity.IsUsed = true;
                    await _context.SaveChangesAsync(default);
                }
                throw new BadRequestException(genericOtpError);
            }

            var providedHash = HashOtp(otp);
            if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(providedHash), Encoding.UTF8.GetBytes(otpEntity.OtpHash)))
            {
                otpEntity.FailedAttempts++;
                if (otpEntity.FailedAttempts >= MaxOtpFailedAttempts)
                {
                    otpEntity.IsUsed = true;
                }
                await WriteLogAsync(user.Id, user.Username, "FORGOT_PASSWORD_OTP_FAILED", "User", user.Id.ToString(), $"Nhập sai OTP lần {otpEntity.FailedAttempts}.");
                await _context.SaveChangesAsync(default);
                throw new BadRequestException(genericOtpError);
            }

            user.PasswordHash = _passwordHasher.HashPassword(user, dto.NewPassword);
            user.MustChangePassword = false;
            user.UpdatedAt = DateTime.UtcNow;
            otpEntity.IsUsed = true;

            var pendingReqs = await _context.PasswordResetRequests
                .Where(r => r.UserId == user.Id && r.Status == "Pending")
                .ToListAsync();
            foreach (var req in pendingReqs)
            {
                req.Status = "Completed";
                req.ResolvedAt = DateTime.UtcNow;
                req.AdminNote = "Đã đặt lại mật khẩu bằng OTP.";
            }

            await WriteLogAsync(user.Id, user.Username, "FORGOT_PASSWORD_OTP_SUCCESS", "User", user.Id.ToString(), "Đặt lại mật khẩu thành công qua OTP.");
            await _context.SaveChangesAsync(default);
        }

        public async Task<PagedActivityLogsDto> GetActivityLogsAsync(string? search, string? action, int page = 1, int pageSize = 20)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 100);

            var query = _context.ActivityLogs.AsNoTracking().AsQueryable();

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim().ToLower();
                query = query.Where(l =>
                    l.ActorUsername.ToLower().Contains(term) ||
                    l.Action.ToLower().Contains(term) ||
                    l.Detail.ToLower().Contains(term));
            }

            if (!string.IsNullOrWhiteSpace(action) && !string.Equals(action, "all", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(l => l.Action == action.Trim());
            }

            var total = await query.CountAsync();
            var items = await query
                .OrderByDescending(l => l.CreatedAt)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(l => new ActivityLogDto
                {
                    Id = l.Id,
                    ActorUserId = l.ActorUserId,
                    ActorUsername = l.ActorUsername,
                    Action = l.Action,
                    TargetType = l.TargetType,
                    TargetId = l.TargetId,
                    Detail = l.Detail,
                    CreatedAt = l.CreatedAt
                })
                .ToListAsync();

            return new PagedActivityLogsDto
            {
                Items = items,
                TotalCount = total,
                Page = page,
                PageSize = pageSize
            };
        }

        public async Task<List<PasswordResetRequestDto>> GetPasswordResetRequestsAsync()
        {
            return await _context.PasswordResetRequests
                .AsNoTracking()
                .Where(r => r.UserId != null)
                .OrderByDescending(r => r.CreatedAt)
                .Take(50)
                .Select(r => new PasswordResetRequestDto
                {
                    Id = r.Id,
                    UserId = r.UserId,
                    RequestedUsername = r.RequestedUsername,
                    RequestedName = r.RequestedName,
                    RequestedPhone = r.RequestedPhone,
                    Status = r.Status,
                    AdminNote = r.AdminNote,
                    CreatedAt = r.CreatedAt,
                    ResolvedAt = r.ResolvedAt
                })
                .ToListAsync();
        }

        public static string HashOtp(string otp)
        {
            var bytes = SHA256.HashData(Encoding.UTF8.GetBytes($"ChiTieuOtpSalt:{otp}"));
            return Convert.ToHexString(bytes);
        }

        private static void ValidateNewPassword(string? newPassword, string? confirmPassword, string? currentPassword)
        {
            if (string.IsNullOrWhiteSpace(newPassword) || newPassword.Length < 8)
            {
                throw new BadRequestException("Mật khẩu mới phải có tối thiểu 8 ký tự.");
            }

            if (!Regex.IsMatch(newPassword, @"[A-Za-z]") || !Regex.IsMatch(newPassword, @"\d"))
            {
                throw new BadRequestException("Mật khẩu mới phải chứa cả chữ cái và chữ số.");
            }

            if (newPassword == "123456")
            {
                throw new BadRequestException("Mật khẩu mới không được trùng mật khẩu mặc định.");
            }

            if (!string.IsNullOrEmpty(currentPassword) && newPassword == currentPassword)
            {
                throw new BadRequestException("Mật khẩu mới phải khác mật khẩu hiện tại.");
            }

            if (newPassword != confirmPassword)
            {
                throw new BadRequestException("Mật khẩu xác nhận không trùng khớp.");
            }
        }

        private static string NormalizePhone(string? phone)
        {
            if (string.IsNullOrWhiteSpace(phone)) return string.Empty;
            return Regex.Replace(phone.Trim(), @"[\s\.\-\(\)]", string.Empty);
        }

        private static UserProfileDto MapProfile(User u) => new()
        {
            Id = u.Id,
            Name = u.Name,
            Username = u.Username,
            PhoneNumber = u.PhoneNumber,
            Role = u.Role,
            AccountStatus = u.AccountStatus,
            MustChangePassword = u.MustChangePassword,
            CreatedAt = u.CreatedAt,
            UpdatedAt = u.UpdatedAt
        };

        private Task WriteLogAsync(Guid? actorId, string actorUsername, string action, string targetType, string? targetId, string detail)
        {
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
            return Task.CompletedTask;
        }
    }
}
