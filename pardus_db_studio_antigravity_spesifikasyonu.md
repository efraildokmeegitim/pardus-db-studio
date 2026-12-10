# Pardus DB Studio — Gelişmiş Veritabanı Yönetim Uygulaması Spesifikasyonu

> **Antigravity Ajanı İçin Üst Talimat:**  
> Bu belge, **Pardus (Debian tabanlı Linux)** işletim sistemiyle %100 uyumlu, yüksek performanslı, asla kilitlenmeyen (non-blocking), görsel ER diyagramı üzerinden sürükle-bırak ile tablo ve ilişki yönetimi sunan masaüstü veritabanı yönetim uygulamasının (**Pardus DB Studio**) eksiksiz teknik spesifikasyonudur.  
> Uygulamayı geliştirirken bu belgedeki mimari kararlara, performans kurallarına ve faz planına birebir uy.

---

## 1. Proje Vizyonu ve Temel Hedefler

1. **Pardus Tam Uyumluluğu:** Pardus (XFCE ve GNOME masaüstü ortamları, X11 ve Wayland) üzerinde native hızda çalışan, sistem temasına (açık/koyu) uyumlu, doğrudan `.deb` paketi olarak kurulabilen ve Pardus Yazılım Merkezi standartlarına uygun bir uygulama.
2. **Sıfır Kilitlenme ve Takılma (Zero-Freeze Guarantee):** Milyonlarca satırlık sorgular çalışırken, şema taranırken veya büyük diyagramlar çizilirken kullanıcı arayüzü (UI) asla donmamalıdır. Tüm veritabanı I/O işlemleri, sorgu çalıştırma, dışa aktarma ve şema analizi tamamen asenkron arka plan iş parçacıklarında (worker threads) çalışmalıdır.
3. **Çoklu Veritabanı Desteği:** En yaygın ilişkisel ve ilişkisel olmayan veritabanlarına tek arayüzden sorunsuz bağlantı.
4. **Görsel Veritabanı Tasarımı (Visual Schema & ER Designer):**
   - Sürükle-bırak (Drag & Drop) yöntemiyle tablolar arası ilişkiler (1:1, 1:N, N:M / Foreign Key) kurabilme.
   - Diyagram tuvali (Canvas) üzerinde doğrudan yeni tablo oluşturabilme, kolon ekleyip düzenleyebilme ve bu görsel değişiklikleri tek tıkla SQL DDL (Data Definition Language) koduna çevirip canlı veritabanına uygulayabilme.
5. **Türkçe ve İngilizce Dil Desteği:** Varsayılan olarak akıcı ve doğru terminolojiyle **Türkçe**, tek tıkla **İngilizce** geçişi (i18n).

---

## 2. Teknoloji Yığını (Tech Stack)

