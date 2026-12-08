using MacroCounter.Api.Tests.Infrastructure;
using Npgsql;

namespace MacroCounter.Api.Tests.Database;

/// <summary>Feature 008: the calorie goal tables enforce data-model.md themselves, and the app role is scoped to one user.</summary>
[Collection("Postgres")]
public class CalorieGoalsMigrationTests(PostgresFixture db) : IAsyncLifetime
{
    private const string CheckViolation = "23514";
    private const string UniqueViolation = "23505";
    private const string InsufficientPrivilege = "42501";

    private Guid _user;

    public async Task InitializeAsync()
    {
        await db.ResetAsync();
        _user = await Sql.InsertUser(db.AdminConnectionString, "alice");
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private Task Goal(object? kcal, string day = "2026-11-04") => Sql.Execute(db.AdminConnectionString, """
        insert into macro_data.calorie_goals (user_id, id, created_at, effective_at, schema_version, revision, effective_from, kcal)
        values (@u, gen_random_uuid(), now(), now(), 1, 1, @d::date, @k)
        """, ("u", _user), ("d", day), ("k", kcal ?? DBNull.Value));

    [Theory]
    [InlineData(0d)]
    [InlineData(-1d)]
    [InlineData(20000.01d)]
    public async Task Kcal_outside_the_bounds_is_rejected(double kcal)
    {
        var error = await Assert.ThrowsAsync<PostgresException>(() => Goal(kcal));
        Assert.Equal(CheckViolation, error.SqlState);
    }

    [Theory]
    [InlineData(1d)]
    [InlineData(2150.5d)]
    [InlineData(20000d)]
    [InlineData(null)]
    public async Task Kcal_within_the_bounds_or_null_is_stored(double? kcal)
    {
        await Goal(kcal);

        Assert.Equal(1L, await Sql.Scalar<long>(db.AdminConnectionString, "select count(*) from macro_data.calorie_goals"));
    }

    [Fact]
    public async Task One_goal_per_user_per_day()
    {
        await Goal(2000d);

        var error = await Assert.ThrowsAsync<PostgresException>(() => Goal(1800d));
        Assert.Equal(UniqueViolation, error.SqlState);
        await Goal(1800d, "2026-11-05");
    }

    [Fact]
    public async Task The_app_role_cannot_write_a_calorie_goal_for_another_user()
    {
        var bob = await Sql.InsertUser(db.AdminConnectionString, "bob");
        var code = await Sql.FailureCode(db.AppConnectionString, """
            begin;
            select set_config('macro.user_id', @u, true);
            insert into macro_data.calorie_goals (user_id, id, created_at, effective_at, schema_version, revision, effective_from, kcal)
            values (@b, gen_random_uuid(), now(), now(), 1, 1, '2026-11-04', 2000);
            commit;
            """, ("u", _user.ToString()), ("b", bob));
        Assert.Equal(InsufficientPrivilege, code);
    }
}
