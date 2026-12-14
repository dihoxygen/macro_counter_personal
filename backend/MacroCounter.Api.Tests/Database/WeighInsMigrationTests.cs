using MacroCounter.Api.Tests.Infrastructure;
using Npgsql;

namespace MacroCounter.Api.Tests.Database;

/// <summary>Feature 011: the weigh-in and settings tables enforce data-model.md themselves, and the app role is scoped to one user.</summary>
[Collection("Postgres")]
public class WeighInsMigrationTests(PostgresFixture db) : IAsyncLifetime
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

    private Task WeighIn(object? amount, object? unit, string day = "2026-11-04", bool deleted = false) =>
        Sql.Execute(db.AdminConnectionString, """
            insert into macro_data.weigh_ins (user_id, id, created_at, effective_at, schema_version, revision, deleted_at,
                day_key, weighed_at, amount, unit)
            values (@u, gen_random_uuid(), now(), now(), 1, 1, case when @x then now() end,
                case when @x then null else @d::date end, case when @x then null else now() end, @a, @n)
            """, ("u", _user), ("x", deleted), ("d", day), ("a", amount ?? DBNull.Value), ("n", unit ?? DBNull.Value));

    private static async Task AssertFails(string state, Func<Task> insert)
    {
        var error = await Assert.ThrowsAsync<PostgresException>(insert);
        Assert.Equal(state, error.SqlState);
    }

    [Theory]
    [InlineData(19.9d, "lb")]
    [InlineData(700.1d, "lb")]
    [InlineData(0d, "lb")]
    [InlineData(9d, "kg")]
    [InlineData(317.6d, "kg")]
    [InlineData(70d, "st")]
    [InlineData(80d, null)]
    [InlineData(null, "kg")]
    public async Task A_weight_outside_its_units_bounds_is_rejected(double? amount, string? unit)
    {
        await AssertFails(CheckViolation, () => WeighIn(amount, unit));
    }

    [Theory]
    [InlineData(20d, "lb")]
    [InlineData(177.3d, "lb")]
    [InlineData(700d, "lb")]
    [InlineData(9.0718474d, "kg")]
    [InlineData(317.514659d, "kg")]
    public async Task A_weight_within_its_units_bounds_is_stored(double amount, string unit)
    {
        await WeighIn(amount, unit);

        Assert.Equal(1L, await Sql.Scalar<long>(db.AdminConnectionString, "select count(*) from macro_data.weigh_ins"));
    }

    [Fact]
    public async Task A_tombstone_keeps_no_weight()
    {
        await WeighIn(null, null, deleted: true);
        await AssertFails(CheckViolation, () => WeighIn(177.3d, "lb", deleted: true));
    }

    [Fact]
    public async Task One_live_weigh_in_per_user_per_day_and_tombstones_do_not_count()
    {
        await WeighIn(177.3d, "lb");
        await WeighIn(null, null, deleted: true);
        await WeighIn(null, null, deleted: true);

        await AssertFails(UniqueViolation, () => WeighIn(176d, "lb"));
        await WeighIn(176d, "lb", "2026-11-05");
    }

    [Fact]
    public async Task Settings_are_one_row_per_user_with_a_known_unit()
    {
        Task Insert(string unit) => Sql.Execute(db.AdminConnectionString, """
            insert into macro_data.user_settings (user_id, id, created_at, effective_at, schema_version, revision, weight_unit)
            values (@u, gen_random_uuid(), now(), now(), 1, 1, @w)
            """, ("u", _user), ("w", unit));

        await AssertFails(CheckViolation, () => Insert("st"));
        await Insert("kg");
        await AssertFails(UniqueViolation, () => Insert("lb"));
    }

    [Theory]
    [InlineData("""
        insert into macro_data.weigh_ins (user_id, id, created_at, effective_at, schema_version, revision, day_key, weighed_at, amount, unit)
        values (@b, gen_random_uuid(), now(), now(), 1, 1, '2026-11-04', now(), 177.3, 'lb');
        """)]
    [InlineData("""
        insert into macro_data.user_settings (user_id, id, created_at, effective_at, schema_version, revision, weight_unit)
        values (@b, gen_random_uuid(), now(), now(), 1, 1, 'kg');
        """)]
    [InlineData("insert into macro_data.weigh_in_aliases (user_id, alias_id, canonical_id) values (@b, gen_random_uuid(), gen_random_uuid());")]
    public async Task The_app_role_cannot_write_for_another_user(string insert)
    {
        var bob = await Sql.InsertUser(db.AdminConnectionString, "bob");
        var code = await Sql.FailureCode(db.AppConnectionString, $"""
            begin;
            select set_config('macro.user_id', @u, true);
            {insert}
            commit;
            """, ("u", _user.ToString()), ("b", bob));
        Assert.Equal(InsufficientPrivilege, code);
    }
}
