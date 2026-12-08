using System.Text.Json;
using MacroCounter.Api.Tests.Infrastructure;
using Npgsql;

namespace MacroCounter.Api.Tests.Database;

/// <summary>
/// Feature 009 T005: the MealEntries migration moves each entry's food into an <c>items</c> array, keeps the previous
/// app version working while it is still deployed (the expand window, research R4), and refuses to go back down once a
/// meal holds more than one food. It migrates down and up, so it has a database of its own.
/// </summary>
[Collection("PostgresMigrations")]
public class MealEntriesMigrationTests(PostgresFixture db) : IAsyncLifetime
{
    private const string Before = "20261120200910_CalorieGoals";
    private const string CheckViolation = "23514";
    private const string NotNullViolation = "23502";

    private Guid _user;

    public async Task InitializeAsync()
    {
        await db.ResetAsync(); // other suites leave meals of several foods, which Down refuses to undo
        await db.MigrateToAsync(Before);
        await db.ResetAsync();
        _user = await Sql.InsertUser(db.AdminConnectionString, "alice");
    }

    public Task DisposeAsync() => db.MigrateToAsync();

    // The previous version's SQL, copied from SyncStore at the base commit (9dc508b), so the expand window is tested
    // against exactly what the running app sends while it is still deployed.
    private const string OldInsert = """
        insert into macro_data.log_entries (user_id, id, created_at, effective_at, schema_version, revision, day_key, logged_at,
            name, quantity_amount, quantity_unit, kcal, protein_g, carbs_g, fat_g, source, saved_food_id, meal_category, version_id, restored_at)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
        """;

    private const string OldUpdate = """
        update macro_data.log_entries set created_at = $3, effective_at = $4, schema_version = $5, revision = $6, deleted_at = null,
            day_key = $7, logged_at = $8, name = $9, quantity_amount = $10, quantity_unit = $11, kcal = $12, protein_g = $13,
            carbs_g = $14, fat_g = $15, source = $16, saved_food_id = $17, meal_category = $18, version_id = $19, restored_at = $20
        where user_id = $1 and id = $2
        """;

    private const string OldDelete = """
        update macro_data.log_entries set deleted_at = $3, effective_at = $3, revision = $4, day_key = null, logged_at = null,
            name = null, quantity_amount = null, quantity_unit = null, kcal = null, protein_g = null, carbs_g = null, fat_g = null,
            source = null, saved_food_id = null, meal_category = null, version_id = null
        where user_id = $1 and id = $2
        """;

    private const string OldVersionInsert = """
        insert into macro_data.entry_versions (user_id, id, entry_id, change_type, replaced_at, created_at, effective_at, schema_version,
            revision, day_key, logged_at, name, quantity_amount, quantity_unit, kcal, protein_g, carbs_g, fat_g, source,
            saved_food_id, meal_category, restored_at)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
        on conflict (user_id, id) do nothing
        """;

    private static readonly DateTimeOffset At = new(2026, 11, 4, 8, 0, 0, TimeSpan.Zero);

    private async Task Positional(string sql, params object?[] values)
    {
        await using var connection = await PostgresFixture.Open(db.AdminConnectionString);
        await using var command = new NpgsqlCommand(sql, connection);
        foreach (var value in values) command.Parameters.Add(new NpgsqlParameter { Value = value ?? DBNull.Value });
        await command.ExecuteNonQueryAsync();
    }

    private Task OldEntry(Guid id, string name, double amount, double kcal, Guid? savedFoodId = null, string? meal = "lunch",
        bool insert = true, long revision = 1) =>
        Positional(insert ? OldInsert : OldUpdate, _user, id, At, At, 1, revision, new DateOnly(2026, 11, 4), At, name, amount, "g",
            kcal, 2.5, 30.25, 1.125, "ai", savedFoodId, meal, Guid.NewGuid(), null);

