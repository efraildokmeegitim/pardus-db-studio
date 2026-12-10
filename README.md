# Pardus DB Studio

**Pardus DB Studio**, Pardus (Debian tabanlı Linux) işletim sistemi için geliştirilmiş; kilitlenmeyen (non-blocking) asenkron sorgu motoru, Monaco SQL editörü, sanallaştırılmış veri ızgarası ve sürükle-bırak görsel ER diyagram stüdyosu sunan masaüstü veritabanı yönetim uygulamasıdır.

## Özellikler

- **Çoklu Veritabanı Desteği:** SQLite (v3), PostgreSQL (v12+), MySQL / MariaDB ve Microsoft SQL Server (MSSQL).
- **Kilitlenmeyen Mimari:** Tüm veritabanı I/O ve sorgu işlemleri Electron `utilityProcess` üzerinde çalışan izole bir worker sürecinde yürütülür; UI asla donmaz ve aktif sorgular backend seviyesinde (`pg_cancel_backend`, `KILL QUERY`, `request.cancel`) iptal edilebilir.
- **Güvenli Kimlik Bilgisi Saklama:** Bağlantı parolaları sistem anahtarlığı (`safeStorage` / GNOME Keyring) veya `~/.config/pardus-db-studio/` altında **AES-256-GCM** ile şifrelenerek saklanır.
- **Monaco SQL Editörü:** Çevrimdışı çalışan Monaco motoru, önbellekteki şemadan tablo/kolon otomatik tamamlama (IntelliSense), `Ctrl+Enter` ile seçili/tüm sorguyu çalıştırma ve SQL biçimlendirme.
- **Sanallaştırılmış Veri Izgarası:** `@tanstack/react-table` v8 + `@tanstack/react-virtual` ile sayfalama (`100/500/1000`), sıralama, filtreleme, hücre içi doğrudan düzenleme, satır ekleme/silme ve **CSV / JSON / SQL** dışa aktarma.
- **Görsel ER Diyagram Motoru:** `@xyflow/react` + `@dagrejs/dagre` ile veritabanından otomatik diyagram çıkarma (Reverse Engineering), tuvalde yeni tablo/kolon tasarlama, kolonlar arası sürükle-bırak ile `1:1`, `1:N`, `N:M` (otomatik ara tablo) ilişki kurma, SQL DDL üretip canlı veritabanına uygulama ve **PNG / SVG** dışa aktarma.
- **Türkçe & İngilizce (i18n) + Koyu/Açık Tema.**

## Geliştirme

```bash
# Bağımlılıkları kur
npm install

# Geliştirme modunda başlat (Vite + Electron)
npm run dev

# Birim testlerini çalıştır
npm test

# Üretim derlemesi (TypeScript + Vite + Electron)
npm run build
```

## Pardus `.deb` Paketi Oluşturma ve Kurulum

```bash
# .deb paketini release/ dizinine üret
npm run build:deb

# Pardus üzerinde kur
sudo apt install ./release/pardus-db-studio_*.deb
```
