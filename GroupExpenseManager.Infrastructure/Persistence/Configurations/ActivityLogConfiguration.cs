using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace GroupExpenseManager.Infrastructure.Persistence.Configurations
{
    public class ActivityLogConfiguration : IEntityTypeConfiguration<ActivityLog>
    {
        public void Configure(EntityTypeBuilder<ActivityLog> builder)
        {
            builder.Property(x => x.ActorUsername)
                .IsRequired()
                .HasMaxLength(100);

            builder.Property(x => x.Action)
                .IsRequired()
                .HasMaxLength(80);

            builder.Property(x => x.TargetType)
                .IsRequired()
                .HasMaxLength(50);

            builder.Property(x => x.TargetId)
                .HasMaxLength(100);

            builder.Property(x => x.Detail)
                .HasMaxLength(1000);

            builder.HasIndex(x => x.CreatedAt);
        }
    }
}
