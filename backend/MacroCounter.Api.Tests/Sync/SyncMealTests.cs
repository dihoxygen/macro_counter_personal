using System.Text.Json;
using MacroCounter.Api.Tests.Endpoints;
using MacroCounter.Api.Tests.Infrastructure;
using static MacroCounter.Api.Tests.Sync.SyncTestData;

namespace MacroCounter.Api.Tests.Sync;

/// <summary>
/// Feature 009 T007 and T008: a meal is one entry whose foods travel in <c>items</c>. It syncs, conflicts, is deleted and is
/// restored as one record, so no device ever sees a meal with only some of its foods (FR-018).
/// </summary>
[Collection("Postgres")]
public class SyncMealTests(PostgresFixture db) : IAsyncLifetime
{
    private ApiFactory _factory = null!;
    private AuthClient _client = null!;

    private DateTimeOffset Now => _factory.Clock.GetUtcNow();

    public async Task InitializeAsync()
    {
        await db.ResetAsync();
        _factory = new ApiFactory(db, apiKey: null);
        (_client, _) = await TestUsers.ActivateAsync(db, _factory, "alice");
        await _client.AcknowledgeAsync();
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    // The contract's example meal (009 spec User Story 1): 540 kcal, 12 g protein. Chips carry a full-precision value.
    private static readonly IReadOnlyList<object> Lunch =
    [
        Item("Chips", 30, 150.37, proteinG: 2),
        Item("Dip", 40, 60, proteinG: 1, source: "ai-edited"),
        Item("Ham sandwich", 1, 329.63, unit: "serving", proteinG: 9, source: "ai"),
    ];

    private static string[] Names(JsonElement record) =>
        [.. record.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("name").GetString()!)];

    private Task<string?> StoredItems(string table, Guid id) => Sql.Scalar<string?>(db.AdminConnectionString,
        $"select items::text from macro_data.{table} where id = @i", ("i", id));

