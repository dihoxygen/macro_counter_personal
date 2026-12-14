using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MacroCounter.Api.Data.Migrations
{
    /// <summary>
    /// Weigh-ins and settings on the server (specs/011-weight-tracker/data-model.md): the same row-level security and
    /// no-delete grants as the other activity tables, added to macro_admin.grant_app_role (as in CalorieGoals).
    /// </summary>
    public partial class WeighIns : Migration
    {
        private const string CalorieTablesEnd = "'calorie_goal_aliases', 'sync_state']";
        private const string WithWeightTables = "'calorie_goal_aliases', 'weigh_ins', 'weigh_in_aliases', 'user_settings', 'sync_state']";

        /// <summary>
        /// CalorieGoals' grant_app_role with the weight tables in both macro_data lists. Built from it so the two cannot
        /// drift; fails loudly if that text ever changes shape.
        /// </summary>
        internal static readonly string GrantAppRole = AddWeightTables(CalorieGoals.GrantAppRole);

        private static string AddWeightTables(string grantAppRole)
        {
            var lists = grantAppRole.Split(CalorieTablesEnd).Length - 1;
            if (lists != 2) throw new InvalidOperationException($"Expected 2 macro_data table lists in grant_app_role, found {lists}.");
            return grantAppRole.Replace(CalorieTablesEnd, WithWeightTables);
        }

        private const string LockDown = """
            revoke all on all tables in schema macro_data from public;

            do $$
            begin
              -- Supabase-only roles; absent on a plain PostgreSQL server.
              if exists (select 1 from pg_roles where rolname = 'anon') then
                execute 'revoke all on all tables in schema macro_data from anon, authenticated';
              end if;
            end $$;

            alter table macro_data.weigh_ins enable row level security;
            alter table macro_data.weigh_in_aliases enable row level security;
            alter table macro_data.user_settings enable row level security;
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "user_settings",
                schema: "macro_data",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    effective_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    schema_version = table.Column<int>(type: "integer", nullable: false),
                    revision = table.Column<long>(type: "bigint", nullable: false),
                    weight_unit = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_settings", x => x.user_id);
                    table.CheckConstraint("ck_user_settings_weight_unit", "weight_unit in ('kg', 'lb')");
                    table.ForeignKey(
                        name: "FK_user_settings_users_user_id",
                        column: x => x.user_id,
                        principalSchema: "macro",
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "weigh_in_aliases",
                schema: "macro_data",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    alias_id = table.Column<Guid>(type: "uuid", nullable: false),
                    canonical_id = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_weigh_in_aliases", x => new { x.user_id, x.alias_id });
                    table.ForeignKey(
                        name: "FK_weigh_in_aliases_users_user_id",
                        column: x => x.user_id,
                        principalSchema: "macro",
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "weigh_ins",
                schema: "macro_data",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    effective_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    schema_version = table.Column<int>(type: "integer", nullable: false),
                    revision = table.Column<long>(type: "bigint", nullable: false),
                    deleted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    day_key = table.Column<DateOnly>(type: "date", nullable: true),
                    weighed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    amount = table.Column<double>(type: "double precision", nullable: true),
                    unit = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_weigh_ins", x => new { x.user_id, x.id });
                    table.CheckConstraint("ck_weigh_ins_weight", "(deleted_at is not null and day_key is null and weighed_at is null and amount is null and unit is null) or (deleted_at is null and day_key is not null and weighed_at is not null and amount is not null and unit is not null and ((unit = 'lb' and amount between 20 and 700) or (unit = 'kg' and amount between 9.0718474 and 317.514659)))");
                    table.ForeignKey(
                        name: "FK_weigh_ins_users_user_id",
                        column: x => x.user_id,
                        principalSchema: "macro",
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_user_settings_user_id_revision",
                schema: "macro_data",
                table: "user_settings",
                columns: new[] { "user_id", "revision" });

            migrationBuilder.CreateIndex(
                name: "ix_weigh_ins_user_id_revision",
                schema: "macro_data",
                table: "weigh_ins",
                columns: new[] { "user_id", "revision" });

            migrationBuilder.CreateIndex(
                name: "ux_weigh_ins_natural_key",
                schema: "macro_data",
                table: "weigh_ins",
                columns: new[] { "user_id", "day_key" },
                unique: true,
                filter: "deleted_at is null");

            migrationBuilder.Sql(LockDown);
            migrationBuilder.Sql(GrantAppRole);
            // Roles granted before this migration (production's macro_app) get the new tables too.
            migrationBuilder.Sql(TwoStepSignIn.RegrantExistingAppRoles);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(CalorieGoals.GrantAppRole);

            migrationBuilder.DropTable(
                name: "user_settings",
                schema: "macro_data");

            migrationBuilder.DropTable(
                name: "weigh_in_aliases",
                schema: "macro_data");

            migrationBuilder.DropTable(
                name: "weigh_ins",
                schema: "macro_data");
        }
    }
}
