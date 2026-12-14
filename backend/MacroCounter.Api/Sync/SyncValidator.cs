using System.Text.Json;
using MacroCounter.Api.Audit;

namespace MacroCounter.Api.Sync;

public sealed record InvalidChange(int Index, string Reason);

/// <summary>A change that passed validation, with its record parsed.</summary>
public sealed record ValidChange(int Index, SyncChange Change, object? Record);

public sealed record SyncValidation(IReadOnlyList<ValidChange> Changes, IReadOnlyList<InvalidChange> Invalid, bool TooMany);

/// <summary>
/// Checks a whole push against data-model.md "Validation bounds", the same bounds the device checks before pushing
/// (R6). These are looser than the AI limits on purpose: sync must not reject what a user already saved. Failures
/// carry only an index and a fixed code, never a field value (FR-015).
/// </summary>
public static class SyncValidator
{
    public const int MaxChanges = 200;

    /// <summary>Foods, goals, calorie goals, weigh-ins and settings.</summary>
    public const int KnownSchemaVersion = 1;

    /// <summary>Entries and versions are meals since feature 009. A v1 push from a stale tab is still accepted, then converted.</summary>
    public const int EntrySchemaVersion = 2;

    private const int LegacyEntrySchemaVersion = 1;
    private const int MaxItems = 30;

    private const double MaxQuantity = 100_000;
    private const double MaxKcal = 100_000;
    private const double MaxMacro = 10_000;
    private const double MaxCalorieGoal = 20_000;
    private const int MaxNameLength = 120;

    // Feature 011 (data-model.md): 20–700 lb, and the same weights in kilograms. The device's bounds are the same numbers.
    private const double MinPounds = 20;
    private const double MaxPounds = 700;
    private const double MinKilograms = 9.0718474;
    private const double MaxKilograms = 317.514659;

    public static readonly string InvalidRecord = AuditLog.Code(AuditReason.InvalidRecord);
    public static readonly string UnknownSchemaVersion = AuditLog.Code(AuditReason.UnknownSchemaVersion);

    /// <param name="serverNow">The server's time: a weigh-in may be dated at most one day after its UTC date, since the
    /// device's day can be ahead of UTC (research R5). Without it that check is skipped.</param>
    public static SyncValidation Validate(PushRequest request, DateTimeOffset? serverNow = null)
    {
        var latestDay = serverNow is { } now ? DateOnly.FromDateTime(now.UtcDateTime).AddDays(1) : DateOnly.MaxValue;
        if (request.Changes.Count > MaxChanges) return new SyncValidation([], [], TooMany: true);

        var valid = new List<ValidChange>(request.Changes.Count);
        var invalid = new List<InvalidChange>();
        for (var index = 0; index < request.Changes.Count; index++)
        {
            var (record, reason) = Check(request.Changes[index], latestDay);
            if (reason is null) valid.Add(new ValidChange(index, request.Changes[index], record));
            else invalid.Add(new InvalidChange(index, reason));
        }
        return new SyncValidation(valid, invalid, TooMany: false);
    }

    private static (object? Record, string? Reason) Check(SyncChange change, DateOnly latestDay) => (change.Type, change.Op) switch
    {
        ("entry" or "weighIn", "delete") => change.DeletedAt is null ? (null, InvalidRecord) : (null, null),
        ("weighIn", "upsert") => Read<WeighInDto>(change, w => w.Id, w => IsValid(w) && w.DayKey <= latestDay, KnownSchemaVersion),
        ("settings", "upsert") => Read<SettingsDto>(change, s => s.Id, s => IsWeightUnit(s.WeightUnit), KnownSchemaVersion),
        ("entry", "upsert" or "restore") => SchemaVersionOf(change) == LegacyEntrySchemaVersion
            ? Read<LogEntryV1Dto>(change, e => e.Id, IsValid, LegacyEntrySchemaVersion, e => e.ToV2())
            : Read<LogEntryDto>(change, e => e.Id, IsValid, EntrySchemaVersion),
        ("food", "upsert") => Read<SavedFoodDto>(change, f => f.Id, IsValid, KnownSchemaVersion),
        ("goal", "upsert") => Read<ProteinGoalDto>(change, g => g.Id, IsValid, KnownSchemaVersion),
        ("calorieGoal", "upsert") => Read<CalorieGoalDto>(change, g => g.Id, IsValid, KnownSchemaVersion),
        ("version", "insert") => SchemaVersionOf(change) == LegacyEntrySchemaVersion
            ? Read<EntryVersionV1Dto>(change, v => v.Id, IsValid, LegacyEntrySchemaVersion, v => v.ToV2())
            : Read<EntryVersionDto>(change, v => v.Id, IsValid, EntrySchemaVersion),
        _ => (null, InvalidRecord),
    };

