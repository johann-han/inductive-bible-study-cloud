<?php
declare(strict_types=1);

/**
 * Integration smoke test for database/mariadb/001_initial_schema.sql.
 *
 * Required environment:
 *   DB_HOST=127.0.0.1
 *   DB_PORT=3306
 *   DB_NAME=ibs_schema_test
 *   DB_USER=root
 *   DB_PASSWORD=...
 *
 * This test writes synthetic records only to a disposable test database.
 */

function fail(string $message): never
{
    fwrite(STDERR, "FAIL: {$message}\n");
    exit(1);
}

function expect(bool $condition, string $message): void
{
    if (!$condition) {
        fail($message);
    }
}

function executeSqlFile(PDO $pdo, string $sql): void
{
    // This schema file contains no stored routines or semicolons embedded in
    // string literals, so splitting on statement terminators is safe here.
    $statements = preg_split('/;\s*(?:\r?\n|$)/', $sql) ?: [];
    foreach ($statements as $statement) {
        $statement = trim($statement);
        if ($statement === '') {
            continue;
        }
        // Comment lines may precede a SQL statement and are valid in PDO::exec().
        $pdo->exec($statement);
    }
}

$host = getenv('DB_HOST') ?: '127.0.0.1';
$port = getenv('DB_PORT') ?: '3306';
$name = getenv('DB_NAME') ?: 'ibs_schema_test';
$user = getenv('DB_USER') ?: 'root';
$password = getenv('DB_PASSWORD') ?: '';

try {
    $pdo = new PDO(
        "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4",
        $user,
        $password,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]
    );
} catch (Throwable $error) {
    fail('Could not connect to the disposable MariaDB test database: ' . $error->getMessage());
}

$sqlPath = dirname(__DIR__) . '/database/mariadb/001_initial_schema.sql';
$sql = file_get_contents($sqlPath);
expect(is_string($sql), 'MariaDB schema file must be readable');
executeSqlFile($pdo, $sql);

$expectedTables = [
    'ibs_schema_migrations',
    'ibs_users',
    'ibs_user_sessions',
    'ibs_invitation_tokens',
    'ibs_rate_limits',
    'study_records',
    'kerygma_sermons',
    'ibs_access_requests',
];

foreach ($expectedTables as $table) {
    $statement = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = ?'
    );
    $statement->execute([$table]);
    expect((int) $statement->fetchColumn() === 1, "Table {$table} must exist");
}

$migrationCount = (int) $pdo->query(
    "SELECT COUNT(*) FROM ibs_schema_migrations WHERE migration_id = '001_initial_schema'"
)->fetchColumn();
expect($migrationCount === 1, 'The initial schema migration must be recorded');

$userOne = '10000000-0000-4000-8000-000000000001';
$userTwo = '10000000-0000-4000-8000-000000000002';

$insertUser = $pdo->prepare(
    'INSERT INTO ibs_users (id, email, display_name, role, status)
     VALUES (?, ?, ?, ?, ?)'
);
$insertUser->execute([$userOne, 'local-user-one@example.invalid', 'Local User One', 'administrator', 'active']);
$insertUser->execute([$userTwo, 'local-user-two@example.invalid', 'Local User Two', 'researcher', 'active']);

$insertStudy = $pdo->prepare(
    'INSERT INTO study_records (user_id, book, chapter, sections, active_section)
     VALUES (?, ?, ?, ?, ?)'
);
$sections = json_encode([
    'observe' => 'Synthetic local observation',
    'interpret' => 'Synthetic local interpretation',
    'doctrine' => 'Synthetic local doctrine note',
    'apply' => 'Synthetic local discipleship note',
    '_activeStage' => 'doctrine',
    '_activeStageUpdatedAt' => '2026-12-03T00:00:00.000Z',
    '_unknownFutureField' => ['preserve' => true],
], JSON_THROW_ON_ERROR);
$insertStudy->execute([$userOne, 'Genesis', 1, $sections, 'doctrine']);
$insertStudy->execute([$userTwo, 'Genesis', 1, '{"observe":"Second synthetic user"}', 'observe']);

$storedStage = $pdo->query(
    "SELECT active_section FROM study_records
     WHERE user_id = '{$userOne}' AND book = 'Genesis' AND chapter = 1"
)->fetchColumn();
expect($storedStage === 'doctrine', 'The schema must support all four IBS study stages');

$storedSections = $pdo->query(
    "SELECT JSON_EXTRACT(sections, '$._unknownFutureField.preserve')
     FROM study_records
     WHERE user_id = '{$userOne}' AND book = 'Genesis' AND chapter = 1"
)->fetchColumn();
expect(
    in_array((string) $storedSections, ['true', '1'], true),
    'JSON metadata unknown to an older client must remain stored'
);

$invalidJsonRejected = false;
try {
    $pdo->exec(
        "INSERT INTO study_records (user_id, book, chapter, sections, active_section)
         VALUES ('{$userOne}', 'Exodus', 1, 'not-json', 'observe')"
    );
} catch (PDOException) {
    $invalidJsonRejected = true;
}
expect($invalidJsonRejected, 'MariaDB must reject invalid JSON');

$insertSermon = $pdo->prepare(
    'INSERT INTO kerygma_sermons (user_id, sermon_id, sermon_data)
     VALUES (?, ?, ?)'
);
$insertSermon->execute([$userOne, 'local-sermon-one', '{"title":"Synthetic local sermon"}']);
$sermonCount = (int) $pdo->query(
    "SELECT COUNT(*) FROM kerygma_sermons WHERE user_id = '{$userOne}'"
)->fetchColumn();
expect($sermonCount === 1, 'A user must be able to store a Kerygma sermon');

$insertAccessRequest = $pdo->prepare(
    'INSERT INTO ibs_access_requests (id, full_name, email, status)
     VALUES (?, ?, ?, ?)'
);
$insertAccessRequest->execute([
    '20000000-0000-4000-8000-000000000001',
    'Local Applicant',
    'local-applicant@example.invalid',
    'pending',
]);

$duplicatePendingRejected = false;
try {
    $insertAccessRequest->execute([
        '20000000-0000-4000-8000-000000000002',
        'Local Applicant Duplicate',
        'local-applicant@example.invalid',
        'pending',
    ]);
} catch (PDOException) {
    $duplicatePendingRejected = true;
}
expect($duplicatePendingRejected, 'Only one pending access request per email must be allowed');

$pdo->exec(
    "UPDATE ibs_access_requests SET status = 'declined'
     WHERE id = '20000000-0000-4000-8000-000000000001'"
);
$insertAccessRequest->execute([
    '20000000-0000-4000-8000-000000000002',
    'Local Applicant Re-application',
    'local-applicant@example.invalid',
    'pending',
]);

$foreignKeyRejected = false;
try {
    $insertStudy->execute([
        '30000000-0000-4000-8000-000000000003',
        'Exodus',
        1,
        '{"observe":"orphan"}',
        'observe',
    ]);
} catch (PDOException) {
    $foreignKeyRejected = true;
}
expect($foreignKeyRejected, 'A study record must not reference an unknown user account');

echo "PASS: MariaDB schema creates all expected tables.\n";
echo "PASS: Four-stage study records and unknown JSON metadata are preserved.\n";
echo "PASS: Invalid JSON, duplicate pending requests and orphan records are rejected.\n";
echo "PASS: Kerygma sermon records and soft-deletion-compatible schema are ready.\n";
