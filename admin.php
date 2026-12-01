<?php
declare(strict_types=1);
?>
<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#153a3a">
    <title>Panel Admin · Jack The Adventure</title>
    <link rel="stylesheet" href="assets/style.css?v=5">
</head>
<body class="admin-page">
    <section id="login-view" class="login-page">
        <main class="login-card">
            <a class="brand-mark" href="index.php"><span>✦</span> JACK <b>THE ADVENTURE</b></a>
            <p class="eyebrow">PANEL PENGELOLA</p>
            <h1>Semua petualangan<br><span>di tanganmu.</span></h1>
            <p class="muted">Masuk untuk mengatur kelompok, skor, event, denda, dan aturan permainan.</p>
            <form id="login-form" class="stack-form">
                <label>Username<input name="username" required autocomplete="username"></label>
                <label>Kata sandi<input type="password" name="password" required autocomplete="current-password"></label>
                <button class="button button-primary button-wide" type="submit">Masuk ke panel <span>→</span></button>
                <p id="login-error" class="form-error" hidden></p>
            </form>
            <p class="fine-print">Belum memasang website? <a href="install.php">Mulai instalasi admin</a></p>
        </main>
    </section>

    <div id="admin-app" class="admin-shell" hidden>
        <aside class="admin-sidebar">
            <a class="brand-mark sidebar-brand" href="index.php"><span>✦</span> JACK <b>THE ADVENTURE</b></a>
            <p class="sidebar-label">WORKSPACE</p>
            <nav class="admin-nav" aria-label="Navigasi admin">
                <button class="admin-nav-item active" data-tab="dashboard"><span>▦</span> Ringkasan</button>
                <button class="admin-nav-item" data-tab="game"><span>♧</span> Pantau permainan</button>
                <button class="admin-nav-item" data-tab="scores"><span>★</span> Riwayat poin</button>
                <button class="admin-nav-item" data-tab="questions"><span>?</span> Bank soal</button>
                <button class="admin-nav-item" data-tab="teams"><span>♙</span> Kelompok</button>
                <button class="admin-nav-item" data-tab="notices"><span>✉</span> Event &amp; denda</button>
                <button class="admin-nav-item" data-tab="settings"><span>⚙</span> Aturan &amp; tampilan</button>
            </nav>
            <div class="sidebar-bottom"><a href="index.php">↗ <span>Lihat website</span></a><button id="logout-button">⇥ <span>Keluar</span></button></div>
        </aside>
        <main class="admin-main">
            <header class="admin-topbar"><div><p class="eyebrow" id="admin-breadcrumb">PANEL PENGELOLA</p><h1 id="admin-page-title">Ringkasan</h1></div><div class="admin-user"><span class="admin-avatar">✦</span><span><b id="admin-username">Admin</b><small>Host permainan</small></span></div></header>
            <div id="admin-content" class="admin-content"></div>
        </main>
    </div>
    <div id="modal-root"></div>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>
    <script src="assets/admin.js?v=8" defer></script>
</body>
</html>
