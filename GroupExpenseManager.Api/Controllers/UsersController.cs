using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Application.Users;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace GroupExpenseManager.Api.Controllers
{
    [ApiController]
    [Authorize]
    [Route("api/[controller]")]
    public class UsersController : ControllerBase
    {
        private readonly IUserAppService _userAppService;
        private readonly ICurrentUserService _currentUser;

        public UsersController(IUserAppService userAppService, ICurrentUserService currentUser)
        {
            _userAppService = userAppService;
            _currentUser = currentUser;
        }

        [HttpGet("directory")]
        public async Task<ActionResult<List<UserDirectoryDto>>> GetDirectory()
        {
            var result = await _userAppService.GetUserDirectoryAsync();
            return Ok(result);
        }

        [Authorize(Roles = "Admin")]
        [HttpPost]
        public async Task<ActionResult<Guid>> Create([FromBody] CreateUserDto dto)
        {
            var id = await _userAppService.CreateUserAsync(dto, _currentUser.UserId);
            return Ok(id);
        }

        [Authorize(Roles = "Admin")]
        [HttpGet]
        public async Task<ActionResult<PagedUsersDto>> GetAll(
            [FromQuery] string? search = null,
            [FromQuery] string? role = "all",
            [FromQuery] string? status = "all",
            [FromQuery] string? mustChange = "all",
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 10)
        {
            var result = await _userAppService.GetUsersAsync(new UserQueryDto
            {
                Search = search,
                Role = role,
                Status = status,
                MustChangePassword = mustChange,
                Page = page,
                PageSize = pageSize
            });
            return Ok(result);
        }

        [HttpPut("{id}")]
        public async Task<ActionResult> Update(Guid id, [FromBody] UpdateUserDto dto)
        {
            if (!_currentUser.UserId.HasValue) return Unauthorized();
            await _userAppService.UpdateUserAsync(id, dto, _currentUser.UserId.Value, _currentUser.IsAdmin);
            return NoContent();
        }

        [Authorize(Roles = "Admin")]
        [HttpPut("{id}/status")]
        public async Task<ActionResult> UpdateStatus(Guid id, [FromBody] UpdateUserStatusDto dto)
        {
            if (!_currentUser.UserId.HasValue) return Unauthorized();
            await _userAppService.UpdateUserStatusAsync(id, dto.Status, _currentUser.UserId.Value);
            return Ok(new { message = "Cập nhật trạng thái tài khoản thành công." });
        }

        [Authorize(Roles = "Admin")]
        [HttpPost("{id}/admin-reset-password")]
        public async Task<ActionResult<AdminResetPasswordResultDto>> AdminResetPassword(Guid id, [FromBody] AdminResetPasswordDto? dto = null)
        {
            if (!_currentUser.UserId.HasValue) return Unauthorized();
            var result = await _userAppService.AdminResetPasswordAsync(id, dto ?? new AdminResetPasswordDto(), _currentUser.UserId.Value);
            return Ok(result);
        }

        [Authorize(Roles = "Admin")]
        [HttpDelete("{id}")]
        public async Task<ActionResult> Delete(Guid id)
        {
            await _userAppService.DeleteUserAsync(id, _currentUser.UserId);
            return NoContent();
        }
    }
}
