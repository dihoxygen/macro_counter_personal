using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MacroCounter.Api.Data.Migrations
{
    /// <summary>
    /// Calorie goals on the server (specs/008-calorie-goal-progress/data-model.md): the same shape, row-level security and
    /// no-delete grants as protein goals, added to macro_admin.grant_app_role (research R2).
    /// </summary>
    public partial class CalorieGoals : Migration
    {
        private const string ProteinTablesEnd = "'protein_goal_aliases', 'sync_state']";
        private const string WithCalorieTables = "'protein_goal_aliases', 'calorie_goals', 'calorie_goal_aliases', 'sync_state']";

        /// <summary>
        /// ActivityData's grant_app_role with the calorie tables in both macro_data lists: the select/insert/update grant
        /// and the per-user policy. Built from it so the two cannot drift; fails loudly if that text ever changes shape.
        /// </summary>
        internal static readonly string GrantAppRole = WithCalorieGoals(ActivityData.GrantAppRole);

        private static string WithCalorieGoals(string grantAppRole)
        {
            var lists = grantAppRole.Split(ProteinTablesEnd).Length - 1;
            if (lists != 2) throw new InvalidOperationException($"Expected 2 macro_data table lists in grant_app_role, found {lists}.");
            return grantAppRole.Replace(ProteinTablesEnd, WithCalorieTables);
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

            alter table macro_data.calorie_goals enable row level security;
            alter table macro_data.calorie_goal_aliases enable row level security;
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "calorie_goal_aliases",
                schema: "macro_data",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    alias_id = table.Column<Guid>(type: "uuid", nullable: false),
                    canonical_id = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_calorie_goal_aliases", x => new { x.user_id, x.alias_id });
                    table.ForeignKey(
                        name: "FK_calorie_goal_aliases_users_user_id",
                        column: x => x.user_id,
                        principalSchema: "macro",
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "calorie_goals",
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
                    effective_from = table.Column<DateOnly>(type: "date", nullable: false),
                    kcal = table.Column<double>(type: "double precision", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_calorie_goals", x => new { x.user_id, x.id });
                    table.CheckConstraint("ck_calorie_goals_kcal", "kcal is null or (kcal > 0 and kcal <= 20000)");
                    table.ForeignKey(
                        name: "FK_calorie_goals_users_user_id",
                        column: x => x.user_id,
                        principalSchema: "macro",
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_calorie_goals_user_id_revision",
                schema: "macro_data",
                table: "calorie_goals",
                columns: new[] { "user_id", "revision" });

            migrationBuilder.CreateIndex(
                name: "ux_calorie_goals_natural_key",
                schema: "macro_data",
                table: "calorie_goals",
                columns: new[] { "user_id", "effective_from" },
                unique: true);

            migrationBuilder.Sql(LockDown);
            migrationBuilder.Sql(GrantAppRole);
            // Roles granted before this migration (production's macro_app) get the new tables too.
            migrationBuilder.Sql(TwoStepSignIn.RegrantExistingAppRoles);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(ActivityData.GrantAppRole);

            migrationBuilder.DropTable(
                name: "calorie_goal_aliases",
                schema: "macro_data");

            migrationBuilder.DropTable(
                name: "calorie_goals",
                schema: "macro_data");
        }
    }
}
