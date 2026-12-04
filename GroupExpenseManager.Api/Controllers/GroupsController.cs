using GroupExpenseManager.Application.Groups;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace GroupExpenseManager.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class GroupsController : ControllerBase
    {
        private readonly IGroupAppService _groupAppService;

        public GroupsController(IGroupAppService groupAppService)
        {
            _groupAppService = groupAppService;
        }

        [HttpPost]
        public async Task<ActionResult<Guid>> Create(CreateGroupDto dto)
        {
            var id = await _groupAppService.CreateGroupAsync(dto);
            return Ok(id);
        }

        [HttpGet]
        public async Task<ActionResult<List<GroupDto>>> GetAll([FromQuery] string? search)
        {
            var result = await _groupAppService.GetAllGroupsAsync(search);
            return Ok(result);
        }

        [HttpGet("overview")]
        public async Task<ActionResult<GroupOverviewDto>> GetOverview([FromQuery] string? search, [FromQuery] string? status = "active")
        {
            var result = await _groupAppService.GetGroupsOverviewAsync(search, status);
            return Ok(result);
        }

        [HttpGet("{id}")]
        public async Task<ActionResult<GroupDetailDto>> GetDetail(Guid id, [FromQuery] string? transactionType = "all")
        {
            var result = await _groupAppService.GetGroupDetailAsync(id, transactionType);
            return Ok(result);
        }

        [HttpPut("{id}")]
        public async Task<ActionResult> Update(Guid id, UpdateGroupDto dto)
        {
            await _groupAppService.UpdateGroupAsync(id, dto);
            return NoContent();
        }

        [HttpPost("{id}/members")]
        public async Task<ActionResult> AddMembers(Guid id, UpdateGroupMembersDto dto)
        {
            await _groupAppService.AddGroupMembersAsync(id, dto.MemberIds);
            return NoContent();
        }

        [HttpDelete("{id}/members/{userId}")]
        public async Task<ActionResult> RemoveMember(Guid id, Guid userId)
        {
            await _groupAppService.RemoveGroupMemberAsync(id, userId);
            return NoContent();
        }

        [HttpDelete("{id}")]
        public async Task<ActionResult> Delete(Guid id)
        {
            await _groupAppService.DeleteGroupAsync(id);
            return NoContent();
        }
    }
}
