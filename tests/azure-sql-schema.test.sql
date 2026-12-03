/*
  Disposable SQL Server/Azure SQL schema integration test.
  Every data write is synthetic and rolled back before the script exits.
  Do not run this against production data. Intended for CI only.
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.study_records', N'U') IS NULL
    THROW 51000, 'Missing table dbo.study_records.', 1;

IF OBJECT_ID(N'dbo.kerygma_sermons', N'U') IS NULL
    THROW 51000, 'Missing table dbo.kerygma_sermons.', 1;

IF OBJECT_ID(N'dbo.ibs_schema_migrations', N'U') IS NULL
    THROW 51000, 'Missing table dbo.ibs_schema_migrations.', 1;

IF NOT EXISTS (
    SELECT 1 FROM dbo.ibs_schema_migrations
    WHERE migration_id = N'001_initial_schema'
)
    THROW 51000, 'Initial schema migration was not recorded.', 1;

IF DATABASE_PRINCIPAL_ID(N'ibs_app_role') IS NULL
    THROW 51000, 'Application database role is missing.', 1;

IF DATABASE_PRINCIPAL_ID(N'ibs_app_user_ci') IS NULL
    CREATE USER [ibs_app_user_ci] WITHOUT LOGIN;

IF ISNULL(IS_ROLEMEMBER(N'ibs_app_role', N'ibs_app_user_ci'), 0) = 0
    ALTER ROLE [ibs_app_role] ADD MEMBER [ibs_app_user_ci];

DECLARE @TestUserId UNIQUEIDENTIFIER =
    '10000000-0000-4000-8000-000000000001';
DECLARE @TestBook NVARCHAR(80) = N'Genesis';
DECLARE @TestChapter INT = 1;
DECLARE @TestSermonId NVARCHAR(191) = N'azure-sql-ci-sermon';
DECLARE @UpdatedAt DATETIME2(3) =
    CONVERT(DATETIME2(3), N'2026-12-03T18:00:00.000', 126);
DECLARE @Sections NVARCHAR(MAX) =
    N'{"observe":"Synthetic observation","interpret":"Synthetic interpretation","doctrine":"Synthetic doctrine","apply":"Synthetic discipleship","_activeStage":"doctrine","_activeStageUpdatedAt":"2026-12-03T18:00:00.000Z","_futureMetadata":{"preserve":"yes"}}';
DECLARE @SermonData NVARCHAR(MAX) =
    N'{"id":"azure-sql-ci-sermon","title":"Synthetic sermon","inductiveStudySource":{"sections":{"observe":"Source observation","doctrine":"Source doctrine"}},"_futureMetadata":{"preserve":"yes"}}';

BEGIN TRANSACTION;

EXECUTE AS USER = N'ibs_app_user_ci';

IF USER_NAME() <> N'ibs_app_user_ci'
    THROW 51000, 'EXECUTE AS did not switch to the synthetic app user.', 1;

IF IS_MEMBER(N'ibs_app_role') <> 1
    THROW 51000, 'Synthetic app user is not a member of ibs_app_role.', 1;

IF HAS_PERMS_BY_NAME(N'dbo.study_records', N'OBJECT', N'SELECT') <> 1
   OR HAS_PERMS_BY_NAME(N'dbo.study_records', N'OBJECT', N'INSERT') <> 1
   OR HAS_PERMS_BY_NAME(N'dbo.study_records', N'OBJECT', N'UPDATE') <> 1
   OR HAS_PERMS_BY_NAME(N'dbo.study_records', N'OBJECT', N'DELETE') <> 1
    THROW 51000, 'Application role is missing a study_records DML permission.', 1;

IF HAS_PERMS_BY_NAME(N'dbo.kerygma_sermons', N'OBJECT', N'SELECT') <> 1
   OR HAS_PERMS_BY_NAME(N'dbo.kerygma_sermons', N'OBJECT', N'INSERT') <> 1
   OR HAS_PERMS_BY_NAME(N'dbo.kerygma_sermons', N'OBJECT', N'UPDATE') <> 1
   OR HAS_PERMS_BY_NAME(N'dbo.kerygma_sermons', N'OBJECT', N'DELETE') <> 1
    THROW 51000, 'Application role is missing a kerygma_sermons DML permission.', 1;

IF ISNULL(HAS_PERMS_BY_NAME(N'dbo.ibs_schema_migrations', N'OBJECT', N'SELECT'), 0) <> 0
    THROW 51000, 'Application role has unexpected access to the schema migration table.', 1;

INSERT INTO dbo.study_records (
    user_id, book, chapter, sections, active_section, updated_at, deleted_at
)
VALUES (
    @TestUserId, @TestBook, @TestChapter, @Sections, N'interpret', @UpdatedAt, NULL
);

IF NOT EXISTS (
    SELECT 1
    FROM dbo.study_records
    WHERE user_id = @TestUserId
      AND book = @TestBook
      AND chapter = @TestChapter
      AND active_section = N'interpret'
      AND JSON_VALUE(sections, N'$.observe') = N'Synthetic observation'
      AND JSON_VALUE(sections, N'$.doctrine') = N'Synthetic doctrine'
      AND JSON_VALUE(sections, N'$.apply') = N'Synthetic discipleship'
      AND JSON_VALUE(sections, N'$._activeStage') = N'doctrine'
      AND JSON_VALUE(sections, N'$._activeStageUpdatedAt') = N'2026-12-03T18:00:00.000Z'
      AND JSON_VALUE(sections, N'$._futureMetadata.preserve') = N'yes'
)
    THROW 51000, 'Study stages, Doctrine marker, timestamp, or unknown JSON metadata did not round-trip.', 1;

UPDATE dbo.study_records
SET deleted_at = SYSUTCDATETIME()
WHERE user_id = @TestUserId
  AND book = @TestBook
  AND chapter = @TestChapter;

IF @@ROWCOUNT <> 1
    THROW 51000, 'Study soft-delete update failed.', 1;

UPDATE dbo.study_records
SET deleted_at = NULL
WHERE user_id = @TestUserId
  AND book = @TestBook
  AND chapter = @TestChapter;

IF @@ROWCOUNT <> 1
    THROW 51000, 'Study restore update failed.', 1;

INSERT INTO dbo.kerygma_sermons (
    user_id, sermon_id, sermon_data, updated_at, deleted_at
)
VALUES (
    @TestUserId, @TestSermonId, @SermonData, @UpdatedAt, NULL
);

IF NOT EXISTS (
    SELECT 1
    FROM dbo.kerygma_sermons
    WHERE user_id = @TestUserId
      AND sermon_id = @TestSermonId
      AND JSON_VALUE(sermon_data, N'$.inductiveStudySource.sections.doctrine') = N'Source doctrine'
      AND JSON_VALUE(sermon_data, N'$._futureMetadata.preserve') = N'yes'
)
    THROW 51000, 'Kerygma nested IBS source or unknown JSON metadata did not round-trip.', 1;

DELETE FROM dbo.kerygma_sermons
WHERE user_id = @TestUserId
  AND sermon_id = @TestSermonId;

IF @@ROWCOUNT <> 1
    THROW 51000, 'Application role could not delete its synthetic Kerygma test row.', 1;

REVERT;
ROLLBACK TRANSACTION;

PRINT 'PASS: Azure SQL schema tables and migration marker exist.';
PRINT 'PASS: ibs_app_role grants only the required DML access to the two data tables.';
PRINT 'PASS: Four IBS stages and the timestamped Doctrine marker are preserved.';
PRINT 'PASS: Unknown IBS JSON metadata and nested Kerygma source data are preserved.';
PRINT 'PASS: Study soft-delete and restore operations work.';
PRINT 'PASS: All synthetic data was rolled back.';
