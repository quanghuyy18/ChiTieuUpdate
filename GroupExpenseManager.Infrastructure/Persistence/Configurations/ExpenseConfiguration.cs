using GroupExpenseManager.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace GroupExpenseManager.Infrastructure.Persistence.Configurations
{
    public class ExpenseConfiguration : IEntityTypeConfiguration<Expense>
    {
        public void Configure(EntityTypeBuilder<Expense> builder)
        {
            builder.Property(x => x.Amount)
                .HasColumnType("decimal(18,2)");

            builder.Property(x => x.ImagePath)
                .HasMaxLength(500);

            builder.Property(x => x.DeleteReason)
                .HasMaxLength(500);

            builder.Property(x => x.UpdatedByName)
                .HasMaxLength(150);

            builder.Property(x => x.LastEditNote)
                .HasMaxLength(1000);
        }
    }
}