Performans, düşük bellek tüketimi (Electron'un aksine) ve Pardus üzerinde native `.deb` paketleme kolaylığı için aşağıdaki modern yığın seçilmiştir:

| Katman | Teknoloji | Seçim Nedeni |
| :--- | :--- | :--- |
| **Masaüstü Çatısı** | **Tauri v2** | Sistem WebKitGTK kullanır, çok düşük RAM tüketir (~50-80MB), native Linux `.deb` ve `.AppImage` çıktısı üretir. |
| **Backend (Çekirdek Motor)** | **Rust (Tokio Async Runtime)** | Bellek güvenliği, gerçek çoklu iş parçacığı (multithreading), UI'ı asla kilitlemeyen yüksek performanslı DB sürücüleri. |
| **Veritabanı Sürücüleri (Rust)** | `sqlx` (PostgreSQL, MySQL/MariaDB, SQLite), `tiberius` (MSSQL), `mongodb` (MongoDB), `redis` (Redis) | Tamamen asenkron, tip güvenli ve yüksek hızlı bağlantı havuzları (connection pooling). |
| **Frontend (Arayüz)** | **React 18 + TypeScript + Vite** | Modüler, tip güvenli ve hızlı geliştirme. |
| **Tasarım ve UI** | **Tailwind CSS + Lucide Icons + Radix UI** | Modern, erişilebilir, Pardus koyu/açık temasına uyumlu arayüz. |
| **Görsel ER Diyagram Motoru** | **React Flow (`@xyflow/react`) + Dagre / ELKjs** | 60 FPS akıcılıkta sürükle-bırak tablo/ilişki çizimi, otomatik yerleşim (auto-layout), zoom/pan ve mini-harita. |
| **SQL Editörü** | **Monaco Editor** | VS Code motoru; SQL sözdizimi renklendirme, tablo/kolon bazlı akıllı otomatik tamamlama (IntelliSense). |
| **Veri Tablosu (Data Grid)** | **TanStack Table v8 + TanStack Virtual** | Sanallaştırılmış (virtualized) satır ve sütunlar sayesinde 100.000+ satırı takılmadan kaydırma. |
| **Durum Yönetimi (State)** | **Zustand** | Hafif, hızlı ve gereksiz render'ları engelleyen state yönetimi. |

---

## 3. Pardus İşletim Sistemi Uyumluluk Gereksinimleri

Antigravity, projeyi yapılandırırken Pardus (Debian 12 Bookworm / Pardus 23+) sistem kütüphanelerini dikkate almalıdır:

1. **Sistem Bağımlılıkları (Geliştirme ve Derleme):**
   - `libwebkit2gtk-4.1-dev`, `build-essential`, `curl`, `wget`, `file`, `libxdo-dev`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`
2. **Güvenli Şifre Saklama:**
   - Veritabanı bağlantı şifreleri düz metin olarak saklanmamalıdır. Rust `keyring` crate'i ile Linux **Secret Service API** (GNOME Keyring / KWallet / Pardus sistem anahtarlığı) kullanılmalı, anahtarlık yoksa AES-256-GCM ile şifrelenmiş yerel yapılandırma dosyasına (`~/.config/pardus-db-studio/`) yedeklenmelidir.
3. **Paketleme (`tauri.conf.json`):**
   - `targets: ["deb", "appimage"]` olarak ayarlanmalıdır.
   - `.desktop` dosyası Türkçe açıklama ve kategori (`Development;Database;`) içermelidir.
   - Wayland ve X11 uyumluluğu için gerektiğinde `WEBKIT_DISABLE_DMABUF_RENDERER` veya GPU hızlandırma ayarları güvenli varsayılanlarla yapılandırılmalıdır.

---

## 4. Desteklenen Veritabanı Sistemleri

Uygulama, soyutlanmış bir `DatabaseDriver` (Rust Trait) mimarisi üzerine kurulmalıdır. Böylece tüm veritabanları aynı standart arayüzle konuşur:

1. **PostgreSQL** (v12+) — Şemalar, tablolar, view'lar, fonksiyonlar, trigger'lar, enum'lar, index'ler.
2. **MySQL & MariaDB** (v5.7+ / v8+ / MariaDB 10+) — Tam şema ve ilişki desteği.
3. **SQLite** (v3) — Yerel dosya seçici ile doğrudan açma ve yeni `.db` dosyası oluşturma.
4. **Microsoft SQL Server (MSSQL)** — `tiberius` üzerinden asenkron bağlantı.
5. **MongoDB** *(Faz 2)* — Koleksiyon ve JSON doküman görüntüleyici/düzenleyici.
6. **Redis** *(Faz 2)* — Anahtar-değer (Key-Value) tarayıcı ve TTL yönetimi.

**Bağlantı Özellikleri:**
- SSL/TLS sertifika desteği.
- SSH Tüneli (SSH Tunneling) üzerinden güvenli uzak sunucu bağlantısı.
- Bağlantı test etme (gecikme süresi ms cinsinden gösterilir) ve renkli ortam etiketleri (*Üretim / Kırmızı*, *Test / Sarı*, *Yerel / Yeşil*).

---

## 5. Kilitlenmeme ve Performans Mimarisi (Anti-Freeze Architecture)

Uygulamanın "asla takılmaması" için şu kurallar **zorunludur**:

1. **Asenkron Sorgu Yürütme ve İptal (CancellationToken):**
   - Her sorgu Rust tarafında ayrı bir `tokio::spawn` görevinde çalışır ve benzersiz bir `query_id` alır.
   - Uzun süren bir sorgu çalışırken UI tamamen etkileşimli kalır; kullanıcı başka bir sekmeye geçebilir, diyagram çizebilir veya **"Sorguyu Durdur (Cancel)"** butonuna basarak `CancellationToken` (ve DB tarafında `pg_cancel_backend` / `KILL QUERY`) ile sorguyu anında iptal edebilir.
2. **Sayfalama ve Akış (Pagination & Streaming):**
   - Bir tabloya tıklandığında `SELECT *` asla limitsiz çalıştırılmaz. Varsayılan olarak `LIMIT 500 OFFSET 0` (veya keyset pagination) uygulanır.
   - Büyük sorgu sonuçları tek seferde JSON olarak belleğe yığılmaz; parçalar halinde (chunked streaming) veya sanallaştırılmış tablo için sayfa bazlı aktarılır.
3. **UI Sanallaştırma (Virtualization):**
   - Veri ızgarası (Data Grid) yalnızca ekranda görünen satırları ve sütunları DOM'a basar (`@tanstack/react-virtual`).
4. **Bağlantı Havuzu ve Zaman Aşımı (Pool & Timeout):**
   - Bağlantı kopmalarında uygulama donmaz; 5 saniyelik bağlantı zaman aşımı (connect timeout) ve otomatik yeniden bağlanma (auto-reconnect) mekanizması çalışır.
5. **Arka Planda Şema Önbellekleme (Background Schema Caching):**
   - Veritabanına bağlanıldığında tablo/kolon meta verileri arka planda çekilip yerel bellekte önbelleklenir; SQL otomatik tamamlama (IntelliSense) veritabanını yormadan milisaniyeler içinde çalışır.

---

## 6. Görsel ER Diyagramı ve Sürükle-Bırak Tasarım Motoru

Bu modül uygulamanın en güçlü özelliğidir ve şu yetenekleri eksiksiz sunmalıdır:

### 6.1. Diyagram Üzerinden Tablo Oluşturma ve Düzenleme
- **Tuvale Çift Tıklama veya "+ Yeni Tablo" Butonu:** Diyagram üzerinde boş bir alana sağ tıklayarak veya araç çubuğundan sürükleyerek yeni bir tablo düğümü (Table Node) oluşturulur.
- **Tablo Düğümü (Custom React Flow Node) Yapısı:**
  - Başlıkta tablo adı ve renk etiketi.
  - Kolon listesi: Birincil Anahtar (PK - Anahtar ikonu), Yabancı Anahtar (FK - Zincir ikonu), Veri Tipi (`INT`, `VARCHAR(255)`, `UUID`, `TIMESTAMP` vb.), `NOT NULL`, `UNIQUE` rozetleri.
  - Doğrudan düğüm üzerinden hızlı kolon ekleme (`+ Kolon Ekle`) veya sağ paneldeki **Tablo Özellikleri (Inspector)** üzerinden detaylı düzenleme (Varsayılan değer, Auto Increment, Index, Check Constraint).

### 6.2. Sürükle-Bırak (Drag & Drop) ile İlişki Kurma
- Her kolonun sol ve sağ kenarında görünmez/hover ile beliren **bağlantı noktaları (Handles)** bulunur.
- Kullanıcı, bir tablodaki kolonun bağlantı noktasından tutup başka bir tablodaki kolona (örneğin `siparisler.kullanici_id` -> `kullanicilar.id`) sürükleyip bıraktığında:
  1. Otomatik olarak **İlişki Yapılandırma Penceresi** açılır (veya akıllı varsayılanlarla anında kurulur).
  2. İlişki türü seçilebilir: **1:1 (Bire-Bir)**, **1:N (Bire-Çok)**, **N:M (Çoka-Çok — otomatik ara tablo/junction table oluşturma seçeneğiyle)**.
  3. Referans kuralları seçilebilir: `ON DELETE` (`CASCADE`, `SET NULL`, `RESTRICT`, `NO ACTION`) ve `ON UPDATE`.
  4. Bağlantı çizgisi (Edge), profesyonel **Crow's Foot (Kaz Ayağı)** notasyonu ile çizilir.

### 6.3. Çift Yönlü Senkronizasyon (Reverse & Forward Engineering)
- **Veritabanından Diyagrama (Reverse Engineering):** Mevcut bir veritabanı veya şema seçildiğinde tüm tablolar ve mevcut Foreign Key ilişkileri otomatik okunur, `Dagre` / `ELKjs` algoritmasıyla çakışmadan düzenli bir şekilde tuvale yerleştirilir.
- **Diyagramdan Veritabanına (Forward Engineering & Diff):**
  - Kullanıcı diyagramda yeni tablolar ekleyip sürükle-bırak ile ilişkiler kurduğunda değişiklikler önce **Taslak (Draft)** olarak tutulur.
  - **"SQL Önizle ve Uygula"** butonuna basıldığında, mevcut veritabanı şeması ile diyagram arasındaki fark (Schema Diff) hesaplanır.
  - Seçili veritabanının lehçesine (PostgreSQL, MySQL, SQLite, MSSQL) uygun tam `CREATE TABLE`, `ALTER TABLE`, `ADD CONSTRAINT FOREIGN KEY` betiği (DDL) üretilir.
  - Kullanıcı bu SQL'i gözden geçirip tek tıkla veritabanında çalıştırabilir veya `.sql` dosyası olarak dışa aktarabilir.
- **Dışa Aktarma:** Diyagramı **PNG**, **SVG** veya **PDF** olarak yüksek çözünürlükte dışa aktarma.

---

## 7. Kullanıcı Arayüzü (UI/UX) Tasarımı

Modern, sade ve geliştirici dostu IDE düzeni:

1. **Sol Kenar Çubuğu (Sidebar — Daraltılabilir):**
   - Kayıtlı bağlantılar listesi (klasörlenebilir).
   - Aktif bağlantının nesne ağacı: Veritabanları > Şemalar > Tablolar, Görünümler (Views), Fonksiyonlar, Tetikleyiciler.
   - Hızlı arama/filtreleme kutusu (`Ctrl + P`).
2. **Üst Sekme Çubuğu (Multi-Tab Workspace):**
   - Aynı anda birden fazla SQL Sorgu sekmesi, Veri Tablosu sekmesi ve ER Diyagramı sekmesi açık olabilir.
3. **Ana Çalışma Alanı (Workspace):**
   - **SQL Editörü Modu:** Üstte Monaco SQL Editörü (biçimlendirme, çalıştırma `Ctrl+Enter`, seçili alanı çalıştırma), altta sekmeli sonuç tablosu, çalışma süresi, etkilenen satır sayısı ve hata mesajları.
   - **Veri Görüntüleyici Modu:** Hücre içi doğrudan düzenleme (inline editing), filtreleme, sıralama, satır ekleme/silme, CSV / JSON / Excel / SQL Insert olarak dışa aktarma.
   - **ER Diyagram Modu:** Tam ekran akıcı tuval, sol üstte araç çubuğu (Yeni Tablo, Otomatik Hizala, Yakınlaştır/Uzaklaştır, SQL Üret, Dışa Aktar), sağda seçili tablo/ilişki özellik paneli.
4. **Alt Durum Çubuğu (Status Bar):**
   - Aktif bağlantı bilgisi, sunucu sürümü, çalışan arka plan görev göstergesi (spinner + iptal butonu), bellek kullanımı ve dil/tema değiştirici.

---

## 8. Önerilen Proje Klasör Yapısı

Antigravity, projeyi aşağıdaki temiz ve modüler yapıda oluşturmalıdır:

```text
pardus-db-studio/
├── src/                                # React + TypeScript Frontend
│   ├── components/
│   │   ├── layout/                     # Sidebar, TabBar, StatusBar, Header
│   │   ├── connection/                 # Bağlantı sihirbazı, SSH/SSL ayarları
│   │   ├── editor/                     # Monaco SQL Editörü, sonuç paneli
│   │   ├── datagrid/                   # TanStack sanallaştırılmış veri tablosu
│   │   └── diagram/                    # React Flow ER Diyagram Motoru
│   │       ├── DiagramCanvas.tsx       # Ana tuval ve sürükle-bırak yönetimi
│   │       ├── TableNode.tsx           # Özel tablo bileşeni (Handles, PK/FK)
│   │       ├── RelationEdge.tsx        # Crow's Foot ilişki çizgisi
│   │       ├── TableInspector.tsx      # Tablo/Kolon düzenleme sağ paneli
│   │       ├── RelationModal.tsx       # İlişki (1:1, 1:N, N:M) yapılandırma
│   │       └── ddlGenerator.ts         # Diyagram -> SQL DDL dönüştürücü
│   ├── store/                          # Zustand state yönetimi (connections, tabs, diagram)
│   ├── services/                       # Tauri IPC (invoke) köprü fonksiyonları
│   ├── i18n/                           # tr.json ve en.json dil dosyaları
│   ├── types/                          # Ortak TypeScript arayüzleri
│   ├── App.tsx
│   └── main.tsx
├── src-tauri/                          # Rust Backend (Tauri v2)
│   ├── src/
│   │   ├── main.rs
│   │   ├── lib.rs
│   │   ├── commands/                   # Frontend'den çağrılan Tauri komutları
│   │   │   ├── connection.rs
│   │   │   ├── query.rs                # Asenkron sorgu + CancellationToken
│   │   │   ├── schema.rs               # Şema okuma ve DDL uygulama
│   │   │   └── export.rs               # CSV/JSON/SQL dışa aktarma
│   │   ├── db/                         # Veritabanı sürücü soyutlaması
│   │   │   ├── mod.rs                  # DatabaseDriver Trait tanımı
│   │   │   ├── postgres.rs
│   │   │   ├── mysql.rs
│   │   │   ├── sqlite.rs
│   │   │   └── mssql.rs
│   │   ├── security/                   # Linux Keyring / şifreleme modülü
│   │   └── models/                     # Serde veri modelleri (Table, Column, FK)
│   ├── Cargo.toml
│   └── tauri.conf.json                 # Pardus .deb paket yapılandırması
├── package.json
├── tailwind.config.js
└── README.md
```

---

## 9. Antigravity İçin Adım Adım Geliştirme Fazları

Antigravity, projeyi tek seferde karmaşık hale getirmek yerine aşağıdaki fazları sırayla tamamlayıp her faz sonunda derleme (`cargo check` ve `npm run build`) doğrulaması yapmalıdır:

### Faz 1: İskelet, Pardus Yapılandırması ve Bağlantı Yönetimi
- Tauri v2 + React + TypeScript + Tailwind CSS projesini başlat.
- `tauri.conf.json` dosyasını Pardus `.deb` paketi üretecek şekilde yapılandır.
- Türkçe/İngilizce (`i18n`) ve Açık/Koyu tema altyapısını kur.
- Rust tarafında `DatabaseDriver` trait'ini tasarla; ilk olarak **SQLite** ve **PostgreSQL** bağlantı yöneticilerini ve bağlantı havuzlarını (connection pool) ekle.
- Bağlantı ekleme, düzenleme, test etme ve sol menüde nesne ağacını (tabloları ve kolonları) listeleme arayüzünü tamamla.

### Faz 2: Kilitlenmeyen Sorgu Motoru ve Sanallaştırılmış Veri Tablosu
- Rust tarafında `tokio::spawn` ve `CancellationToken` destekli asenkron sorgu yürütücüsünü yaz.
- Monaco SQL Editörünü entegre et; önbelleklenen şema verileriyle tablo/kolon otomatik tamamlama ekle.
- TanStack Table + Virtual kullanarak sayfalama destekli, hücre içi düzenlenebilir veri tablosunu oluştur.
- Sorgu iptal etme butonunun gerçekten backend işlemini sonlandırdığını doğrula.

### Faz 3: Görsel ER Diyagram Motoru (Sürükle-Bırak ve Tablo Oluşturma)
- React Flow (`@xyflow/react`) ve `dagre` kurulumunu yap.
- Mevcut veritabanından tabloları ve Foreign Key ilişkilerini çekip otomatik yerleşimle tuvale çiz (Reverse Engineering).
- Tuval üzerinde yeni tablo oluşturma, kolon ekleme/silme/düzenleme (`TableInspector`) özelliğini ekle.
- Kolonlar arası **sürükle-bırak (drag-and-drop)** ile Foreign Key ilişkisi kurma ve `RelationModal` üzerinden `1:1`, `1:N`, `N:M`, `ON DELETE/UPDATE` ayarlarını yapma mekanizmasını geliştir.
- Diyagramdaki değişiklikleri seçili DB lehçesine uygun SQL DDL betiğine çeviren motoru (`ddlGenerator`) ve tek tıkla veritabanına uygulama özelliğini tamamla.

### Faz 4: Çoklu Veritabanı Genişletmesi ve Paketleme
- **MySQL / MariaDB** ve **MSSQL** sürücülerini `DatabaseDriver` trait'ine ekle.
- CSV, JSON ve SQL dışa aktarma modülünü ekle.
- Diyagramı PNG/SVG olarak dışa aktarma özelliğini ekle.
- Pardus üzerinde `npm run tauri build` komutuyla sorunsuz `.deb` paketi üretildiğini doğrula ve kurulum talimatlarını `README.md` dosyasına yaz.

---

## 10. Kalite ve Kodlama Standartları

- **Hata Yönetimi:** Rust tarafında `unwrap()` veya `expect()` kullanımı yasaktır; tüm hatalar `thiserror` ile anlamlı, kullanıcı dostu (Türkçe/İngilizce) mesajlara dönüştürülüp Frontend'e iletilmelidir.
- **SQL Enjeksiyon Koruması:** Tablo/kolon adları gibi tanımlayıcılar her veritabanının kendi kaçış karakterleriyle (PostgreSQL `"..."`, MySQL `` `...` ``, MSSQL `[...]`) güvenli şekilde sarmalanmalı; değerler mutlaka parametreli sorgularla (prepared statements) gönderilmelidir.
- **Test Edilebilirlik:** DDL üreteci ve SQLite sürücüsü için birim testler (unit tests) yazılmalıdır.