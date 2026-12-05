using GroupExpenseManager.Application.Groups;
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
    public class GroupsController : ControllerBase
    {
        private readonly IGroupAppService _groupAppService;

        public GroupsController(IGroupAppService groupAppService)
        {
            _groupAppService = groupAppService;
        }

        [Authorize(Roles = "Admin")]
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

        [Authorize(Roles = "Admin")]
        [HttpPut("{id}")]
        public async Task<ActionResult> Update(Guid id, UpdateGroupDto dto)
        {
            await _groupAppService.UpdateGroupAsync(id, dto);
            return NoContent();
        }

        [Authorize(Roles = "Admin")]
        [HttpPost("{id}/members")]
        public async Task<ActionResult> AddMembers(Guid id, UpdateGroupMembersDto dto)
        {
            await _groupAppService.AddGroupMembersAsync(id, dto.MemberIds);
            return NoContent();
        }

        [Authorize(Roles = "Admin")]
        [HttpDelete("{id}/members/{userId}")]
        public async Task<ActionResult> RemoveMember(Guid id, Guid userId)
        {
            await _groupAppService.RemoveGroupMemberAsync(id, userId);
            return NoContent();
        }

        [Authorize(Roles = "Admin")]
        [HttpDelete("{id}")]
        public async Task<ActionResult> Delete(Guid id)
        {
            await _groupAppService.DeleteGroupAsync(id);
            return NoContent();
        }
    }
}
