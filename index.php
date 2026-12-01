<?php
declare(strict_types=1);
?>
<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#153a3a">
    <meta name="description" content="Papan petualangan, skor, event, dan denda Jack The Adventure.">
    <title>Jack The Adventure · Papan Petualangan</title>
    <link rel="stylesheet" href="assets/style.css?v=4">
</head>
<body class="public-page">
    <header class="topbar">
        <a class="brand-mark" href="index.php"><span>✦</span> JACK <b>THE ADVENTURE</b></a>
        <nav class="top-nav"><a class="top-nav-link active" href="#papan">Papan petualangan</a><a class="top-nav-link" href="#host-game">Permainan langsung</a><a class="button button-outline button-small" href="admin.php">Panel admin <span>↗</span></a></nav>
    </header>

    <main>
        <section class="adventure-hero">
            <div class="hero-copy">
                <div class="eyebrow eyebrow-light"><span class="live-dot"></span> <span id="site-tagline">PAPAN PETUALANGAN</span></div>
                <h1>Siap untuk<br><em>petualangan</em> berikutnya?</h1>
                <p id="hero-announcement">Memuat pengumuman terbaru...</p>
                <a class="button button-cream" href="#kelompok">Lihat kelompokmu <span>↓</span></a>
            </div>
            <div class="hero-art" aria-hidden="true">
                <div class="sun-disc"></div><div class="island island-back"></div><div class="island island-front"></div>
                <div class="palm palm-one">♧</div><div class="palm palm-two">♧</div>
                <div class="treasure-chest">✦</div><div class="wave wave-one"></div><div class="wave wave-two"></div>
                <div class="hero-note">JELAJAHI<br>· TEMUKAN ·<br>MENANG</div>
            </div>
            <div class="hero-star star-a">✳</div><div class="hero-star star-b">✦</div>
        </section>

        <section class="overview-grid" aria-label="Ringkasan permainan">
            <article class="overview-card overview-round"><div class="overview-icon">◷</div><div><span class="stat-label">RONDE SEKARANG</span><strong id="round-stat">—</strong><small id="round-caption">Permainan sedang disiapkan</small></div><div class="round-track"><span id="round-track-fill"></span></div></article>
            <article class="overview-card"><div class="overview-icon icon-green">♙</div><div><span class="stat-label">KELOMPOK AKTIF</span><strong id="active-stat">—</strong><small>Masih berlayar</small></div></article>
            <article class="overview-card"><div class="overview-icon icon-gold">✉</div><div><span class="stat-label">PENGUMUMAN BARU</span><strong id="notice-stat">—</strong><small>Event &amp; denda terbuka</small></div></article>
        </section>

        <section class="live-game-section" id="host-game">
            <div class="live-game-heading"><div><p class="eyebrow eyebrow-light">MEJA PETUALANGAN</p><h2>Petualangan dimulai di sini</h2><p>Kelompok, tantangan, dan hasil giliran ditampilkan langsung di layar ini.</p></div><div class="live-game-tools"><span class="live-game-badge"><i></i> LAYAR HOST</span><button id="reset-game-button" class="button button-outline button-small" type="button" hidden>↺ Reset permainan</button></div></div>
            <div id="live-game-panel" class="live-game-panel"><div class="loading-card">Menyiapkan permainan...</div></div>
        </section>

        <section class="page-section" id="kelompok">
            <div class="section-heading">
                <div><p class="eyebrow">JELAJAHI BERSAMA</p><h2>Papan kelompok</h2><p class="section-subtitle">Skor dan status petualangan semua kelompok, selalu diperbarui.</p></div>
                <label class="select-label">LIHAT PENGUMUMAN UNTUK
                    <select id="team-select" aria-label="Pilih kelompok untuk melihat pengumuman"><option value="">Pilih kelompok</option></select>
                </label>
            </div>
            <div id="team-grid" class="team-grid"><div class="loading-card">Menyiapkan papan skor...</div></div>
        </section>

        <section class="page-section notices-section" id="pengumuman">
            <div class="section-heading section-heading-compact">
                <div><p class="eyebrow">JANGAN SAMPAI TERLEWAT</p><h2 id="notices-title">Pengumuman kelompok</h2><p class="section-subtitle">Jadwal kegiatan dan pengingat denda tersaji di satu tempat.</p></div>
                <div class="notice-legend"><span><i class="legend-dot event-dot"></i> Event</span><span><i class="legend-dot fine-dot"></i> Denda</span></div>
            </div>
            <div id="notice-grid" class="notice-grid"><div class="loading-card">Memuat pengumuman...</div></div>
        </section>

        <section class="page-section" id="riwayat-poin">
            <div class="section-heading section-heading-compact">
                <div><p class="eyebrow">CATATAN PERJALANAN</p><h2>Riwayat poin terbaru</h2><p class="section-subtitle">Hasil giliran dan koreksi poin tercatat untuk semua kelompok.</p></div>
            </div>
            <div id="score-history" class="score-history-grid"><div class="notice-empty">Memuat riwayat poin...</div></div>
        </section>

        <section class="score-note">
            <div class="note-symbol">✦</div><div><strong>Bagaimana pemenang ditentukan?</strong><p>Semua hadiah dan hasil giliran menambah atau mengurangi satu total poin. Treasure serta Hidden Gem menjadi penentu jika skor seri.</p></div>
            <div class="score-equation">SATU TOTAL POIN · SKOR TERTINGGI MENANG</div>
        </section>
    </main>
    <footer class="site-footer"><a class="brand-mark brand-footer" href="index.php"><span>✦</span> JACK <b>THE ADVENTURE</b></a><span>Setiap petualangan dimulai dengan satu langkah.</span><a href="admin.php">Kelola website ↗</a></footer>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>
    <script src="assets/app.js?v=5" defer></script>
</body>
</html>
