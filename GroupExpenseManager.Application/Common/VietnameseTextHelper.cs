using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace GroupExpenseManager.Application.Common
{
    public static class VietnameseTextHelper
    {
        public static string RemoveDiacritics(string? input)
        {
            if (string.IsNullOrWhiteSpace(input)) return string.Empty;

            var normalized = input.Trim().Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder(normalized.Length);

            foreach (var c in normalized)
            {
                if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                {
                    continue;
                }

                sb.Append(c switch
                {
                    'đ' => 'd',
                    'Đ' => 'D',
                    _ => c
                });
            }

            return sb.ToString().Normalize(NormalizationForm.FormC);
        }

        public static string ToUsernameBase(string? name)
        {
            var ascii = RemoveDiacritics(name).ToLowerInvariant();
            var cleaned = Regex.Replace(ascii, @"[^a-z0-9]", string.Empty);
            return string.IsNullOrEmpty(cleaned) ? "user" : cleaned;
        }

        public static string NormalizeForComparison(string? text)
        {
            var ascii = RemoveDiacritics(text).ToLowerInvariant();
            return Regex.Replace(ascii, @"\s+", " ").Trim();
        }
    }
}
