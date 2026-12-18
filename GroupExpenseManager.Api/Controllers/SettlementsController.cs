using GroupExpenseManager.Application.Expenses;
using GroupExpenseManager.Application.Settlements;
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
    public class SettlementsController : ControllerBase
    {
        private readonly ISettlementAppService _settlementService;

        public SettlementsController(ISettlementAppService settlementService)
        {
            _settlementService = settlementService;
        }

        [HttpGet]
        public async Task<ActionResult<List<SettlementDto>>> Get([FromQuery] Guid groupId)
        {
            var result = await _settlementService.GetOutstandingSettlementsAsync(groupId);
            return Ok(result);
        }

        [HttpPost]
        public async Task<ActionResult<List<SettlementHistoryDto>>> Record([FromBody] CreateSettlementBatchDto dto)
        {
            var created = await _settlementService.RecordSettlementsAsync(dto);
            return Ok(created);
        }

        [HttpGet("history")]
        public async Task<ActionResult<List<SettlementHistoryDto>>> GetHistory(
            [FromQuery] Guid? groupId = null,
            [FromQuery] string? search = null,
            [FromQuery] DateTime? fromDate = null,
            [FromQuery] DateTime? toDate = null)
        {
            var result = await _settlementService.GetSettlementHistoryAsync(groupId, search, fromDate, toDate);
            return Ok(result);
        }
    }
}
