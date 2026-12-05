using GroupExpenseManager.Application.Common.Exceptions;
using Microsoft.AspNetCore.Http;
using System;
using System.Security.Claims;
using System.Threading.Tasks;

namespace GroupExpenseManager.Api.Middleware
{
    public class SecurityExceptionMiddleware
    {
        private readonly RequestDelegate _next;

        public SecurityExceptionMiddleware(RequestDelegate next)
        {
            _next = next;
        }

        public async Task InvokeAsync(HttpContext context)
        {
            // Enforce MustChangePassword before hitting any protected business API
            var path = (context.Request.Path.Value ?? string.Empty).ToLowerInvariant();
            if (path.StartsWith("/api/") &&
                context.User?.Identity?.IsAuthenticated == true &&
                string.Equals(context.User.FindFirstValue("must_change_password"), "true", StringComparison.OrdinalIgnoreCase))
            {
                bool isAllowedForFirstLogin =
                    path == "/api/auth/me" ||
                    path == "/api/auth/change-password" ||
                    path == "/api/health";

                if (!isAllowedForFirstLogin)
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    context.Response.ContentType = "application/json; charset=utf-8";
                    await context.Response.WriteAsJsonAsync(new
                    {
                        code = "MUST_CHANGE_PASSWORD",
                        message = "Bạn phải đổi mật khẩu lần đầu trước khi sử dụng hệ thống."
                    });
                    return;
                }
            }

            try
            {
                await _next(context);
            }
            catch (UnauthorizedException ex)
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                context.Response.ContentType = "application/json; charset=utf-8";
                await context.Response.WriteAsJsonAsync(new { code = "UNAUTHORIZED", message = ex.Message });
            }
            catch (ForbiddenException ex)
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                context.Response.ContentType = "application/json; charset=utf-8";
                await context.Response.WriteAsJsonAsync(new { code = ex.Code ?? "FORBIDDEN", message = ex.Message });
            }
            catch (BadRequestException ex)
            {
                context.Response.StatusCode = StatusCodes.Status400BadRequest;
                context.Response.ContentType = "application/json; charset=utf-8";
                await context.Response.WriteAsJsonAsync(new { code = "BAD_REQUEST", message = ex.Message });
            }
            catch (NotFoundException ex)
            {
                context.Response.StatusCode = StatusCodes.Status404NotFound;
                context.Response.ContentType = "application/json; charset=utf-8";
                await context.Response.WriteAsJsonAsync(new { code = "NOT_FOUND", message = ex.Message });
            }
            catch (ArgumentException ex)
            {
                context.Response.StatusCode = StatusCodes.Status400BadRequest;
                context.Response.ContentType = "application/json; charset=utf-8";
                await context.Response.WriteAsJsonAsync(new { code = "BAD_REQUEST", message = ex.Message });
            }
        }
    }
}
