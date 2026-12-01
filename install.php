<?php
declare(strict_types=1);

require __DIR__ . '/config.php';
require_once __DIR__ . '/question_import.php';
startAppSession();

$message = '';
$error = '';

try {
    $pdo = db();
    $userCount = (int) $pdo->query('SELECT COUNT(*) FROM admin_users')->fetchColumn();
    if ($userCount > 0) {
        http_response_code(403);
        exit('Aplikasi sudah dipasang. Buka panel admin untuk masuk.');
    }
} catch (Throwable $exception) {
    $userCount = 0;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $username = trim((string) ($_POST['username'] ?? ''));
    $password = (string) ($_POST['password'] ?? '');
    $confirmation = (string) ($_POST['password_confirmation'] ?? '');

    if (strlen($username) < 3 || strlen($username) > 80) {
        $error = 'Username harus berisi 3–80 karakter.';
    } elseif (strlen($password) < 10) {
        $error = 'Kata sandi harus memiliki minimal 10 karakter.';
    } elseif ($password !== $confirmation) {
        $error = 'Konfirmasi kata sandi tidak cocok.';
    } else {
        try {
            $pdo = db(false);
            $databaseName = preg_replace('/[^a-zA-Z0-9_]/', '', DB_NAME);
            $pdo->exec('CREATE DATABASE IF NOT EXISTS `' . $databaseName . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
            $pdo->exec('USE `' . $databaseName . '`');
            $schema = file_get_contents(__DIR__ . '/schema.sql');
            if ($schema === false) {
                throw new RuntimeException('File schema.sql tidak ditemukan.');
            }
            foreach (array_filter(array_map('trim', explode(';', $schema))) as $statement) {
                $pdo->exec($statement);
            }
            importBankQuestions($pdo);
            $insert = $pdo->prepare('INSERT INTO admin_users (username, password_hash) VALUES (?, ?)');
            $insert->execute([$username, password_hash($password, PASSWORD_DEFAULT)]);
            session_regenerate_id(true);
            $_SESSION['admin_id'] = (int) $pdo->lastInsertId();
            $_SESSION['admin_username'] = $username;
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
            header('Location: admin.php');
            exit;
        } catch (Throwable $exception) {
            error_log('Jack The Adventure installer: ' . $exception->getMessage());
            $error = 'Instalasi gagal. Pastikan MySQL aktif dan pengaturan database pada config.php sudah benar.';
        }
    }
}
?>
<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Instalasi · Jack The Adventure</title>
    <link rel="stylesheet" href="assets/style.css">
</head>
<body class="login-page">
    <main class="login-card">
        <a class="brand-mark" href="index.php"><span>✦</span> JACK <b>THE ADVENTURE</b></a>
        <p class="eyebrow">PENYIAPAN AWAL</p>
        <h1>Buat akun<br><span>admin kamu.</span></h1>
        <p class="muted">Akun ini dipakai untuk mengatur kelompok, permainan, event, dan denda. Pastikan MySQL aktif sebelum melanjutkan.</p>
        <?php if ($error !== ''): ?><div class="notice-inline notice-error"><?= htmlspecialchars($error, ENT_QUOTES, 'UTF-8') ?></div><?php endif; ?>
        <form method="post" class="stack-form">
            <label>Username<input name="username" minlength="3" maxlength="80" required autocomplete="username"></label>
            <label>Kata sandi<input type="password" name="password" minlength="10" required autocomplete="new-password"></label>
            <label>Ulangi kata sandi<input type="password" name="password_confirmation" minlength="10" required autocomplete="new-password"></label>
            <button class="button button-primary button-wide" type="submit">Pasang website <span>→</span></button>
        </form>
        <p class="fine-print">Kata sandi disimpan sebagai hash. Kredensial database dapat diatur di <code>config.php</code>.</p>
    </main>
</body>
</html>
