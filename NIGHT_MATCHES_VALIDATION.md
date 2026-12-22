# Gece maçları ve milli takım tahmini

Gece filtresi 00.00–06.00 Türkiye saati aralığını ayrı sunar. Saat 06.00 öncesinde mevcut gece, sonrasında sıradaki gece seçilir. Takvim günü olan “bugün” kapsamı değiştirilmez. Beklenen maçlar ve kupon üretimi aynı aralığı kullanır; başlamış karşılaşmalar dışlanır. Kaynak/ayar/listede değişiklik önceki üretimi geçersizleştirir.

Kanada–Guatemala için önceki engel saat değil, doğrulanmış milli takım geçmişinin bulunmamasıydı. Yeni ayrı deneysel milli takım Poisson yolu, yeterli doğrulanmış 90 dakika geçmişi ve bilinen saha koşulu olduğunda maç geneli olasılıkları hesaplar. Örnek karşılaşma 17 Kasım 2026 04.00 TSİ'dir. Takımlar için gerçek son beş karşılaşma kanıtları gösterilir. Form kapsamı ile eğitim kapsamı ayrılır; saat bilinmeyen geçmiş kayıtlara sahte başlangıç saati yazılmaz, tarafsız saha ev/deplasman sayılmaz.

Kaynak üretimi ve kapsam sınırları: [NATIONAL_HISTORY_PROVENANCE.md](NATIONAL_HISTORY_PROVENANCE.md). Geriye dönük, sabit parametreli 482 maçlık tanısal karşılaştırma: [NATIONAL_MODEL_VALIDATION.md](NATIONAL_MODEL_VALIDATION.md). Bu sonuç kalibrasyon, kârlılık veya belirli bir maçın başarı garantisi değildir. Yeni yol bahis oranından türetilmez; kulüp modelinin katsayıları ve kilitli kayıtlar değiştirilmez.

Milli takım modelinin canlı, ilk yarı, korner, kart ve oyuncu şut kapsamı yoktur. Yetersiz, eski, çelişkili veya doğrulanmamış veri tahmine dönüşmez. Gerçek ve güncel İddaa fiyatı ayrıca doğrulanmadan otomatik kupon oluşturulmaz. Milli takımın otomatik sonuç takibi, sağlayıcının normal süre ayrımı doğrulanana kadar kapalıdır.

Kontroller:

- Son tam çalıştırma: 234/234 otomatik test, `tsc --noEmit` ve üretim derlemesi geçti. Otomatik test sayısı tahmin isabet oranı değildir.
- `tests/night-window.test.mjs`: gece sınırları, gece yarısı geçişi, başlamış maç, kaynak kapsamı ve sonuç geçersizleştirme.
- `tests/national-model.test.mjs`: geçmiş kesimi, saha, tekrar/çelişki, örneklem/eskime, tarih kesinliği ve form/eğitim ayrımı.
- `tests/national-integration.test.mjs`: resmi Kanada–Guatemala fikstürü + gerçek arşivden maç öncesi tahmin, tamamlayıcı yüzdeler, desteklenmeyen pazarların kapalı kalması, güvenilmeyen veride çekilme, tarafsız saha sunumu ve arşiv geçmişinin korunması.
- `scripts/measure-browser.mjs`: gerçek sandboxed Chromium'da 360/1280 px ve açık/koyu tema; 52 görünüm, yatay taşma 0, sayfa çalışma hatası 0. Gece modu/filtresi dört kombinasyonda geçti. API yanıtları taklit edildi; canlı sağlayıcı, üretim oturumu veya fiziksel telefon testi değildir.
- Eski 1.000 ileri tahmin dosyası, sonuç arşivi ve kulüp önseli SHA-256 değerleri önceki sürümle aynıdır.

Canlı ESPN/İddaa erişimi bu çalışma ortamında uçtan uca doğrulanmış sayılmaz. Tarihli resmi tek maç geri dönüşü canlı bülten yerine geçmez. Gece filtresi yalnız bağlı kaynakların gerçekten sağladığı karşılaşmaları gösterebilir.
