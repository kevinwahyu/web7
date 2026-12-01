(() => {
    const $ = (selector) => document.querySelector(selector);
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[char]));
    const money = (value) => new Intl.NumberFormat('id-ID', {
        style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
    }).format(Number(value) || 0);
    const dateLabel = (value) => {
        if (!value) return 'Tanggal belum ditentukan';
        const date = new Date(`${value}T00:00:00`);
        return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
    };

    let state = null;
    let selectedTeamId = '';
    let csrfToken = '';
    let gamePhase = 'idle';
    let activeQuestion = null;
    let categoryOptions = [];
    let submittedAnswer = '';
    let retryUsed = false;
    let lastTurnResult = null;
    let gameTimer = null;
    let savingTurn = false;

    function toast(message, error = false) {
        const node = $('#toast');
        node.textContent = message;
        node.classList.toggle('error', error);
        node.classList.add('show');
        window.setTimeout(() => node.classList.remove('show'), 3200);
    }

    function renderTeams() {
        const { teams, metrics } = state;
        const select = $('#team-select');
        const previous = selectedTeamId || select.value;
        select.innerHTML = '<option value="">Pilih kelompok</option>' + teams.map((team) =>
            `<option value="${team.id}">${escapeHtml(team.name)}</option>`).join('');
        if (teams.some((team) => String(team.id) === String(previous))) {
            selectedTeamId = String(previous);
            select.value = selectedTeamId;
        } else if (teams.length) {
            selectedTeamId = String(teams[0].id);
            select.value = selectedTeamId;
        }

        $('#team-grid').innerHTML = teams.length ? teams.map((team, index) => {
            const stayBars = Array.from({ length: team.max_stays }, (_, i) =>
                `<i class="${i < team.stay_count ? 'filled' : ''}"></i>`).join('');
            const effects = Object.entries(team.effects || {}).filter(([, value]) => value && value !== 0)
                .filter(([key]) => !['forced_stay_round', 'ship_damaged_round'].includes(key))
                .map(([key]) => key.replaceAll('_', ' '));
            const extraStatus = [team.ship_damaged ? 'Kapal rusak' : '', ...effects].filter(Boolean).join(' · ');
            return `<article class="team-card" data-team="${team.id}" style="--team-color:${escapeHtml(team.color)}">
                <div class="team-card-top"><div class="team-avatar">${['✧', '⚓', '✦', '◈'][index % 4]}</div>
                <span class="team-status ${team.active ? '' : 'out'}">${team.active ? '● Aktif' : 'Gugur'}</span></div>
                <h3 class="team-name">${escapeHtml(team.name)}</h3>
                <div class="team-scoreline"><strong>${team.points.toLocaleString('id-ID')}</strong><span>total poin</span></div>
                <div class="team-stats"><span>✦ <b>${team.treasure}</b> harta</span><span>◇ <b>${team.hidden_gems}</b> gem</span></div>
                <div class="stay-meter" aria-label="Stay ${team.stay_count} dari ${team.max_stays}">${stayBars}</div>
                ${extraStatus ? `<div class="team-stats"><span>${escapeHtml(extraStatus)}</span></div>` : ''}
            </article>`;
        }).join('') : '<div class="loading-card">Kelompok belum ditambahkan oleh admin.</div>';

        $('#round-stat').textContent = `${metrics.round} / ${metrics.total_rounds}`;
        $('#round-caption').textContent = metrics.round > metrics.total_rounds ? 'Permainan selesai' : 'Perjalanan masih berlangsung';
        $('#active-stat').textContent = metrics.active;
        $('#notice-stat').textContent = metrics.open_notices;
        $('#round-track-fill').style.width = `${Math.min(100, metrics.round / Math.max(1, metrics.total_rounds) * 100)}%`;
        document.title = `${state.settings.site_name || 'Jack The Adventure'} · Papan Petualangan`;
        renderNotices();
    }

    function renderNotices() {
        const team = state.teams.find((item) => String(item.id) === String(selectedTeamId));
        const notices = state.notices.filter((notice) => notice.team_id === null || String(notice.team_id) === String(selectedTeamId));
        $('#notices-title').textContent = team ? `Pengumuman · ${team.name}` : 'Pengumuman kelompok';
        const open = notices.filter((notice) => notice.status === 'open');
        $('#notice-grid').innerHTML = open.length ? open.map((notice) => {
            const overdue = notice.due_date && new Date(`${notice.due_date}T23:59:59`) < new Date();
            const kind = notice.kind === 'fine' ? 'fine' : 'event';
            const status = overdue ? 'Terlambat' : notice.kind === 'fine' ? 'Belum dibayar' : 'Akan datang';
            const amount = notice.kind === 'fine' && notice.amount !== null ? `<b>${money(notice.amount)}</b>` : '';
            const audience = notice.team_id === null ? 'Semua kelompok' : escapeHtml(notice.team_name || team?.name || 'Kelompok');
            return `<article class="notice-card kind-${kind}${overdue ? ' kind-overdue' : ''}">
                <div class="notice-top"><span class="notice-kind">${kind === 'fine' ? '● D E N D A' : '● E V E N T'}</span><span class="notice-status">${status}</span></div>
                <h3>${escapeHtml(notice.title)}</h3><p class="notice-desc">${escapeHtml(notice.description)}</p>
                <div class="notice-meta"><span>◷ ${dateLabel(notice.due_date)} · ${audience}</span>${amount}</div>
            </article>`;
        }).join('') : `<div class="notice-empty">${team ? `Belum ada event atau denda terbuka untuk ${escapeHtml(team.name)}. Selamat menikmati petualangan!` : 'Pilih kelompok untuk melihat pengumumannya.'}</div>`;
    }

    function renderScoreHistory() {
        const history = [
            ...(state.score_history || []).map((entry) => ({
                ...entry,
                history_type: 'Koreksi host',
                description: entry.reason,
            })),
            ...(state.game_history || []).map((entry) => ({
                ...entry,
                history_type: `Ronde ${entry.round_number}`,
                description: (entry.summary || []).join(' · ') || 'Giliran selesai',
            })),
        ].sort((a, b) => {
            const timestamp = (entry) => {
                const parsed = Date.parse(String(entry.created_at || '').replace(' ', 'T'));
                return Number.isNaN(parsed) ? 0 : parsed;
            };
            return timestamp(b) - timestamp(a);
        }).slice(0, 20);
        $('#score-history').innerHTML = history.length ? history.map((entry) => {
            const date = entry.created_at ? new Date(String(entry.created_at).replace(' ', 'T')) : null;
            const dateText = date && !Number.isNaN(date.getTime())
                ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
                : 'Waktu tidak tersedia';
            const points = Number(entry.score_delta) || 0;
            return `<article class="score-history-card">
                <div class="score-history-top"><strong>${escapeHtml(entry.team_name)} · ${escapeHtml(entry.history_type)}</strong><span>${escapeHtml(dateText)}</span></div>
                <p>${escapeHtml(entry.description)}</p>
                <b class="${points < 0 ? 'negative' : 'positive'}">${points > 0 ? '+' : ''}${points.toLocaleString('id-ID')} poin</b>
            </article>`;
        }).join('') : '<div class="notice-empty">Belum ada riwayat permainan atau koreksi poin.</div>';
    }

    function renderLiveGame() {
        const panel = $('#live-game-panel');
        $('#reset-game-button').hidden = !state.admin;
        if (!state.admin) {
            panel.innerHTML = `<div class="host-login-message"><strong>Meja permainan menunggu host.</strong><p>Masuk ke panel admin terlebih dahulu, lalu buka kembali halaman ini untuk mengendalikan permainan.</p><a class="button button-cream" href="admin.php">Masuk sebagai host <span>↗</span></a></div>`;
            return;
        }

        const status = state.game_status;
        const round = Number(state.metrics.round);
        const total = Number(state.metrics.total_rounds);
        if (gamePhase === 'selecting') {
            panel.innerHTML = `<div class="team-selection-animation"><span class="live-game-badge"><i></i> MENGACAK KELOMPOK</span><strong id="selection-name">Siapa yang berlayar berikutnya?</strong><div class="selection-shimmer"></div></div>`;
            return;
        }
        const pending = status.pending_event;
        if (pending) {
            const team = state.teams.find((item) => item.id === Number(status.current_team_id));
            const stage = pending.type;
            const wheelLabel = stage === 'treasure' ? 'WHEEL TREASURE BERPUTAR'
                : stage === 'disaster' ? 'WHEEL MUSIBAH BERPUTAR'
                    : stage === 'gem' ? 'DADU HIDDEN GEM BERPUTAR' : 'WHEEL TARGET BERPUTAR';
            if (!team) {
                panel.innerHTML = '<div class="notice-empty">Kelompok untuk menyelesaikan wheel tidak ditemukan.</div>';
                return;
            }
            if (gamePhase === 'event-rolling') {
                panel.innerHTML = `<div class="rolling-stage"><span class="live-game-badge"><i></i> ${wheelLabel}</span><div id="event-wheel-display" class="wheel-display">Memutar wheel…</div><p>${escapeHtml(team.name)} sedang menentukan hasil.</p></div>`;
                return;
            }
            if (stage === 'choice') {
                const isPirate = pending.effect === 'pirate_choice';
                panel.innerHTML = `<article class="live-question-card event-choice-card">
                    <p class="eyebrow">${isPirate ? 'DISERANG BAJAK LAUT' : 'KAPAL TERBAKAR'}</p>
                    <h3>${escapeHtml(pending.card_name || 'Pilih konsekuensi')}</h3>
                    <p>${isPirate ? 'Pilih kehilangan 20 poin atau korbankan satu Treasure dan hilangkan poin yang tercatat pada Treasure itu.' : 'Pilih kehilangan 15 poin atau korbankan satu Hidden Gem.'}</p>
                    <div class="grade-actions">
                        <button class="button button-danger button-large" type="button" data-resolve-choice="points">−${isPirate ? 20 : 15} poin</button>
                        <button class="button button-outline button-large" type="button" data-resolve-choice="${isPirate ? 'treasure' : 'gem'}">Korbankan 1 ${isPirate ? 'Treasure' : 'Hidden Gem'}</button>
                    </div>
                </article>`;
                return;
            }
            if (stage === 'target') {
                const targets = state.teams.filter((item) => pending.target_ids.includes(item.id));
                const title = pending.effect === 'swap_points' ? 'Tukar posisi poin' : 'Curi 10 poin lawan';
                panel.innerHTML = `<article class="live-question-card category-choice-card">
                    <p class="eyebrow">HADIAH TREASURE · TARGET</p><h3>${escapeHtml(pending.card_name || title)}</h3>
                    <p>${pending.effect === 'swap_points' ? 'Tukar total poin dengan kelompok aktif yang dipilih. Jumlah Treasure dan Hidden Gem tetap milik masing-masing.' : 'Pilih kelompok aktif; 10 poin dipindahkan dari mereka ke kelompok ini.'}</p>
                    <label class="field"><span>Kelompok target</span><select id="target-choice" class="field-select">${targets.map((target) => `<option value="${target.id}">${escapeHtml(target.name)}</option>`).join('')}</select></label>
                    <div class="grade-actions"><button class="button button-primary button-large" type="button" data-resolve-target>Pilih target</button><button class="button button-outline button-large" type="button" data-random-target>🎲 Acak target (W8)</button></div>
                </article>`;
                return;
            }
            const isTreasure = stage === 'treasure';
            const isDisaster = stage === 'disaster';
            const heading = isTreasure ? 'Hore! Peluang Treasure berhasil didapat.'
                : isDisaster ? '⚠️ Jawaban salah dan musibah berhasil terpicu.'
                    : 'Hidden Gem ditemukan!';
            const description = isTreasure ? 'Tambahan Treasure akan ditentukan oleh roll dadu.'
                : isDisaster ? 'Periksa peringatan ini, lalu putar wheel untuk melihat kartu musibah.'
                    : 'Putar wheel untuk menentukan efek Hidden Gem.';
            const actionLabel = isTreasure ? 'Roll dadu Treasure'
                : isDisaster ? 'Roll wheel Musibah' : 'Roll dadu Hidden Gem';
            const revealed = pending.card_name || (stage === 'gem' && lastTurnResult?.rollResult?.name);
            panel.innerHTML = `<article class="event-warning-card ${isDisaster ? 'disaster-warning' : 'treasure-warning'}">
                <p class="eyebrow">${isDisaster ? 'PERINGATAN MUSIBAH' : isTreasure ? 'PELUANG HARTA KARUN' : 'HIDDEN GEM'}</p>
                <h3>${escapeHtml(heading)}</h3><p>${escapeHtml(description)}</p>
                ${lastTurnResult?.answer ? `<div class="submitted-answer"><small>JAWABAN KELOMPOK</small><strong>${escapeHtml(lastTurnResult.answer)}</strong></div>` : ''}
                ${revealed ? `<div class="event-reveal">${escapeHtml(revealed)}</div>` : ''}
                <button class="button ${isDisaster ? 'button-danger' : 'button-cream'} button-large" type="button" data-roll-event>${actionLabel} <span>↻</span></button>
            </article>`;
            return;
        }
        if (gamePhase === 'result' && lastTurnResult) {
            const scoreDelta = Number(lastTurnResult.scoreDelta) || 0;
            const team = state.teams.find((item) => item.id === lastTurnResult.teamId);
            panel.innerHTML = `<article class="live-result-card ${lastTurnResult.outcome === 'wrong' ? 'result-wrong' : ''}">
                <p class="eyebrow">${lastTurnResult.outcome === 'stay' ? 'GILIRAN SELESAI' : 'HASIL JAWABAN'}</p>
                <h3>${escapeHtml(team?.name || lastTurnResult.teamName)}</h3>
                <strong class="result-verdict">${lastTurnResult.outcome === 'correct' ? '✓ JAWABAN BENAR' : lastTurnResult.outcome === 'wrong' ? '✕ JAWABAN SALAH' : '⚓ MEMILIH STAY'}</strong>
                ${lastTurnResult.rollResult?.type === 'disaster' ? `<div class="disaster-result"><span>KARTU MUSIBAH</span><strong>${escapeHtml(lastTurnResult.rollResult.name)}</strong></div>` : ''}
                <div class="result-points ${scoreDelta < 0 ? 'negative' : 'positive'}">${scoreDelta > 0 ? '+' : ''}${scoreDelta.toLocaleString('id-ID')} poin</div>
                ${lastTurnResult.answer ? `<p class="result-answer"><b>Jawaban kelompok:</b> ${escapeHtml(lastTurnResult.answer)}<br><b>Jawaban yang benar:</b> ${escapeHtml(lastTurnResult.correctAnswer)}</p>` : ''}
                <p class="result-summary">${lastTurnResult.summary.map(escapeHtml).join(' · ')}</p>
                <button class="button button-cream button-large" type="button" data-game-next>${status.game_over ? 'Permainan selesai · lihat papan skor →' : status.completed ? (round < total ? 'Ronde selesai · mulai ronde berikutnya →' : 'Selesai · lihat papan skor →') : 'Next · kelompok berikutnya →'}</button>
            </article>`;
            return;
        }
        if (status.game_over) {
            panel.innerHTML = `<div class="round-complete"><div class="round-complete-icon">✦</div><p class="eyebrow">PERMAINAN SELESAI</p><h3>Satu kelompok tersisa</h3><p>Lihat total poin pada papan petualangan.</p></div>`;
            return;
        }
        if (status.completed) {
            panel.innerHTML = `<div class="round-complete"><div class="round-complete-icon">✦</div><p class="eyebrow">RONDE ${round} SELESAI</p><h3>${round < total ? 'Siap untuk ronde berikutnya?' : 'Semua ronde telah selesai!'}</h3>
                <p>${round < total ? 'Setiap kelompok aktif sudah mendapat giliran.' : 'Lihat total poin akhir pada papan petualangan.'}</p>
                ${round < total ? '<button class="button button-cream button-large" type="button" data-start-round>Start Round berikutnya <span>→</span></button>' : ''}</div>`;
            return;
        }
        if (!status.started) {
            panel.innerHTML = `<div class="round-start"><div class="round-start-copy"><p class="eyebrow">RONDE ${round} DARI ${total}</p><h3>Siapa yang akan memulai?</h3><p>Urutan kelompok akan diacak. Setiap kelompok aktif mendapat satu giliran pada ronde ini.</p></div>
                <button class="button button-cream button-large" type="button" data-start-round>Start Round <span>→</span></button></div>`;
            return;
        }

        const team = state.teams.find((item) => item.id === Number(status.current_team_id));
        if (!team) {
            panel.innerHTML = '<div class="notice-empty">Tidak ada kelompok aktif yang menunggu giliran.</div>';
            return;
        }
        if (gamePhase === 'rolling') {
            panel.innerHTML = `<div class="rolling-stage"><span class="live-game-badge"><i></i> RONDE ${round} · WHEEL BERPUTAR</span><div id="wheel-display" class="wheel-display">Memilih tantangan…</div><p>Menentukan tingkat kesulitan dan soal untuk <b>${escapeHtml(team.name)}</b></p></div>`;
            return;
        }
        if (gamePhase === 'category' && activeQuestion) {
            panel.innerHTML = `<article class="live-question-card category-choice-card">
                <p class="eyebrow">TINGKAT ACAK TERPILIH</p><h3>${escapeHtml(activeQuestion.difficulty_label)}</h3>
                <p>Hidden Gem memberi hak memilih kategori. Setelah memilih, wheel akan mengambil soal acak dari kategori tersebut.</p>
                <label class="field"><span>Kategori soal</span><select id="category-choice" class="field-select">${categoryOptions.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('')}</select></label>
                <button class="button button-cream button-large" type="button" data-roll-category>Roll soal <span>↻</span></button>
                <button class="button button-outline button-small" type="button" data-cancel-question>Kembali ke giliran</button>
            </article>`;
            return;
        }
        if (gamePhase === 'question' && activeQuestion) {
            panel.innerHTML = `<article class="live-question-card">
                <div class="live-turn-label"><span>RONDE ${round}</span><b>${escapeHtml(team.name)}</b><span>${team.points.toLocaleString('id-ID')} POIN</span></div>
                <div class="live-question-meta"><span>${escapeHtml(activeQuestion.difficulty_label)}</span><span>${escapeHtml(activeQuestion.minigame)}</span><span id="live-timer">Sisa waktu · ${Number(activeQuestion.timer)} detik</span></div>
                <h3>${escapeHtml(activeQuestion.prompt)}</h3>
                ${activeQuestion.hint ? `<p class="question-hint">Petunjuk: ${escapeHtml(activeQuestion.hint)}</p>` : ''}
                <form id="answer-form"><label class="field"><span>Jawaban kelompok</span><textarea class="field-textarea live-answer-input" name="answer" placeholder="Ketik jawaban di sini…" required></textarea></label><button class="button button-primary button-large" type="submit">Kirim jawaban <span>→</span></button></form>
                <button class="button button-outline button-small" type="button" data-cancel-question>Kembali ke giliran</button>
            </article>`;
            $('#answer-form [name="answer"]').focus();
            return;
        }
        if (gamePhase === 'answer' && activeQuestion) {
            panel.innerHTML = `<article class="live-question-card">
                <div class="live-turn-label"><span>RONDE ${round}</span><b>${escapeHtml(team.name)}</b><span>${team.points.toLocaleString('id-ID')} POIN</span></div>
                <div class="live-question-meta"><span>${escapeHtml(activeQuestion.difficulty_label)}</span><span>${escapeHtml(activeQuestion.minigame)}</span><span>Jawaban dicatat</span></div>
                <h3>${escapeHtml(activeQuestion.prompt)}</h3>
                <div class="submitted-answer"><small>JAWABAN KELOMPOK</small><strong>${escapeHtml(submittedAnswer)}</strong></div>
                <div class="host-correct-answer"><small>JAWABAN YANG BENAR · KHUSUS HOST</small><strong>${escapeHtml(activeQuestion.answer)}</strong></div>
                <p class="host-grade-prompt">Host: periksa jawaban, lalu pilih hasilnya.</p>
                ${Number(team.effects?.retry || 0) > 0 && !retryUsed ? '<button class="button button-outline button-small" type="button" data-use-retry>↻ Gunakan token jawab ulang untuk mencoba sekali lagi</button>' : ''}
                <div class="grade-actions"><button class="button button-primary button-large" type="button" data-grade="correct">✓ Benar</button><button class="button button-danger button-large" type="button" data-grade="wrong">✕ Salah</button></div>
            </article>`;
            return;
        }

        const forcedStay = Boolean(team.effects?.forced_stay)
            && Number(team.effects?.forced_stay_round || round) <= round;
        panel.innerHTML = `<article class="live-turn-card">
            <div class="live-turn-label"><span>RONDE ${round}</span><b>GILIRAN BERIKUTNYA</b><span>${status.remaining.length} KELOMPOK TERSISA</span></div>
            <div class="active-team-display"><div class="active-team-icon">⚓</div><p class="eyebrow">KELOMPOK TERPILIH ACAK</p><h3>${escapeHtml(team.name)}</h3><strong>${team.points.toLocaleString('id-ID')} <small>POIN</small></strong></div>
            ${forcedStay ? '<div class="forced-stay-notice">Kapal rusak: kelompok ini wajib memilih Stay.</div>' : '<p class="turn-instruction">Pilih <b>Stay</b> jika kelompok ingin berhenti berpetualang. Jika tidak, lanjutkan dengan <b>Roll</b>.</p>'}
            <div class="turn-actions"><button class="button button-outline button-large" type="button" data-game-stay ${forcedStay ? '' : ''}>⚓ Stay</button><button class="button button-cream button-large" type="button" data-roll ${forcedStay ? 'disabled' : ''}>🎲 Roll <span>↻</span></button></div>
        </article>`;
    }

    function postGameAction(action, payload = {}) {
        return fetch(`api.php?action=${encodeURIComponent(action)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ ...payload, csrf_token: csrfToken }),
        }).then(async (response) => {
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Permintaan permainan gagal.');
            return data;
        });
    }

    function wait(milliseconds) {
        return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    }

    async function animateTeamSelection(teamId) {
        const names = state.game_status.order.map((id) => state.teams.find((team) => team.id === id)?.name).filter(Boolean);
        const selected = state.teams.find((team) => team.id === Number(teamId));
        gamePhase = 'selecting';
        renderLiveGame();
        const label = $('#selection-name');
        for (let index = 0; index < 12; index++) {
            if (label) label.textContent = names[index % Math.max(1, names.length)] || 'Mengacak kelompok…';
            await wait(95 + index * 10);
        }
        gamePhase = 'idle';
        await load();
        toast(`${selected?.name || 'Kelompok terpilih'} mendapat giliran pertama.`);
    }

    async function startRound() {
        try {
            const data = await postGameAction('start_round');
            await load();
            await animateTeamSelection(data.team_id);
        } catch (error) {
            toast(error.message, true);
        }
    }

    async function nextTeam() {
        gamePhase = 'idle';
        lastTurnResult = null;
        if (state.game_status.completed || state.game_status.game_over) {
            renderLiveGame();
            return;
        }
        await animateTeamSelection(state.game_status.current_team_id);
    }

    function stopGameTimer() {
        if (gameTimer !== null) {
            window.clearInterval(gameTimer);
            gameTimer = null;
        }
    }

    function startGameTimer() {
        stopGameTimer();
        let remaining = Number(activeQuestion.timer);
        const display = $('#live-timer');
        gameTimer = window.setInterval(() => {
            remaining--;
            if (display) display.textContent = remaining > 0 ? `Sisa waktu · ${remaining} detik` : 'Waktu habis';
            if (remaining <= 0) {
                stopGameTimer();
                submittedAnswer = $('#answer-form [name="answer"]')?.value.trim() || '';
                commitGameOutcome('wrong');
            }
        }, 1000);
    }

    async function rollQuestion(category = '') {
        const teamId = Number(state.game_status.current_team_id);
        retryUsed = false;
        gamePhase = 'rolling';
        renderLiveGame();
        const labels = ['Mudah', 'Sedang', 'Sulit', 'Sangat Sulit', 'Memutar wheel…'];
        const spinTimer = window.setInterval(() => {
            const display = $('#wheel-display');
            if (display) display.textContent = labels[Math.floor(Math.random() * labels.length)];
        }, 95);
        try {
            await wait(1700);
            const data = await postGameAction('pick_question', {
                team_id: teamId,
                difficulty: activeQuestion?.difficulty || '',
                category,
            });
            window.clearInterval(spinTimer);
            if (data.choose_category) {
                activeQuestion = { difficulty: data.difficulty, difficulty_label: data.difficulty_label };
                categoryOptions = data.categories;
                gamePhase = 'category';
                renderLiveGame();
                return;
            }
            activeQuestion = data.question;
            gamePhase = 'question';
            renderLiveGame();
            startGameTimer();
        } catch (error) {
            window.clearInterval(spinTimer);
            gamePhase = 'idle';
            activeQuestion = null;
            renderLiveGame();
            toast(error.message, true);
        }
    }

    async function resolveGameEvent(options = {}, animate = false) {
        const teamId = Number(state.game_status.current_team_id);
        const pending = state.game_status.pending_event;
        if (!pending || savingTurn) return;
        savingTurn = true;
        let spinTimer = null;
        if (animate) {
            gamePhase = 'event-rolling';
            renderLiveGame();
            const labels = pending.type === 'treasure'
                ? ['+20 POIN', '+30 POIN', 'KEBAL MUSIBAH', 'JAWAB ULANG', 'HIDDEN GEM']
                : pending.type === 'disaster'
                    ? ['DISERANG HIU', 'KAPAL BOCOR', 'BADAI LAUT', 'BAJAK LAUT', 'KAPAL TERBAKAR']
                    : ['DOUBLE POIN', 'PILIH KATEGORI', 'KEBAL MUSIBAH', 'LIHAT PETUNJUK', '+30 POIN'];
            spinTimer = window.setInterval(() => {
                const display = $('#event-wheel-display');
                if (display) display.textContent = labels[Math.floor(Math.random() * labels.length)];
            }, 95);
        }
        try {
            if (animate) await wait(1800);
            const data = await postGameAction('resolve_event', { team_id: teamId, ...options });
            lastTurnResult = {
                ...(lastTurnResult || {
                    teamId,
                    teamName: state.teams.find((item) => item.id === teamId)?.name || '',
                    outcome: pending.type === 'treasure' ? 'correct' : 'wrong',
                    answer: '',
                }),
                summary: data.summary,
                scoreDelta: data.score_delta,
                rollResult: data.roll_result || lastTurnResult?.rollResult || null,
            };
            gamePhase = data.pending_event ? 'idle' : 'result';
            await load();
        } catch (error) {
            gamePhase = 'idle';
            renderLiveGame();
            toast(error.message, true);
        } finally {
            if (spinTimer !== null) window.clearInterval(spinTimer);
            savingTurn = false;
        }
    }

    async function commitGameOutcome(outcome) {
        if (savingTurn) return;
        savingTurn = true;
        stopGameTimer();
        const team = state.teams.find((item) => item.id === Number(state.game_status.current_team_id));
        const question = activeQuestion;
        try {
            const data = await postGameAction('game_turn', {
                team_id: team.id,
                choice: 'adventure',
                difficulty: question.difficulty,
                question_id: Number(question.id),
                outcome,
                use_retry: retryUsed,
            });
            lastTurnResult = {
                teamId: team.id,
                teamName: team.name,
                outcome,
                answer: submittedAnswer,
                correctAnswer: question.answer,
                summary: data.summary,
                scoreDelta: data.score_delta,
            };
            activeQuestion = null;
            categoryOptions = [];
            submittedAnswer = '';
            retryUsed = false;
            gamePhase = 'result';
            await load();
        } catch (error) {
            gamePhase = 'answer';
            renderLiveGame();
            toast(error.message, true);
        } finally {
            savingTurn = false;
        }
    }

    async function playStay() {
        if (savingTurn) return;
        savingTurn = true;
        const team = state.teams.find((item) => item.id === Number(state.game_status.current_team_id));
        try {
            const data = await postGameAction('game_turn', { team_id: team.id, choice: 'stay' });
            lastTurnResult = {
                teamId: team.id,
                teamName: team.name,
                outcome: 'stay',
                answer: '',
                summary: data.summary,
                scoreDelta: data.score_delta,
            };
            gamePhase = 'result';
            await load();
        } catch (error) {
            toast(error.message, true);
        } finally {
            savingTurn = false;
        }
    }

    $('#host-game').addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.hasAttribute('data-start-round')) return startRound();
        if (button.hasAttribute('data-game-next')) return nextTeam();
        if (button.hasAttribute('data-game-stay')) return playStay();
        if (button.hasAttribute('data-roll')) return rollQuestion();
        if (button.hasAttribute('data-roll-category')) return rollQuestion($('#category-choice').value);
        if (button.hasAttribute('data-roll-event')) return resolveGameEvent({}, true);
        if (button.dataset.resolveChoice) return resolveGameEvent({ choice: button.dataset.resolveChoice });
        if (button.hasAttribute('data-resolve-target')) {
            return resolveGameEvent({ target_id: Number($('#target-choice').value) });
        }
        if (button.hasAttribute('data-random-target')) return resolveGameEvent({ target_mode: 'random' }, true);
        if (button.hasAttribute('data-use-retry')) {
            retryUsed = true;
            submittedAnswer = '';
            gamePhase = 'question';
            renderLiveGame();
            startGameTimer();
            $('#answer-form [name="answer"]').focus();
            return;
        }
        if (button.dataset.grade) return commitGameOutcome(button.dataset.grade);
        if (button.hasAttribute('data-cancel-question')) {
            stopGameTimer();
            activeQuestion = null;
            categoryOptions = [];
            submittedAnswer = '';
            retryUsed = false;
            gamePhase = 'idle';
            renderLiveGame();
            return;
        }
        if (button.hasAttribute('data-reset-game') || button.id === 'reset-game-button') {
            if (!window.confirm('Mulai ulang permainan? Semua poin, riwayat permainan, dan giliran akan dihapus.')) return;
            try {
                stopGameTimer();
                await postGameAction('reset_game');
                activeQuestion = null;
                categoryOptions = [];
                lastTurnResult = null;
                submittedAnswer = '';
                retryUsed = false;
                gamePhase = 'idle';
                await load();
                toast('Permainan berhasil diatur ulang.');
            } catch (error) {
                toast(error.message, true);
            }
        }
    });

    $('#host-game').addEventListener('submit', (event) => {
        if (event.target.id !== 'answer-form') return;
        event.preventDefault();
        submittedAnswer = String(new FormData(event.target).get('answer') || '').trim();
        if (!submittedAnswer) {
            toast('Masukkan jawaban kelompok terlebih dahulu.', true);
            return;
        }
        stopGameTimer();
        gamePhase = 'answer';
        renderLiveGame();
    });

    async function load() {
        try {
            const response = await fetch('api.php?action=state', { headers: { Accept: 'application/json' } });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Data website tidak dapat dimuat.');
            state = data;
            csrfToken = data.admin?.csrf_token || '';
            $('#hero-announcement').textContent = data.settings.announcement || data.settings.tagline || 'Petualangan seru dimulai dari sini.';
            $('#site-tagline').textContent = data.settings.tagline || 'PAPAN PETUALANGAN';
            document.querySelectorAll('.brand-mark').forEach((brand) => {
                brand.innerHTML = `<span>✦</span> ${escapeHtml(data.settings.site_name || 'Jack The Adventure')}`;
            });
            renderTeams();
            renderScoreHistory();
            if (!['rolling', 'question', 'answer', 'category', 'event-rolling'].includes(gamePhase)) {
                renderLiveGame();
            }
        } catch (error) {
            $('#team-grid').innerHTML = `<div class="loading-card">${escapeHtml(error.message)}<br><a href="install.php">Mulai instalasi website →</a></div>`;
            $('#notice-grid').innerHTML = '<div class="notice-empty">Pastikan MySQL sudah aktif dan website telah dipasang.</div>';
            $('#score-history').innerHTML = '<div class="notice-empty">Riwayat poin belum dapat dimuat.</div>';
            toast(error.message, true);
        }
    }

    $('#team-select').addEventListener('change', (event) => {
        selectedTeamId = event.target.value;
        renderNotices();
    });
    $('#team-grid').addEventListener('click', (event) => {
        const card = event.target.closest('[data-team]');
        if (!card) return;
        selectedTeamId = card.dataset.team;
        $('#team-select').value = selectedTeamId;
        renderNotices();
        $('#pengumuman').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    load();
    window.setInterval(load, 30000);
})();
