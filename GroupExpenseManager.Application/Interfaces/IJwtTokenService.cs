using GroupExpenseManager.Domain.Entities;
using System;

namespace GroupExpenseManager.Application.Interfaces
{
    public interface IJwtTokenService
    {
        string GenerateToken(User user);
        JwtValidationResult? ValidateToken(string token);
    }

    public class JwtValidationResult
    {
        public Guid UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string Role { get; set; } = string.Empty;
    }
}
