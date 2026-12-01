CREATE TABLE IF NOT EXISTS admin_users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(80) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
    setting_key VARCHAR(80) PRIMARY KEY,
    setting_value LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS teams (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    color VARCHAR(7) NOT NULL DEFAULT '#3563e9',
    sort_order INT NOT NULL DEFAULT 0,
    points INT NOT NULL DEFAULT 0,
    coins INT UNSIGNED NOT NULL DEFAULT 0,
    stay_count INT UNSIGNED NOT NULL DEFAULT 0,
    treasure INT UNSIGNED NOT NULL DEFAULT 0,
    hidden_gems INT UNSIGNED NOT NULL DEFAULT 0,
    ship_damaged TINYINT(1) NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    eliminated_round INT UNSIGNED NULL,
    effects_json LONGTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_team_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notices (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_id BIGINT UNSIGNED NULL,
    kind ENUM('event', 'fine') NOT NULL,
    title VARCHAR(140) NOT NULL,
    description TEXT NOT NULL,
    amount DECIMAL(12,2) NULL,
    due_date DATE NULL,
    status ENUM('open', 'done', 'paid') NOT NULL DEFAULT 'open',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notice_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    KEY idx_notice_team_status (team_id, status),
    KEY idx_notice_due (due_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS questions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    difficulty ENUM('easy', 'medium', 'hard', 'expert') NOT NULL,
    minigame VARCHAR(100) NOT NULL,
    prompt TEXT NOT NULL,
    answer TEXT NOT NULL,
    hint TEXT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    used_in_game TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_question_pool (difficulty, active, used_in_game)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS turns (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_id BIGINT UNSIGNED NOT NULL,
    round_number INT UNSIGNED NOT NULL,
    turn_type ENUM('stay', 'adventure') NOT NULL,
    difficulty VARCHAR(30) NULL,
    question_id BIGINT UNSIGNED NULL,
    outcome VARCHAR(40) NOT NULL,
    details_json LONGTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_turn_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    KEY idx_turn_team_round (team_id, round_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wheel_spins (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_id BIGINT UNSIGNED NOT NULL,
    turn_id BIGINT UNSIGNED NULL,
    wheel_code VARCHAR(8) NOT NULL,
    result_label VARCHAR(120) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_wheel_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT fk_wheel_turn FOREIGN KEY (turn_id) REFERENCES turns(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS score_adjustments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    team_id BIGINT UNSIGNED NOT NULL,
    point_delta INT NOT NULL DEFAULT 0,
    coin_delta INT NOT NULL DEFAULT 0,
    reason VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_adjustment_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO settings (setting_key, setting_value) VALUES
('site_name', 'Jack The Adventure'),
('tagline', 'Petualangan seru dimulai dari sini.'),
('announcement', 'Selamat datang, para petualang! Cek jadwal dan pengumuman kelompokmu.'),
('total_rounds', '8'),
('max_stays', '3'),
('stop_when_one_active', '0'),
('card_settings_version', '3'),
('level_easy', '{"label":"Mudah","reward":10,"penalty":5,"timer":30,"treasure_chance":5,"disaster_chance":10}'),
('level_medium', '{"label":"Sedang","reward":20,"penalty":10,"timer":45,"treasure_chance":10,"disaster_chance":25}'),
('level_hard', '{"label":"Sulit","reward":30,"penalty":15,"timer":60,"treasure_chance":35,"disaster_chance":50}'),
('level_expert', '{"label":"Sangat Sulit","reward":40,"penalty":20,"timer":90,"treasure_chance":60,"disaster_chance":75}'),
('treasure_rewards', '[{"name":"+20 poin","points":20},{"name":"+30 poin","points":30},{"name":"Kebal musibah","effect":"shield"},{"name":"Jawab ulang satu soal","effect":"retry"},{"name":"Tukar posisi poin dengan kelompok lain","effect":"swap_points"},{"name":"Curi 10 poin lawan","effect":"steal_points"},{"name":"Tambahan satu giliran","effect":"extra_turn"},{"name":"Tambahan 10 detik waktu jawab","effect":"bonus_time"},{"name":"Hidden Gem","effect":"gem"}]'),
('disaster_cards', '[{"name":"Diserang hiu","points":-10},{"name":"Kapal bocor","effect":"forced_stay"},{"name":"Badai laut","points":-15},{"name":"Diserang bajak laut","effect":"pirate_choice"},{"name":"Perbekalan hilang","effect":"lose_coins"},{"name":"Digigit ular","effect":"short_timer"},{"name":"Kapal terbakar","effect":"fire_choice"}]'),
('gem_rewards', '[{"name":"Poin ekspedisi ganda","effect":"double"},{"name":"Pilih kategori soal","effect":"choose_category"},{"name":"Kebal musibah","effect":"shield"},{"name":"Lihat petunjuk","effect":"hint"},{"name":"Semua lawan -5 poin","effect":"rival_penalty"},{"name":"+30 poin","points":30}]');

INSERT IGNORE INTO teams (name, color, sort_order, effects_json) VALUES
('Penjelajah Utara', '#3563e9', 1, '{}'),
('Penjaga Harta', '#e88b36', 2, '{}'),
('Bajak Laut Baik', '#7a58c1', 3, '{}'),
('Bintang Laut', '#1d9a83', 4, '{}');

INSERT IGNORE INTO notices (team_id, kind, title, description, amount, due_date, status)
SELECT id, 'event', 'Briefing petualangan', 'Berkumpul di aula sebelum ronde pertama dimulai.', NULL, CURDATE() + INTERVAL 2 DAY, 'open'
FROM teams WHERE name = 'Penjelajah Utara';
INSERT IGNORE INTO notices (team_id, kind, title, description, amount, due_date, status)
SELECT id, 'fine', 'Iuran perlengkapan', 'Konfirmasi pembayaran perlengkapan kelompok kepada host.', 15000, CURDATE() + INTERVAL 5 DAY, 'open'
FROM teams WHERE name = 'Penjaga Harta';
