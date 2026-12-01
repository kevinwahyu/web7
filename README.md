# Jack The Adventure

Website PHP native untuk permainan petualangan kelompok, papan total poin, bank soal, dan pengumuman event/denda. Data disimpan di MySQL; halaman utama menjadi layar permainan dan papan skor publik.

## Menjalankan secara lokal

1. Pasang PHP 8.1 atau lebih baru dengan ekstensi `PDO MySQL` dan `mbstring`, serta jalankan MySQL.
2. Buka [config.php](./config.php), lalu sesuaikan host, port, nama database, username, dan password MySQL.
3. Dari folder proyek, jalankan server PHP:

   ```text
   php -S 127.0.0.1:8000
   ```

4. Buka `http://127.0.0.1:8000/install.php`, lalu buat username dan kata sandi admin (minimal 10 karakter).
5. Setelah instalasi, masuk ke `http://127.0.0.1:8000/admin.php`, lalu buka `http://127.0.0.1:8000/index.php#host-game` pada browser/profil yang sama untuk memulai dan menjalankan permainan dari layar utama. Panel admin berisi pemantauan, pengaturan, dan koreksi data.

Installer membuat database `DB_NAME` bila akun MySQL memiliki izin untuk membuat database. Jika hosting sudah menyediakan database dan membatasi izin tersebut, buat databasenya terlebih dahulu. `schema.sql` dapat diimpor manual ke database yang dipilih, lalu buka installer untuk membuat akun admin.

## Fitur

- Halaman utama responsif untuk presentasi: papan total poin, ronde, status kelompok, riwayat giliran dan koreksi poin terbaru (hanya untuk dilihat), dan pengumuman.
- Permainan langsung dari halaman utama: mulai ronde, acak urutan kelompok, Stay atau roll animasi, tingkat dan soal acak, input jawaban, penilaian host, hasil perubahan poin, dan giliran berikutnya.
- Jawaban salah menjalankan peluang Musibah sesuai tingkat, menampilkan peringatan, lalu meminta host memutar wheel Musibah. Jawaban benar menjalankan peluang Treasure; kartu Treasure dan Hidden Gem ditentukan melalui roll terpisah.
- Stay aman maupun Stay wajib tidak menambah atau mengurangi poin. Kartu perbekalan mengubah total poin positif menjadi 0, tetapi membiarkan total poin nol atau negatif tetap.
- Kartu mendukung penalti hiu/badai, kapal bocor dengan Stay paksa pada ronde berikutnya, pilihan konsekuensi bajak laut/kapal terbakar, perlindungan, jawab ulang, target tukar/curi poin, giliran tambahan, waktu bonus, dan efek Hidden Gem.
- Hasil wheel dan efek dicatat pada riwayat permainan di halaman utama dan panel admin, termasuk perubahan poin. Pengorbanan Treasure mengurangi nilai poin yang tercatat pada Treasure tersebut; Treasure lama yang tidak memiliki catatan nilai dianggap bernilai 0 agar tidak mengurangi poin secara spekulatif.
- Panel admin dengan login dan perlindungan CSRF untuk memantau skor, mengoreksi total poin beserta riwayat yang dapat dilihat/diedit/dihapus, mengelola kelompok, bank soal, event/denda, serta aturan permainan.
- Pengaturan identitas website, pesan utama, jumlah ronde, batas Stay, hadiah/hukuman tiap tingkat, timer, dan peluang Treasure/Musibah.
- Pengelolaan isi Treasure, Hidden Gem, dan kartu Musibah melalui formulir; bobot peluang tiap pilihan dapat disetel.
- Bank soal menurut tingkat dan kategori mini-game. Soal dipilih acak oleh server, jawaban hanya tampil di panel host, timer berjalan saat soal dibuka, dan soal tidak dipakai dua kali dalam satu permainan.
- Soal pada [banksoal.txt](./banksoal.txt) diimpor otomatis saat instalasi; admin pada menu Bank soal juga dapat mengimpor file tersebut ke database yang sudah ada dan mencari soal berdasarkan pertanyaan, jawaban, kategori, atau tingkat kesulitan.
- Hasil wheel dan pengacakan tingkat/kelompok ditentukan server. Reset permainan tersedia dari layar permainan utama.

Penilaian benar/salah dilakukan host setelah melihat jawaban kelompok. Aplikasi ini tidak memiliki akun terpisah untuk anggota kelompok; halaman papan dan pengumuman kelompok bersifat publik.