    private Task OldVersion(Guid id, Guid entryId, string name, double amount) =>
        Positional(OldVersionInsert, _user, id, entryId, "edit", At, At, At, 1, 5, new DateOnly(2026, 11, 4), At, name, amount, "ml",
            153.37, 9.125, 18, 3.5, "manual", null, null, null);

    private Task<T> Scalar<T>(string sql, params (string, object?)[] parameters) => Sql.Scalar<T>(db.AdminConnectionString, sql, parameters);

    private async Task<JsonElement> Items(string table, Guid id) =>
        JsonDocument.Parse(await Scalar<string>($"select items::text from macro_data.{table} where id = @i", ("i", id))).RootElement;

    private static void AssertOneItem(JsonElement items, string name, double amount, string unit, double kcal, string source, Guid? savedFoodId)
    {
        var item = Assert.Single(items.EnumerateArray());
        Assert.Equal(["macros", "name", "quantity", "savedFoodId", "source"], item.EnumerateObject().Select(p => p.Name).Order());
        Assert.Equal(name, item.GetProperty("name").GetString());
        Assert.Equal(amount, item.GetProperty("quantity").GetProperty("amount").GetDouble());
        Assert.Equal(unit, item.GetProperty("quantity").GetProperty("unit").GetString());
        Assert.Equal(kcal, item.GetProperty("macros").GetProperty("kcal").GetDouble());
        Assert.Equal(source, item.GetProperty("source").GetString());
        if (savedFoodId is null) Assert.Equal(JsonValueKind.Null, item.GetProperty("savedFoodId").ValueKind);
        else Assert.Equal(savedFoodId, item.GetProperty("savedFoodId").GetGuid());
    }

    [Fact]
    public async Task Up_moves_each_live_entry_and_version_into_a_one_item_meal_without_touching_its_revision()
    {
        var entry = Guid.NewGuid();
        var food = Guid.NewGuid();
        var version = Guid.NewGuid();
        await OldEntry(entry, "Chicken noodle soup", 360.5, 153.37, food, revision: 7);
        await OldVersion(version, entry, "Toast", 56);
        var effectiveBefore = await Scalar<DateTime>("select effective_at from macro_data.log_entries where id = @i", ("i", entry));

        await db.MigrateToAsync();

        AssertOneItem(await Items("log_entries", entry), "Chicken noodle soup", 360.5, "g", 153.37, "ai", food);
        AssertOneItem(await Items("entry_versions", version), "Toast", 56, "ml", 153.37, "manual", null);
        Assert.Equal(1.125, (await Items("log_entries", entry))[0].GetProperty("macros").GetProperty("fatG").GetDouble());
        Assert.Equal(2, await Scalar<int>("select schema_version from macro_data.log_entries where id = @i", ("i", entry)));
        Assert.Equal(2, await Scalar<int>("select schema_version from macro_data.entry_versions where id = @i", ("i", version)));
        Assert.Equal(7L, await Scalar<long>("select revision from macro_data.log_entries where id = @i", ("i", entry)));
        Assert.Equal(5L, await Scalar<long>("select revision from macro_data.entry_versions where id = @i", ("i", version)));
        Assert.Equal(effectiveBefore, await Scalar<DateTime>("select effective_at from macro_data.log_entries where id = @i", ("i", entry)));
    }

    [Fact]
    public async Task Tombstones_keep_items_null()
    {
        var entry = Guid.NewGuid();
        await OldEntry(entry, "Banana", 120, 107);
        await Positional(OldDelete, _user, entry, At.AddHours(1), 2L);

        await db.MigrateToAsync();

        Assert.True(await Scalar<bool>("select items is null from macro_data.log_entries where id = @i", ("i", entry)));
    }

    private const string NewInsert = """
        insert into macro_data.log_entries (user_id, id, created_at, effective_at, schema_version, revision, day_key, logged_at,
            name, meal_category, version_id, items)
        values (@u, gen_random_uuid(), now(), now(), 2, 1, '2026-11-04', now(), 'Meal', 'lunch', gen_random_uuid(), @items::jsonb)
        """;

