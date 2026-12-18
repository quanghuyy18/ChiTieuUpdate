# ChiTieu

Ứng dụng quản lý chi tiêu nhóm sử dụng ASP.NET Core 9 và SQL Server.

## Chạy ứng dụng

Mở `GroupExpenseManager.sln` hoặc chạy `dotnet run --project GroupExpenseManager.Api` từ thư mục dự án.

Cấu hình các biến môi trường trước khi chạy.

- `JWT_SECRET` chứa khóa ký JWT ngẫu nhiên, đủ dài và giữ bí mật.
- `ConnectionStrings__DefaultConnection` chứa chuỗi kết nối SQL Server. Cấu hình mặc định cho máy cục bộ sử dụng Windows Integrated Security.
- `SEED_ADMIN_PASSWORD` cần có ít nhất 12 ký tự khi ứng dụng phải tạo tài khoản quản trị. Tài khoản sẽ được yêu cầu đổi mật khẩu khi đăng nhập.
- Nếu dùng Cloudinary, cấu hình `Cloudinary__CloudName`, `Cloudinary__ApiKey` và `Cloudinary__ApiSecret`.

Ứng dụng tự chạy migration khi khởi động. Không đưa thông tin bí mật vào Git.
