using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace GroupExpenseManager.Infrastructure.Persistence.Configurations
{
    public class PasswordResetRequestConfiguration : IEntityTypeConfiguration<PasswordResetRequest>
    {
        public void Configure(EntityTypeBuilder<PasswordResetRequest> builder)
        {
            builder.Property(x => x.RequestedUsername)
                .IsRequired()
                .HasMaxLength(100);

            builder.Property(x => x.RequestedName)
                .IsRequired()
                .HasMaxLength(150);

            builder.Property(x => x.RequestedPhone)
                .IsRequired()
                .HasMaxLength(30);

            builder.Property(x => x.Status)
                .IsRequired()
                .HasMaxLength(20)
                .HasDefaultValue("Pending");

            builder.Property(x => x.AdminNote)
                .HasMaxLength(500);
        }
    }
}
