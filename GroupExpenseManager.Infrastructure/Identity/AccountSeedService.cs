using GroupExpenseManager.Application.Common;
using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Domain.Entities;
using GroupExpenseManager.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace GroupExpenseManager.Infrastructure.Identity
{
    public static class AccountSeedService
    {
        public static async Task EnsureAccountsSeededAsync(ApplicationDbContext dbContext, IPasswordHashingService passwordHasher)
        {
            var now = DateTime.UtcNow;

            var existingUsers = await dbContext.Users
                .OrderBy(u => u.IsDelete) // Active users (IsDelete == 0) always get priority for clean usernames
                .ThenBy(u => u.CreatedAt)
                .ThenBy(u => u.Name)
                .ToListAsync();

            var activeUsers = existingUsers.Where(u => u.IsDelete == 0).ToList();

            // Fresh empty database fallback: create the 4 default members cleanly
            if (activeUsers.Count == 0)
            {
                var defaults = new[]
                {
                    new { Name = "Ngô Huy", Username = "ngohuy", Role = "Admin" },
                    new { Name = "Huy", Username = "huy", Role = "User" },
                    new { Name = "Phong", Username = "phong", Role = "User" },
                    new { Name = "Phương", Username = "phuong", Role = "User" }
                };

                foreach (var item in defaults)
                {
                    var user = new User
                    {
                        Id = Guid.NewGuid(),
                        Name = item.Name,
                        Username = item.Username,
                        Role = item.Role,
                        AccountStatus = "Active",
                        MustChangePassword = true,
                        CreatedAt = now,
                        IsDelete = 0
                    };
                    user.PasswordHash = passwordHasher.HashPassword(user, "123456");
                    dbContext.Users.Add(user);
                }

                await dbContext.SaveChangesAsync();
                return;
            }

            bool changed = false;

            // Ensure soft-deleted users never occupy clean base usernames needed by active users
            foreach (var deletedUser in existingUsers.Where(u => u.IsDelete != 0))
            {
                if (!string.IsNullOrWhiteSpace(deletedUser.Username) && !deletedUser.Username.StartsWith("del_", StringComparison.OrdinalIgnoreCase))
                {
                    deletedUser.Username = $"del_{deletedUser.Id.ToString("N")[..8]}_{deletedUser.Username}";
                    if (deletedUser.Username.Length > 100)
                    {
                        deletedUser.Username = deletedUser.Username[..100];
                    }
                    changed = true;
                }
            }

            // Also reclaim base usernames if an active user previously got a numbered suffix due to deleted records
            var activeClaimedUsernames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var activeUser in activeUsers)
            {
                var baseUsername = VietnameseTextHelper.ToUsernameBase(activeUser.Name);
                bool hasCleanUsername = string.Equals(activeUser.Username, baseUsername, StringComparison.OrdinalIgnoreCase);

                if (string.IsNullOrWhiteSpace(activeUser.Username) ||
                    (!hasCleanUsername && activeUser.Username.StartsWith(baseUsername, StringComparison.OrdinalIgnoreCase) && !activeClaimedUsernames.Contains(baseUsername)))
                {
                    var candidate = baseUsername;
                    int suffix = 1;
                    while (activeClaimedUsernames.Contains(candidate))
                    {
                        candidate = $"{baseUsername}{suffix}";
                        suffix++;
                    }
                    if (!string.Equals(activeUser.Username, candidate, StringComparison.OrdinalIgnoreCase))
                    {
                        activeUser.Username = candidate;
                        changed = true;
                    }
                }
                activeClaimedUsernames.Add(activeUser.Username);
            }

            bool hasAnyAdmin = activeUsers.Any(u => string.Equals(u.Role, "Admin", StringComparison.OrdinalIgnoreCase));

            foreach (var user in existingUsers)
            {
                if (user.IsDelete != 0 && string.IsNullOrWhiteSpace(user.Username))
                {
                    user.Username = $"del_{user.Id.ToString("N")[..12]}";
                    changed = true;
                }

                if (string.IsNullOrWhiteSpace(user.PasswordHash))
                {
                    user.PasswordHash = passwordHasher.HashPassword(user, "123456");
                    user.MustChangePassword = true;
                    changed = true;
                }

                if (string.IsNullOrWhiteSpace(user.AccountStatus))
                {
                    user.AccountStatus = user.IsDelete == 0 ? "Active" : "Locked";
                    changed = true;
                }

                if (string.IsNullOrWhiteSpace(user.Role))
                {
                    user.Role = "User";
                    changed = true;
                }

                if (user.CreatedAt == default)
                {
                    user.CreatedAt = now;
                    changed = true;
                }
            }

            // Ensure an initial Admin exists without overriding an already-configured Admin
            if (!hasAnyAdmin && activeUsers.Count > 0)
            {
                var designatedAdmin = activeUsers.FirstOrDefault(u =>
                    string.Equals(u.Username, "ngohuy", StringComparison.OrdinalIgnoreCase))
                    ?? activeUsers.First();

                designatedAdmin.Role = "Admin";
                changed = true;
            }

            if (changed)
            {
                await dbContext.SaveChangesAsync();
            }
        }
    }
}
