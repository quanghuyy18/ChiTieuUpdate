using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Users
{
    public interface IUserAppService
    {
        Task<Guid> CreateUserAsync(CreateUserDto dto, Guid? actorId = null);
        Task<PagedUsersDto> GetUsersAsync(UserQueryDto query);
        Task<List<UserDirectoryDto>> GetUserDirectoryAsync();
        Task UpdateUserAsync(Guid id, UpdateUserDto dto, Guid actorId, bool actorIsAdmin);
        Task UpdateUserStatusAsync(Guid id, string status, Guid actorId);
        Task<AdminResetPasswordResultDto> AdminResetPasswordAsync(Guid id, AdminResetPasswordDto dto, Guid actorId);
        Task DeleteUserAsync(Guid id, Guid? actorId = null);
    }

    public class CreateUserDto
    {
        public string Name { get; set; } = string.Empty;
        public string? Username { get; set; }
        public string? PhoneNumber { get; set; }
        public string? Role { get; set; }
        public string? InitialPassword { get; set; }
    }

    public class UpdateUserDto
    {
        public string Name { get; set; } = string.Empty;
        public string? Username { get; set; }
        public string? PhoneNumber { get; set; }
        public string? Role { get; set; }
        public string? AccountStatus { get; set; }
    }

    public class UpdateUserStatusDto
    {
        public string Status { get; set; } = "Active";
    }

    public class AdminResetPasswordDto
    {
        public string Mode { get; set; } = "temp_password"; // "temp_password" or "issue_otp"
        public string? TemporaryPassword { get; set; }
    }

    public class AdminResetPasswordResultDto
    {
        public string Message { get; set; } = string.Empty;
        public string Mode { get; set; } = string.Empty;
        public string? GeneratedOtp { get; set; }
        public int? ExpiresMinutes { get; set; }
    }

    public class UserQueryDto
    {
        public string? Search { get; set; }
        public string? Role { get; set; } = "all";
        public string? Status { get; set; } = "all";
        public string? MustChangePassword { get; set; } = "all";
        public int Page { get; set; } = 1;
        public int PageSize { get; set; } = 10;
    }

    public class UserDto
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

    public class UserDirectoryDto
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Username { get; set; } = string.Empty;
    }

    public class UserSummaryDto
    {
        public int Total { get; set; }
        public int Active { get; set; }
        public int Locked { get; set; }
        public int Admins { get; set; }
        public int MustChange { get; set; }
    }

    public class PagedUsersDto
    {
        public List<UserDto> Items { get; set; } = new();
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
        public UserSummaryDto Summary { get; set; } = new();
    }
}
