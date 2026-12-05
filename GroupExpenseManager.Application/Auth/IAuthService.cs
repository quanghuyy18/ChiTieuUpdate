using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Auth
{
    public interface IAuthService
    {
        Task<AuthResponseDto> LoginAsync(LoginDto dto);
        Task<UserProfileDto> GetMeAsync(Guid userId);
        Task ChangePasswordAsync(Guid userId, ChangePasswordDto dto);
        Task<UserProfileDto> UpdateOwnProfileAsync(Guid userId, UpdateOwnProfileDto dto);
        Task<ForgotPasswordResponseDto> RequestPasswordResetAsync(ForgotPasswordRequestDto dto);
        Task ResetPasswordWithOtpAsync(ResetPasswordWithOtpDto dto);
        Task<PagedActivityLogsDto> GetActivityLogsAsync(string? search, string? action, int page = 1, int pageSize = 20);
        Task<List<PasswordResetRequestDto>> GetPasswordResetRequestsAsync();
    }

    public class LoginDto
    {
        public string Username { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
    }

    public class AuthResponseDto
    {
        public string Token { get; set; } = string.Empty;
        public UserProfileDto User { get; set; } = null!;
    }

    public class UserProfileDto
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Username { get; set; } = string.Empty;
        public string? PhoneNumber { get; set; }
        public string Role { get; set; } = "User";
        public string AccountStatus { get; set; } = "Active";
        public bool MustChangePassword { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime? UpdatedAt { get; set; }
    }

    public class ChangePasswordDto
    {
        public string CurrentPassword { get; set; } = string.Empty;
        public string NewPassword { get; set; } = string.Empty;
        public string ConfirmPassword { get; set; } = string.Empty;
    }

    public class UpdateOwnProfileDto
    {
        public string Name { get; set; } = string.Empty;
        public string? PhoneNumber { get; set; }
    }

    public class ForgotPasswordRequestDto
    {
        public string Username { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string PhoneNumber { get; set; } = string.Empty;
    }

    public class ForgotPasswordResponseDto
    {
        public string Message { get; set; } = string.Empty;
        public int OtpExpireMinutes { get; set; }
        public bool SmsConfigured { get; set; }
    }

    public class ResetPasswordWithOtpDto
    {
        public string Username { get; set; } = string.Empty;
        public string Otp { get; set; } = string.Empty;
        public string NewPassword { get; set; } = string.Empty;
        public string ConfirmPassword { get; set; } = string.Empty;
    }

    public class ActivityLogDto
    {
        public Guid Id { get; set; }
        public Guid? ActorUserId { get; set; }
        public string ActorUsername { get; set; } = string.Empty;
        public string Action { get; set; } = string.Empty;
        public string TargetType { get; set; } = string.Empty;
        public string? TargetId { get; set; }
        public string Detail { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
    }

    public class PagedActivityLogsDto
    {
        public List<ActivityLogDto> Items { get; set; } = new();
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
    }

    public class PasswordResetRequestDto
    {
        public Guid Id { get; set; }
        public Guid? UserId { get; set; }
        public string RequestedUsername { get; set; } = string.Empty;
        public string RequestedName { get; set; } = string.Empty;
        public string RequestedPhone { get; set; } = string.Empty;
        public string Status { get; set; } = "Pending";
        public string? AdminNote { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime? ResolvedAt { get; set; }
    }
}
