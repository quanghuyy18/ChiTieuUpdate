using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace GroupExpenseManager.Application.Interfaces
{
    public interface IImageStorageService
    {
        Task<string> UploadImageAsync(
            Stream fileStream,
            string fileName,
            string? localWebRootPath = null,
            CancellationToken cancellationToken = default);
    }
}
