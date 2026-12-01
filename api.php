<?php
declare(strict_types=1);

require __DIR__ . '/config.php';
startAppSession();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function respond(array $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function body(): array
{
    $decoded = json_decode((string) file_get_contents('php://input'), true);
    return is_array($decoded) ? $decoded : [];
}

function requireAdmin(): void
{
    if (empty($_SESSION['admin_id'])) {
        respond(['error' => 'Silakan masuk ke panel admin terlebih dahulu.'], 401);
    }
}

function requireCsrf(array $input): void
{
    $token = (string) ($input['csrf_token'] ?? '');
    if ($token === '' || !hash_equals((string) ($_SESSION['csrf_token'] ?? ''), $token)) {
        respond(['error' => 'Sesi keamanan tidak valid. Muat ulang halaman, lalu coba lagi.'], 419);
    }
}

function settingMap(PDO $pdo): array
{
    $map = [];
    foreach ($pdo->query('SELECT setting_key, setting_value FROM settings') as $row) {
        $decoded = json_decode($row['setting_value'], true);
        $map[$row['setting_key']] = json_last_error() === JSON_ERROR_NONE ? $decoded : $row['setting_value'];
    }
    return $map;
}

function setting(PDO $pdo, string $key, mixed $fallback = null): mixed
{
    $query = $pdo->prepare('SELECT setting_value FROM settings WHERE setting_key = ?');
    $query->execute([$key]);
    $value = $query->fetchColumn();
    if ($value === false) {
        return $fallback;
    }
    $decoded = json_decode((string) $value, true);
    return json_last_error() === JSON_ERROR_NONE ? $decoded : $value;
}

function weightedChoice(array $items): array
{
    $weighted = [];
    $total = 0;
    foreach ($items as $item) {
        if (!is_array($item)) {
            continue;
        }
        $weight = max(0, (int) ($item['weight'] ?? 1));
        if ($weight > 0) {
            $weighted[] = [$item, $weight];
            $total += $weight;
        }
    }
    if ($total === 0) {
        throw new RuntimeException('Tidak ada pilihan dengan bobot lebih dari nol.');
    }
    $roll = random_int(1, $total);
    foreach ($weighted as [$item, $weight]) {
        $roll -= $weight;
        if ($roll <= 0) {
            return $item;
        }
    }
    throw new RuntimeException('Hasil wheel tidak dapat ditentukan.');
}

function saveSetting(PDO $pdo, string $key, mixed $value): void
{
    $encoded = is_string($value) ? $value : json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $query = $pdo->prepare('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
    $query->execute([$key, $encoded]);
}

function migrateCardDefaults(PDO $pdo): void
{
    if ((int) setting($pdo, 'card_settings_version', 0) >= 3) {
        return;
    }

    $legacy = [
        'treasure_rewards' => [
            ['name' => '+20 poin', 'points' => 20],
            ['name' => '+30 poin', 'points' => 30],
            ['name' => 'Kebal musibah', 'effect' => 'shield'],
            ['name' => 'Jawab ulang', 'effect' => 'retry'],
            ['name' => 'Bonus giliran', 'effect' => 'extra_turn'],
            ['name' => 'Hidden Gem', 'effect' => 'gem'],
        ],
        'disaster_cards' => [
            ['name' => 'Diserang hiu', 'points' => -10],
            ['name' => 'Kapal bocor', 'effect' => 'forced_stay'],
            ['name' => 'Badai laut', 'points' => -15],
            ['name' => 'Bonus Stay hilang', 'effect' => 'lose_coins'],
            ['name' => 'Nahkoda terluka', 'effect' => 'forbid_member'],
            ['name' => 'Digigit ular', 'effect' => 'short_timer'],
            ['name' => 'Kapal terbakar', 'points' => -15],
            ['name' => 'Aman', 'points' => 0],
        ],
    ];
    $defaults = [
        'treasure_rewards' => [
            ['name' => '+20 poin', 'points' => 20],
            ['name' => '+30 poin', 'points' => 30],
            ['name' => 'Kebal musibah', 'effect' => 'shield'],
            ['name' => 'Jawab ulang satu soal', 'effect' => 'retry'],
            ['name' => 'Tukar posisi poin dengan kelompok lain', 'effect' => 'swap_points'],
            ['name' => 'Curi 10 poin lawan', 'effect' => 'steal_points'],
            ['name' => 'Tambahan satu giliran', 'effect' => 'extra_turn'],
            ['name' => 'Tambahan 10 detik waktu jawab', 'effect' => 'bonus_time'],
            ['name' => 'Hidden Gem', 'effect' => 'gem'],
        ],
        'disaster_cards' => [
            ['name' => 'Diserang hiu', 'points' => -10],
            ['name' => 'Kapal bocor', 'effect' => 'forced_stay'],
            ['name' => 'Badai laut', 'points' => -15],
            ['name' => 'Diserang bajak laut', 'effect' => 'pirate_choice'],
            ['name' => 'Perbekalan hilang', 'effect' => 'lose_coins'],
            ['name' => 'Digigit ular', 'effect' => 'short_timer'],
            ['name' => 'Kapal terbakar', 'effect' => 'fire_choice'],
        ],
    ];

    foreach ($legacy as $key => $legacyItems) {
        $current = setting($pdo, $key, []);
        if (!is_array($current) || count($current) !== count($legacyItems)) {
            continue;
        }
        $matchesLegacy = true;
        foreach ($legacyItems as $index => $legacyItem) {
            $item = $current[$index] ?? null;
            if (!is_array($item)) {
                $matchesLegacy = false;
                break;
            }
            foreach (['name', 'effect', 'points'] as $field) {
                if (($item[$field] ?? null) !== ($legacyItem[$field] ?? null)) {
                    $matchesLegacy = false;
                    break 2;
                }
            }
            if (isset($item['weight']) && (int) $item['weight'] !== 1) {
                $matchesLegacy = false;
                break;
            }
        }
        if ($matchesLegacy) {
            saveSetting($pdo, $key, $defaults[$key]);
        }
    }
    $disasterCards = setting($pdo, 'disaster_cards', []);
    if (is_array($disasterCards)) {
        $knownLegacyNames = ['Diserang hiu', 'Kapal bocor', 'Badai laut', 'Perbekalan hilang', 'Bonus Stay hilang', 'Nahkoda terluka', 'Digigit ular', 'Kapal terbakar', 'Aman'];
        $legacyNames = array_map(static fn(array $card): string => (string) ($card['name'] ?? ''), array_filter($disasterCards, 'is_array'));
        if (count(array_intersect($knownLegacyNames, $legacyNames)) >= 7) {
            $hasPirateChoice = false;
            foreach ($disasterCards as &$card) {
                if (!is_array($card)) {
                    continue;
                }
                if (($card['name'] ?? '') === 'Kapal terbakar') {
                    $card['effect'] = 'fire_choice';
                    $card['points'] = 0;
                }
                if (($card['effect'] ?? '') === 'pirate_choice') {
                    $hasPirateChoice = true;
                }
            }
            unset($card);
            $disasterCards = array_values(array_filter(
                $disasterCards,
                static fn(array $card): bool => !in_array((string) ($card['name'] ?? ''), ['Nahkoda terluka', 'Aman'], true)
            ));
            if (!$hasPirateChoice) {
                $disasterCards[] = ['name' => 'Diserang bajak laut', 'effect' => 'pirate_choice', 'weight' => 1];
            }
            saveSetting($pdo, 'disaster_cards', $disasterCards);
        }
    }
    saveSetting($pdo, 'card_settings_version', '3');
}

function teamRows(PDO $pdo): array
{
    $rows = $pdo->query('SELECT * FROM teams ORDER BY sort_order, id')->fetchAll();
    $coinConversion = (int) setting($pdo, 'coin_conversion', 1);
    $maxStays = (int) setting($pdo, 'max_stays', 3);
    $currentRound = (int) setting($pdo, 'current_round', 1);
    foreach ($rows as &$row) {
        $row['id'] = (int) $row['id'];
        $row['points'] = (int) $row['points'];
        $row['coins'] = (int) $row['coins'];
        $row['points'] += $row['coins'] * $coinConversion;
        $row['stay_count'] = (int) $row['stay_count'];
        $row['treasure'] = (int) $row['treasure'];
        $row['hidden_gems'] = (int) $row['hidden_gems'];
        $row['active'] = (bool) $row['active'];
        $row['ship_damaged'] = (bool) $row['ship_damaged'];
        $row['effects'] = json_decode((string) $row['effects_json'], true) ?: [];
        if (isset($row['effects']['ship_damaged_round']) && (int) $row['effects']['ship_damaged_round'] < $currentRound) {
            $row['ship_damaged'] = false;
        }
        unset($row['effects']['treasure_values']);
        $row['final_score'] = $row['points'];
        $row['max_stays'] = $maxStays;
        unset($row['coins']);
        unset($row['effects_json']);
    }
    unset($row);
    return $rows;
}

function gameRoundStatus(PDO $pdo, int $round): array
{
    $order = setting($pdo, 'round_order', []);
    if (!is_array($order)) {
        $order = [];
    }
    $order = array_values(array_map('intval', $order));
    $playedQuery = $pdo->prepare('SELECT DISTINCT team_id FROM turns WHERE round_number = ?');
    $playedQuery->execute([$round]);
    $played = array_map('intval', $playedQuery->fetchAll(PDO::FETCH_COLUMN));
    $activeIds = array_map('intval', $pdo->query('SELECT id FROM teams WHERE active = 1')->fetchAll(PDO::FETCH_COLUMN));
    $remaining = array_values(array_filter(
        $order,
        static fn(int $teamId): bool => in_array($teamId, $activeIds, true) && !in_array($teamId, $played, true)
    ));
    $pendingQuery = $pdo->prepare('SELECT team_id, details_json FROM turns WHERE round_number = ? ORDER BY id DESC LIMIT 1');
    $pendingQuery->execute([$round]);
    $latestTurn = $pendingQuery->fetch();
    $pendingEvent = null;
    $pendingTeamId = null;
    if ($latestTurn) {
        $details = json_decode((string) $latestTurn['details_json'], true) ?: [];
        if (is_array($details['pending_event'] ?? null)) {
            $pendingEvent = $details['pending_event'];
            $pendingTeamId = (int) $latestTurn['team_id'];
        }
    }
    $extraTurnIds = [];
    foreach ($pdo->query('SELECT id, effects_json FROM teams WHERE active = 1') as $team) {
        $teamEffects = json_decode((string) $team['effects_json'], true) ?: [];
        if (!empty($teamEffects['extra_turn']) && in_array((int) $team['id'], $order, true)) {
            $extraTurnIds[] = (int) $team['id'];
        }
    }
    $priorityIds = array_values(array_filter(
        [$pendingTeamId, ...$extraTurnIds],
        static fn(?int $teamId): bool => $teamId !== null && in_array($teamId, $activeIds, true)
    ));
    $remaining = array_values(array_unique([...$priorityIds, ...$remaining]));

    return [
        'started' => count($order) > 0,
        'order' => $order,
        'remaining' => $remaining,
        'current_team_id' => $remaining[0] ?? null,
        'completed' => count($order) > 0 && count($remaining) === 0,
        'game_over' => (string) setting($pdo, 'stop_when_one_active', '0') === '1' && count($activeIds) <= 1,
        'pending_event' => $pendingEvent,
    ];
}

function applyEffect(array &$effects, string $effect, int $teamId, PDO $pdo, int &$points, int &$coins, int &$treasure, int &$gems, int &$damaged): string
{
    switch ($effect) {
        case 'shield':
            $effects['shield'] = (int) ($effects['shield'] ?? 0) + 1;
            return 'Mendapat perlindungan dari satu musibah';
        case 'retry':
            $effects['retry'] = (int) ($effects['retry'] ?? 0) + 1;
            return 'Mendapat satu token jawab ulang';
        case 'extra_turn':
            $effects['extra_turn'] = true;
            return 'Mendapat giliran tambahan';
        case 'gem':
            $gems++;
            return 'Menemukan Hidden Gem';
        case 'forced_stay':
            $effects['forced_stay'] = true;
            $effects['forced_stay_round'] = (int) setting($pdo, 'current_round', 1) + 1;
            $damaged = 1;
            return 'Kapal bocor · wajib Stay pada ronde berikutnya';
        case 'lose_coins':
            $coinConversion = (int) setting($pdo, 'coin_conversion', 1);
            $score = $points + ($coins * $coinConversion);
            $points = $score > 0 ? 0 : $score;
            $coins = 0;
            if ($score > 0) {
                $effects['treasure_values'] = array_fill(0, $treasure, 0);
                return 'Perbekalan hilang · total poin positif menjadi 0';
            }
            return 'Perbekalan hilang · total poin tidak berubah karena sudah nol atau minus';
        case 'forbid_member':
            $effects['forbid_member'] = true;
            return 'Nahkoda terluka · satu anggota dilarang menjawab ekspedisi berikutnya';
        case 'short_timer':
            $effects['short_timer'] = true;
            return 'Digigit ular · waktu soal berikutnya berkurang';
        case 'bonus_time':
            $effects['bonus_time'] = min(600, (int) ($effects['bonus_time'] ?? 0) + 10);
            return 'Mendapat tambahan 10 detik pada soal berikutnya';
        case 'double':
            $effects['double'] = true;
            return 'Hidden Gem · poin ekspedisi berikutnya digandakan';
        case 'choose_category':
            $effects['choose_category'] = true;
            return 'Hidden Gem · boleh memilih kategori ekspedisi berikutnya';
        case 'hint':
            $effects['hint'] = true;
            return 'Hidden Gem · mendapat petunjuk pada soal berikutnya';
        case 'rival_penalty':
            $others = $pdo->prepare('UPDATE teams SET points = points + (coins * ?) - 5, coins = 0 WHERE active = 1 AND id <> ?');
            $others->execute([(int) setting($pdo, 'coin_conversion', 1), $teamId]);
            return 'Semua kelompok aktif lain kehilangan 5 poin';
        default:
            return '';
    }
}

function weightedSpin(PDO $pdo, int $teamId, ?int $turnId, string $code, string $result): void
{
    $query = $pdo->prepare('INSERT INTO wheel_spins (team_id, turn_id, wheel_code, result_label) VALUES (?, ?, ?, ?)');
    $query->execute([$teamId, $turnId, $code, $result]);
}

try {
    $pdo = db();
    migrateCardDefaults($pdo);
    $action = (string) ($_GET['action'] ?? '');
    $input = body();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($action === 'login' && $method === 'POST') {
        $query = $pdo->prepare('SELECT id, username, password_hash FROM admin_users WHERE username = ?');
        $query->execute([trim((string) ($input['username'] ?? ''))]);
        $user = $query->fetch();
        if (!$user || !password_verify((string) ($input['password'] ?? ''), $user['password_hash'])) {
            respond(['error' => 'Username atau kata sandi salah.'], 401);
        }
        session_regenerate_id(true);
        $_SESSION['admin_id'] = (int) $user['id'];
        $_SESSION['admin_username'] = $user['username'];
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        respond(['ok' => true, 'username' => $user['username'], 'csrf_token' => $_SESSION['csrf_token']]);
    }

    if ($action === 'logout' && $method === 'POST') {
        requireAdmin();
        requireCsrf($input);
        $_SESSION = [];
        session_regenerate_id(true);
        respond(['ok' => true]);
    }

    if ($action === 'state' && $method === 'GET') {
        $teams = teamRows($pdo);
        $teamId = filter_input(INPUT_GET, 'team_id', FILTER_VALIDATE_INT);
        $noticeSql = "SELECT n.*, t.name AS team_name FROM notices n LEFT JOIN teams t ON t.id = n.team_id";
        $notices = $pdo->query($noticeSql . " ORDER BY (n.status = 'open') DESC, n.due_date IS NULL, n.due_date, n.created_at DESC")->fetchAll();
        foreach ($notices as &$notice) {
            $notice['id'] = (int) $notice['id'];
            $notice['team_id'] = $notice['team_id'] === null ? null : (int) $notice['team_id'];
            $notice['amount'] = $notice['amount'] === null ? null : (float) $notice['amount'];
        }
        unset($notice);
        $settings = settingMap($pdo);
        $round = (int) ($settings['current_round'] ?? 1);
        $coinConversion = (int) ($settings['coin_conversion'] ?? 1);
        $gameStatus = gameRoundStatus($pdo, $round);
        $latestTurnTeamId = $pdo->query('SELECT team_id FROM turns ORDER BY id DESC LIMIT 1')->fetchColumn();
        $scoreHistory = $pdo->query('SELECT a.id, a.point_delta, a.coin_delta, a.reason, a.created_at, t.name AS team_name FROM score_adjustments a JOIN teams t ON t.id = a.team_id ORDER BY a.id DESC LIMIT 20')->fetchAll();
        foreach ($scoreHistory as &$entry) {
            $entry['id'] = (int) $entry['id'];
            $entry['score_delta'] = (int) $entry['point_delta'] + ((int) $entry['coin_delta'] * $coinConversion);
            unset($entry['point_delta'], $entry['coin_delta']);
        }
        unset($entry);
        $adminHistory = [];
        $gameHistory = $pdo->query('SELECT g.id, g.round_number, g.outcome, g.details_json, g.created_at, t.name AS team_name FROM turns g JOIN teams t ON t.id = g.team_id ORDER BY g.id DESC LIMIT 30')->fetchAll();
        foreach ($gameHistory as &$entry) {
            $details = json_decode((string) $entry['details_json'], true) ?: [];
            $entry['id'] = (int) $entry['id'];
            $entry['round_number'] = (int) $entry['round_number'];
            $entry['score_delta'] = (int) ($details['score_delta'] ?? 0);
            $entry['summary'] = is_array($details['summary'] ?? null) ? $details['summary'] : [];
            unset($entry['details_json']);
        }
        unset($entry);
        if (!empty($_SESSION['admin_id'])) {
            $adminHistory = $pdo->query('SELECT a.id, a.team_id, a.point_delta, a.coin_delta, a.reason, a.created_at, t.name AS team_name FROM score_adjustments a JOIN teams t ON t.id = a.team_id ORDER BY a.id DESC')->fetchAll();
            foreach ($adminHistory as &$entry) {
                $entry['id'] = (int) $entry['id'];
                $entry['team_id'] = (int) $entry['team_id'];
                $entry['score_delta'] = (int) $entry['point_delta'] + ((int) $entry['coin_delta'] * $coinConversion);
                unset($entry['point_delta'], $entry['coin_delta']);
            }
            unset($entry);
        }
        $open = array_filter($notices, static fn(array $notice): bool => $notice['status'] === 'open');
        $payload = [
            'settings' => $settings,
            'teams' => $teams,
            'notices' => $notices,
            'score_history' => $scoreHistory,
            'game_history' => array_slice($gameHistory, 0, 10),
            'game_status' => $gameStatus,
            'metrics' => [
                'teams' => count($teams),
                'active' => count(array_filter($teams, static fn(array $team): bool => $team['active'])),
                'open_notices' => count($open),
                'round' => $round,
                'total_rounds' => (int) ($settings['total_rounds'] ?? 8),
            ],
            'admin' => !empty($_SESSION['admin_id']) ? [
                'username' => $_SESSION['admin_username'] ?? 'Admin',
                'csrf_token' => $_SESSION['csrf_token'] ?? '',
                'questions' => $pdo->query('SELECT id, difficulty, minigame, prompt, answer, hint, active, used_in_game FROM questions ORDER BY difficulty, minigame, id')->fetchAll(),
                'score_adjustments' => $adminHistory,
                'game_history' => $gameHistory,
                'latest_turn_team_id' => $latestTurnTeamId === false ? null : (int) $latestTurnTeamId,
            ] : null,
        ];
        if ($teamId !== false && $teamId !== null) {
            $payload['selected_team_id'] = (int) $teamId;
        }
        respond($payload);
    }

    requireAdmin();
    if ($method !== 'POST') {
        respond(['error' => 'Metode permintaan tidak didukung.'], 405);
    }
    requireCsrf($input);

    if ($action === 'save_team') {
        $id = (int) ($input['id'] ?? 0);
        $name = trim((string) ($input['name'] ?? ''));
        $color = (string) ($input['color'] ?? '#3563e9');
        if ($name === '' || mb_strlen($name) > 100 || !preg_match('/^#[0-9a-fA-F]{6}$/', $color)) {
            respond(['error' => 'Nama kelompok atau warna belum valid.'], 422);
        }
        if ($id > 0) {
            $query = $pdo->prepare('UPDATE teams SET name = ?, color = ? WHERE id = ?');
            $query->execute([$name, $color, $id]);
        } else {
            $order = (int) $pdo->query('SELECT COALESCE(MAX(sort_order), 0) + 1 FROM teams')->fetchColumn();
            $query = $pdo->prepare('INSERT INTO teams (name, color, sort_order, effects_json) VALUES (?, ?, ?, ?)');
            $query->execute([$name, $color, $order, '{}']);
        }
        respond(['ok' => true]);
    }

    if ($action === 'delete_team') {
        $query = $pdo->prepare('DELETE FROM teams WHERE id = ?');
        $query->execute([(int) ($input['id'] ?? 0)]);
        respond(['ok' => true]);
    }

    if ($action === 'save_notice') {
        $id = (int) ($input['id'] ?? 0);
        $teamId = ($input['team_id'] ?? '') === '' ? null : filter_var($input['team_id'], FILTER_VALIDATE_INT);
        $kind = (string) ($input['kind'] ?? '');
        $title = trim((string) ($input['title'] ?? ''));
        $description = trim((string) ($input['description'] ?? ''));
        $dueDate = trim((string) ($input['due_date'] ?? ''));
        $amountInput = trim((string) ($input['amount'] ?? ''));
        if (!in_array($kind, ['event', 'fine'], true) || $title === '' || mb_strlen($title) > 140 || $description === '') {
            respond(['error' => 'Jenis, judul, dan keterangan wajib diisi dengan benar.'], 422);
        }
        if ($teamId !== null && $teamId === false) {
            respond(['error' => 'Kelompok yang dipilih tidak valid.'], 422);
        }
        $dueDateValue = null;
        if ($dueDate !== '') {
            $date = DateTime::createFromFormat('Y-m-d', $dueDate);
            if (!$date || $date->format('Y-m-d') !== $dueDate) {
                respond(['error' => 'Tanggal belum valid.'], 422);
            }
            $dueDateValue = $dueDate;
        }
        $amount = null;
        if ($kind === 'fine' && $amountInput !== '') {
            if (!is_numeric($amountInput) || (float) $amountInput < 0) {
                respond(['error' => 'Nominal denda harus berupa angka nol atau lebih.'], 422);
            }
            $amount = (float) $amountInput;
        }
        if ($id > 0) {
            $status = in_array($input['status'] ?? '', ['open', 'done', 'paid'], true) ? $input['status'] : 'open';
            $query = $pdo->prepare('UPDATE notices SET team_id = ?, kind = ?, title = ?, description = ?, amount = ?, due_date = ?, status = ? WHERE id = ?');
            $query->execute([$teamId, $kind, $title, $description, $amount, $dueDateValue, $status, $id]);
        } else {
            $query = $pdo->prepare('INSERT INTO notices (team_id, kind, title, description, amount, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?)');
            $query->execute([$teamId, $kind, $title, $description, $amount, $dueDateValue, 'open']);
        }
        respond(['ok' => true]);
    }

    if ($action === 'delete_notice') {
        $query = $pdo->prepare('DELETE FROM notices WHERE id = ?');
        $query->execute([(int) ($input['id'] ?? 0)]);
        respond(['ok' => true]);
    }

    if ($action === 'update_notice_status') {
        $status = (string) ($input['status'] ?? '');
        if (!in_array($status, ['open', 'done', 'paid'], true)) {
            respond(['error' => 'Status pengumuman tidak valid.'], 422);
        }
        $query = $pdo->prepare('UPDATE notices SET status = ? WHERE id = ?');
        $query->execute([$status, (int) ($input['id'] ?? 0)]);
        respond(['ok' => true]);
    }

    if ($action === 'save_question') {
        $id = (int) ($input['id'] ?? 0);
        $difficulty = (string) ($input['difficulty'] ?? '');
        $minigame = trim((string) ($input['minigame'] ?? ''));
        $prompt = trim((string) ($input['prompt'] ?? ''));
        $answer = trim((string) ($input['answer'] ?? ''));
        $hint = trim((string) ($input['hint'] ?? ''));
        if (!in_array($difficulty, ['easy', 'medium', 'hard', 'expert'], true) || $minigame === '' || mb_strlen($minigame) > 100 || $prompt === '' || $answer === '') {
            respond(['error' => 'Tingkat, nama mini-game, pertanyaan, dan jawaban wajib diisi.'], 422);
        }
        if ($id > 0) {
            $query = $pdo->prepare('UPDATE questions SET difficulty = ?, minigame = ?, prompt = ?, answer = ?, hint = ?, active = ? WHERE id = ?');
            $query->execute([$difficulty, $minigame, $prompt, $answer, $hint ?: null, !empty($input['active']) ? 1 : 0, $id]);
        } else {
            $query = $pdo->prepare('INSERT INTO questions (difficulty, minigame, prompt, answer, hint, active) VALUES (?, ?, ?, ?, ?, ?)');
            $query->execute([$difficulty, $minigame, $prompt, $answer, $hint ?: null, !empty($input['active']) ? 1 : 0]);
        }
        respond(['ok' => true]);
    }

    if ($action === 'delete_question') {
        $query = $pdo->prepare('DELETE FROM questions WHERE id = ?');
        $query->execute([(int) ($input['id'] ?? 0)]);
        respond(['ok' => true]);
    }

    if ($action === 'import_questions') {
        require_once __DIR__ . '/question_import.php';
        respond(['ok' => true, 'imported' => importBankQuestions($pdo)]);
    }

    if ($action === 'pick_question') {
        $difficulty = (string) ($input['difficulty'] ?? '');
        $teamId = (int) ($input['team_id'] ?? 0);
        $levels = ['easy', 'medium', 'hard', 'expert'];
        if (($difficulty !== '' && !in_array($difficulty, $levels, true)) || $teamId < 1) {
            respond(['error' => 'Pilih kelompok yang valid.'], 422);
        }
        $teamQuery = $pdo->prepare('SELECT effects_json, active FROM teams WHERE id = ?');
        $teamQuery->execute([$teamId]);
        $team = $teamQuery->fetch();
        if (!$team || !(bool) $team['active']) {
            respond(['error' => 'Kelompok sudah tidak aktif.'], 422);
        }
        if ($difficulty === '') {
            $availableQuery = $pdo->query('SELECT DISTINCT difficulty FROM questions WHERE active = 1 AND used_in_game = 0');
            $availableLevels = array_values(array_intersect($levels, $availableQuery->fetchAll(PDO::FETCH_COLUMN)));
            if (!$availableLevels) {
                respond(['error' => 'Belum ada soal aktif yang tersisa. Tambahkan atau aktifkan soal di menu Bank soal.'], 422);
            }
            $difficulty = $availableLevels[random_int(0, count($availableLevels) - 1)];
        }
        $categories = $pdo->prepare('SELECT DISTINCT minigame FROM questions WHERE difficulty = ? AND active = 1 AND used_in_game = 0');
        $categories->execute([$difficulty]);
        $categoryNames = $categories->fetchAll(PDO::FETCH_COLUMN);
        if (!$categoryNames) {
            respond(['error' => 'Belum ada soal aktif tersisa pada tingkat yang terpilih secara acak. Tambahkan atau aktifkan soal di menu Bank soal.'], 422);
        }
        $effects = json_decode((string) $team['effects_json'], true) ?: [];
        $selectedCategory = trim((string) ($input['category'] ?? ''));
        $level = setting($pdo, 'level_' . $difficulty, []);
        if (!empty($effects['choose_category']) && $selectedCategory === '') {
            respond([
                'choose_category' => true,
                'categories' => $categoryNames,
                'difficulty' => $difficulty,
                'difficulty_label' => (string) ($level['label'] ?? $difficulty),
            ]);
        }
        if ($selectedCategory !== '' && !in_array($selectedCategory, $categoryNames, true)) {
            respond(['error' => 'Kategori soal yang dipilih tidak tersedia.'], 422);
        }
        $category = $selectedCategory !== '' ? $selectedCategory : $categoryNames[random_int(0, count($categoryNames) - 1)];
        $query = $pdo->prepare('SELECT id, minigame, prompt, answer, hint FROM questions WHERE difficulty = ? AND minigame = ? AND active = 1 AND used_in_game = 0 ORDER BY RAND() LIMIT 1');
        $query->execute([$difficulty, $category]);
        $question = $query->fetch();
        if (!$question) {
            respond(['error' => 'Soal barusan sudah dipakai. Ambil soal lain.'], 409);
        }
        $question['difficulty'] = $difficulty;
        $question['difficulty_label'] = (string) ($level['label'] ?? $difficulty);
        $question['timer'] = !empty($effects['short_timer']) ? 10 : (int) ($level['timer'] ?? 30) + (int) ($effects['bonus_time'] ?? 0);
        if (empty($effects['hint'])) {
            $question['hint'] = null;
        }
        respond(['question' => $question]);
    }

    if ($action === 'save_settings') {
        $plainRules = [
            'site_name' => [1, 80], 'tagline' => [1, 180], 'announcement' => [0, 500],
        ];
        $settingsChanged = false;
        $pdo->beginTransaction();
        foreach ($plainRules as $key => [$min, $max]) {
            if (!array_key_exists($key, $input)) {
                continue;
            }
            $value = trim((string) ($input[$key] ?? ''));
            if (mb_strlen($value) < $min || mb_strlen($value) > $max) {
                respond(['error' => 'Periksa kembali nama situs, tagline, dan pengumuman.'], 422);
            }
            saveSetting($pdo, $key, $value);
            $settingsChanged = true;
        }
        foreach (['total_rounds' => [1, 50], 'max_stays' => [1, 20]] as $key => [$min, $max]) {
            if (!array_key_exists($key, $input)) {
                continue;
            }
            $value = filter_var($input[$key] ?? null, FILTER_VALIDATE_INT);
            if ($value === false || $value < $min || $value > $max) {
                respond(['error' => 'Nilai konfigurasi ronde belum valid.'], 422);
            }
            saveSetting($pdo, $key, (string) $value);
            $settingsChanged = true;
        }
        if (array_key_exists('stop_when_one_active', $input)) {
            saveSetting($pdo, 'stop_when_one_active', !empty($input['stop_when_one_active']) ? '1' : '0');
            $settingsChanged = true;
        }
        foreach (['easy', 'medium', 'hard', 'expert'] as $level) {
            $key = 'level_' . $level;
            if (!array_key_exists($key, $input)) {
                continue;
            }
            $levelData = $input[$key];
            if (!is_array($levelData) || !isset($levelData['label'], $levelData['reward'], $levelData['penalty'], $levelData['timer'], $levelData['treasure_chance'], $levelData['disaster_chance'])) {
                respond(['error' => 'Data tingkat ekspedisi belum lengkap.'], 422);
            }
            foreach (['reward', 'penalty', 'timer', 'treasure_chance', 'disaster_chance'] as $number) {
                if (!is_numeric($levelData[$number]) || (float) $levelData[$number] < 0 || (float) $levelData[$number] > ($number === 'timer' ? 600 : 1000)) {
                    respond(['error' => 'Nilai hadiah, hukuman, waktu, atau peluang tingkat ekspedisi belum valid.'], 422);
                }
                $levelData[$number] = (int) $levelData[$number];
            }
            $levelData['label'] = trim((string) $levelData['label']);
            if ($levelData['label'] === '' || $levelData['timer'] < 11 || $levelData['treasure_chance'] > 100 || $levelData['disaster_chance'] > 100) {
                respond(['error' => 'Pastikan nama tingkat terisi, timer minimal 11 detik, dan peluang maksimal 100%.'], 422);
            }
            saveSetting($pdo, $key, $levelData);
            $settingsChanged = true;
        }
        foreach (['treasure_rewards', 'disaster_cards', 'gem_rewards'] as $key) {
            if (!array_key_exists($key, $input)) {
                continue;
            }
            $list = $input[$key] ?? null;
            if (!is_array($list) || count($list) < 1 || count($list) > 30) {
                respond(['error' => 'Daftar kartu atau hadiah harus berisi 1–30 pilihan.'], 422);
            }
            foreach ($list as $item) {
                if (!is_array($item) || trim((string) ($item['name'] ?? '')) === '' || mb_strlen((string) $item['name']) > 100) {
                    respond(['error' => 'Nama setiap hadiah dan kartu wajib diisi (maksimal 100 karakter).'], 422);
                }
                if (isset($item['points']) && (!is_numeric($item['points']) || abs((float) $item['points']) > 10000)) {
                    respond(['error' => 'Poin dalam daftar kartu belum valid.'], 422);
                }
                if (isset($item['weight']) && (!is_numeric($item['weight']) || (int) $item['weight'] < 0 || (int) $item['weight'] > 10000)) {
                    respond(['error' => 'Bobot setiap pilihan harus berupa angka antara 0–10.000.'], 422);
                }
            }
            if (array_sum(array_map(static fn(array $item): int => max(0, (int) ($item['weight'] ?? 1)), $list)) < 1) {
                respond(['error' => 'Setidaknya satu pilihan harus memiliki bobot lebih dari nol.'], 422);
            }
            saveSetting($pdo, $key, $list);
            $settingsChanged = true;
        }
        if (!$settingsChanged) {
            $pdo->rollBack();
            respond(['error' => 'Tidak ada pengaturan yang dikirim untuk disimpan.'], 422);
        }
        $pdo->commit();
        respond(['ok' => true]);
    }

    if ($action === 'start_round') {
        $pdo->beginTransaction();
        $current = (int) setting($pdo, 'current_round', 1);
        $total = (int) setting($pdo, 'total_rounds', 8);
        $roundStatus = gameRoundStatus($pdo, $current);
        if ($roundStatus['game_over']) {
            $pdo->rollBack();
            respond(['error' => 'Permainan telah berakhir karena hanya satu kelompok aktif tersisa.'], 422);
        }
        if ($roundStatus['started'] && !$roundStatus['completed']) {
            $pdo->rollBack();
            respond(['error' => 'Ronde ini masih berlangsung. Selesaikan giliran kelompok yang tersisa terlebih dahulu.'], 409);
        }
        if ($roundStatus['completed']) {
            if ($current >= $total) {
                $pdo->rollBack();
                respond(['error' => 'Semua ronde telah selesai.'], 422);
            }
            $current++;
            saveSetting($pdo, 'current_round', (string) $current);
        }
        $playedQuery = $pdo->prepare('SELECT DISTINCT team_id FROM turns WHERE round_number = ?');
        $playedQuery->execute([$current]);
        $playedIds = array_map('intval', $playedQuery->fetchAll(PDO::FETCH_COLUMN));
        $teamIds = array_map('intval', $pdo->query('SELECT id FROM teams WHERE active = 1')->fetchAll(PDO::FETCH_COLUMN));
        $teamIds = array_values(array_filter($teamIds, static fn(int $teamId): bool => !in_array($teamId, $playedIds, true)));
        if (!$teamIds && $current < $total && (int) $pdo->query('SELECT COUNT(*) FROM teams WHERE active = 1')->fetchColumn() > 0) {
            $current++;
            saveSetting($pdo, 'current_round', (string) $current);
            $teamIds = array_map('intval', $pdo->query('SELECT id FROM teams WHERE active = 1')->fetchAll(PDO::FETCH_COLUMN));
        }
        if (!$teamIds) {
            $pdo->rollBack();
            respond(['error' => 'Tidak ada kelompok aktif yang dapat memulai ronde.'], 422);
        }
        for ($index = count($teamIds) - 1; $index > 0; $index--) {
            $swapIndex = random_int(0, $index);
            [$teamIds[$index], $teamIds[$swapIndex]] = [$teamIds[$swapIndex], $teamIds[$index]];
        }
        saveSetting($pdo, 'round_order', $teamIds);
        $pdo->commit();
        respond(['ok' => true, 'round' => $current, 'team_id' => $teamIds[0], 'order' => $teamIds]);
    }

    if ($action === 'reset_game') {
        $pdo->beginTransaction();
        $pdo->exec('DELETE FROM wheel_spins');
        $pdo->exec('DELETE FROM turns');
        $pdo->exec('DELETE FROM score_adjustments');
        $pdo->exec('UPDATE questions SET used_in_game = 0');
        $pdo->exec("UPDATE teams SET points = 0, coins = 0, stay_count = 0, treasure = 0, hidden_gems = 0, ship_damaged = 0, active = 1, eliminated_round = NULL, effects_json = '{}'");
        saveSetting($pdo, 'current_round', '1');
        saveSetting($pdo, 'round_order', []);
        $pdo->commit();
        respond(['ok' => true]);
    }

    if ($action === 'adjust_score') {
        $teamId = (int) ($input['team_id'] ?? 0);
        $pointDelta = filter_var($input['point_delta'] ?? 0, FILTER_VALIDATE_INT);
        $reason = trim((string) ($input['reason'] ?? ''));
        if ($teamId < 1 || $pointDelta === false || $pointDelta === 0 || $reason === '' || mb_strlen($reason) > 255) {
            respond(['error' => 'Isi perubahan poin dan alasan koreksi.'], 422);
        }
        $pdo->beginTransaction();
        $query = $pdo->prepare('SELECT id FROM teams WHERE id = ? FOR UPDATE');
        $query->execute([$teamId]);
        if ($query->fetchColumn() === false) {
            $pdo->rollBack();
            respond(['error' => 'Kelompok yang dipilih tidak ditemukan.'], 422);
        }
        $update = $pdo->prepare('UPDATE teams SET points = points + ? WHERE id = ?');
        $update->execute([$pointDelta, $teamId]);
        $log = $pdo->prepare('INSERT INTO score_adjustments (team_id, point_delta, coin_delta, reason) VALUES (?, ?, ?, ?)');
        $log->execute([$teamId, $pointDelta, 0, $reason]);
        $pdo->commit();
        respond(['ok' => true]);
    }

    if ($action === 'edit_score_adjustment') {
        $id = (int) ($input['id'] ?? 0);
        $teamId = filter_var($input['team_id'] ?? null, FILTER_VALIDATE_INT);
        $pointDelta = filter_var($input['point_delta'] ?? null, FILTER_VALIDATE_INT);
        $reason = trim((string) ($input['reason'] ?? ''));
        if ($id < 1 || $teamId === false || $teamId < 1 || $pointDelta === false || $pointDelta === 0 || $reason === '' || mb_strlen($reason) > 255) {
            respond(['error' => 'Isi perubahan poin dan alasan koreksi dengan benar.'], 422);
        }

        $pdo->beginTransaction();
        $adjustmentQuery = $pdo->prepare('SELECT team_id, point_delta, coin_delta FROM score_adjustments WHERE id = ? FOR UPDATE');
        $adjustmentQuery->execute([$id]);
        $adjustment = $adjustmentQuery->fetch();
        if (!$adjustment) {
            $pdo->rollBack();
            respond(['error' => 'Riwayat koreksi poin tidak ditemukan.'], 404);
        }
        $oldTeamId = (int) $adjustment['team_id'];
        $teamIds = array_values(array_unique([$oldTeamId, $teamId]));
        sort($teamIds, SORT_NUMERIC);
        $teamQuery = $pdo->prepare('SELECT id FROM teams WHERE id IN (' . implode(',', array_fill(0, count($teamIds), '?')) . ') ORDER BY id FOR UPDATE');
        $teamQuery->execute($teamIds);
        $teamRows = $teamQuery->fetchAll();
        if (count($teamRows) !== count($teamIds)) {
            $pdo->rollBack();
            respond(['error' => 'Kelompok yang dipilih tidak ditemukan.'], 422);
        }
        $oldScoreDelta = (int) $adjustment['point_delta'] + ((int) $adjustment['coin_delta'] * (int) setting($pdo, 'coin_conversion', 1));
        if ($oldTeamId === $teamId) {
            $pdo->prepare('UPDATE teams SET points = points + ? WHERE id = ?')
                ->execute([$pointDelta - $oldScoreDelta, $teamId]);
        } else {
            $pdo->prepare('UPDATE teams SET points = points - ? WHERE id = ?')
                ->execute([$oldScoreDelta, $oldTeamId]);
            $pdo->prepare('UPDATE teams SET points = points + ? WHERE id = ?')
                ->execute([$pointDelta, $teamId]);
        }
        $pdo->prepare('DELETE FROM score_adjustments WHERE id = ?')->execute([$id]);
        $pdo->prepare('INSERT INTO score_adjustments (team_id, point_delta, coin_delta, reason) VALUES (?, ?, ?, ?)')
            ->execute([$teamId, $pointDelta, 0, $reason]);
        $pdo->commit();
        respond(['ok' => true]);
    }

    if ($action === 'delete_score_adjustment') {
        $id = (int) ($input['id'] ?? 0);
        if ($id < 1) {
            respond(['error' => 'Riwayat koreksi poin tidak valid.'], 422);
        }
        $pdo->beginTransaction();
        $adjustmentQuery = $pdo->prepare('SELECT team_id, point_delta, coin_delta FROM score_adjustments WHERE id = ? FOR UPDATE');
        $adjustmentQuery->execute([$id]);
        $adjustment = $adjustmentQuery->fetch();
        if (!$adjustment) {
            $pdo->rollBack();
            respond(['error' => 'Riwayat koreksi poin tidak ditemukan.'], 404);
        }
        $teamId = (int) $adjustment['team_id'];
        $teamQuery = $pdo->prepare('SELECT id FROM teams WHERE id = ? FOR UPDATE');
        $teamQuery->execute([$teamId]);
        if ($teamQuery->fetchColumn() === false) {
            $pdo->rollBack();
            respond(['error' => 'Kelompok dari riwayat koreksi tidak ditemukan.'], 404);
        }
        $scoreDelta = (int) $adjustment['point_delta'] + ((int) $adjustment['coin_delta'] * (int) setting($pdo, 'coin_conversion', 1));
        $pdo->prepare('UPDATE teams SET points = points - ? WHERE id = ?')
            ->execute([$scoreDelta, $teamId]);
        $pdo->prepare('DELETE FROM score_adjustments WHERE id = ?')->execute([$id]);
        $pdo->commit();
        respond(['ok' => true]);
    }

    if ($action === 'game_turn') {
        $teamId = (int) ($input['team_id'] ?? 0);
        $choice = (string) ($input['choice'] ?? '');
        $difficultyCode = (string) ($input['difficulty'] ?? 'easy');
        $outcome = (string) ($input['outcome'] ?? '');
        $questionId = (int) ($input['question_id'] ?? 0);
        if (!in_array($choice, ['stay', 'adventure'], true) || !in_array($difficultyCode, ['easy', 'medium', 'hard', 'expert'], true) || ($choice === 'adventure' && (!in_array($outcome, ['correct', 'wrong'], true) || $questionId < 1))) {
            respond(['error' => 'Pilihan giliran belum valid.'], 422);
        }
        $pdo->beginTransaction();
        $query = $pdo->prepare('SELECT * FROM teams WHERE id = ? FOR UPDATE');
        $query->execute([$teamId]);
        $team = $query->fetch();
        if (!$team || !(bool) $team['active']) {
            $pdo->rollBack();
            respond(['error' => 'Kelompok tidak ditemukan atau sudah gugur.'], 422);
        }
        $round = (int) setting($pdo, 'current_round', 1);
        $totalRounds = (int) setting($pdo, 'total_rounds', 8);
        $roundStatus = gameRoundStatus($pdo, $round);
        if (!$roundStatus['started'] || (int) $roundStatus['current_team_id'] !== $teamId || $roundStatus['pending_event'] !== null) {
            $pdo->rollBack();
            respond(['error' => 'Kelompok ini bukan giliran yang sedang dipilih. Mulai ronde atau lanjutkan ke kelompok berikutnya.'], 409);
        }
        $stopAtOne = (string) setting($pdo, 'stop_when_one_active', '0') === '1';
        $activeBeforeTurn = (int) $pdo->query('SELECT COUNT(*) FROM teams WHERE active = 1')->fetchColumn();
        if ($round > $totalRounds || $activeBeforeTurn === 0 || ($stopAtOne && $activeBeforeTurn <= 1)) {
            $pdo->rollBack();
            respond(['error' => 'Permainan sudah selesai. Mulai ulang permainan untuk bermain kembali.'], 422);
        }
        $maxStays = (int) setting($pdo, 'max_stays', 3);
        $coinConversion = (int) setting($pdo, 'coin_conversion', 1);
        $scoreBeforeTurn = (int) $team['points'] + ((int) $team['coins'] * $coinConversion);
        $points = (int) $team['points'];
        $coins = (int) $team['coins'];
        $stays = (int) $team['stay_count'];
        $treasure = (int) $team['treasure'];
        $gems = (int) $team['hidden_gems'];
        $damaged = (int) $team['ship_damaged'];
        $active = (int) $team['active'];
        $effects = json_decode((string) $team['effects_json'], true) ?: [];
        $effectsAtTurnStart = $effects;
        unset($effects['extra_turn']);
        $snapshot = [
            'points' => $points, 'coins' => $coins, 'stay_count' => $stays, 'treasure' => $treasure,
            'hidden_gems' => $gems, 'ship_damaged' => $damaged, 'active' => $active,
            'eliminated_round' => $team['eliminated_round'], 'effects_json' => (string) $team['effects_json'],
            'other_scores' => $pdo->query('SELECT id, points, coins FROM teams WHERE id <> ' . $teamId)->fetchAll(),
            'question_id' => null,
            'max_adjustment_id' => (int) $pdo->query('SELECT COALESCE(MAX(id), 0) FROM score_adjustments')->fetchColumn(),
            'adjustment_totals' => $pdo->query('SELECT team_id, SUM(point_delta) AS point_delta, SUM(coin_delta) AS coin_delta FROM score_adjustments GROUP BY team_id')->fetchAll(),
        ];
        $detail = [];
        $turnType = $choice;
        $turnOutcome = '';
        $pendingEvent = null;

        $forcedStay = !empty($effects['forced_stay'])
            && (int) ($effects['forced_stay_round'] ?? $round) <= $round;
        if ($choice === 'stay' || $forcedStay) {
            $turnType = 'stay';
            $forced = $forcedStay;
            unset($effects['forced_stay']);
            unset($effects['forced_stay_round']);
            $stays++;
            $damaged = 0;
            if ($stays >= $maxStays) {
                $active = 0;
                $turnOutcome = 'eliminated';
                $detail[] = 'Stay ke-' . $stays . ' · kelompok gugur';
            } else {
                $turnOutcome = $forced ? 'forced_stay' : 'safe_stay';
                $detail[] = ($forced ? 'Stay wajib' : 'Stay aman') . ' · tanpa perubahan poin';
            }
        } else {
            $questionQuery = $pdo->prepare('SELECT id, minigame FROM questions WHERE id = ? AND difficulty = ? AND active = 1 AND used_in_game = 0 FOR UPDATE');
            $questionQuery->execute([$questionId, $difficultyCode]);
            $question = $questionQuery->fetch();
            if (!$question) {
                $pdo->rollBack();
                respond(['error' => 'Soal ini sudah dipakai atau tidak sesuai tingkat. Ambil soal baru.'], 409);
            }
            $manualCategory = trim((string) ($input['category'] ?? ''));
            if ($manualCategory !== '' && $manualCategory !== $question['minigame']) {
                $pdo->rollBack();
                respond(['error' => 'Kategori soal tidak sesuai dengan soal yang dipilih. Ambil soal baru.'], 409);
            }
            $pdo->prepare('UPDATE questions SET used_in_game = 1 WHERE id = ?')->execute([$questionId]);
            $snapshot['question_id'] = $questionId;
            if ($manualCategory === '') {
                weightedSpin($pdo, $teamId, null, 'W2', (string) $question['minigame']);
            } else {
                unset($effects['choose_category']);
            }
            unset($effects['bonus_time']);
            if (!empty($input['use_retry'])) {
                if ((int) ($effects['retry'] ?? 0) < 1) {
                    $pdo->rollBack();
                    respond(['error' => 'Kelompok ini tidak memiliki token jawab ulang.'], 422);
                }
                $effects['retry']--;
                $detail[] = 'Token jawab ulang digunakan';
            }
            $level = setting($pdo, 'level_' . $difficultyCode, []);
            $turnOutcome = $outcome;
            $double = !empty($effects['double']);
            unset($effects['double']);
            $bonus = $outcome === 'correct' ? (int) ($level['reward'] ?? 10) * ($double ? 2 : 1) : -(int) ($level['penalty'] ?? 5);
            $points += $bonus;
            $detail[] = ($outcome === 'correct' ? 'Jawaban benar' : 'Jawaban salah') . ' · ' . ($bonus > 0 ? '+' : '') . $bonus . ' poin';
            if ($outcome === 'correct') {
                $gotTreasure = random_int(1, 100) <= (int) ($level['treasure_chance'] ?? 5);
                weightedSpin($pdo, $teamId, null, 'W3', $gotTreasure ? 'Treasure' : 'Kosong');
                if ($gotTreasure) {
                    $detail[] = 'Berhasil menjawab · peluang Treasure didapat';
                    $pendingEvent = ['type' => 'treasure'];
                } else {
                    $detail[] = 'Roda Treasure · belum beruntung';
                }
            } else {
                $gotDisaster = random_int(1, 100) <= (int) ($level['disaster_chance'] ?? 10);
                weightedSpin($pdo, $teamId, null, 'W4', $gotDisaster ? 'Musibah' : 'Aman');
                if ($gotDisaster && (int) ($effects['shield'] ?? 0) > 0) {
                    $effects['shield']--;
                    $detail[] = 'Kebal musibah aktif · kartu dibatalkan';
                } elseif ($gotDisaster) {
                    $detail[] = 'Jawaban salah · kelompok terkena peluang musibah';
                    $pendingEvent = ['type' => 'disaster'];
                } else {
                    $detail[] = 'Roda Musibah · kelompok aman';
                }
            }
            if (!empty($effectsAtTurnStart['short_timer'])) {
                unset($effects['short_timer']);
            }
            if (!empty($effectsAtTurnStart['forbid_member'])) {
                unset($effects['forbid_member']);
            }
            if (!empty($effectsAtTurnStart['hint'])) {
                unset($effects['hint']);
            }
        }

        $update = $pdo->prepare('UPDATE teams SET points = ?, coins = ?, stay_count = ?, treasure = ?, hidden_gems = ?, ship_damaged = ?, active = ?, eliminated_round = ?, effects_json = ? WHERE id = ?');
        $update->execute([
            $points, $coins, $stays, $treasure, $gems, $damaged, $active,
            $active ? null : $round,
            json_encode($effects, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            $teamId,
        ]);
        $scoreAfterTurn = $points + ($coins * $coinConversion);
        $scoreDelta = $scoreAfterTurn - $scoreBeforeTurn;
        $details = [
            'summary' => $detail,
            'snapshot' => $snapshot,
            'pending_event' => $pendingEvent,
            'event_history' => [],
            'score_delta' => $scoreDelta,
        ];
        $insert = $pdo->prepare('INSERT INTO turns (team_id, round_number, turn_type, difficulty, question_id, outcome, details_json) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $insert->execute([
            $teamId, $round, $turnType, $turnType === 'adventure' ? $difficultyCode : null, $turnType === 'adventure' ? $questionId : null, $turnOutcome,
            json_encode($details, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ]);
        $turnId = (int) $pdo->lastInsertId();
        $pdo->prepare('UPDATE wheel_spins SET turn_id = ? WHERE team_id = ? AND turn_id IS NULL ORDER BY id DESC LIMIT 10')->execute([$turnId, $teamId]);
        $pdo->commit();
        respond([
            'ok' => true,
            'summary' => $detail,
            'score_delta' => $scoreDelta,
            'pending_event' => $pendingEvent,
        ]);
    }

    if ($action === 'resolve_event') {
        $teamId = (int) ($input['team_id'] ?? 0);
        $choice = (string) ($input['choice'] ?? '');
        $targetId = (int) ($input['target_id'] ?? 0);
        $targetMode = (string) ($input['target_mode'] ?? 'manual');
        if (!in_array($targetMode, ['manual', 'random'], true)) {
            respond(['error' => 'Cara memilih kelompok target tidak valid.'], 422);
        }
        $pdo->beginTransaction();
        $turn = $pdo->query('SELECT * FROM turns ORDER BY id DESC LIMIT 1 FOR UPDATE')->fetch();
        if (!$turn || (int) $turn['team_id'] !== $teamId) {
            $pdo->rollBack();
            respond(['error' => 'Tidak ada hadiah atau musibah yang menunggu untuk kelompok ini.'], 409);
        }
        $details = json_decode((string) $turn['details_json'], true) ?: [];
        $pending = $details['pending_event'] ?? null;
        if (!is_array($pending)) {
            $pdo->rollBack();
            respond(['error' => 'Roda ini sudah diselesaikan.'], 409);
        }
        $teamQuery = $pdo->prepare('SELECT * FROM teams WHERE id = ? FOR UPDATE');
        $teamQuery->execute([$teamId]);
        $team = $teamQuery->fetch();
        if (!$team) {
            $pdo->rollBack();
            respond(['error' => 'Kelompok permainan tidak ditemukan.'], 404);
        }
        $coinConversion = (int) setting($pdo, 'coin_conversion', 1);
        $points = (int) $team['points'];
        $coins = (int) $team['coins'];
        $treasure = (int) $team['treasure'];
        $gems = (int) $team['hidden_gems'];
        $damaged = (int) $team['ship_damaged'];
        $effects = json_decode((string) $team['effects_json'], true) ?: [];
        $summary = is_array($details['summary'] ?? null) ? $details['summary'] : [];
        $eventHistory = is_array($details['event_history'] ?? null) ? $details['event_history'] : [];
        $eventType = (string) ($pending['type'] ?? '');
        $nextPending = null;
        $rollResult = null;

        if (in_array($eventType, ['treasure', 'disaster', 'gem'], true)) {
            $cardKey = $eventType === 'treasure' ? 'treasure_rewards' : ($eventType === 'disaster' ? 'disaster_cards' : 'gem_rewards');
            $cards = setting($pdo, $cardKey, []);
            if (!is_array($cards) || count($cards) === 0) {
                $pdo->rollBack();
                respond(['error' => 'Daftar kartu wheel kosong. Lengkapi pengaturan kartu terlebih dahulu.'], 422);
            }
            $card = weightedChoice($cards);
            $cardName = (string) ($card['name'] ?? 'Hasil wheel');
            $effect = (string) ($card['effect'] ?? '');
            $cardPoints = (int) ($card['points'] ?? 0);
            $wheelCode = $eventType === 'treasure' ? 'W6' : ($eventType === 'disaster' ? 'W5' : 'W7');
            weightedSpin($pdo, $teamId, (int) $turn['id'], $wheelCode, $cardName);
            $rollResult = ['type' => $eventType, 'name' => $cardName];

            if ($eventType === 'treasure') {
                $points += $cardPoints;
                $treasure++;
                $treasureValues = is_array($effects['treasure_values'] ?? null) ? $effects['treasure_values'] : [];
                $treasureValues[] = $cardPoints;
                $effects['treasure_values'] = $treasureValues;
                $summary[] = 'Treasure didapat · ' . $cardName . ($cardPoints !== 0 ? ' · ' . ($cardPoints > 0 ? '+' : '') . $cardPoints . ' poin' : '');
                if ($effect === 'gem') {
                    $gems++;
                    $nextPending = ['type' => 'gem', 'treasure_index' => count($treasureValues) - 1];
                    $summary[] = 'Hidden Gem ditemukan · putar dadu Hidden Gem';
                } elseif ($effect === 'pirate_choice' && $treasure > 0) {
                    $nextPending = ['type' => 'choice', 'effect' => $effect, 'card_name' => $cardName];
                } elseif (in_array($effect, ['swap_points', 'steal_points'], true)) {
                    $targets = $pdo->prepare('SELECT id FROM teams WHERE active = 1 AND id <> ?');
                    $targets->execute([$teamId]);
                    $targetIds = array_map('intval', $targets->fetchAll(PDO::FETCH_COLUMN));
                    if ($targetIds) {
                        $nextPending = ['type' => 'target', 'effect' => $effect, 'card_name' => $cardName, 'target_ids' => $targetIds];
                    } else {
                        $summary[] = 'Tidak ada kelompok aktif lain untuk dipilih sebagai target';
                    }
                } elseif ($effect !== '') {
                    $effectText = applyEffect($effects, $effect, $teamId, $pdo, $points, $coins, $treasure, $gems, $damaged);
                    if ($effect === 'extra_turn') {
                        $beforeEffects = json_decode((string) ($details['snapshot']['effects_json'] ?? '{}'), true) ?: [];
                        if (!empty($beforeEffects['extra_turn'])) {
                            unset($effects['extra_turn']);
                            $effectText = 'Treasure · giliran tambahan tidak menumpuk';
                        }
                    }
                    if ($effectText !== '') {
                        $summary[] = $effectText;
                    }
                }
            } elseif ($eventType === 'disaster') {
                if (in_array($effect, ['pirate_choice', 'fire_choice'], true)) {
                    $cardPoints = 0;
                }
                $points += $cardPoints;
                $summary[] = 'Kartu musibah · ' . $cardName . ($cardPoints !== 0 ? ' · ' . ($cardPoints > 0 ? '+' : '') . $cardPoints . ' poin' : '');
                if ($effect === 'pirate_choice') {
                    if ($treasure > 0) {
                        $nextPending = ['type' => 'choice', 'effect' => $effect, 'card_name' => $cardName];
                    } else {
                        $points -= 20;
                        $summary[] = 'Tidak punya Treasure · otomatis kehilangan 20 poin';
                    }
                } elseif ($effect === 'fire_choice') {
                    $damaged = 1;
                    $effects['ship_damaged_round'] = (int) $turn['round_number'];
                    if ($gems > 0) {
                        $nextPending = ['type' => 'choice', 'effect' => $effect, 'card_name' => $cardName];
                    } else {
                        $points -= 15;
                        $summary[] = 'Tidak punya Hidden Gem · otomatis kehilangan 15 poin';
                    }
                } elseif ($effect !== '') {
                    $effectText = applyEffect($effects, $effect, $teamId, $pdo, $points, $coins, $treasure, $gems, $damaged);
                    if ($effectText !== '') {
                        $summary[] = $effectText;
                    }
                }
            } else {
                $points += $cardPoints;
                if ($effect === 'rival_penalty') {
                    $pdo->prepare('UPDATE teams SET points = points + (coins * ?) - 5, coins = 0 WHERE active = 1 AND id <> ?')
                        ->execute([$coinConversion, $teamId]);
                    $summary[] = 'Hidden Gem · semua kelompok aktif lain kehilangan 5 poin';
                } elseif ($effect !== '') {
                    if ($effect === 'shield') {
                        $effects[$effect] = (int) ($effects[$effect] ?? 0) + 1;
                    } else {
                        $effects[$effect] = true;
                    }
                    $summary[] = 'Hidden Gem · ' . $cardName;
                } else {
                    $summary[] = 'Hidden Gem · ' . $cardName;
                }
                if ($cardPoints !== 0) {
                    if (isset($pending['treasure_index'])) {
                        $values = is_array($effects['treasure_values'] ?? null) ? $effects['treasure_values'] : [];
                        $treasureIndex = (int) $pending['treasure_index'];
                        if (array_key_exists($treasureIndex, $values)) {
                            $values[$treasureIndex] = (int) $values[$treasureIndex] + $cardPoints;
                            $effects['treasure_values'] = $values;
                        }
                    }
                    $summary[] = 'Hadiah Hidden Gem · ' . ($cardPoints > 0 ? '+' : '') . $cardPoints . ' poin';
                }
            }
            $eventHistory[] = ['type' => $eventType, 'result' => $cardName];
        } elseif ($eventType === 'choice') {
            $effect = (string) ($pending['effect'] ?? '');
            if ($effect === 'pirate_choice') {
                if ($choice === 'points') {
                    $points -= 20;
                    $summary[] = 'Diserang bajak laut · kehilangan 20 poin';
                } elseif ($choice === 'treasure' && $treasure > 0) {
                    $values = is_array($effects['treasure_values'] ?? null) ? $effects['treasure_values'] : [];
                    while (count($values) < $treasure) {
                        $values[] = 0;
                    }
                    $lostValue = (int) array_shift($values);
                    $effects['treasure_values'] = array_values($values);
                    $treasure--;
                    $points -= $lostValue;
                    $summary[] = 'Diserang bajak laut · mengorbankan 1 Treasure, kehilangan ' . $lostValue . ' poin';
                } else {
                    $pdo->rollBack();
                    respond(['error' => 'Pilih kehilangan 20 poin atau korbankan satu Treasure.'], 422);
                }
            } elseif ($effect === 'fire_choice') {
                $damaged = 1;
                if ($choice === 'points') {
                    $points -= 15;
                    $summary[] = 'Kapal terbakar · kehilangan 15 poin';
                } elseif ($choice === 'gem' && $gems > 0) {
                    $gems--;
                    $summary[] = 'Kapal terbakar · mengorbankan 1 Hidden Gem';
                } else {
                    $pdo->rollBack();
                    respond(['error' => 'Pilih kehilangan 15 poin atau korbankan satu Hidden Gem.'], 422);
                }
            } else {
                $pdo->rollBack();
                respond(['error' => 'Pilihan kartu tidak dikenal.'], 422);
            }
            $eventHistory[] = ['type' => 'choice', 'result' => $choice];
        } elseif ($eventType === 'target') {
            $effect = (string) ($pending['effect'] ?? '');
            $targetIds = array_map('intval', (array) ($pending['target_ids'] ?? []));
            if ($targetMode === 'random') {
                if (!$targetIds) {
                    $pdo->rollBack();
                    respond(['error' => 'Tidak ada kelompok aktif yang bisa dijadikan target.'], 422);
                }
                $targetId = $targetIds[random_int(0, count($targetIds) - 1)];
            }
            if (!in_array($targetId, $targetIds, true)) {
                $pdo->rollBack();
                respond(['error' => 'Pilih kelompok aktif yang valid sebagai target.'], 422);
            }
            $targetQuery = $pdo->prepare('SELECT * FROM teams WHERE id = ? AND active = 1 FOR UPDATE');
            $targetQuery->execute([$targetId]);
            $target = $targetQuery->fetch();
            if (!$target) {
                $pdo->rollBack();
                respond(['error' => 'Kelompok target sudah tidak aktif.'], 409);
            }
            $targetPoints = (int) $target['points'] + ((int) $target['coins'] * $coinConversion);
            $ownPoints = $points + ($coins * $coinConversion);
            if ($effect === 'swap_points') {
                $points = $targetPoints;
                $coins = 0;
                $pdo->prepare('UPDATE teams SET points = ?, coins = 0 WHERE id = ?')->execute([$ownPoints, $targetId]);
                $summary[] = 'Tukar posisi poin dengan ' . $target['name'];
            } elseif ($effect === 'steal_points') {
                $points = $ownPoints + 10;
                $coins = 0;
                $pdo->prepare('UPDATE teams SET points = points + (coins * ?) - 10, coins = 0 WHERE id = ?')
                    ->execute([$coinConversion, $targetId]);
                $summary[] = 'Mencuri 10 poin dari ' . $target['name'];
            } else {
                $pdo->rollBack();
                respond(['error' => 'Efek target tidak dikenal.'], 422);
            }
            if ($targetMode === 'random') {
                weightedSpin($pdo, $teamId, (int) $turn['id'], 'W8', (string) $target['name']);
            }
            $eventHistory[] = ['type' => 'target', 'result' => (string) $target['name']];
        } else {
            $pdo->rollBack();
            respond(['error' => 'Tahap wheel tidak valid.'], 422);
        }

        $updateTeam = $pdo->prepare('UPDATE teams SET points = ?, coins = ?, treasure = ?, hidden_gems = ?, ship_damaged = ?, effects_json = ? WHERE id = ?');
        $updateTeam->execute([
            $points, $coins, $treasure, $gems, $damaged,
            json_encode($effects, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $teamId,
        ]);
        $details['summary'] = $summary;
        $details['event_history'] = $eventHistory;
        $details['pending_event'] = $nextPending;
        $snapshot = $details['snapshot'] ?? [];
        $scoreBefore = (int) ($snapshot['points'] ?? 0) + ((int) ($snapshot['coins'] ?? 0) * $coinConversion);
        $scoreAfter = $points + ($coins * $coinConversion);
        $details['score_delta'] = $scoreAfter - $scoreBefore;
        $pdo->prepare('UPDATE turns SET details_json = ? WHERE id = ?')
            ->execute([json_encode($details, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (int) $turn['id']]);
        $pdo->commit();
        respond([
            'ok' => true,
            'summary' => $summary,
            'score_delta' => $scoreAfter - $scoreBefore,
            'pending_event' => $nextPending,
            'roll_result' => $rollResult,
        ]);
    }

    if ($action === 'undo_turn') {
        $teamId = (int) ($input['team_id'] ?? 0);
        $pdo->beginTransaction();
        $query = $pdo->query('SELECT * FROM turns ORDER BY id DESC LIMIT 1 FOR UPDATE');
        $turn = $query->fetch();
        if (!$turn || (int) $turn['team_id'] !== $teamId) {
            $pdo->rollBack();
            respond(['error' => 'Undo hanya dapat membatalkan giliran permainan yang paling terakhir.'], 422);
        }
        $details = json_decode((string) $turn['details_json'], true) ?: [];
        $snapshot = $details['snapshot'] ?? null;
        if (!is_array($snapshot)) {
            $pdo->rollBack();
            respond(['error' => 'Data pemulihan giliran tidak ditemukan.'], 500);
        }
        $adjustment = $pdo->prepare('SELECT id FROM score_adjustments WHERE id > ? LIMIT 1');
        $adjustment->execute([(int) ($snapshot['max_adjustment_id'] ?? 0)]);
        if ($adjustment->fetchColumn() !== false) {
            $pdo->rollBack();
            respond(['error' => 'Ada koreksi skor manual setelah giliran tersebut. Selesaikan koreksi itu sebelum menggunakan Undo.'], 409);
        }
        if (isset($snapshot['adjustment_totals']) && is_array($snapshot['adjustment_totals'])) {
            $currentTotals = $pdo->query('SELECT team_id, SUM(point_delta) AS point_delta, SUM(coin_delta) AS coin_delta FROM score_adjustments GROUP BY team_id ORDER BY team_id')->fetchAll();
            $snapshotTotals = $snapshot['adjustment_totals'];
            usort($snapshotTotals, static fn(array $a, array $b): int => (int) $a['team_id'] <=> (int) $b['team_id']);
            foreach ($snapshotTotals as &$total) {
                $total['team_id'] = (int) $total['team_id'];
                $total['point_delta'] = (int) $total['point_delta'];
                $total['coin_delta'] = (int) $total['coin_delta'];
            }
            unset($total);
            foreach ($currentTotals as &$total) {
                $total['team_id'] = (int) $total['team_id'];
                $total['point_delta'] = (int) $total['point_delta'];
                $total['coin_delta'] = (int) $total['coin_delta'];
            }
            unset($total);
            if ($currentTotals !== $snapshotTotals) {
                $pdo->rollBack();
                respond(['error' => 'Riwayat koreksi skor berubah setelah giliran tersebut. Periksa skor sebelum menggunakan Undo.'], 409);
            }
        }
        $restore = $pdo->prepare('UPDATE teams SET points = ?, coins = ?, stay_count = ?, treasure = ?, hidden_gems = ?, ship_damaged = ?, active = ?, eliminated_round = ?, effects_json = ? WHERE id = ?');
        $restore->execute([
            $snapshot['points'], $snapshot['coins'], $snapshot['stay_count'], $snapshot['treasure'],
            $snapshot['hidden_gems'], $snapshot['ship_damaged'], $snapshot['active'],
            $snapshot['eliminated_round'], $snapshot['effects_json'], $teamId,
        ]);
        if (isset($snapshot['other_scores']) && is_array($snapshot['other_scores'])) {
            $restorePoints = $pdo->prepare('UPDATE teams SET points = ?, coins = ? WHERE id = ?');
            foreach ($snapshot['other_scores'] as $other) {
                $restorePoints->execute([(int) $other['points'], (int) ($other['coins'] ?? 0), (int) $other['id']]);
            }
        }
        $pdo->prepare('DELETE FROM wheel_spins WHERE turn_id = ?')->execute([(int) $turn['id']]);
        if (!empty($snapshot['question_id'])) {
            $pdo->prepare('UPDATE questions SET used_in_game = 0 WHERE id = ?')->execute([(int) $snapshot['question_id']]);
        }
        $pdo->prepare('DELETE FROM turns WHERE id = ?')->execute([(int) $turn['id']]);
        $pdo->commit();
        respond(['ok' => true]);
    }

    respond(['error' => 'Aksi tidak ditemukan.'], 404);
} catch (Throwable $exception) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('Jack The Adventure API: ' . $exception->getMessage());
    respond(['error' => 'Terjadi kesalahan saat menyimpan data. Coba lagi atau periksa koneksi MySQL.'], 500);
}
