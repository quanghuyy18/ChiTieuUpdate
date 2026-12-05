using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using System;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Threading.Tasks;

namespace GroupExpenseManager.Api.Authentication
{
    public class BearerTokenAuthenticationHandler : AuthenticationHandler<AuthenticationSchemeOptions>
    {
        private readonly IJwtTokenService _jwtTokenService;
        private readonly ApplicationDbContext _dbContext;

        public BearerTokenAuthenticationHandler(
            IOptionsMonitor<AuthenticationSchemeOptions> options,
            ILoggerFactory logger,
            UrlEncoder encoder,
            IJwtTokenService jwtTokenService,
            ApplicationDbContext dbContext)
            : base(options, logger, encoder)
        {
            _jwtTokenService = jwtTokenService;
            _dbContext = dbContext;
        }

        protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue("Authorization", out var authHeaderValues))
            {
                return AuthenticateResult.NoResult();
            }

            var header = authHeaderValues.ToString();
            if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                return AuthenticateResult.NoResult();
            }

            var token = header["Bearer ".Length..].Trim();
            if (string.IsNullOrWhiteSpace(token))
            {
                return AuthenticateResult.Fail("Thiếu token xác thực.");
            }

            var validated = _jwtTokenService.ValidateToken(token);
            if (validated == null)
            {
                return AuthenticateResult.Fail("Token không hợp lệ hoặc đã hết hạn.");
            }

            // Always verify live user state & Role from Database (never trust client-side claims blindly)
            var user = await _dbContext.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == validated.UserId && u.IsDelete == 0);

            if (user == null)
            {
                return AuthenticateResult.Fail("Tài khoản không tồn tại hoặc đã bị xóa.");
            }

            if (string.Equals(user.AccountStatus, "Locked", StringComparison.OrdinalIgnoreCase))
            {
                Context.Items["AuthFailureReason"] = "ACCOUNT_LOCKED";
                return AuthenticateResult.Fail("Tài khoản đã bị khóa.");
            }

            var claims = new[]
            {
                new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new Claim(ClaimTypes.Name, user.Username),
                new Claim(ClaimTypes.Role, user.Role),
                new Claim("must_change_password", user.MustChangePassword ? "true" : "false")
            };

            var identity = new ClaimsIdentity(claims, Scheme.Name);
            var principal = new ClaimsPrincipal(identity);
            var ticket = new AuthenticationTicket(principal, Scheme.Name);

            return AuthenticateResult.Success(ticket);
        }

        protected override async Task HandleChallengeAsync(AuthenticationProperties properties)
        {
            if (Context.Items.TryGetValue("AuthFailureReason", out var reason) &&
                string.Equals(reason?.ToString(), "ACCOUNT_LOCKED", StringComparison.Ordinal))
            {
                Response.StatusCode = 403;
                Response.ContentType = "application/json; charset=utf-8";
                await Response.WriteAsJsonAsync(new
                {
                    code = "ACCOUNT_LOCKED",
                    message = "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Admin."
                });
                return;
            }

            Response.StatusCode = 401;
            Response.ContentType = "application/json; charset=utf-8";
            await Response.WriteAsJsonAsync(new
            {
                code = "UNAUTHORIZED",
                message = "Bạn cần đăng nhập để thực hiện thao tác này."
            });
        }

        protected override async Task HandleForbiddenAsync(AuthenticationProperties properties)
        {
            Response.StatusCode = 403;
            Response.ContentType = "application/json; charset=utf-8";
            await Response.WriteAsJsonAsync(new
            {
                code = "FORBIDDEN",
                message = "Bạn không có quyền truy cập chức năng này."
            });
        }
    }
}
