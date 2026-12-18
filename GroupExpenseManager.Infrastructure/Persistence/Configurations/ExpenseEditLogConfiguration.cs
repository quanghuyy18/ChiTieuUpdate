using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace GroupExpenseManager.Infrastructure.Persistence.Configurations
{
    public class ExpenseEditLogConfiguration : IEntityTypeConfiguration<ExpenseEditLog>
    {
        public void Configure(EntityTypeBuilder<ExpenseEditLog> builder)
        {
            builder.Property(x => x.EditedByName)
                .IsRequired()
                .HasMaxLength(150);

            builder.Property(x => x.EditedByUsername)
                .IsRequired()
                .HasMaxLength(100);

            builder.Property(x => x.EditReason)
                .HasMaxLength(500);

            builder.Property(x => x.PreviousSummary)
                .IsRequired()
                .HasMaxLength(2000);

            builder.Property(x => x.NewSummary)
                .IsRequired()
                .HasMaxLength(2000);

            builder.HasOne(x => x.Expense)
                .WithMany(e => e.EditLogs)
                .HasForeignKey(x => x.ExpenseId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.HasIndex(x => new { x.ExpenseId, x.EditedAt });
        }
    }
}
