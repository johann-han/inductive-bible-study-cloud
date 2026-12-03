-- IBS + Kerygma shared MariaDB schema.
-- Target: MariaDB 10.11.19 (InnoDB, utf8mb4).
-- This script creates tables only. It does not create a database or import user data.
-- Apply only to a newly created, dedicated database after reviewing this migration.

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS ibs_schema_migrations (
  migration_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  applied_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (migration_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ibs_users (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  email VARCHAR(254) NOT NULL,
  display_name VARCHAR(120) NULL,
  role ENUM('administrator', 'researcher') NOT NULL DEFAULT 'researcher',
  status ENUM('invited', 'active', 'disabled') NOT NULL DEFAULT 'invited',
  password_hash VARCHAR(255) NULL,
  email_verified_at DATETIME(6) NULL,
  password_changed_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  last_login_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ibs_users_email (email),
  KEY idx_ibs_users_status_role (status, role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ibs_user_sessions (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  session_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  csrf_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at DATETIME(6) NOT NULL,
  last_seen_at DATETIME(6) NULL,
  revoked_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ibs_session_token_hash (session_token_hash),
  KEY idx_ibs_session_user_expiry (user_id, expires_at),
  CONSTRAINT fk_ibs_sessions_user
    FOREIGN KEY (user_id) REFERENCES ibs_users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ibs_invitation_tokens (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invited_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at DATETIME(6) NOT NULL,
  accepted_at DATETIME(6) NULL,
  revoked_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ibs_invitation_token_hash (token_hash),
  KEY idx_ibs_invitation_user_expiry (user_id, expires_at),
  CONSTRAINT fk_ibs_invitation_user
    FOREIGN KEY (user_id) REFERENCES ibs_users (id)
    ON DELETE CASCADE,
  CONSTRAINT fk_ibs_invitation_inviter
    FOREIGN KEY (invited_by) REFERENCES ibs_users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ibs_rate_limits (
  bucket_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  bucket_type ENUM('login', 'invitation', 'access_request') NOT NULL,
  attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
  window_started_at DATETIME(6) NOT NULL,
  blocked_until DATETIME(6) NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (bucket_hash),
  KEY idx_ibs_rate_limits_blocked (blocked_until),
  KEY idx_ibs_rate_limits_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_records (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  book VARCHAR(80) NOT NULL,
  chapter SMALLINT UNSIGNED NOT NULL,
  sections JSON NOT NULL,
  active_section ENUM('observe', 'interpret', 'doctrine', 'apply') NOT NULL DEFAULT 'observe',
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  deleted_at DATETIME(6) NULL,
  PRIMARY KEY (user_id, book, chapter),
  KEY idx_study_records_user_updated (user_id, updated_at),
  KEY idx_study_records_user_deleted (user_id, deleted_at),
  CONSTRAINT chk_study_records_chapter CHECK (chapter > 0),
  CONSTRAINT chk_study_records_sections_object CHECK (JSON_TYPE(sections) = 'OBJECT'),
  CONSTRAINT fk_study_records_user
    FOREIGN KEY (user_id) REFERENCES ibs_users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kerygma_sermons (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sermon_id VARCHAR(191) NOT NULL,
  sermon_data JSON NOT NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  deleted_at DATETIME(6) NULL,
  PRIMARY KEY (user_id, sermon_id),
  KEY idx_kerygma_sermons_user_updated (user_id, updated_at),
  KEY idx_kerygma_sermons_user_deleted (user_id, deleted_at),
  CONSTRAINT chk_kerygma_sermon_id CHECK (CHAR_LENGTH(TRIM(sermon_id)) > 0),
  CONSTRAINT chk_kerygma_sermon_data_object CHECK (JSON_TYPE(sermon_data) = 'OBJECT'),
  CONSTRAINT fk_kerygma_sermons_user
    FOREIGN KEY (user_id) REFERENCES ibs_users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ibs_access_requests (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  church_or_ministry VARCHAR(160) NULL,
  message VARCHAR(600) NULL,
  status ENUM('pending', 'invited', 'declined') NOT NULL DEFAULT 'pending',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  reviewed_at DATETIME(6) NULL,
  invited_at DATETIME(6) NULL,
  invited_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  pending_email VARCHAR(254)
    GENERATED ALWAYS AS (
      CASE WHEN status = 'pending' THEN LOWER(email) ELSE NULL END
    ) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ibs_access_requests_pending_email (pending_email),
  KEY idx_ibs_access_requests_status_created (status, created_at),
  CONSTRAINT chk_ibs_access_request_name CHECK (CHAR_LENGTH(TRIM(full_name)) BETWEEN 2 AND 120),
  CONSTRAINT chk_ibs_access_request_email CHECK (
    CHAR_LENGTH(email) BETWEEN 3 AND 254 AND email = LOWER(TRIM(email))
  ),
  CONSTRAINT chk_ibs_access_request_ministry CHECK (
    church_or_ministry IS NULL OR CHAR_LENGTH(church_or_ministry) <= 160
  ),
  CONSTRAINT chk_ibs_access_request_message CHECK (
    message IS NULL OR CHAR_LENGTH(message) <= 600
  ),
  CONSTRAINT fk_ibs_access_request_inviter
    FOREIGN KEY (invited_by) REFERENCES ibs_users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO ibs_schema_migrations (migration_id)
VALUES ('001_initial_schema')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);