    [Fact]
    public async Task A_meal_round_trips_with_its_items_in_order_and_full_precision()
    {
        var id = Guid.NewGuid();

        await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now, name: "Chips, dip, ham sandwich", meal: "lunch", items: Lunch)));

        var record = (await _client.PullAllAsync()).Find("entry", id)!.Value.GetProperty("record");
        Assert.Equal(2, record.GetProperty("schemaVersion").GetInt32());
        Assert.Equal("Chips, dip, ham sandwich", record.GetProperty("name").GetString());
        Assert.Equal(["Chips", "Dip", "Ham sandwich"], Names(record));
        Assert.Equal(150.37, record.FirstItem().GetProperty("macros").GetProperty("kcal").GetDouble());
        Assert.Equal("serving", record.GetProperty("items")[2].GetProperty("quantity").GetProperty("unit").GetString());
        Assert.Equal("ai-edited", record.GetProperty("items")[1].GetProperty("source").GetString());
        Assert.False(record.TryGetProperty("quantity", out _));
        Assert.False(record.TryGetProperty("macros", out _));
    }

    [Fact]
    public async Task A_v1_push_is_stored_as_a_one_item_meal_and_pulled_back_as_v2()
    {
        var id = Guid.NewGuid();

        await _client.PushAsync(Now, Upsert("entry", id, EntryV1(id, Now, amount: 250, name: "Oats", kcal: 153.37)));

        var record = (await _client.PullAllAsync()).Find("entry", id)!.Value.GetProperty("record");
        Assert.Equal(2, record.GetProperty("schemaVersion").GetInt32());
        Assert.Equal("Oats", record.GetProperty("name").GetString());
        Assert.Equal(["Oats"], Names(record));
        Assert.Equal(250, record.FirstItem().GetProperty("quantity").GetProperty("amount").GetDouble());
        Assert.Equal(153.37, record.FirstItem().GetProperty("macros").GetProperty("kcal").GetDouble());
        Assert.Equal(2, await Sql.Scalar<int>(db.AdminConnectionString, "select schema_version from macro_data.log_entries where id = @i", ("i", id)));
    }

    [Fact]
    public async Task Pull_never_returns_a_v1_entry_or_version()
    {
        var (entry, version) = (Guid.NewGuid(), Guid.NewGuid());
        var v1Version = new Dictionary<string, object?>((Dictionary<string, object?>)Version(version, entry, Now, Now))
        {
            ["schemaVersion"] = 1,
            ["quantity"] = new { amount = 100, unit = "g" },
            ["macros"] = new { kcal = 90, proteinG = 1, carbsG = 20, fatG = 0.3 },
            ["source"] = "manual",
            ["savedFoodId"] = null,
        };
        v1Version.Remove("items");

        await _client.PushAsync(Now, Upsert("entry", entry, EntryV1(entry, Now)), Insert(version, v1Version));

        var pulled = (await _client.PullAllAsync()).Where(c => c.GetProperty("type").GetString() is "entry" or "version").ToList();
        Assert.Equal(2, pulled.Count);
        Assert.All(pulled, change =>
        {
            var record = change.GetProperty("record");
            Assert.Equal(2, record.GetProperty("schemaVersion").GetInt32());
            Assert.Single(record.GetProperty("items").EnumerateArray());
            Assert.False(record.TryGetProperty("quantity", out _));
        });
    }

    [Fact]
    public async Task Each_items_saved_food_link_to_an_alias_is_stored_with_the_canonical_id()
    {
        var (first, second, unknown) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await _client.PushAsync(Now, Upsert("food", first, Food(first, Now.AddMinutes(-5))));
        await _client.PushAsync(Now, Upsert("food", second, Food(second, Now.AddMinutes(-4))));
        var (entry, state) = (Guid.NewGuid(), Guid.NewGuid());
        IReadOnlyList<object> items = [Item("Granola"), Item("Greek yogurt", savedFoodId: second), Item("Honey", savedFoodId: unknown)];

        await _client.PushAsync(Now,
            Upsert("entry", entry, Entry(entry, Now, items: items)),
            Insert(state, Version(state, Guid.NewGuid(), Now, Now, items: items)));

        foreach (var (table, id) in new[] { ("log_entries", entry), ("entry_versions", state) })
        {
            var stored = JsonDocument.Parse((await StoredItems(table, id))!).RootElement;
            Assert.Equal(JsonValueKind.Null, stored[0].GetProperty("savedFoodId").ValueKind);
            Assert.Equal(first, stored[1].GetProperty("savedFoodId").GetGuid());
            Assert.Equal(unknown, stored[2].GetProperty("savedFoodId").GetGuid());
        }
    }

    [Fact]
    public async Task A_delete_scrubs_the_items_from_the_tombstone_and_keeps_them_in_the_version()
    {
        var id = Guid.NewGuid();
        await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now.AddMinutes(-10), items: Lunch)));

        await _client.PushAsync(Now, Delete(id, Now.AddMinutes(-5)));

        Assert.Null(await StoredItems("log_entries", id));
        Assert.Equal(0L, await Sql.Scalar<long>(db.AdminConnectionString, """
            select count(*) from macro_data.log_entries where id = @i and (kcal is not null or quantity_amount is not null or source is not null)
            """, ("i", id)));
        Assert.Equal(3, await Sql.Scalar<int>(db.AdminConnectionString,
            "select jsonb_array_length(items) from macro_data.entry_versions where entry_id = @i and change_type = 'delete'", ("i", id)));
    }

    [Fact]
    public async Task A_write_clears_the_columns_the_previous_version_used()
    {
        var id = Guid.NewGuid();

        await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now, items: Lunch)));

        Assert.Equal(1L, await Sql.Scalar<long>(db.AdminConnectionString, """
            select count(*) from macro_data.log_entries where id = @i and quantity_amount is null and quantity_unit is null and kcal is null
                and protein_g is null and carbs_g is null and fat_g is null and source is null and saved_food_id is null
            """, ("i", id)));
    }

    [Fact]
    public async Task Edits_to_different_foods_of_one_meal_never_mix_the_later_edit_wins_whole()
    {
        var id = Guid.NewGuid();
        var original = Guid.NewGuid();
        await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now.AddMinutes(-10), versionId: original, items: Lunch)));
        var (phone, laptop) = (Guid.NewGuid(), Guid.NewGuid());
        // The phone halves the chips; the laptop, a minute later, drops the dip. Neither has seen the other.
        IReadOnlyList<object> halfChips = [Item("Chips", 15, 75.185, proteinG: 1), Lunch[1], Lunch[2]];
        IReadOnlyList<object> noDip = [Lunch[0], Lunch[2]];

        await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now.AddMinutes(-5), versionId: phone, items: halfChips)));
        var push = await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now.AddMinutes(-2), versionId: laptop, items: noDip)));

        Assert.Equal(["applied"], push.Statuses());
        var record = (await _client.PullAllAsync()).Find("entry", id)!.Value.GetProperty("record");
        Assert.Equal(["Chips", "Ham sandwich"], Names(record));
        Assert.Equal(30, record.FirstItem().GetProperty("quantity").GetProperty("amount").GetDouble());
        var replaced = JsonDocument.Parse((await StoredItems("entry_versions", phone))!).RootElement;
        Assert.Equal(15, replaced[0].GetProperty("quantity").GetProperty("amount").GetDouble());
        Assert.Equal(3, replaced.GetArrayLength());
    }

    [Fact]
    public async Task A_losing_edit_is_kept_as_an_edit_version_with_all_its_foods()
    {
        var id = Guid.NewGuid();
        await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now.AddMinutes(-1), items: Lunch)));
        var stale = Guid.NewGuid();

        var push = await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now.AddMinutes(-5), versionId: stale, items: [Lunch[2]])));

        Assert.Equal(["superseded"], push.Statuses());
        Assert.Equal(3, JsonDocument.Parse((await StoredItems("log_entries", id))!).RootElement.GetArrayLength());
        Assert.Equal(["Ham sandwich"], Names(JsonDocument.Parse($$"""{"items": {{await StoredItems("entry_versions", stale)}}}""").RootElement));
    }

    [Fact]
    public async Task A_restore_brings_back_the_whole_meal()
    {
        var id = Guid.NewGuid();
        await _client.PushAsync(Now, Upsert("entry", id, Entry(id, Now.AddMinutes(-10), items: Lunch)));
        await _client.PushAsync(Now, Delete(id, Now.AddMinutes(-5)));

        var push = await _client.PushAsync(Now, Restore(id, Entry(id, Now.AddMinutes(-2), items: Lunch)));

        Assert.Equal(["applied"], push.Statuses());
        var record = (await _client.PullAllAsync()).Find("entry", id)!.Value.GetProperty("record");
        Assert.Equal(["Chips", "Dip", "Ham sandwich"], Names(record));
        Assert.Equal(JsonValueKind.String, record.GetProperty("restoredAt").ValueKind);
    }
}
