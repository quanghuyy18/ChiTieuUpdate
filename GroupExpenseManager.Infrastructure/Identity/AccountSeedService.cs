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

            // Fresh empty database fallback: create dedicated 'admin' + 4 members as User (123456)
            if (activeUsers.Count == 0)
            {
                var admin = new User
                {
                    Id = Guid.NewGuid(),
                    Name = "Quản Trị Viên",
                    Username = "admin",
                    Role = "Admin",
                    AccountStatus = "Active",
                    MustChangePassword = false,
                    CreatedAt = now,
                    IsDelete = 0
                };
                admin.PasswordHash = passwordHasher.HashPassword(admin, "20tankhai");
                dbContext.Users.Add(admin);

                var defaults = new[]
                {
                    new { Name = "Ngô Huy", Username = "ngohuy" },
                    new { Name = "Huy", Username = "huy" },
                    new { Name = "Phong", Username = "phong" },
                    new { Name = "Phương", Username = "phuong" }
                };

                foreach (var item in defaults)
                {
                    var user = new User
                    {
                        Id = Guid.NewGuid(),
                        Name = item.Name,
                        Username = item.Username,
                        Role = "User",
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

            // Reclaim clean base usernames for active users if missing or suffixed unnecessarily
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

            // One-time transition: create dedicated 'admin' account (password '20tankhai')
            // and demote 'ngohuy' back to normal User with default password '123456' + MustChangePassword = true.
            var dedicatedAdmin = activeUsers.FirstOrDefault(u =>
                string.Equals(u.Username, "admin", StringComparison.OrdinalIgnoreCase));

            if (dedicatedAdmin == null)
            {
                // If a soft-deleted record happened to occupy 'admin', rename it first
                var deletedAdmin = existingUsers.FirstOrDefault(u =>
                    u.IsDelete != 0 && string.Equals(u.Username, "admin", StringComparison.OrdinalIgnoreCase));
                if (deletedAdmin != null)
                {
                    deletedAdmin.Username = $"del_{deletedAdmin.Id.ToString("N")[..8]}_admin";
                }

                var newAdmin = new User
                {
                    Id = Guid.NewGuid(),
                    Name = "Quản Trị Viên",
                    Username = "admin",
                    Role = "Admin",
                    AccountStatus = "Active",
                    MustChangePassword = false,
                    CreatedAt = now,
                    IsDelete = 0
                };
                newAdmin.PasswordHash = passwordHasher.HashPassword(newAdmin, "20tankhai");
                dbContext.Users.Add(newAdmin);

                var ngoHuy = activeUsers.FirstOrDefault(u =>
                    string.Equals(u.Username, "ngohuy", StringComparison.OrdinalIgnoreCase));
                if (ngoHuy != null)
                {
                    ngoHuy.Role = "User";
                    ngoHuy.PasswordHash = passwordHasher.HashPassword(ngoHuy, "123456");
                    ngoHuy.MustChangePassword = true;
                    ngoHuy.UpdatedAt = now;
                }

                changed = true;
            }
            else if (!string.Equals(dedicatedAdmin.Role, "Admin", StringComparison.OrdinalIgnoreCase))
            {
                dedicatedAdmin.Role = "Admin";
                changed = true;
            }

            if (changed)
            {
                await dbContext.SaveChangesAsync();
            }
        }
    }
}
