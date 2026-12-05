using GroupExpenseManager.Application.Auth;
using GroupExpenseManager.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace GroupExpenseManager.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly IAuthService _authService;
        private readonly ICurrentUserService _currentUser;

        public AuthController(IAuthService authService, ICurrentUserService currentUser)
        {
            _authService = authService;
            _currentUser = currentUser;
        }

        [AllowAnonymous]
        [HttpPost("login")]
        public async Task<ActionResult<AuthResponseDto>> Login([FromBody] LoginDto dto)
        {
            var result = await _authService.LoginAsync(dto);
            return Ok(result);
        }

        [Authorize]
        [HttpGet("me")]
        public async Task<ActionResult<UserProfileDto>> Me()
        {
            if (!_currentUser.UserId.HasValue) return Unauthorized();
            var profile = await _authService.GetMeAsync(_currentUser.UserId.Value);
            return Ok(profile);
        }

        [Authorize]
        [HttpPost("change-password")]
        public async Task<ActionResult> ChangePassword([FromBody] ChangePasswordDto dto)
        {
            if (!_currentUser.UserId.HasValue) return Unauthorized();
            await _authService.ChangePasswordAsync(_currentUser.UserId.Value, dto);
            return Ok(new { message = "Đổi mật khẩu thành công." });
        }

        [Authorize]
        [HttpPut("profile")]
        public async Task<ActionResult<UserProfileDto>> UpdateProfile([FromBody] UpdateOwnProfileDto dto)
        {
            if (!_currentUser.UserId.HasValue) return Unauthorized();
            var updated = await _authService.UpdateOwnProfileAsync(_currentUser.UserId.Value, dto);
            return Ok(updated);
        }

        [AllowAnonymous]
        [HttpPost("forgot-password/request-otp")]
        public async Task<ActionResult<ForgotPasswordResponseDto>> RequestForgotPasswordOtp([FromBody] ForgotPasswordRequestDto dto)
        {
            var result = await _authService.RequestPasswordResetAsync(dto);
            return Ok(result);
        }

        [AllowAnonymous]
        [HttpPost("forgot-password/reset-with-otp")]
        public async Task<ActionResult> ResetPasswordWithOtp([FromBody] ResetPasswordWithOtpDto dto)
        {
            await _authService.ResetPasswordWithOtpAsync(dto);
            return Ok(new { message = "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới." });
        }

        [Authorize(Roles = "Admin")]
        [HttpGet("activity-logs")]
        public async Task<ActionResult<PagedActivityLogsDto>> GetActivityLogs(
            [FromQuery] string? search = null,
            [FromQuery] string? action = "all",
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20)
        {
            var logs = await _authService.GetActivityLogsAsync(search, action, page, pageSize);
            return Ok(logs);
        }

        [Authorize(Roles = "Admin")]
        [HttpGet("password-reset-requests")]
        public async Task<ActionResult<List<PasswordResetRequestDto>>> GetPasswordResetRequests()
        {
            var requests = await _authService.GetPasswordResetRequestsAsync();
            return Ok(requests);
        }
    }
}
