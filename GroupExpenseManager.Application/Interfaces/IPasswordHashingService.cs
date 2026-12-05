using GroupExpenseManager.Domain.Entities;

namespace GroupExpenseManager.Application.Interfaces
{
    public interface IPasswordHashingService
    {
        string HashPassword(User user, string password);
        bool VerifyPassword(User user, string hashedPassword, string providedPassword, out bool needsRehash);
    }
}
