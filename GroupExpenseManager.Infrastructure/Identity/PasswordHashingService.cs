using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace GroupExpenseManager.Infrastructure.Identity
{
    public class PasswordHashingService : IPasswordHashingService
    {
        private readonly PasswordHasher<User> _hasher = new();

        public string HashPassword(User user, string password)
        {
            return _hasher.HashPassword(user, password);
        }

        public bool VerifyPassword(User user, string hashedPassword, string providedPassword, out bool needsRehash)
        {
            var result = _hasher.VerifyHashedPassword(user, hashedPassword, providedPassword);
            needsRehash = result == PasswordVerificationResult.SuccessRehashNeeded;
            return result == PasswordVerificationResult.Success || result == PasswordVerificationResult.SuccessRehashNeeded;
        }
    }
}
