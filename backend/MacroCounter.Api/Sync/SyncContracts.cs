using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using MacroCounter.Api.Endpoints;

namespace MacroCounter.Api.Sync;

// The wire shapes of specs/007-cross-device-sync/contracts/sync-api.yaml. No request names a user: the user is
// always the session's (research R10).

public sealed record PushRequest(DateTimeOffset ClientNow, IReadOnlyList<SyncChange> Changes);

/// <summary>One change. <see cref="Record"/> is read per change, so one bad record is reported by its index.</summary>
public sealed record SyncChange(string Type, string Op, Guid Id, JsonElement? Record = null, DateTimeOffset? DeletedAt = null);

public sealed record QuantityDto(double Amount, string Unit);

public sealed record MacrosDto(double Kcal, double ProteinG, double CarbsG, double FatG);

/// <summary>One food inside a meal (009 data-model.md "MealItem"). It has no id: items are values replaced with their entry.</summary>
public sealed record MealItemDto(string Name, QuantityDto Quantity, MacrosDto Macros, string Source, Guid? SavedFoodId);

/// <summary>An entry, record schema v2 (009): a meal whose foods are <see cref="Items"/>, 1–30 in display order.</summary>
public sealed record LogEntryDto(
    Guid Id,
    Guid VersionId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly DayKey,
    DateTimeOffset LoggedAt,
    string Name,
    string? MealCategory,
    IReadOnlyList<MealItemDto> Items);

/// <summary>A replaced state of an entry, schema v2. <see cref="Id"/> is that state's version id (007 R14).</summary>
public sealed record EntryVersionDto(
    Guid Id,
    Guid EntryId,
    string ChangeType,
    DateTimeOffset ReplacedAt,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly DayKey,
    DateTimeOffset LoggedAt,
    string Name,
    string? MealCategory,
    IReadOnlyList<MealItemDto> Items);

/// <summary>
/// An entry as the previous app version still pushes it (schema v1). Read only to be converted: it becomes the one-item
/// meal the device's IndexedDB v4 upgrade makes (009 research R2, vectors/meal-conversion.json).
/// </summary>
public sealed record LogEntryV1Dto(
    Guid Id,
    Guid VersionId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly DayKey,
    DateTimeOffset LoggedAt,
    string Name,
    QuantityDto Quantity,
    MacrosDto Macros,
    string Source,
    Guid? SavedFoodId,
    string? MealCategory)
{
    public LogEntryDto ToV2() => new(Id, VersionId, CreatedAt, UpdatedAt, SyncValidator.EntrySchemaVersion, DayKey, LoggedAt, Name,
        MealCategory, [new MealItemDto(Name, Quantity, Macros, Source, SavedFoodId)]);
}

/// <summary>A version as the previous app version still pushes it (schema v1), read only to be converted.</summary>
public sealed record EntryVersionV1Dto(
    Guid Id,
    Guid EntryId,
    string ChangeType,
    DateTimeOffset ReplacedAt,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly DayKey,
    DateTimeOffset LoggedAt,
    string Name,
    QuantityDto Quantity,
    MacrosDto Macros,
    string Source,
    Guid? SavedFoodId,
    string? MealCategory)
{
    public EntryVersionDto ToV2() => new(Id, EntryId, ChangeType, ReplacedAt, CreatedAt, UpdatedAt, SyncValidator.EntrySchemaVersion,
        DayKey, LoggedAt, Name, MealCategory, [new MealItemDto(Name, Quantity, Macros, Source, SavedFoodId)]);
}

public sealed record SavedFoodDto(
    Guid Id,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    string Name,
    QuantityDto ReferenceQuantity,
    MacrosDto Macros,
    string Source,
    DateTimeOffset LastUsedAt);

public sealed record ProteinGoalDto(
    Guid Id,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly EffectiveFrom,
    double? Grams);

/// <summary>The calorie goal (feature 008): the protein goal's shape, in kilocalories.</summary>
public sealed record CalorieGoalDto(
    Guid Id,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly EffectiveFrom,
    double? Kcal);

/// <summary>A body weight as the person typed it (feature 011): never converted when stored.</summary>
public sealed record WeightDto(double Amount, string Unit);

/// <summary>A weigh-in (feature 011): one live weigh-in per day, merged by day like goals.</summary>
public sealed record WeighInDto(
    Guid Id,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly DayKey,
    DateTimeOffset WeighedAt,
    WeightDto Weight);

/// <summary>The account's settings (feature 011): one row per person, whatever id a device gave it.</summary>
public sealed record SettingsDto(
    Guid Id,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    string WeightUnit);

public sealed record PushResult(string Type, Guid Id, string Status,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? CanonicalId = null);

public sealed record PushResponse(long Revision, IReadOnlyList<PushResult> Results);

public sealed record PulledRecord(string Type, long Revision, object Record);

public sealed record PulledDeletion(string Type, long Revision, Guid Id)
{
    public bool Deleted => true;
}

public sealed record PullResponse(IReadOnlyList<object> Changes, long Cursor, bool HasMore, DateTimeOffset ServerNow);

public sealed record SyncStateResponse(bool NoticeAcknowledged, long Revision);

/// <summary>A pulled entry, always schema v2: what was pushed, plus the server-assigned restore time (007 R15).</summary>
public sealed record PulledEntry(
    Guid Id,
    Guid VersionId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly DayKey,
    DateTimeOffset LoggedAt,
    string Name,
    string? MealCategory,
    IReadOnlyList<MealItemDto> Items,
    DateTimeOffset? RestoredAt);

/// <summary>A pulled version, always schema v2: the pushed shape, plus the server-assigned restore time.</summary>
public sealed record PulledVersion(
    Guid Id,
    Guid EntryId,
    string ChangeType,
    DateTimeOffset ReplacedAt,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int SchemaVersion,
    DateOnly DayKey,
    DateTimeOffset LoggedAt,
    string Name,
    string? MealCategory,
    IReadOnlyList<MealItemDto> Items,
    DateTimeOffset? RestoredAt);

/// <summary>JSON rules for sync bodies: strict like <see cref="StrictJson"/>, with every field required.</summary>
public static class SyncJson
{
    public static readonly JsonSerializerOptions Options = new(StrictJson.Options)
    {
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        // The web defaults read "2000" as 2000; the device's bounds and the contract want a JSON number (008 vectors).
        NumberHandling = JsonNumberHandling.Strict,
        Converters = { new OffsetTimestampConverter() },
    };

    /// <summary>
    /// Reads ISO 8601 only with an explicit offset, always as UTC, which is all the database driver accepts. Writes what
    /// the device's toISOString() writes: the device compares these strings, so one format must hold everywhere.
    /// </summary>
    private sealed class OffsetTimestampConverter : JsonConverter<DateTimeOffset>
    {
        public override DateTimeOffset Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            var text = reader.GetString();
            var hasOffset = text is not null && text.Length > 10 && text.IndexOf('T') > 0
                && (text.EndsWith('Z') || text.LastIndexOfAny(['+', '-']) > text.IndexOf('T'));
            return hasOffset && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var value)
                ? value.ToUniversalTime()
                : throw new JsonException("A timestamp needs ISO 8601 with an offset.");
        }

        public override void Write(Utf8JsonWriter writer, DateTimeOffset value, JsonSerializerOptions options) =>
            writer.WriteStringValue(value.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture));
    }
}
