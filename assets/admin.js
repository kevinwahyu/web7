(() => {
    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[char]));
    const money = (value) => new Intl.NumberFormat('id-ID', {
        style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
    }).format(Number(value) || 0);
    const formatDate = (value) => {
        if (!value) return 'Tanpa tanggal';
        return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`));
    };
    const titles = { dashboard: 'Ringkasan', game: 'Pantau permainan', scores: 'Riwayat poin', questions: 'Bank soal', teams: 'Kelompok', notices: 'Event & denda', settings: 'Aturan & tampilan' };
    const levels = [
        ['easy', 'Mudah'], ['medium', 'Sedang'], ['hard', 'Sulit'], ['expert', 'Sangat Sulit'],
    ];
    let state = null;
    let csrfToken = '';
    let activeTab = 'dashboard';
    let settingsTab = 'general';
    let activeTimer = null;

    function toast(message, error = false) {
        const node = $('#toast');
        node.textContent = message;
        node.classList.toggle('error', error);
        node.classList.add('show');
        window.setTimeout(() => node.classList.remove('show'), 3200);
    }

    function stopQuestionTimer() {
        if (activeTimer !== null) {
            window.clearInterval(activeTimer);
            activeTimer = null;
        }
    }

    async function submitAdventure(form, outcome) {
        if (form.dataset.submitting === 'true') return;
        form.dataset.submitting = 'true';
        stopQuestionTimer();
        const submitButtons = $$('button[name="outcome"]', form);
        submitButtons.forEach((button) => { button.disabled = true; });
        const errorBox = $('#modal-error', form);
        try {
            const formData = new FormData(form);
            const data = await request('game_turn', {
                team_id: Number(formData.get('team_id')),
                choice: 'adventure',
                difficulty: formData.get('difficulty'),
                outcome,
                question_id: Number(formData.get('question_id')),
                category: formData.get('category') || '',
                use_retry: formData.has('use_retry'),
            });
            $('#turn-summary', form).textContent = data.summary.join(' · ');
            $('#turn-summary', form).hidden = false;
            toast('Hasil ekspedisi tercatat.');
            window.setTimeout(async () => {
                $('#modal-root').innerHTML = '';
                await reload();
            }, 1400);
        } catch (error) {
            form.dataset.submitting = 'false';
            submitButtons.forEach((button) => { button.disabled = false; });
            if (errorBox) {
                errorBox.textContent = error.message;
                errorBox.hidden = false;
            } else {
                toast(error.message, true);
            }
        }
    }

    function startQuestionTimer(form, seconds) {
        stopQuestionTimer();
        const timer = $('#question-timer', form);
        let remaining = Number(seconds);
        const update = () => {
            timer.textContent = remaining > 0 ? `Waktu menjawab · ${remaining} detik` : 'Waktu habis · jawaban dihitung salah';
            timer.classList.toggle('timer-ended', remaining <= 0);
        };
        timer.hidden = false;
        update();
        activeTimer = window.setInterval(() => {
            remaining--;
            update();
            if (remaining <= 0) {
                stopQuestionTimer();
                submitAdventure(form, 'wrong');
            }
        }, 1000);
    }

    async function request(action, payload = {}, method = 'POST') {
        const options = { method, headers: { Accept: 'application/json' } };
        if (method === 'POST') {
            options.headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify({ ...payload, csrf_token: csrfToken });
        }
        const response = await fetch(`api.php?action=${encodeURIComponent(action)}`, options);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Permintaan gagal diproses.');
        return data;
    }

    async function reload(showMessage = '') {
        try {
            const response = await fetch('api.php?action=state', { headers: { Accept: 'application/json' } });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Tidak dapat memuat data panel admin.');
            state = data;
            if (data.admin) {
                state.questions = data.admin.questions || [];
                state.scoreAdjustments = data.admin.score_adjustments || [];
                state.gameHistory = data.admin.game_history || [];
                state.latestTurnTeamId = data.admin.latest_turn_team_id;
                csrfToken = data.admin.csrf_token;
                $('#login-view').hidden = true;
                $('#admin-app').hidden = false;
                $('#admin-username').textContent = data.admin.username;
                renderActiveTab();
            } else {
                $('#login-view').hidden = false;
                $('#admin-app').hidden = true;
            }
            if (showMessage) toast(showMessage);
        } catch (error) {
            $('#login-error').hidden = false;
            $('#login-error').textContent = error.message;
            toast(error.message, true);
        }
    }

    function setTab(tab) {
        activeTab = tab;
        $$('.admin-nav-item').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
        $('#admin-page-title').textContent = titles[tab] || 'Panel';
        $('#admin-breadcrumb').textContent = `PANEL PENGELOLA  /  ${(titles[tab] || '').toUpperCase()}`;
        renderActiveTab();
    }

    function renderActiveTab() {
        if (!state) return;
        const renderers = {
            dashboard: renderDashboard, game: renderGame, scores: renderScoreHistory, questions: renderQuestions, teams: renderTeams,
            notices: renderNotices, settings: renderSettings,
        };
        renderers[activeTab]();
    }

    function teamOptions(selected = '', includeAll = false) {
        const all = includeAll ? '<option value="">Semua kelompok</option>' : '';
        return all + state.teams.map((team) =>
            `<option value="${team.id}" ${String(team.id) === String(selected) ? 'selected' : ''}>${escapeHtml(team.name)}</option>`
        ).join('');
    }

    function renderDashboard() {
        const { teams, notices, metrics } = state;
        const ranking = [...teams].sort((a, b) => b.points - a.points || b.treasure - a.treasure || b.hidden_gems - a.hidden_gems);
        const recent = notices.filter((item) => item.status === 'open').slice(0, 4);
        $('#admin-content').innerHTML = `
            <section class="admin-welcome"><div><p class="eyebrow">HAI, ${escapeHtml(state.admin.username).toUpperCase()} 👋</p>
                <h2>Petualanganmu berjalan seru.</h2><p>Kelola skor, kelompok, dan pengumuman dari satu tempat.</p></div>
                <a class="button button-cream" href="index.php" target="_blank" rel="noopener">Lihat website <span>↗</span></a></section>
            <div class="metric-grid">
                <article class="metric-card"><span>KELOMPOK AKTIF</span><strong>${metrics.active}<small> / ${metrics.teams}</small></strong></article>
                <article class="metric-card"><span>RONDE BERJALAN</span><strong>${metrics.round}<small> / ${metrics.total_rounds}</small></strong></article>
                <article class="metric-card"><span>PENGUMUMAN TERBUKA</span><strong>${metrics.open_notices}</strong></article>
                <article class="metric-card"><span>POIN TERTINGGI</span><strong>${ranking[0]?.points ?? 0}<small> poin</small></strong></article>
            </div>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Papan peringkat · total poin</h2><p>Semua hadiah dan hasil giliran masuk ke satu total poin.</p></div><button class="button button-soft button-small" data-goto="game">Pantau permainan →</button></div>
                <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>POSISI</th><th>KELOMPOK</th><th>TOTAL POIN</th><th>TREASURE</th><th>STATUS</th></tr></thead>
                <tbody>${ranking.map((team, index) => `<tr><td class="table-primary">#${index + 1}</td><td><span class="team-dot" style="--team-color:${escapeHtml(team.color)}"></span><span class="table-primary">${escapeHtml(team.name)}</span></td><td class="table-primary">${team.points}</td><td>${team.treasure} ✦ · ${team.hidden_gems} ◇</td><td><span class="status-pill ${team.active ? '' : 'closed'}">${team.active ? 'Aktif' : 'Gugur'}</span></td></tr>`).join('') || '<tr><td colspan="5" class="empty-state">Tambahkan kelompok untuk memulai.</td></tr>'}</tbody></table></div>
            </section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Pengingat yang perlu diperhatikan</h2><p>Event dan denda yang masih terbuka untuk kelompok.</p></div><button class="button button-outline button-small" data-goto="notices">Kelola pengumuman →</button></div>
                ${recent.length ? recent.map((notice) => noticeRow(notice)).join('') : '<div class="empty-state">Belum ada pengumuman terbuka. Semua beres! ✨</div>'}</section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Koreksi skor manual</h2><p>Setiap perubahan dicatat agar skor tetap transparan.</p></div></div>
                <form id="score-form" class="admin-form-grid three">
                    <label class="field"><span>Kelompok</span><select class="field-select" name="team_id" required>${teamOptions()}</select></label>
                    <label class="field"><span>Perubahan poin (+ / −)</span><input class="field-input" type="number" name="point_delta" value="0"></label>
                    <label class="field" style="grid-column:1/-1"><span>Alasan koreksi</span><input class="field-input" name="reason" maxlength="255" required placeholder="Contoh: bonus misi tambahan"></label>
                    <div class="form-actions"><button class="button button-primary button-small" type="submit">Simpan koreksi</button><button class="button button-outline button-small" type="button" data-goto="scores">Lihat riwayat poin</button></div>
                </form></section>
            `;
    }

    function renderScoreHistory() {
        const history = state.scoreAdjustments || [];
        $('#admin-content').innerHTML = `<section class="admin-panel">
            <div class="panel-heading"><div><h2>Riwayat koreksi poin</h2><p>Lihat, ubah, atau hapus catatan. Perubahan juga diselaraskan dengan total poin kelompok.</p></div>
                <button class="button button-outline button-small" data-goto="dashboard">Kembali ke ringkasan</button></div>
            <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>WAKTU</th><th>KELOMPOK</th><th>PERUBAHAN POIN</th><th>ALASAN</th><th>AKSI</th></tr></thead><tbody>
                ${history.map((entry) => `<tr><td>${escapeHtml(entry.created_at)}</td><td class="table-primary">${escapeHtml(entry.team_name)}</td><td>${Number(entry.score_delta) > 0 ? '+' : ''}${Number(entry.score_delta)}</td><td>${escapeHtml(entry.reason)}</td>
                    <td><div class="compact-actions"><button class="icon-button" data-view-adjustment="${entry.id}">Lihat</button><button class="icon-button" data-edit-adjustment="${entry.id}">Edit</button><button class="icon-button danger" data-delete-adjustment="${entry.id}">Hapus</button></div></td></tr>`).join('') || '<tr><td class="empty-state" colspan="5">Belum ada riwayat koreksi poin.</td></tr>'}
            </tbody></table></div></section>`;
    }

    function noticeRow(notice) {
        const scope = notice.team_id === null ? 'Semua kelompok' : notice.team_name || 'Kelompok';
        const kind = notice.kind === 'fine' ? 'Denda' : 'Event';
        const meta = [scope, notice.due_date ? formatDate(notice.due_date) : 'Tanpa tenggat', notice.kind === 'fine' && notice.amount !== null ? money(notice.amount) : ''].filter(Boolean).join(' · ');
        return `<article class="notice-row"><div class="notice-row-main"><div class="notice-row-title"><span class="status-pill ${notice.kind === 'fine' ? 'overdue' : ''}">${kind}</span>${escapeHtml(notice.title)}</div><div class="notice-row-detail">${escapeHtml(notice.description)}</div><div class="notice-row-meta">${escapeHtml(meta)}</div></div><div class="compact-actions"><button class="icon-button" data-edit-notice="${notice.id}" aria-label="Edit pengumuman">Edit</button><button class="icon-button danger" data-delete-notice="${notice.id}" aria-label="Hapus pengumuman">Hapus</button></div></article>`;
    }

    function renderGame() {
        const { teams, metrics } = state;
        const ranked = [...teams].sort((a, b) => b.points - a.points || b.treasure - a.treasure);
        const gameStatus = state.game_status;
        const currentTeam = teams.find((team) => team.id === Number(gameStatus.current_team_id));
        $('#admin-content').innerHTML = `
            <section class="admin-welcome"><div><p class="eyebrow">PEMANTAUAN</p><h2>Ronde ${metrics.round} dari ${metrics.total_rounds}</h2><p>${currentTeam ? `Giliran saat ini: ${escapeHtml(currentTeam.name)}.` : gameStatus.completed ? 'Ronde selesai.' : 'Permainan dijalankan dari halaman utama.'}</p></div>
                <a class="button button-cream button-small" href="index.php#host-game">Buka layar permainan →</a></section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Kondisi kelompok</h2><p>Total poin, jatah Stay, dan status terkini. Giliran permainan dikendalikan dari halaman utama.</p></div><button class="button button-outline button-small" data-goto="questions">Kelola bank soal →</button></div>
                <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>KELOMPOK</th><th>TOTAL POIN</th><th>STAY</th><th>STATUS / EFEK</th></tr></thead>
                <tbody>${teams.map((team) => {
                    const effectNames = Object.entries(team.effects || {})
                        .filter(([key, value]) => !['forced_stay_round', 'ship_damaged_round'].includes(key) && value && value !== 0)
                        .map(([key]) => key.replaceAll('_', ' '));
                    const status = [team.ship_damaged ? 'Kapal rusak' : '', ...effectNames].filter(Boolean).join(' · ');
                    return `<tr><td><span class="team-dot" style="--team-color:${escapeHtml(team.color)}"></span><span class="table-primary">${escapeHtml(team.name)}</span></td><td class="table-primary">${team.points}</td><td>${team.stay_count} / ${team.max_stays}</td><td><span class="status-pill ${team.active ? '' : 'closed'}">${team.active ? (status ? escapeHtml(status) : 'Aktif') : 'Gugur'}</span></td></tr>`;
                }).join('') || '<tr><td colspan="4" class="empty-state">Tambahkan kelompok di menu Kelompok.</td></tr>'}</tbody></table></div>
            </section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Peringkat sementara</h2><p>Semua hadiah dan hasil giliran sudah dijumlahkan sebagai total poin.</p></div></div>
                <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>#</th><th>KELOMPOK</th><th>TOTAL POIN</th><th>TREASURE</th><th>HIDDEN GEM</th></tr></thead><tbody>${ranked.map((team, index) => `<tr><td>#${index + 1}</td><td class="table-primary">${escapeHtml(team.name)}</td><td class="table-primary">${team.points}</td><td>${team.treasure}</td><td>${team.hidden_gems}</td></tr>`).join('')}</tbody></table></div></section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Riwayat ronde dan efek</h2><p>Hasil wheel, musibah, dan hadiah tersimpan di riwayat permainan.</p></div></div>
                <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>WAKTU</th><th>RONDE</th><th>KELOMPOK</th><th>PERUBAHAN POIN</th><th>HASIL / EFEK</th></tr></thead><tbody>
                    ${(state.gameHistory || []).map((turn) => `<tr><td>${escapeHtml(turn.created_at)}</td><td>${turn.round_number}</td><td class="table-primary">${escapeHtml(turn.team_name)}</td><td>${Number(turn.score_delta) > 0 ? '+' : ''}${Number(turn.score_delta)}</td><td>${(turn.summary || []).map(escapeHtml).join(' · ')}</td></tr>`).join('') || '<tr><td colspan="5" class="empty-state">Belum ada riwayat permainan.</td></tr>'}
                </tbody></table></div></section>`;
    }

    function renderTeams() {
        $('#admin-content').innerHTML = `
            <section class="admin-panel"><div class="panel-heading"><div><h2>Kelompok petualang</h2><p>Tambah, ubah nama, dan pilih warna untuk setiap kelompok.</p></div><button class="button button-primary button-small" data-new-team>+ Tambah kelompok</button></div>
                <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>URUTAN</th><th>NAMA KELOMPOK</th><th>WARNA</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody>
                ${state.teams.map((team, index) => `<tr><td>${index + 1}</td><td><span class="team-dot" style="--team-color:${escapeHtml(team.color)}"></span><span class="table-primary">${escapeHtml(team.name)}</span></td><td><span class="team-dot" style="--team-color:${escapeHtml(team.color)}"></span>${escapeHtml(team.color)}</td><td><span class="status-pill ${team.active ? '' : 'closed'}">${team.active ? 'Aktif' : 'Gugur'}</span></td><td><div class="compact-actions"><button class="icon-button" data-edit-team="${team.id}">Edit</button><button class="icon-button danger" data-delete-team="${team.id}">Hapus</button></div></td></tr>`).join('') || '<tr><td class="empty-state" colspan="5">Belum ada kelompok.</td></tr>'}
                </tbody></table></div></section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Catatan pengelolaan</h2><p>Hapus kelompok juga akan menghapus pengumuman dan riwayat permainan kelompok tersebut.</p></div></div><p class="field-hint">Nama setiap kelompok harus unik. Kelompok yang gugur tetap tampil pada papan peringkat sampai permainan diulang.</p></section>`;
    }

    function renderQuestions() {
        const questions = state.questions || [];
        const unused = questions.filter((question) => Number(question.active) && !Number(question.used_in_game)).length;
        const levelName = (code) => state.settings[`level_${code}`]?.label || code;
        $('#admin-content').innerHTML = `
            <section class="admin-welcome"><div><p class="eyebrow">BANK SOAL PERMAINAN</p><h2>${unused} soal siap dimainkan.</h2><p>Soal aktif dipilih acak dan tidak diulang sampai permainan diatur ulang.</p></div><div class="question-actions"><button class="button button-cream button-small" data-new-question>+ Tambah soal</button></div></section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Daftar soal</h2><p>Kelola pertanyaan, jawaban host, petunjuk, kategori mini-game, dan tingkat kesulitan.</p></div></div>
                <div class="question-search-row"><label class="field question-search-field"><span>Cari soal</span><input class="field-input" type="search" data-question-search-input aria-controls="question-table-body" placeholder="Cari pertanyaan, jawaban, kategori, atau tingkat…"></label><p class="question-search-count" data-question-search-count aria-live="polite">${questions.length} soal ditampilkan</p></div>
                <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>TINGKAT</th><th>KATEGORI / MINI-GAME</th><th>PERTANYAAN</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody id="question-table-body">
                ${questions.map((question) => {
                    const status = !Number(question.active) ? 'Nonaktif' : Number(question.used_in_game) ? 'Sudah dipakai' : 'Siap';
                    const searchText = [levelName(question.difficulty), question.minigame, question.prompt, question.answer, question.hint || '', status].join(' ');
                    return `<tr data-question-search="${escapeHtml(searchText)}"><td>${escapeHtml(levelName(question.difficulty))}</td><td class="table-primary">${escapeHtml(question.minigame)}</td><td>${escapeHtml(question.prompt.length > 95 ? `${question.prompt.slice(0, 95)}…` : question.prompt)}</td><td><span class="status-pill ${Number(question.active) ? '' : 'closed'}">${status}</span></td><td><div class="compact-actions"><button class="icon-button" data-edit-question="${question.id}">Edit</button><button class="icon-button danger" data-delete-question="${question.id}">Hapus</button></div></td></tr>`;
                }).join('') || '<tr><td class="empty-state" colspan="5">Bank soal masih kosong. Tambahkan soal agar kelompok bisa mulai ekspedisi.</td></tr>'}
                ${questions.length ? '<tr data-question-no-results hidden><td class="empty-state" colspan="5">Tidak ada soal yang cocok dengan pencarian.</td></tr>' : ''}
                </tbody></table></div></section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Cara kerja soal</h2><p>Host melihat pertanyaan dan jawaban, lalu menilai hasil kelompok.</p></div></div><p class="field-hint">Saat mengambil soal, wheel W2 memilih kategori mini-game secara acak. Pertanyaan yang sama tidak muncul lagi selama permainan dan akan tersedia kembali setelah permainan diatur ulang.</p></section>`;
    }

    function renderNotices() {
        const notices = state.notices;
        $('#admin-content').innerHTML = `
            <section class="admin-welcome"><div><p class="eyebrow">PAPAN PENGUMUMAN</p><h2>Biar setiap kelompok selalu tahu.</h2><p>Buat event, catat denda, dan tentukan kelompok atau bagikan ke semua.</p></div><button class="button button-cream button-small" data-new-notice>+ Buat pengumuman</button></section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Semua pengumuman</h2><p>${notices.length} pengumuman · Perubahan langsung tampil di website kelompok.</p></div></div>
                ${notices.length ? notices.map((notice) => noticeRow(notice) + `<div class="notice-row"><div class="notice-row-meta">${notice.status === 'open' ? 'Pengumuman terbuka' : notice.status === 'paid' ? 'Denda sudah dibayar' : 'Event selesai'}</div><div class="compact-actions">${notice.status === 'open' ? `<button class="icon-button" data-notice-status="${notice.id}" data-status="${notice.kind === 'fine' ? 'paid' : 'done'}">${notice.kind === 'fine' ? 'Tandai dibayar' : 'Tandai selesai'}</button>` : `<button class="icon-button" data-notice-status="${notice.id}" data-status="open">Buka kembali</button>`}</div></div>`).join('') : '<div class="empty-state">Belum ada pengumuman. Buat event atau pengingat denda pertama.</div>'}</section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Tampil untuk kelompok</h2><p>Pengumuman terbuka terlihat pada halaman publik untuk kelompok yang dituju.</p></div></div>
                <p class="field-hint">Pilih “Semua kelompok” untuk pengumuman global. Event dapat memiliki tanggal dan denda dapat menyertakan nominal rupiah.</p></section>`;
    }

    function renderSettings() {
        const s = state.settings;
        const levelsMarkup = levels.map(([key, defaultLabel]) => {
            const value = s[`level_${key}`] || {};
            return `<article class="level-card"><h3>${escapeHtml(defaultLabel)}</h3>
                <label class="field"><span>Nama tingkat</span><input class="field-input" name="level_${key}_label" value="${escapeHtml(value.label || defaultLabel)}" required></label>
                <label class="field"><span>Hadiah poin</span><input class="field-input" name="level_${key}_reward" type="number" min="0" value="${Number(value.reward ?? 10)}"></label>
                <label class="field"><span>Hukuman poin</span><input class="field-input" name="level_${key}_penalty" type="number" min="0" value="${Number(value.penalty ?? 5)}"></label>
                <label class="field"><span>Waktu jawab (detik)</span><input class="field-input" name="level_${key}_timer" type="number" min="11" value="${Number(value.timer ?? 30)}"></label>
                <label class="field"><span>Peluang Treasure (%)</span><input class="field-input" name="level_${key}_treasure_chance" type="number" min="0" max="100" value="${Number(value.treasure_chance ?? 5)}"></label>
                <label class="field"><span>Peluang Musibah (%)</span><input class="field-input" name="level_${key}_disaster_chance" type="number" min="0" max="100" value="${Number(value.disaster_chance ?? 10)}"></label>
            </article>`;
        }).join('');
        const effectOptions = [
            ['', 'Tanpa efek tambahan'], ['shield', 'Kebal satu musibah'], ['retry', 'Token jawab ulang'],
            ['extra_turn', 'Giliran tambahan'], ['gem', 'Temukan Hidden Gem'], ['forced_stay', 'Kapal bocor · wajib Stay ronde berikutnya'],
            ['lose_coins', 'Perbekalan hilang · skor positif menjadi 0, skor minus tetap'], ['pirate_choice', 'Diserang bajak laut · pilih konsekuensi'],
            ['fire_choice', 'Kapal terbakar · pilih konsekuensi'], ['forbid_member', 'Larangan anggota menjawab'],
            ['short_timer', 'Digigit ular · waktu soal berikutnya 10 detik'], ['bonus_time', 'Tambahan 10 detik'],
            ['double', 'Poin ekspedisi berikutnya ganda'],
            ['choose_category', 'Pilih kategori sendiri'], ['hint', 'Petunjuk soal berikutnya'],
            ['rival_penalty', 'Semua lawan aktif −5 poin'], ['swap_points', 'Tukar total poin dengan target'],
            ['steal_points', 'Curi 10 poin dari target'],
        ];
        const cardArea = (key, title, description) => `<section class="card-editor" data-card-key="${key}">
            <header class="card-editor-heading"><div><h3>${title}</h3><p>${description}</p></div><button class="button button-outline button-small" type="button" data-add-card="${key}">+ Tambah pilihan</button></header>
            <div class="card-editor-rows">${(s[key] || []).map((item) => `<div class="card-editor-row">
                <label class="field card-name"><span>Nama pilihan</span><input class="field-input" data-card-field="name" maxlength="100" required value="${escapeHtml(item.name || '')}"></label>
                <label class="field"><span>Efek</span><select class="field-select" data-card-field="effect">${effectOptions.map(([value, label]) => `<option value="${value}" ${String(item.effect || '') === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
                <label class="field card-number"><span>Bonus / penalti poin</span><input class="field-input" data-card-field="points" type="number" min="-10000" max="10000" value="${item.points ?? ''}" placeholder="0"></label>
                <label class="field card-number"><span>Peluang relatif</span><input class="field-input" data-card-field="weight" type="number" min="0" max="10000" value="${Number(item.weight ?? 1)}"></label>
                <button class="icon-button danger card-remove" type="button" data-remove-card title="Hapus pilihan">×</button>
            </div>`).join('')}</div>
        </section>`;
        const general = `<section class="admin-panel"><div class="panel-heading"><div><h2>Tampilan website &amp; aturan dasar</h2><p>Stay tidak menambah poin. Sesuaikan identitas, pesan selamat datang, dan aturan permainan.</p></div></div>
            <div class="admin-form-grid">
                <label class="field"><span>Nama website</span><input class="field-input" name="site_name" value="${escapeHtml(s.site_name || 'Jack The Adventure')}" required maxlength="80"></label>
                <label class="field"><span>Tagline</span><input class="field-input" name="tagline" value="${escapeHtml(s.tagline || '')}" required maxlength="180"></label>
                <label class="field" style="grid-column:1/-1"><span>Pengumuman utama</span><textarea class="field-textarea" name="announcement" maxlength="500">${escapeHtml(s.announcement || '')}</textarea></label>
            </div><div class="admin-form-grid two" style="margin-top:14px">
                <label class="field"><span>Jumlah ronde</span><input class="field-input" name="total_rounds" type="number" min="1" max="50" value="${Number(s.total_rounds ?? 8)}"></label>
                <label class="field"><span>Batas Stay hingga gugur</span><input class="field-input" name="max_stays" type="number" min="1" max="20" value="${Number(s.max_stays ?? 3)}"></label>
            </div><div style="margin-top:15px"><label class="checkbox-field"><input type="checkbox" name="stop_when_one_active" ${String(s.stop_when_one_active) === '1' ? 'checked' : ''}> Akhiri permainan jika hanya satu kelompok aktif tersisa.</label></div></section>
            <section class="admin-panel"><div class="panel-heading"><div><h2>Tingkat ekspedisi</h2><p>Waktu minimum 11 detik. Peluang hadiah dan musibah diatur di sisi server.</p></div></div><div class="level-grid">${levelsMarkup}</div></section>`;
        const cards = `<section class="admin-panel"><div class="panel-heading"><div><h2>Kartu, hadiah, dan peluang wheel</h2><p>Atur nama kartu, efek, bonus poin, dan besar peluangnya tanpa mengedit kode.</p></div></div>
            <div class="json-notice">Peluang relatif membandingkan besar setiap irisan: peluang 2 berarti dua kali lebih besar dari pilihan berbobot 1. Untuk kartu poin, efek dapat dibiarkan tanpa efek tambahan.</div>
            <div class="card-editor-list">${cardArea('treasure_rewards', 'Isi Treasure', 'Hadiahnya diputar setelah Treasure ditemukan.')}${cardArea('gem_rewards', 'Hadiah Hidden Gem', 'Efek khusus saat permata tersembunyi ditemukan.')}${cardArea('disaster_cards', 'Kartu Musibah', 'Kartu yang diputar ketika ekspedisi terkena musibah.')}</div></section>`;
        $('#admin-content').innerHTML = `<div class="settings-tabs"><button class="tab-chip ${settingsTab === 'general' ? 'active' : ''}" data-settings-tab="general">Tampilan &amp; aturan</button><button class="tab-chip ${settingsTab === 'cards' ? 'active' : ''}" data-settings-tab="cards">Kartu &amp; wheel</button></div>
            <form id="settings-form">${settingsTab === 'general' ? general : cards}<div class="form-actions"><button class="button button-primary" type="submit">Simpan pengaturan <span>→</span></button><span id="settings-feedback" class="form-success" hidden>Pengaturan tersimpan.</span></div></form>`;
    }

    function openModal(title, content) {
        $('#modal-root').innerHTML = `<div class="modal-backdrop" data-close-modal><section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-heading"><h2 id="modal-title">${title}</h2><button class="modal-close" type="button" data-close-modal aria-label="Tutup">×</button></header>${content}</section></div>`;
        $('input, select, textarea', $('#modal-root'))?.focus();
    }

    function openTeamModal(team = null) {
        openModal(team ? 'Edit kelompok' : 'Tambah kelompok', `<form id="team-form" class="modal-form">
            <input type="hidden" name="id" value="${team?.id || ''}">
            <label class="field"><span>Nama kelompok</span><input class="field-input" name="name" maxlength="100" required value="${escapeHtml(team?.name || '')}" placeholder="Contoh: Penjelajah Utara"></label>
            <label class="field"><span>Warna identitas</span><input class="field-color" name="color" type="color" value="${escapeHtml(team?.color || '#3563e9')}"></label>
            <div id="modal-error" class="form-error" hidden></div><footer class="modal-footer"><button type="button" class="button button-outline button-small" data-close-modal>Batal</button><button class="button button-primary button-small" type="submit">Simpan kelompok</button></footer></form>`);
    }

    function openNoticeModal(notice = null) {
        const statusOptions = notice ? `<label class="field"><span>Status</span><select class="field-select" name="status"><option value="open" ${notice.status === 'open' ? 'selected' : ''}>Terbuka</option><option value="done" ${notice.status === 'done' ? 'selected' : ''}>Selesai</option><option value="paid" ${notice.status === 'paid' ? 'selected' : ''}>Dibayar</option></select></label>` : '';
        openModal(notice ? 'Edit pengumuman' : 'Buat pengumuman', `<form id="notice-form" class="modal-form">
            <input type="hidden" name="id" value="${notice?.id || ''}">
            <label class="field"><span>Untuk kelompok</span><select class="field-select" name="team_id">${teamOptions(notice?.team_id ?? '', true)}</select></label>
            <label class="field"><span>Jenis</span><select class="field-select" name="kind"><option value="event" ${notice?.kind === 'event' ? 'selected' : ''}>Event / kegiatan</option><option value="fine" ${notice?.kind === 'fine' ? 'selected' : ''}>Denda</option></select></label>
            <label class="field"><span>Judul</span><input class="field-input" name="title" maxlength="140" required value="${escapeHtml(notice?.title || '')}" placeholder="Contoh: Iuran perlengkapan"></label>
            <label class="field"><span>Keterangan</span><textarea class="field-textarea" name="description" required>${escapeHtml(notice?.description || '')}</textarea></label>
            <div class="admin-form-grid"><label class="field"><span>Tanggal event / tenggat</span><input class="field-input" type="date" name="due_date" value="${escapeHtml(notice?.due_date || '')}"></label>
            <label class="field"><span>Nominal denda (Rp, opsional)</span><input class="field-input" type="number" min="0" name="amount" value="${notice?.amount ?? ''}"></label></div>
            ${statusOptions}<div id="modal-error" class="form-error" hidden></div>
            <footer class="modal-footer"><button type="button" class="button button-outline button-small" data-close-modal>Batal</button><button class="button button-primary button-small" type="submit">Simpan pengumuman</button></footer></form>`);
    }

    function formObject(form) {
        return Object.fromEntries(new FormData(form).entries());
    }

    function cardRowTemplate() {
        const choices = [
            ['', 'Tanpa efek tambahan'], ['shield', 'Kebal satu musibah'], ['retry', 'Token jawab ulang'],
            ['extra_turn', 'Giliran tambahan'], ['gem', 'Temukan Hidden Gem'], ['forced_stay', 'Kapal bocor · wajib Stay ronde berikutnya'],
            ['lose_coins', 'Perbekalan hilang · skor positif menjadi 0, skor minus tetap'], ['pirate_choice', 'Diserang bajak laut · pilih konsekuensi'],
            ['fire_choice', 'Kapal terbakar · pilih konsekuensi'], ['forbid_member', 'Larangan anggota menjawab'],
            ['short_timer', 'Digigit ular · waktu soal berikutnya 10 detik'], ['bonus_time', 'Tambahan 10 detik'],
            ['double', 'Poin ekspedisi berikutnya ganda'],
            ['choose_category', 'Pilih kategori sendiri'], ['hint', 'Petunjuk soal berikutnya'],
            ['rival_penalty', 'Semua lawan aktif −5 poin'], ['swap_points', 'Tukar total poin dengan target'],
            ['steal_points', 'Curi 10 poin dari target'],
        ];
        return `<label class="field card-name"><span>Nama pilihan</span><input class="field-input" data-card-field="name" maxlength="100" required></label>
            <label class="field"><span>Efek</span><select class="field-select" data-card-field="effect">${choices.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
            <label class="field card-number"><span>Bonus / penalti poin</span><input class="field-input" data-card-field="points" type="number" min="-10000" max="10000" placeholder="0"></label>
            <label class="field card-number"><span>Peluang relatif</span><input class="field-input" data-card-field="weight" type="number" min="0" max="10000" value="1"></label>
            <button class="icon-button danger card-remove" type="button" data-remove-card title="Hapus pilihan">×</button>`;
    }

    async function handleSettingsSubmit(form) {
        const formData = new FormData(form);
        const payload = {};
        if (settingsTab === 'cards') {
            for (const key of ['treasure_rewards', 'disaster_cards', 'gem_rewards']) {
                const editor = $(`[data-card-key="${key}"]`, form);
                payload[key] = $$('.card-editor-row', editor).map((row) => {
                    const item = {};
                    $$('.field-input, .field-select', row).forEach((field) => {
                        const name = field.dataset.cardField;
                        if ((name === 'points' || name === 'effect') && field.value === '') return;
                        item[name] = name === 'weight' || name === 'points' ? Number(field.value) : field.value;
                    });
                    return item;
                });
            }
        } else {
            for (const key of ['site_name', 'tagline', 'announcement', 'total_rounds', 'max_stays']) {
                payload[key] = formData.get(key);
            }
            payload.stop_when_one_active = formData.has('stop_when_one_active');
            for (const [key, label] of levels) {
                payload[`level_${key}`] = {
                    label: formData.get(`level_${key}_label`),
                    reward: formData.get(`level_${key}_reward`),
                    penalty: formData.get(`level_${key}_penalty`),
                    timer: formData.get(`level_${key}_timer`),
                    treasure_chance: formData.get(`level_${key}_treasure_chance`),
                    disaster_chance: formData.get(`level_${key}_disaster_chance`),
                };
            }
        }
        await request('save_settings', payload);
        await reload();
        toast('Pengaturan berhasil disimpan.');
    }

    async function openAdventureModal(teamId) {
        const team = state.teams.find((item) => item.id === teamId);
        if (!team) return;
        const hasRetry = Number(team.effects?.retry || 0) > 0;
        openModal(`Ekspedisi · ${escapeHtml(team.name)}`, `<form id="adventure-form" class="modal-form">
            <input type="hidden" name="team_id" value="${team.id}">
            <p id="difficulty-display" class="field-hint">Tingkat kesulitan akan dipilih secara acak saat wheel diputar.</p>
            <button type="button" class="button button-soft button-small" data-pick-question>Putar wheel &amp; ambil soal <span>↻</span></button>
            <div id="question-preview" class="question-preview" hidden></div>
            <div class="timer-display" id="question-timer" hidden></div>
            ${hasRetry ? `<label class="checkbox-field"><input type="checkbox" name="use_retry"> Kelompok memiliki ${team.effects.retry} token jawab ulang (terapkan pada percobaan ulang ini).</label>` : ''}
            <div class="field-label">HASIL JAWABAN</div><div class="panel-tools"><button class="button button-primary" type="submit" name="outcome" value="correct" disabled>✓ Benar</button><button class="button button-danger" type="submit" name="outcome" value="wrong" disabled>✕ Salah</button></div>
            <div id="modal-error" class="form-error" hidden></div><p id="turn-summary" class="turn-result" hidden></p></form>`);
    }

    function openScoreAdjustmentModal(entry) {
        openModal('Edit riwayat poin', `<form id="score-adjustment-form" class="modal-form">
            <input type="hidden" name="id" value="${Number(entry.id)}">
            <label class="field"><span>Kelompok</span><select class="field-select" name="team_id" required>${teamOptions(entry.team_id)}</select></label>
            <label class="field"><span>Perubahan total poin (+ / −)</span><input class="field-input" type="number" name="point_delta" value="${Number(entry.score_delta)}" required></label>
            <label class="field"><span>Alasan koreksi</span><input class="field-input" name="reason" maxlength="255" value="${escapeHtml(entry.reason)}" required></label>
            <div id="modal-error" class="form-error" hidden></div>
            <footer class="modal-footer"><button type="button" class="button button-outline button-small" data-close-modal>Batal</button><button class="button button-primary button-small" type="submit">Simpan perubahan</button></footer>
        </form>`);
    }

    function openScoreAdjustmentDetails(entry) {
        openModal('Detail riwayat poin', `<div class="score-adjustment-details">
            <p><strong>Kelompok</strong><span>${escapeHtml(entry.team_name)}</span></p>
            <p><strong>Waktu</strong><span>${escapeHtml(entry.created_at)}</span></p>
            <p><strong>Perubahan</strong><span>${Number(entry.score_delta) > 0 ? '+' : ''}${Number(entry.score_delta)} poin</span></p>
            <p><strong>Alasan</strong><span>${escapeHtml(entry.reason)}</span></p>
            <footer class="modal-footer"><button type="button" class="button button-outline button-small" data-close-modal>Tutup</button></footer>
        </div>`);
    }

    function openQuestionModal(question = null) {
        openModal(question ? 'Edit soal' : 'Tambah soal', `<form id="question-form" class="modal-form">
            <input type="hidden" name="id" value="${question?.id || ''}">
            <div class="admin-form-grid"><label class="field"><span>Tingkat</span><select class="field-select" name="difficulty">${levels.map(([key]) => `<option value="${key}" ${question?.difficulty === key ? 'selected' : ''}>${escapeHtml(state.settings[`level_${key}`]?.label || key)}</option>`).join('')}</select></label>
            <label class="field"><span>Nama mini-game / kategori</span><input class="field-input" name="minigame" maxlength="100" required value="${escapeHtml(question?.minigame || '')}" placeholder="Contoh: Tebak tokoh"></label></div>
            <label class="field"><span>Pertanyaan</span><textarea class="field-textarea" name="prompt" required>${escapeHtml(question?.prompt || '')}</textarea></label>
            <label class="field"><span>Jawaban (hanya terlihat oleh host)</span><textarea class="field-textarea" name="answer" required>${escapeHtml(question?.answer || '')}</textarea></label>
            <label class="field"><span>Petunjuk (opsional)</span><textarea class="field-textarea" name="hint">${escapeHtml(question?.hint || '')}</textarea></label>
            <label class="checkbox-field"><input type="checkbox" name="active" ${!question || Number(question.active) ? 'checked' : ''}> Aktifkan soal ini untuk permainan berikutnya.</label>
            <div id="modal-error" class="form-error" hidden></div><footer class="modal-footer"><button type="button" class="button button-outline button-small" data-close-modal>Batal</button><button class="button button-primary button-small" type="submit">Simpan soal</button></footer></form>`);
    }

    $('#login-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = $('button[type="submit"]', form);
        const error = $('#login-error');
        button.disabled = true;
        error.hidden = true;
        try {
            const response = await fetch('api.php?action=login', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Login gagal.');
            csrfToken = data.csrf_token;
            form.reset();
            await reload();
        } catch (exception) {
            error.textContent = exception.message;
            error.hidden = false;
        } finally {
            button.disabled = false;
        }
    });

    $$('.admin-nav-item').forEach((button) => button.addEventListener('click', () => setTab(button.dataset.tab)));

    $('#logout-button').addEventListener('click', async () => {
        try {
            await request('logout');
            csrfToken = '';
            await reload();
            toast('Kamu sudah keluar dari panel admin.');
        } catch (error) {
            toast(error.message, true);
        }
    });

    $('#admin-content').addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        try {
            if (button.dataset.goto) return setTab(button.dataset.goto);
            if (button.dataset.importQuestions !== undefined) {
                button.disabled = true;
                try {
                    const result = await request('import_questions');
                    await reload();
                    toast(result.imported ? `${result.imported} soal berhasil diimpor.` : 'Semua soal dari file sudah ada.');
                } finally {
                    button.disabled = false;
                }
                return;
            }
            if (button.dataset.newTeam !== undefined) return openTeamModal();
            if (button.dataset.newQuestion !== undefined) return openQuestionModal();
            if (button.dataset.editQuestion) return openQuestionModal(state.questions.find((item) => Number(item.id) === Number(button.dataset.editQuestion)));
            if (button.dataset.editTeam) return openTeamModal(state.teams.find((team) => team.id === Number(button.dataset.editTeam)));
            if (button.dataset.newNotice !== undefined) return openNoticeModal();
            if (button.dataset.editNotice) return openNoticeModal(state.notices.find((notice) => notice.id === Number(button.dataset.editNotice)));
            if (button.dataset.viewAdjustment) return openScoreAdjustmentDetails(state.scoreAdjustments.find((entry) => Number(entry.id) === Number(button.dataset.viewAdjustment)));
            if (button.dataset.editAdjustment) return openScoreAdjustmentModal(state.scoreAdjustments.find((entry) => Number(entry.id) === Number(button.dataset.editAdjustment)));
            if (button.dataset.settingsTab) {
                settingsTab = button.dataset.settingsTab;
                return renderSettings();
            }
            if (button.dataset.addCard) {
                const editor = $(`[data-card-key="${button.dataset.addCard}"]`);
                const row = document.createElement('div');
                row.className = 'card-editor-row';
                row.innerHTML = cardRowTemplate();
                $('.card-editor-rows', editor).append(row);
                $('[data-card-field="name"]', row).focus();
                return;
            }
            if (button.hasAttribute('data-remove-card')) {
                const editor = button.closest('.card-editor');
                if ($$('.card-editor-row', editor).length <= 1) {
                    return toast('Setiap daftar harus memiliki minimal satu pilihan.', true);
                }
                button.closest('.card-editor-row').remove();
                return;
            }
            if (button.dataset.gameStay) {
                const team = state.teams.find((item) => item.id === Number(button.dataset.gameStay));
                const forced = team?.effects?.forced_stay;
                if (!window.confirm(forced ? `${team.name} harus Stay karena kapal bocor. Jalankan giliran?` : `Jalankan Stay untuk ${team?.name}?`)) return;
                await request('game_turn', { team_id: Number(button.dataset.gameStay), choice: 'stay' });
                await reload('Giliran Stay berhasil dicatat.');
                return;
            }
            if (button.dataset.gameAdventure) return openAdventureModal(Number(button.dataset.gameAdventure));
            if (button.dataset.undo) {
                if (!window.confirm('Batalkan giliran terakhir kelompok ini dan pulihkan skornya?')) return;
                await request('undo_turn', { team_id: Number(button.dataset.undo) });
                await reload('Giliran terakhir berhasil dibatalkan.');
                return;
            }
            if (button.dataset.action === 'advance-round') {
                if (!window.confirm('Lanjutkan ke ronde berikutnya?')) return;
                await request('advance_round');
                await reload('Ronde berikutnya dimulai.');
                return;
            }
            if (button.dataset.action === 'reset-game') {
                if (!window.confirm('Mulai ulang permainan? Skor, riwayat giliran, riwayat koreksi poin, dan kondisi kelompok akan diatur ulang. Pengumuman tidak berubah.')) return;
                await request('reset_game');
                await reload('Permainan berhasil diatur ulang.');
                return;
            }
            if (button.dataset.deleteTeam) {
                const team = state.teams.find((item) => item.id === Number(button.dataset.deleteTeam));
                if (!window.confirm(`Hapus ${team?.name}? Pengumuman dan riwayat permainan kelompok ini juga dihapus.`)) return;
                await request('delete_team', { id: Number(button.dataset.deleteTeam) });
                await reload('Kelompok berhasil dihapus.');
                return;
            }
            if (button.dataset.deleteNotice) {
                const notice = state.notices.find((item) => item.id === Number(button.dataset.deleteNotice));
                if (!window.confirm(`Hapus pengumuman "${notice?.title}"?`)) return;
                await request('delete_notice', { id: Number(button.dataset.deleteNotice) });
                await reload('Pengumuman berhasil dihapus.');
                return;
            }
            if (button.dataset.deleteQuestion) {
                const question = state.questions.find((item) => Number(item.id) === Number(button.dataset.deleteQuestion));
                if (!window.confirm(`Hapus soal "${question?.prompt.slice(0, 60)}"?`)) return;
                await request('delete_question', { id: Number(button.dataset.deleteQuestion) });
                await reload('Soal berhasil dihapus.');
                return;
            }
            if (button.dataset.deleteAdjustment) {
                const entry = state.scoreAdjustments.find((item) => Number(item.id) === Number(button.dataset.deleteAdjustment));
                if (!window.confirm(`Hapus riwayat koreksi poin untuk ${entry?.team_name}? Total poin akan dikembalikan sesuai catatan ini.`)) return;
                await request('delete_score_adjustment', { id: Number(button.dataset.deleteAdjustment) });
                await reload('Riwayat poin berhasil dihapus dan skor kelompok diperbarui.');
                return;
            }
            if (button.dataset.noticeStatus) {
                await request('update_notice_status', { id: Number(button.dataset.noticeStatus), status: button.dataset.status });
                await reload('Status pengumuman diperbarui.');
            }
        } catch (error) {
            toast(error.message, true);
        }
    });

    $('#admin-content').addEventListener('input', (event) => {
        const searchInput = event.target.closest('[data-question-search-input]');
        if (!searchInput) return;

        const query = searchInput.value.trim().toLocaleLowerCase('id');
        const rows = $$('[data-question-search]', $('#question-table-body'));
        let visibleCount = 0;
        rows.forEach((row) => {
            const matches = row.dataset.questionSearch.toLocaleLowerCase('id').includes(query);
            row.hidden = !matches;
            if (matches) visibleCount++;
        });

        const noResults = $('[data-question-no-results]', $('#question-table-body'));
        if (noResults) noResults.hidden = visibleCount > 0;
        $('[data-question-search-count]').textContent = query
            ? `${visibleCount} dari ${rows.length} soal ditampilkan`
            : `${rows.length} soal ditampilkan`;
    });

    $('#modal-root').addEventListener('click', async (event) => {
        const close = event.target.closest('[data-close-modal]');
        if (close && event.target === close) {
            stopQuestionTimer();
            $('#modal-root').innerHTML = '';
            return;
        }
        const pickButton = event.target.closest('[data-pick-question]');
        if (pickButton) {
            const form = $('#adventure-form');
            const errorBox = $('#modal-error', form);
            const preview = $('#question-preview', form);
            const difficulty = form.elements.difficulty?.value || '';
            pickButton.disabled = true;
            errorBox.hidden = true;
            stopQuestionTimer();
            try {
                const data = await request('pick_question', {
                    team_id: Number(form.elements.team_id.value),
                    difficulty,
                    category: form.elements.category?.value || '',
                });
                if (data.choose_category) {
                    let difficultyInput = form.querySelector('[name="difficulty"]');
                    if (!difficultyInput) {
                        difficultyInput = document.createElement('input');
                        difficultyInput.type = 'hidden';
                        difficultyInput.name = 'difficulty';
                        form.append(difficultyInput);
                    }
                    difficultyInput.value = data.difficulty;
                    $('#difficulty-display', form).textContent = `Tingkat acak: ${data.difficulty_label}. Pilih kategori untuk melanjutkan.`;
                    let categoryField = form.querySelector('[name="category"]')?.closest('.field');
                    if (!categoryField) {
                        categoryField = document.createElement('label');
                        categoryField.className = 'field';
                        categoryField.innerHTML = `<span>Pilih kategori soal sendiri (efek Hidden Gem)</span><select class="field-select" name="category">${data.categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('')}</select>`;
                        pickButton.before(categoryField);
                    }
                    pickButton.textContent = 'Ambil soal dari kategori ini →';
                    return;
                }
                const question = data.question;
                let difficultyInput = form.querySelector('[name="difficulty"]');
                if (!difficultyInput) {
                    difficultyInput = document.createElement('input');
                    difficultyInput.type = 'hidden';
                    difficultyInput.name = 'difficulty';
                    form.append(difficultyInput);
                }
                difficultyInput.value = question.difficulty;
                $('#difficulty-display', form).textContent = `Tingkat kesulitan acak: ${question.difficulty_label}.`;
                let questionInput = form.querySelector('[name="question_id"]');
                if (!questionInput) {
                    questionInput = document.createElement('input');
                    questionInput.type = 'hidden';
                    questionInput.name = 'question_id';
                    form.append(questionInput);
                }
                questionInput.value = question.id;
                preview.innerHTML = `<span class="question-category">${escapeHtml(question.difficulty_label)} · WHEEL W2 · ${escapeHtml(question.minigame)}</span>
                    <h3>${escapeHtml(question.prompt)}</h3>
                    ${question.hint ? `<p class="question-hint">Petunjuk: ${escapeHtml(question.hint)}</p>` : ''}
                    <details><summary>Lihat jawaban (khusus host)</summary><p>${escapeHtml(question.answer)}</p></details>`;
                preview.hidden = false;
                $$('button[name="outcome"]', form).forEach((button) => { button.disabled = false; });
                startQuestionTimer(form, question.timer);
            } catch (error) {
                errorBox.textContent = error.message;
                errorBox.hidden = false;
            } finally {
                pickButton.disabled = false;
            }
        }
    });

    $('#modal-root').addEventListener('change', (event) => {
        if (event.target.name === 'category' && event.target.closest('#adventure-form')) {
            const form = event.target.closest('#adventure-form');
            form.querySelector('[name="question_id"]')?.remove();
            $('#question-preview', form).hidden = true;
            $('#question-timer', form).hidden = true;
            $$('button[name="outcome"]', form).forEach((button) => { button.disabled = true; });
        }
    });

    $('#modal-root').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.target;
        const formId = form.getAttribute('id');
        const errorBox = $('#modal-error', form);
        try {
            if (formId === 'team-form') {
                const payload = formObject(form);
                payload.id = Number(payload.id || 0);
                await request('save_team', payload);
                $('#modal-root').innerHTML = '';
                await reload(payload.id ? 'Kelompok berhasil diperbarui.' : 'Kelompok berhasil ditambahkan.');
            }
            if (formId === 'notice-form') {
                const payload = formObject(form);
                payload.id = Number(payload.id || 0);
                await request('save_notice', payload);
                $('#modal-root').innerHTML = '';
                await reload(payload.id ? 'Pengumuman berhasil diperbarui.' : 'Pengumuman berhasil dibuat.');
            }
            if (formId === 'question-form') {
                const payload = formObject(form);
                payload.id = Number(payload.id || 0);
                payload.active = form.elements.active.checked;
                await request('save_question', payload);
                $('#modal-root').innerHTML = '';
                await reload(payload.id ? 'Soal berhasil diperbarui.' : 'Soal berhasil ditambahkan.');
            }
            if (formId === 'score-adjustment-form') {
                const payload = formObject(form);
                payload.id = Number(payload.id);
                payload.team_id = Number(payload.team_id);
                payload.point_delta = Number(payload.point_delta);
                await request('edit_score_adjustment', payload);
                $('#modal-root').innerHTML = '';
                await reload('Riwayat poin diperbarui dan total kelompok diselaraskan.');
            }
            if (formId === 'adventure-form') {
                const submitter = event.submitter;
                if (!submitter?.value) return;
                await submitAdventure(form, submitter.value);
            }
        } catch (error) {
            if (errorBox) {
                errorBox.textContent = error.message;
                errorBox.hidden = false;
            } else {
                toast(error.message, true);
            }
        }
    });

    $('#admin-content').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.target;
        try {
            if (form.getAttribute('id') === 'score-form') {
                await request('adjust_score', {
                    team_id: Number(new FormData(form).get('team_id')),
                    point_delta: Number(new FormData(form).get('point_delta')),
                    reason: new FormData(form).get('reason'),
                });
                await reload('Koreksi skor berhasil dicatat.');
            }
            if (form.getAttribute('id') === 'settings-form') await handleSettingsSubmit(form);
        } catch (error) {
            const feedback = $('#settings-feedback', form);
            if (feedback) {
                feedback.hidden = false;
                feedback.className = 'form-error';
                feedback.textContent = error.message;
            } else {
                toast(error.message, true);
            }
        }
    });

    reload();
})();
