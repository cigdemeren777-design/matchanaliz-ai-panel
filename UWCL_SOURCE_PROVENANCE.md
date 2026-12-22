# Kadınlar Şampiyonlar Ligi: kaynak kapsamı

19 Kasım 2026 kontrolü. Bu belge kaynak kapsamını kaydeder; canlı veri erişimi, tahmin doğruluğu veya eksiksiz oyuncu verisi kanıtı değildir.

## Resmî takvim yedeği

`app/data/uwcl-official-fixtures.json`, [UEFA'nın 2026/27 lig aşaması fikstür ve sonuç yazısından](https://www.uefa.com/womenschampionsleague/news/02a9-21848dfb62c3-1313bc23426c-1000--2026-27-women-s-champions-league-all-the-league-phase-fixtu/) doğrulanan 14 program kaydı içerir: 19 Kasım'daki beş ve 16 Aralık'taki dokuz maç. Başka tarih, tur veya organizasyon için genel fikstür servisi değildir.

UEFA saatleri açıkça CET olarak verir; aksi belirtilmeyen karşılaşmalar 21.00'dedir. Kasım ve Aralık için CET, UTC+1 olduğundan 18.45 CET → 17.45 UTC, 21.00 CET → 20.00 UTC dönüşümü uygulandı. Her kaydın `expiresAt` değeri başlama saati +6 saattir; tüketici süresi geçmiş takvim kaydını kaldırmalıdır. Bu süre bir maçın tamamlandığını doğrulamaz.

Takvim kayıtlarının sonuçları `null` bırakıldı. Yazıdaki eski sonuçlar bu dosyaya alınmadı; geçmiş başlama saatleri, kadro, korner, kart, şut veya saha koşulları üretilmedi. Takım adları resmî yazıdaki biçimleriyle korunur. Erkek takımıyla eşleştirmeyi önleyen kadın takım kimliği uygulama adaptörünün sorumluluğundadır. Takvim, açık sağlayıcı iptal veya saat değişikliği kararını geçersiz kılamaz.

## Sağlayıcı kodu ve erişim sınırı

ESPN yarışma kodu `uefa.wchampions`'tır. ESPN'nin [yarışma sayfası](https://www.espn.com/soccer/league/_/name/uefa.wchampions) ve [UWCL skor sayfası](https://www.espn.com/soccer/scoreboard?league=uefa.wchampions) bu kodu kullanır. [Teamarr sağlayıcı kaydı](https://github.com/Pharaoh-Labs/teamarr/blob/main/teamarr/database/schema.sql), aynı yarışmayı `soccer/uefa.wchampions` olarak tanımlar. Kodun varlığı bütün maç ayrıntılarının dolu olduğu anlamına gelmez.

Bu ortamda doğrudan ESPN JSON ve web aracından UWCL scoreboard yanıtı alınamadı; normal ESPN sayfa açılışı robot doğrulaması gösterdi. Arama indeksindeki geçmiş ESPN maç sayfalarında takım korner/kart/şut istatistikleri bulunması, güncel API'nin son beş maç oyuncu ve süre kapsamını doğrulamaz. Yeni anahtar veya abonelik etkinleştirilmedi.

Mevcut [open-matchday lig dizini](https://github.com/oladeeayo/open-matchday/blob/bb689ea53dbe53eca0b61cded0b34f2dd31d4e0f/LEAGUE_INDEX.md) ve aynı commit'teki 75 veri klasörü incelendi: Kadınlar Şampiyonlar Ligi kaydı yok. Erkekler Şampiyonlar Ligi CSV yolunu bu yarışmaya atamak veya doğrulanmamış kadınlar CSV yolu üretmek uygun değildir.

## Normal süre ve model sınırı

[UEFA format açıklaması](https://www.uefa.com/womenschampionsleague/competitionformat/), lig aşamasında beraberliğin bir puan getirdiğini belirtir. [2026/27 yönetmeliğinin 21. maddesi](https://documents.uefa.com/r/Regulations-of-the-UEFA-Women-s-Champions-League-2026/27/Article-21-Knockout-system-extra-time-and-penalty-shoot-outs-Online), uzatmayı eleme eşleşmelerinin ikinci ayağında eşitlik durumuna bağlar; [22. madde](https://documents.uefa.com/r/Regulations-of-the-UEFA-Women-s-Champions-League-2026/27/Article-22-Match-system-final-Online) finaldeki eşitlik kuralını ayrıca tanımlar. Eleme ve final toplam skorları, doğrulanmış 90 dakika ayrımı olmadan normal süre modeline alınmamalıdır.

Bu dosya eğitim geçmişi içermez. Erkek kulüp önsellerinin kadın takımlarına aktarılması, yalnız fikstür eklenerek modelin doğrulandığının söylenmesi veya veri yokken yüzdelerin doldurulması için dayanak oluşturmaz.

## Panel bağlantısı

Organizasyon, “Avrupa kupaları → UEFA Kadınlar Şampiyonlar Ligi” olarak eklenir. Fikstür araması, beklenen maçlar, manuel seçim ve kupon adayları aynı kataloğu kullanır. Ayrıntı API'leri `uefa.wchampions` kaynağına yönlenir; bu bağlantı tüm kart/korner/oyuncu alanlarının kaynakta bulunduğu garantisi değildir.

Takım adları kadın kapsamıyla korunur. Aynı kulübün erkek takımıyla istatistik, fiziksel maç veya İddaa oranı eşleşmesi yapılmaz. Kaynak kadın adını doğrulayacak işaret taşımıyorsa oran bağlanmaz. İptal, tarih değişikliği, çelişen kaynak kaydı veya bozuk komşu satır, eski resmî maçı yeniden canlandırmaz.

Gol modeli yalnız bu kadınlar organizasyonunun açıkça normal süre olarak doğrulanan geçmişini kullanır: en az 30 maç, takım başına beş kayıt, ilgili saha koşulunda üç kayıt ve 28 günlük tazelik gerekir. Erkek takım gücü/önselleri ve erkek ilk yarı katsayısı kullanılmaz. Yetersiz örnekte yüzde üretilmez. Model deneyseldir; kadınlar organizasyonundaki ileriye dönük başarısı ve kalibrasyonu henüz ölçülmedi. Bu gol modelinden ilk yarı/kart/korner/oyuncu yüzdesi türetilmez.

Kilitli 1.000 kayıt, model önselleri, D1 kayıtları, site kimliği ve public erişim korunur. Kaynak, ayrıştırma, kadın/erkek kimliği, iptal önceliği, analiz yönlendirmesi ve tarih kesimi otomatik testlerle kontrol edilir; test girdilerinin sentetik olduğu yerlerde bunlar gerçek maç sonucu olarak sunulmaz.