    private static int? SchemaVersionOf(SyncChange change) =>
        change.Record is { ValueKind: JsonValueKind.Object } json && json.TryGetProperty("schemaVersion", out var version)
            && version.TryGetInt32(out var number) ? number : null;

    /// <summary>Reads one record of a known schema version and checks it; <paramref name="convert"/> turns a legacy shape into today's.</summary>
    private static (object? Record, string? Reason) Read<T>(SyncChange change, Func<T, Guid> id, Func<T, bool> isValid,
        int schemaVersion, Func<T, object>? convert = null)
        where T : class
    {
        if (change.Record is not { ValueKind: JsonValueKind.Object } json) return (null, InvalidRecord);
        if (SchemaVersionOf(change) is { } number && number != schemaVersion) return (null, UnknownSchemaVersion);

        T? record;
        try
        {
            record = json.Deserialize<T>(SyncJson.Options);
        }
        catch (JsonException)
        {
            return (null, InvalidRecord);
        }
        return record is not null && id(record) == change.Id && isValid(record)
            ? (convert is null ? record : convert(record), null)
            : (null, InvalidRecord);
    }

    private static bool IsValid(LogEntryDto e) => IsName(e.Name) && IsCategory(e.MealCategory) && IsItems(e.Items);

    private static bool IsValid(EntryVersionDto v) =>
        IsName(v.Name) && IsCategory(v.MealCategory) && IsItems(v.Items) && IsChangeType(v.ChangeType);

    private static bool IsValid(LogEntryV1Dto e) =>
        IsName(e.Name) && IsQuantity(e.Quantity) && IsMacros(e.Macros) && IsSource(e.Source) && IsCategory(e.MealCategory);

    private static bool IsValid(EntryVersionV1Dto v) =>
        IsName(v.Name) && IsQuantity(v.Quantity) && IsMacros(v.Macros) && IsSource(v.Source) && IsCategory(v.MealCategory)
        && IsChangeType(v.ChangeType);

    private static bool IsChangeType(string changeType) => changeType is "edit" or "delete" or "restore";

    /// <summary>A meal holds 1–30 foods, each within the bounds a single-food entry had (009 FR-010, research R10).</summary>
    private static bool IsItems(IReadOnlyList<MealItemDto> items) =>
        items.Count is >= 1 and <= MaxItems && items.All(i => i is not null && IsItem(i));

    private static bool IsItem(MealItemDto i) => IsName(i.Name) && IsQuantity(i.Quantity) && IsMacros(i.Macros) && IsSource(i.Source);

    private static bool IsValid(SavedFoodDto f) =>
        IsName(f.Name) && IsQuantity(f.ReferenceQuantity) && IsMacros(f.Macros) && IsSource(f.Source);

    private static bool IsValid(ProteinGoalDto g) =>
        g.Grams is null || (double.IsFinite(g.Grams.Value) && g.Grams > 0 && g.Grams <= MaxMacro);

    private static bool IsValid(CalorieGoalDto g) =>
        g.Kcal is null || (double.IsFinite(g.Kcal.Value) && g.Kcal > 0 && g.Kcal <= MaxCalorieGoal);

    private static bool IsValid(WeighInDto w) => w.Weight is { } weight && double.IsFinite(weight.Amount) && weight.Unit switch
    {
        "lb" => weight.Amount is >= MinPounds and <= MaxPounds,
        "kg" => weight.Amount is >= MinKilograms and <= MaxKilograms,
        _ => false,
    };

    private static bool IsWeightUnit(string unit) => unit is "kg" or "lb";

    private static bool IsName(string name) => name.Trim().Length > 0 && name.Length <= MaxNameLength;

    private static bool InRange(double value, double max) => double.IsFinite(value) && value >= 0 && value <= max;

    private static bool IsQuantity(QuantityDto q) => InRange(q.Amount, MaxQuantity) && q.Unit is "g" or "ml" or "serving";

    private static bool IsMacros(MacrosDto m) =>
        InRange(m.Kcal, MaxKcal) && InRange(m.ProteinG, MaxMacro) && InRange(m.CarbsG, MaxMacro) && InRange(m.FatG, MaxMacro);

    private static bool IsSource(string source) => source is "ai" or "ai-edited" or "manual";

    private static bool IsCategory(string? category) => category is null or "breakfast" or "lunch" or "dinner" or "snacks";
}
