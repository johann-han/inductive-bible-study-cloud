/*
  IBS + Kerygma Azure SQL evaluation schema
  Target: Azure SQL Database (T-SQL).

  SAFETY:
  - Creates empty tables only. No existing table is dropped or altered.
  - Does not create a database, server login, SQL password, or user account.
  - Does not read, copy, seed, or migrate production records.
  - Supabase Auth remains the identity provider during this evaluation.
  - user_id stores the verified Supabase Auth UUID; no local auth.users FK exists.
  - Run only against the dedicated ibs_sql_evaluation database after review.

  Compatibility:
  - study_records retains the current Supabase row contract and composite key.
  - active_section remains observe/interpret/apply. Doctrine is preserved in
    sections._activeStage with sections._activeStageUpdatedAt, exactly as the
    current study-record adapter requires for mixed-client compatibility.
  - sections and sermon_data remain JSON objects so unknown/future metadata
    survives a read/write round trip.
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N'dbo.ibs_schema_migrations', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.ibs_schema_migrations (
            migration_id NVARCHAR(100) NOT NULL,
            applied_at_utc DATETIME2(3) NOT NULL
                CONSTRAINT DF_ibs_schema_migrations_applied_at_utc
                DEFAULT (SYSUTCDATETIME()),
            CONSTRAINT PK_ibs_schema_migrations PRIMARY KEY (migration_id)
        );
    END;

    IF OBJECT_ID(N'dbo.study_records', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.study_records (
            user_id UNIQUEIDENTIFIER NOT NULL,
            book NVARCHAR(80) NOT NULL,
            chapter INT NOT NULL,
            sections NVARCHAR(MAX) NOT NULL
                CONSTRAINT DF_study_records_sections
                DEFAULT (N'{"observe":"","interpret":"","doctrine":"","apply":""}'),
            active_section NVARCHAR(16) NOT NULL
                CONSTRAINT DF_study_records_active_section
                DEFAULT (N'observe'),
            updated_at DATETIME2(3) NOT NULL
                CONSTRAINT DF_study_records_updated_at
                DEFAULT (SYSUTCDATETIME()),
            deleted_at DATETIME2(3) NULL,

            CONSTRAINT PK_study_records
                PRIMARY KEY (user_id, book, chapter),
            CONSTRAINT CK_study_records_book_not_empty
                CHECK (LEN(LTRIM(RTRIM(book))) > 0),
            CONSTRAINT CK_study_records_chapter_positive
                CHECK (chapter > 0),
            CONSTRAINT CK_study_records_sections_json_object
                CHECK (
                    ISJSON(sections) = 1
                    AND LEFT(LTRIM(sections), 1) = N'{'
                ),
            CONSTRAINT CK_study_records_active_section
                CHECK (active_section IN (N'observe', N'interpret', N'apply'))
        );
    END;

    IF OBJECT_ID(N'dbo.kerygma_sermons', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.kerygma_sermons (
            user_id UNIQUEIDENTIFIER NOT NULL,
            sermon_id NVARCHAR(191) NOT NULL,
            sermon_data NVARCHAR(MAX) NOT NULL,
            updated_at DATETIME2(3) NOT NULL
                CONSTRAINT DF_kerygma_sermons_updated_at
                DEFAULT (SYSUTCDATETIME()),
            deleted_at DATETIME2(3) NULL,

            CONSTRAINT PK_kerygma_sermons
                PRIMARY KEY (user_id, sermon_id),
            CONSTRAINT CK_kerygma_sermons_id_not_empty
                CHECK (LEN(LTRIM(RTRIM(sermon_id))) > 0),
            CONSTRAINT CK_kerygma_sermons_data_json_object
                CHECK (
                    ISJSON(sermon_data) = 1
                    AND LEFT(LTRIM(sermon_data), 1) = N'{'
                )
        );
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.study_records')
          AND name = N'IX_study_records_user_updated'
    )
    BEGIN
        CREATE INDEX IX_study_records_user_updated
            ON dbo.study_records (user_id, updated_at DESC)
            INCLUDE (book, chapter, active_section, deleted_at);
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.study_records')
          AND name = N'IX_study_records_user_deleted'
    )
    BEGIN
        CREATE INDEX IX_study_records_user_deleted
            ON dbo.study_records (user_id, deleted_at)
            INCLUDE (book, chapter);
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.kerygma_sermons')
          AND name = N'IX_kerygma_sermons_user_updated'
    )
    BEGIN
        CREATE INDEX IX_kerygma_sermons_user_updated
            ON dbo.kerygma_sermons (user_id, updated_at DESC)
            INCLUDE (sermon_id, deleted_at);
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.kerygma_sermons')
          AND name = N'IX_kerygma_sermons_user_deleted'
    )
    BEGIN
        CREATE INDEX IX_kerygma_sermons_user_deleted
            ON dbo.kerygma_sermons (user_id, deleted_at)
            INCLUDE (sermon_id);
    END;

    IF DATABASE_PRINCIPAL_ID(N'ibs_app_role') IS NULL
    BEGIN
        EXEC (N'CREATE ROLE [ibs_app_role];');
    END;

    /*
      Narrow the earlier schema-wide grant to the two application tables.
      The SQL application identity is server-side only and must never be sent
      to browser code. The API must scope every query to the verified user_id.
    */
    REVOKE SELECT, INSERT, UPDATE, DELETE
        ON SCHEMA::dbo FROM [ibs_app_role];

    GRANT SELECT, INSERT, UPDATE, DELETE
        ON OBJECT::dbo.study_records TO [ibs_app_role];

    GRANT SELECT, INSERT, UPDATE, DELETE
        ON OBJECT::dbo.kerygma_sermons TO [ibs_app_role];

    IF DATABASE_PRINCIPAL_ID(N'ibs_app_user') IS NOT NULL
       AND ISNULL(IS_ROLEMEMBER(N'ibs_app_role', N'ibs_app_user'), 0) = 0
    BEGIN
        ALTER ROLE [ibs_app_role] ADD MEMBER [ibs_app_user];
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.ibs_schema_migrations
        WHERE migration_id = N'001_initial_schema'
    )
    BEGIN
        INSERT INTO dbo.ibs_schema_migrations (migration_id)
        VALUES (N'001_initial_schema');
    END;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