    private static string ItemsOf(int count) => JsonSerializer.Serialize(Enumerable.Range(1, count).Select(n => new
    {
        name = $"Food {n}",
        quantity = new { amount = 1, unit = "g" },
        macros = new { kcal = 1, proteinG = 1, carbsG = 1, fatG = 1 },
        source = "manual",
        savedFoodId = (Guid?)null,
    }));

    [Theory]
    [InlineData(1)]
    [InlineData(30)]
    public async Task A_meal_of_1_to_30_items_is_stored(int count)
    {
        await db.MigrateToAsync();

        await Sql.Execute(db.AdminConnectionString, NewInsert, ("u", _user), ("items", ItemsOf(count)));
    }

    [Theory]
    [InlineData("[]")]
    [InlineData("31")]
    [InlineData("{\"name\": \"Banana\"}")]
    [InlineData("\"Banana\"")]
    public async Task Items_that_are_not_an_array_of_1_to_30_are_rejected(string items)
    {
        await db.MigrateToAsync();
        if (items == "31") items = ItemsOf(31);

        var error = await Assert.ThrowsAsync<PostgresException>(() =>
            Sql.Execute(db.AdminConnectionString, NewInsert, ("u", _user), ("items", items)));
        Assert.Equal(CheckViolation, error.SqlState);
    }

    [Fact]
    public async Task A_live_entry_without_items_is_rejected()
    {
        await db.MigrateToAsync();

        var error = await Assert.ThrowsAsync<PostgresException>(() => Sql.Execute(db.AdminConnectionString, """
            insert into macro_data.log_entries (user_id, id, created_at, effective_at, schema_version, revision, day_key, logged_at,
                name, version_id)
            values (@u, gen_random_uuid(), now(), now(), 2, 1, '2026-11-04', now(), 'Meal', gen_random_uuid())
            """, ("u", _user)));
        Assert.Equal(CheckViolation, error.SqlState);
    }

    [Fact]
    public async Task A_version_without_items_is_rejected()
    {
        await db.MigrateToAsync();

        var error = await Assert.ThrowsAsync<PostgresException>(() => Sql.Execute(db.AdminConnectionString, """
            insert into macro_data.entry_versions (user_id, id, entry_id, change_type, replaced_at, created_at, effective_at,
                schema_version, revision, day_key, logged_at, name)
            values (@u, gen_random_uuid(), gen_random_uuid(), 'edit', now(), now(), now(), 2, 1, '2026-11-04', now(), 'Meal')
            """, ("u", _user)));
        Assert.Equal(NotNullViolation, error.SqlState);
    }

    [Fact]
    public async Task The_previous_versions_writes_still_work_during_the_expand_window()
    {
        await db.MigrateToAsync();
        var entry = Guid.NewGuid();
        var version = Guid.NewGuid();

        await OldEntry(entry, "Banana", 120, 107);
        AssertOneItem(await Items("log_entries", entry), "Banana", 120, "g", 107, "ai", null);

        // An edit by the old app must replace the meal, not leave the food it had before.
        await OldEntry(entry, "Banana", 200, 178, insert: false, revision: 2);
        AssertOneItem(await Items("log_entries", entry), "Banana", 200, "g", 178, "ai", null);
        Assert.Equal(2, await Scalar<int>("select schema_version from macro_data.log_entries where id = @i", ("i", entry)));

        await OldVersion(version, entry, "Banana", 120);
        AssertOneItem(await Items("entry_versions", version), "Banana", 120, "ml", 153.37, "manual", null);

        // A delete by the old app leaves a tombstone, so the food must go with it.
        await Positional(OldDelete, _user, entry, At.AddHours(2), 3L);
        Assert.True(await Scalar<bool>("select items is null from macro_data.log_entries where id = @i", ("i", entry)));
    }

