using GroupExpenseManager.Application.Interfaces;
using GroupExpenseManager.Domain.Entities;
using Microsoft.Extensions.Configuration;
using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace GroupExpenseManager.Infrastructure.Identity
{
    public class JwtTokenService : IJwtTokenService
    {
        private readonly byte[] _keyBytes;
        private readonly string _issuer;
        private readonly string _audience;
        private readonly int _expireMinutes;

        public JwtTokenService(IConfiguration configuration)
        {
            var rawKey = configuration["Jwt:Key"]
                ?? Environment.GetEnvironmentVariable("JWT_SECRET")
                ?? throw new InvalidOperationException("Configure Jwt:Key or JWT_SECRET.");

            // Ensure >= 32 bytes for HS256
            _keyBytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawKey));
            _issuer = configuration["Jwt:Issuer"] ?? "GroupExpenseManager.Api";
            _audience = configuration["Jwt:Audience"] ?? "GroupExpenseManager.Client";
            _expireMinutes = int.TryParse(configuration["Jwt:ExpireMinutes"], out var mins) && mins > 0 ? mins : 720;
        }

        public string GenerateToken(User user)
        {
            var now = DateTimeOffset.UtcNow;
            var exp = now.AddMinutes(_expireMinutes).ToUnixTimeSeconds();
            var iat = now.ToUnixTimeSeconds();

            var header = new Dictionary<string, object>
            {
                ["alg"] = "HS256",
                ["typ"] = "JWT"
            };

            var payload = new Dictionary<string, object>
            {
                ["sub"] = user.Id.ToString(),
                ["unique_name"] = user.Username,
                ["role"] = user.Role,
                ["iss"] = _issuer,
                ["aud"] = _audience,
                ["iat"] = iat,
                ["exp"] = exp
            };

            var headerEncoded = Base64UrlEncode(JsonSerializer.SerializeToUtf8Bytes(header));
            var payloadEncoded = Base64UrlEncode(JsonSerializer.SerializeToUtf8Bytes(payload));
            var signingInput = $"{headerEncoded}.{payloadEncoded}";

            using var hmac = new HMACSHA256(_keyBytes);
            var signature = hmac.ComputeHash(Encoding.UTF8.GetBytes(signingInput));
            var signatureEncoded = Base64UrlEncode(signature);

            return $"{signingInput}.{signatureEncoded}";
        }

        public JwtValidationResult? ValidateToken(string token)
        {
            if (string.IsNullOrWhiteSpace(token)) return null;

            var parts = token.Split('.');
            if (parts.Length != 3) return null;

            try
            {
                var signingInput = $"{parts[0]}.{parts[1]}";
                using var hmac = new HMACSHA256(_keyBytes);
                var expectedSig = hmac.ComputeHash(Encoding.UTF8.GetBytes(signingInput));
                var actualSig = Base64UrlDecode(parts[2]);

                if (!CryptographicOperations.FixedTimeEquals(expectedSig, actualSig))
                {
                    return null;
                }

                var payloadBytes = Base64UrlDecode(parts[1]);
                using var doc = JsonDocument.Parse(payloadBytes);
                var root = doc.RootElement;

                if (!root.TryGetProperty("iss", out var issEl) || issEl.GetString() != _issuer) return null;
                if (!root.TryGetProperty("aud", out var audEl) || audEl.GetString() != _audience) return null;
                if (!root.TryGetProperty("exp", out var expEl) || expEl.GetInt64() < DateTimeOffset.UtcNow.ToUnixTimeSeconds()) return null;

                if (!root.TryGetProperty("sub", out var subEl) || !Guid.TryParse(subEl.GetString(), out var userId))
                {
                    return null;
                }

                var username = root.TryGetProperty("unique_name", out var nameEl) ? nameEl.GetString() ?? string.Empty : string.Empty;
                var role = root.TryGetProperty("role", out var roleEl) ? roleEl.GetString() ?? string.Empty : string.Empty;

                return new JwtValidationResult
                {
                    UserId = userId,
                    Username = username,
                    Role = role
                };
            }
            catch
            {
                return null;
            }
        }

        private static string Base64UrlEncode(byte[] bytes)
        {
            return Convert.ToBase64String(bytes)
                .TrimEnd('=')
                .Replace('+', '-')
                .Replace('/', '_');
        }

        private static byte[] Base64UrlDecode(string input)
        {
            var base64 = input.Replace('-', '+').Replace('_', '/');
            switch (base64.Length % 4)
            {
                case 2: base64 += "=="; break;
                case 3: base64 += "="; break;
            }
            return Convert.FromBase64String(base64);
        }
    }
}
