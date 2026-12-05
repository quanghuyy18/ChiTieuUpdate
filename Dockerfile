# Build stage
FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

COPY GroupExpenseManager.sln ./
COPY GroupExpenseManager.Domain/GroupExpenseManager.Domain.csproj GroupExpenseManager.Domain/
COPY GroupExpenseManager.Application/GroupExpenseManager.Application.csproj GroupExpenseManager.Application/
COPY GroupExpenseManager.Infrastructure/GroupExpenseManager.Infrastructure.csproj GroupExpenseManager.Infrastructure/
COPY GroupExpenseManager.Api/GroupExpenseManager.Api.csproj GroupExpenseManager.Api/

RUN dotnet restore GroupExpenseManager.Api/GroupExpenseManager.Api.csproj

COPY . .
RUN dotnet publish GroupExpenseManager.Api/GroupExpenseManager.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

# Runtime stage
FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS final
WORKDIR /app

ENV DOTNET_RUNNING_IN_CONTAINER=true
ENV ASPNETCORE_ENVIRONMENT=Production

COPY --from=build /app/publish .

EXPOSE 8080
ENTRYPOINT ["sh", "-c", "ASPNETCORE_URLS=http://0.0.0.0:${PORT:-8080} dotnet GroupExpenseManager.Api.dll"]