    [Fact]
    public async Task A_new_write_is_never_rebuilt_from_the_old_columns()
    {
        var entry = Guid.NewGuid();
        await OldEntry(entry, "Banana", 120, 107);
        await db.MigrateToAsync();

        // What the new app does: write items and clear the old columns, then bump the revision as a losing push would.
        await Sql.Execute(db.AdminConnectionString, """
            update macro_data.log_entries set items = @items::jsonb, name = 'Meal', quantity_amount = null, quantity_unit = null,
                kcal = null, protein_g = null, carbs_g = null, fat_g = null, source = null, saved_food_id = null
            where id = @i
            """, ("i", entry), ("items", ItemsOf(2)));
        await Sql.Execute(db.AdminConnectionString, "update macro_data.log_entries set revision = 9 where id = @i", ("i", entry));

        Assert.Equal(2, (await Items("log_entries", entry)).GetArrayLength());
    }

    [Fact]
    public async Task Down_refuses_while_any_meal_holds_more_than_one_food()
    {
        await db.MigrateToAsync();
        await Sql.Execute(db.AdminConnectionString, NewInsert, ("u", _user), ("items", ItemsOf(2)));

        await Assert.ThrowsAsync<PostgresException>(() => db.MigrateToAsync(Before));

        Assert.Equal(1L, await Scalar<long>("select count(*) from macro_data.log_entries where jsonb_array_length(items) = 2"));
    }

    [Fact]
    public async Task Down_restores_the_old_columns_from_one_item_meals()
    {
        await db.MigrateToAsync();
        var entry = Guid.NewGuid();
        await Sql.Execute(db.AdminConnectionString, """
            insert into macro_data.log_entries (user_id, id, created_at, effective_at, schema_version, revision, day_key, logged_at,
                name, meal_category, version_id, items)
            values (@u, @i, now(), now(), 2, 1, '2026-11-04', now(), 'Banana', 'lunch', gen_random_uuid(), @items::jsonb)
            """, ("u", _user), ("i", entry), ("items", """
            [{"name": "Banana", "quantity": {"amount": 120.5, "unit": "g"},
              "macros": {"kcal": 107.25, "proteinG": 1.3, "carbsG": 27.5, "fatG": 0.4}, "source": "ai-edited", "savedFoodId": null}]
            """));

        await db.MigrateToAsync(Before);

        Assert.Equal(120.5, await Scalar<double>("select quantity_amount from macro_data.log_entries where id = @i", ("i", entry)));
        Assert.Equal(107.25, await Scalar<double>("select kcal from macro_data.log_entries where id = @i", ("i", entry)));
        Assert.Equal("ai-edited", await Scalar<string>("select source from macro_data.log_entries where id = @i", ("i", entry)));
        Assert.Equal(1, await Scalar<int>("select schema_version from macro_data.log_entries where id = @i", ("i", entry)));
        Assert.Equal(0L, await Scalar<long>(
            "select count(*) from information_schema.columns where table_schema = 'macro_data' and column_name = 'items'"));
        Assert.Equal(0L, await Scalar<long>("select count(*) from pg_proc where proname = 'entry_items_from_legacy'"));
    }

    [Fact]
    public async Task Grants_are_unchanged()
    {
        await db.MigrateToAsync();
        await using var admin = await PostgresFixture.Open(db.AdminConnectionString);
        await using (var grant = new NpgsqlCommand("select macro_admin.grant_app_role(@role)", admin))
        {
            grant.Parameters.AddWithValue("role", db.AppRole);
            await grant.ExecuteNonQueryAsync();
        }

        Assert.Equal(0L, await Scalar<long>("""
            select count(*) from information_schema.role_table_grants
            where grantee = @r and table_schema = 'macro_data' and privilege_type in ('DELETE', 'TRUNCATE')
            """, ("r", db.AppRole)));
        Assert.Equal(["INSERT", "SELECT"], (await Sql.Scalar<string>(db.AdminConnectionString, """
            select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
            where grantee = @r and table_schema = 'macro_data' and table_name = 'entry_versions'
            """, ("r", db.AppRole))).Split(','));
    }
}
