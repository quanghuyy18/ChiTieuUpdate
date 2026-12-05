using GroupExpenseManager.Application.Interfaces;
using Microsoft.Extensions.Configuration;
using System;
using System.Globalization;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace GroupExpenseManager.Infrastructure.Storage
{
    public class CloudinaryImageStorageService : IImageStorageService
    {
        private static readonly HttpClient SharedHttpClient = new()
        {
            Timeout = TimeSpan.FromSeconds(45)
        };

        private readonly CloudinarySettings _settings;

        public CloudinaryImageStorageService(IConfiguration configuration)
        {
            _settings = new CloudinarySettings
            {
                CloudName = configuration["Cloudinary:CloudName"] ?? string.Empty,
                ApiKey = configuration["Cloudinary:ApiKey"] ?? string.Empty,
                ApiSecret = configuration["Cloudinary:ApiSecret"] ?? string.Empty,
                Folder = configuration["Cloudinary:Folder"] ?? "chitieu-expenses"
            };
        }

        public async Task<string> UploadImageAsync(
            Stream fileStream,
            string fileName,
            string? localWebRootPath = null,
            CancellationToken cancellationToken = default)
        {
            if (_settings.IsConfigured)
            {
                return await UploadToCloudinaryAsync(fileStream, fileName, cancellationToken);
            }

            return await SaveLocallyAsync(fileStream, fileName, localWebRootPath, cancellationToken);
        }

        private async Task<string> UploadToCloudinaryAsync(
            Stream fileStream,
            string fileName,
            CancellationToken cancellationToken)
        {
            var cloudName = _settings.CloudName.Trim();
            var apiKey = _settings.ApiKey.Trim();
            var apiSecret = _settings.ApiSecret.Trim();
            var folder = string.IsNullOrWhiteSpace(_settings.Folder) ? "chitieu-expenses" : _settings.Folder.Trim();

            var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
            var stringToSign = $"folder={folder}&timestamp={timestamp}{apiSecret}";
            var signatureBytes = SHA1.HashData(Encoding.UTF8.GetBytes(stringToSign));
            var signature = Convert.ToHexStringLower(signatureBytes);

            using var content = new MultipartFormDataContent();
            var fileContent = new StreamContent(fileStream);
            fileContent.Headers.ContentType = new MediaTypeHeaderValue(GetMimeType(fileName));

            content.Add(fileContent, "file", fileName);
            content.Add(new StringContent(apiKey), "api_key");
            content.Add(new StringContent(timestamp), "timestamp");
            content.Add(new StringContent(folder), "folder");
            content.Add(new StringContent(signature), "signature");

            var endpoint = $"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(cloudName)}/image/upload";
            using var response = await SharedHttpClient.PostAsync(endpoint, content, cancellationToken);
            var responseBody = await response.Content.ReadAsStringAsync(cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                throw new InvalidOperationException($"Tải ảnh lên Cloudinary thất bại (HTTP {(int)response.StatusCode}): {responseBody}");
            }

            using var doc = JsonDocument.Parse(responseBody);
            if (doc.RootElement.TryGetProperty("secure_url", out var secureUrlProp))
            {
                var secureUrl = secureUrlProp.GetString();
                if (!string.IsNullOrWhiteSpace(secureUrl))
                {
                    return secureUrl;
                }
            }

            throw new InvalidOperationException("Cloudinary không trả về secure_url hợp lệ.");
        }

        private static async Task<string> SaveLocallyAsync(
            Stream fileStream,
            string fileName,
            string? localWebRootPath,
            CancellationToken cancellationToken)
        {
            var webRoot = string.IsNullOrWhiteSpace(localWebRootPath)
                ? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot")
                : localWebRootPath;

            var uploadsDir = Path.Combine(webRoot, "uploads", "expenses");
            Directory.CreateDirectory(uploadsDir);

            var ext = Path.GetExtension(fileName);
            var generatedName = $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
            var filePath = Path.Combine(uploadsDir, generatedName);

            using (var targetStream = new FileStream(filePath, FileMode.Create))
            {
                await fileStream.CopyToAsync(targetStream, cancellationToken);
            }

            return $"/uploads/expenses/{generatedName}";
        }

        private static string GetMimeType(string fileName)
        {
            return Path.GetExtension(fileName).ToLowerInvariant() switch
            {
                ".png" => "image/png",
                ".gif" => "image/gif",
                ".webp" => "image/webp",
                ".bmp" => "image/bmp",
                _ => "image/jpeg"
            };
        }
    }
}
