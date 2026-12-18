using GroupExpenseManager.Application.Common.Exceptions;
using GroupExpenseManager.Application.Interfaces;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Common
{
    public static class GroupAccessHelper
    {
        public static async Task<Dictionary<Guid, string>> GetAccessibleGroupNamesAsync(
            IApplicationDbContext context,
            ICurrentUserService currentUser)
        {
            var groups = await context.Groups
                .AsNoTracking()
                .Include(g => g.Members)
                .Where(g => g.IsDelete == 0)
                .ToListAsync();

            return groups
                .Where(g => currentUser.IsAdmin ||
                            !currentUser.IsAuthenticated ||
                            !g.Members.Any(m => m.IsDelete == 0) ||
                            (currentUser.UserId.HasValue && g.Members.Any(m => m.IsDelete == 0 && m.Id == currentUser.UserId.Value)))
                .ToDictionary(g => g.Id, g => g.Name);
        }

        public static async Task EnsureGroupAccessAsync(
            IApplicationDbContext context,
            ICurrentUserService currentUser,
            Guid groupId)
        {
            var group = await context.Groups
                .AsNoTracking()
                .Include(g => g.Members)
                .FirstOrDefaultAsync(g => g.Id == groupId && g.IsDelete == 0);

            if (group == null)
            {
                throw new NotFoundException($"Không tìm thấy nhóm {groupId}.");
            }

            if (currentUser.IsAdmin || !currentUser.IsAuthenticated)
            {
                return;
            }

            var activeMembers = group.Members.Where(m => m.IsDelete == 0).ToList();
            if (activeMembers.Count > 0 && (!currentUser.UserId.HasValue || !activeMembers.Any(m => m.Id == currentUser.UserId.Value)))
            {
                throw new ForbiddenException("Bạn không phải thành viên của nhóm này.");
            }
        }
    }
}
