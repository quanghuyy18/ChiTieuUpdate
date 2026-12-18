using GroupExpenseManager.Application.Expenses;
using GroupExpenseManager.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;

namespace GroupExpenseManager.Api.Controllers
{
    [ApiController]
    [Authorize]
    [Route("api/[controller]")]
    public class ExpensesController : ControllerBase
    {
        private readonly IExpenseAppService _expenseAppService;
        private readonly IWebHostEnvironment _environment;
        private readonly IImageStorageService _imageStorageService;

        private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"
        };

        public ExpensesController(
            IExpenseAppService expenseAppService,
            IWebHostEnvironment environment,
            IImageStorageService imageStorageService)
        {
            _expenseAppService = expenseAppService;
            _environment = environment;
            _imageStorageService = imageStorageService;
        }

        [HttpPost("upload-image")]
        [Consumes("multipart/form-data")]
        public async Task<ActionResult> UploadImage([FromForm] IFormFile file)
        {
            if (file == null || file.Length == 0)
            {
                return BadRequest(new { message = "Vui lòng chọn tệp hình ảnh hợp lệ." });
            }

            if (file.Length > 10 * 1024 * 1024)
            {
                return BadRequest(new { message = "Kích thước ảnh tối đa là 10MB." });
            }

            var ext = Path.GetExtension(file.FileName);
            if (string.IsNullOrEmpty(ext) || !AllowedImageExtensions.Contains(ext))
            {
                return BadRequest(new { message = "Định dạng ảnh không được hỗ trợ." });
            }

            try
            {
                await using var stream = file.OpenReadStream();
                var imagePath = await _imageStorageService.UploadImageAsync(
                    stream,
                    file.FileName,
                    _environment.WebRootPath,
                    HttpContext.RequestAborted);

                return Ok(new { imagePath });
            }
            catch (Exception ex)
            {
                return StatusCode(StatusCodes.Status500InternalServerError, new { message = ex.Message });
            }
        }

        [Authorize(Roles = "Admin")]
        [HttpPost]
        public async Task<ActionResult<Guid>> Create(CreateExpenseDto dto)
        {
            var id = await _expenseAppService.CreateExpenseAsync(dto);
            return Ok(id);
        }

        [HttpPut("{id}")]
        public async Task<ActionResult> Update(Guid id, [FromBody] UpdateExpenseDto dto)
        {
            await _expenseAppService.UpdateExpenseAsync(id, dto);
            return NoContent();
        }

        [HttpGet]
        public async Task<ActionResult<List<ExpenseDto>>> Get([FromQuery] Guid groupId, [FromQuery] DateTime? date)
        {
            var result = await _expenseAppService.GetExpensesAsync(groupId, date);
            return Ok(result);
        }

        [HttpGet("history")]
        public async Task<ActionResult<List<DeletedExpenseHistoryDto>>> GetHistory(
            [FromQuery] Guid? groupId = null,
            [FromQuery] string? search = null,
            [FromQuery] DateTime? fromDate = null,
            [FromQuery] DateTime? toDate = null)
        {
            var result = await _expenseAppService.GetDeletedHistoryAsync(groupId, search, fromDate, toDate);
            return Ok(result);
        }

        [HttpGet("settlements")]
        public async Task<ActionResult<List<SettlementDto>>> GetSettlements([FromQuery] Guid groupId)
        {
            var result = await _expenseAppService.GetSettlementsAsync(groupId);
            return Ok(result);
        }

        [HttpGet("edit-logs")]
        public async Task<ActionResult<List<ExpenseEditLogDto>>> GetAllEditLogs(
            [FromQuery] Guid? groupId = null,
            [FromQuery] string? search = null,
            [FromQuery] DateTime? fromDate = null,
            [FromQuery] DateTime? toDate = null)
        {
            var result = await _expenseAppService.GetExpenseEditLogsAsync(null, groupId, search, fromDate, toDate);
            return Ok(result);
        }

        [HttpGet("{id}/edit-logs")]
        public async Task<ActionResult<List<ExpenseEditLogDto>>> GetEditLogsForExpense(Guid id)
        {
            var result = await _expenseAppService.GetExpenseEditLogsAsync(expenseId: id);
            return Ok(result);
        }

        [Authorize(Roles = "Admin")]
        [HttpPost("settle")]
        public async Task<ActionResult> SettleAll([FromQuery] Guid groupId)
        {
            await _expenseAppService.SettleAllExpensesAsync(groupId);
            return Ok();
        }

        [Authorize(Roles = "Admin")]
        [HttpDelete("{id}")]
        public async Task<ActionResult> Delete(Guid id, [FromBody] DeleteExpenseRequest? request = null, [FromQuery] string? reason = null)
        {
            var finalReason = (request?.Reason ?? reason)?.Trim();
            if (string.IsNullOrWhiteSpace(finalReason))
            {
                return BadRequest(new { message = "Vui lòng nhập lý do xóa." });
            }

            await _expenseAppService.DeleteExpenseAsync(id, finalReason);
            return NoContent();
        }
    }

    public class DeleteExpenseRequest
    {
        public string Reason { get; set; } = string.Empty;
    }
}
