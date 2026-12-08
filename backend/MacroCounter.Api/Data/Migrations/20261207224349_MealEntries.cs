using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MacroCounter.Api.Data.Migrations
{
    /// <summary>
    /// Feature 009 (specs/009-meal-entries/data-model.md, research R4): an entry becomes a meal whose foods are an
    /// <c>items</c> array. Expand now, contract later: the eight single-food columns stay, nullable, and a temporary
    /// trigger turns what the previous app version writes into <c>items</c>, so that version keeps working between this
    /// migration and the deploy. A later release's DropLegacyEntryColumns removes the trigger and the old columns.
    /// </summary>
    public partial class MealEntries : Migration
    {
        /// <summary>One food built from the single-food columns of the row being read or written.</summary>
        private static string ItemFrom(string row) => $"""
            jsonb_build_array(jsonb_build_object(
                'name', {row}name,
                'quantity', jsonb_build_object('amount', {row}quantity_amount, 'unit', {row}quantity_unit),
                'macros', jsonb_build_object('kcal', {row}kcal, 'proteinG', {row}protein_g, 'carbsG', {row}carbs_g, 'fatG', {row}fat_g),
                'source', {row}source,
                'savedFoodId', {row}saved_food_id))
            """;

        private static readonly string BackFill = $"""
            update macro_data.log_entries
            set items = case when deleted_at is null then {ItemFrom("")} end, schema_version = 2;

            update macro_data.entry_versions set items = {ItemFrom("")}, schema_version = 2;
            """;

        /// <summary>
        /// The new app writes items and clears the single-food columns, so a non-null kcal means the previous version wrote
        /// this row. On an update that left items as they were, the meal is rebuilt from what it wrote, or an edit made by
        /// the previous version would keep the food it had before. A tombstone never keeps its food (007 R16).
        /// </summary>
        private static readonly string LegacyTrigger = $"""
            create function macro_data.entry_items_from_legacy() returns trigger
            language plpgsql set search_path = pg_catalog as $$
            begin
              if tg_table_name = 'log_entries' then
                -- Nested, so the function never reads a deleted_at that entry_versions does not have.
                if new.deleted_at is not null then
                  new.items := null;
                  return new;
                end if;
              end if;
              if new.kcal is not null and ((tg_op = 'INSERT' and new.items is null)
                  or (tg_op = 'UPDATE' and new.items is not distinct from old.items)) then
                new.items := {ItemFrom("new.")};
                new.schema_version := 2;
              end if;
              return new;
            end $$;

            create trigger entry_items_from_legacy before insert or update on macro_data.log_entries
              for each row execute function macro_data.entry_items_from_legacy();
            create trigger entry_items_from_legacy before insert or update on macro_data.entry_versions
              for each row execute function macro_data.entry_items_from_legacy();
            """;

        private const string DropLegacyTrigger = """
            drop trigger if exists entry_items_from_legacy on macro_data.log_entries;
            drop trigger if exists entry_items_from_legacy on macro_data.entry_versions;
            drop function if exists macro_data.entry_items_from_legacy();
            """;

        private static string RestoreColumns(string table) => $"""
            update macro_data.{table} set
                name = items->0->>'name',
                quantity_amount = (items->0->'quantity'->>'amount')::double precision,
                quantity_unit = items->0->'quantity'->>'unit',
                kcal = (items->0->'macros'->>'kcal')::double precision,
                protein_g = (items->0->'macros'->>'proteinG')::double precision,
                carbs_g = (items->0->'macros'->>'carbsG')::double precision,
                fat_g = (items->0->'macros'->>'fatG')::double precision,
                source = items->0->>'source',
                saved_food_id = (items->0->>'savedFoodId')::uuid
            where items is not null;
            update macro_data.{table} set schema_version = 1;
            """;

        /// <summary>Down cannot split a meal back into entries, so it refuses rather than lose foods (data-model.md step 5).</summary>
        private const string RefuseMultiItemMeals = """
            do $$
            begin
              if exists (select 1 from macro_data.log_entries where jsonb_array_length(items) > 1)
                 or exists (select 1 from macro_data.entry_versions where jsonb_array_length(items) > 1) then
                raise exception 'MealEntries cannot be undone while a meal holds more than one food';
              end if;
            end $$;
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_log_entries_live",
                schema: "macro_data",
                table: "log_entries");

            migrationBuilder.DropCheckConstraint(
                name: "ck_log_entries_tombstone",
                schema: "macro_data",
                table: "log_entries");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_kcal",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_macros",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_quantity",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_source",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_unit",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.AddColumn<string>(
                name: "items",
                schema: "macro_data",
                table: "log_entries",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "source",
                schema: "macro_data",
                table: "entry_versions",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<string>(
                name: "quantity_unit",
                schema: "macro_data",
                table: "entry_versions",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<double>(
                name: "quantity_amount",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "double precision");

            migrationBuilder.AlterColumn<double>(
                name: "protein_g",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "double precision");

            migrationBuilder.AlterColumn<double>(
                name: "kcal",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "double precision");

            migrationBuilder.AlterColumn<double>(
                name: "fat_g",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "double precision");

            migrationBuilder.AlterColumn<double>(
                name: "carbs_g",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "double precision");

            // Nullable until it is back-filled; every version has its food, so it is required straight after.
            migrationBuilder.AddColumn<string>(
                name: "items",
                schema: "macro_data",
                table: "entry_versions",
                type: "jsonb",
                nullable: true);

            // A Down then Up would otherwise keep the defaults a NOT NULL column was given; no legacy column has one.
            migrationBuilder.Sql("""
                alter table macro_data.entry_versions alter column quantity_amount drop default, alter column quantity_unit drop default,
                    alter column kcal drop default, alter column protein_g drop default, alter column carbs_g drop default,
                    alter column fat_g drop default, alter column source drop default;
                """);

            migrationBuilder.Sql(BackFill);

            migrationBuilder.Sql("alter table macro_data.entry_versions alter column items set not null;");

            migrationBuilder.AddCheckConstraint(
                name: "ck_log_entries_items",
                schema: "macro_data",
                table: "log_entries",
                sql: "items is null or case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) between 1 and 30 else false end");

            migrationBuilder.AddCheckConstraint(
                name: "ck_log_entries_live",
                schema: "macro_data",
                table: "log_entries",
                sql: "deleted_at is not null or (day_key is not null and logged_at is not null and name is not null and items is not null and version_id is not null)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_log_entries_tombstone",
                schema: "macro_data",
                table: "log_entries",
                sql: "deleted_at is null or (day_key is null and logged_at is null and name is null and quantity_amount is null and quantity_unit is null and kcal is null and protein_g is null and carbs_g is null and fat_g is null and source is null and saved_food_id is null and meal_category is null and version_id is null and items is null)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_items",
                schema: "macro_data",
                table: "entry_versions",
                sql: "items is null or case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) between 1 and 30 else false end");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_kcal",
                schema: "macro_data",
                table: "entry_versions",
                sql: "kcal is null or kcal between 0 and 100000");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_macros",
                schema: "macro_data",
                table: "entry_versions",
                sql: "protein_g is null or carbs_g is null or fat_g is null or (protein_g between 0 and 10000 and carbs_g between 0 and 10000 and fat_g between 0 and 10000)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_quantity",
                schema: "macro_data",
                table: "entry_versions",
                sql: "quantity_amount is null or quantity_amount between 0 and 100000");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_source",
                schema: "macro_data",
                table: "entry_versions",
                sql: "source is null or source in ('ai', 'ai-edited', 'manual')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_unit",
                schema: "macro_data",
                table: "entry_versions",
                sql: "quantity_unit is null or quantity_unit in ('g', 'ml', 'serving')");

            migrationBuilder.Sql(LegacyTrigger);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(DropLegacyTrigger);
            migrationBuilder.Sql(RefuseMultiItemMeals);
            migrationBuilder.Sql(RestoreColumns("log_entries"));
            migrationBuilder.Sql(RestoreColumns("entry_versions"));

            migrationBuilder.DropCheckConstraint(
                name: "ck_log_entries_items",
                schema: "macro_data",
                table: "log_entries");

            migrationBuilder.DropCheckConstraint(
                name: "ck_log_entries_live",
                schema: "macro_data",
                table: "log_entries");

            migrationBuilder.DropCheckConstraint(
                name: "ck_log_entries_tombstone",
                schema: "macro_data",
                table: "log_entries");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_items",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_kcal",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_macros",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_quantity",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_source",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entry_versions_unit",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.DropColumn(
                name: "items",
                schema: "macro_data",
                table: "log_entries");

            migrationBuilder.DropColumn(
                name: "items",
                schema: "macro_data",
                table: "entry_versions");

            migrationBuilder.AlterColumn<string>(
                name: "source",
                schema: "macro_data",
                table: "entry_versions",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "quantity_unit",
                schema: "macro_data",
                table: "entry_versions",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "quantity_amount",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "protein_g",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "kcal",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "fat_g",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "carbs_g",
                schema: "macro_data",
                table: "entry_versions",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_log_entries_live",
                schema: "macro_data",
                table: "log_entries",
                sql: "deleted_at is not null or (day_key is not null and logged_at is not null and name is not null and quantity_amount is not null and quantity_unit is not null and kcal is not null and protein_g is not null and carbs_g is not null and fat_g is not null and source is not null and version_id is not null)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_log_entries_tombstone",
                schema: "macro_data",
                table: "log_entries",
                sql: "deleted_at is null or (day_key is null and logged_at is null and name is null and quantity_amount is null and quantity_unit is null and kcal is null and protein_g is null and carbs_g is null and fat_g is null and source is null and saved_food_id is null and meal_category is null and version_id is null)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_kcal",
                schema: "macro_data",
                table: "entry_versions",
                sql: "kcal between 0 and 100000");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_macros",
                schema: "macro_data",
                table: "entry_versions",
                sql: "protein_g between 0 and 10000 and carbs_g between 0 and 10000 and fat_g between 0 and 10000");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_quantity",
                schema: "macro_data",
                table: "entry_versions",
                sql: "quantity_amount between 0 and 100000");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_source",
                schema: "macro_data",
                table: "entry_versions",
                sql: "source in ('ai', 'ai-edited', 'manual')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entry_versions_unit",
                schema: "macro_data",
                table: "entry_versions",
                sql: "quantity_unit in ('g', 'ml', 'serving')");
        }
    }
}
