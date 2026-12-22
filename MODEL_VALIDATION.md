# Model doğrulaması ve değişiklik kararı

Bu çalışma modelin tahmin hatasını ölçer. Gelecek maçlar için aynı doğruluğu garanti etmez.

## Veriler ve yöntem

- Veri: Football-Data.co.uk CSV dosyalarının `Char2mant/futbol-veri-aynasi` aynası; kullanılan sürüm ve dosya SHA-256 değerleri `public/model-validation.json` içinde sabittir.
- Ligler: Premier League, Bundesliga, Serie A, La Liga, Ligue 1 ve Süper Lig.
- Yöntem seçimi: 2024/25. Ayrı test: 2025/26. Sonraki sezon veya kilitli 2026/27 ileri tahminleri seçimde kullanılmadı.
- Her maçta yalnız aynı sezonun daha önceki günlerinde tamamlanan maçlar işlendi. Aynı günün sonuçları saat dilimi belirsizliği nedeniyle tamamen dışarıda tutuldu.
- Aynı uygun maçlar üzerinde karşılaştırma yapıldı. Eksik istatistik sıfır sayılmadı. Kupa uzatmaları bu veri grubunda yoktur.
- 1X2 Brier: üç sınıfın karesel hatalarının toplamı. Sayım çizgilerinde Brier: ikili olayın karesel hatası. Bu iki skoru doğrudan birbirine kıyaslamayın.
- Korner: 8,5 / 9,5 / 10,5 üst. Kart: 3,5 / 4,5 / 5,5 üst. Aynı maçın üç çizgisi bağımsız maç sayılmadı.
- Belirsizlik: lig ve hafta bloklarıyla, sabit rastgelelik tohumu ve 2.000 yeniden örnekleme. Bir değişiklik için ayrı testte hem Brier hem log loss azalmalı ve Brier farkının %95 aralığının üst ucu sıfırdan küçük olmalı.

## Karar

Takım gücü + Dixon–Coles yöntemi, daha eski sezonlarda sırf yıl 2026 olmadığı için atlanıyordu. Bu kısıt kaldırıldı. Uygun geçmişi olan maçlarda yöntem aynı tarih kesimiyle kullanılabilir. Altı ligdeki ayrı testte 1.698 maçta 1X2 Brier yaklaşık 0,6195 → 0,6010; isabet yaklaşık %49,6 → %52,5 oldu. Ayrıntılı değerler JSON raporundadır.

Kornerde lig negatif binom modeli daha düşük nokta hatası verse de belirsizlik aralığı sıfırı içerdi. Mevcut son beş maç/lig birleşimi değiştirilmedi. Bu tekrar oynatmada taktik orta/blok özellikleri yoktur; korner karşılaştırması bu sınırlamayla okunmalıdır.

Kartta denenmiş geçmiş-sıklığı karışımı doğrulama sezonunda çok küçük iyileşme verse de ayrı testte kötüleşti. Uygulanmadı. İlk yarı kartı, ilk yarı korneri, oyuncu şutu, piyasa modeli ve canlı hesapta bu çalışma yeni bir doğruluk artışı göstermedi; bu alanlar için bu rapor bir doğruluk/kalibrasyon kanıtı değildir. Sonraki canlı baz hız sürekliliği düzeltmesi hesap tutarlılığı içindir; ileriye dönük performans artışı olarak ölçülmedi.

## Zaman ve sürüm güvenliği

Canlı model, maç öncesindeki takım gücü gol hızlarını korur; maç başladı diye lig/saha modeline geçmez. Canlıda kalan süre için bağımsız Poisson artışları kullanılması bir model varsayımıdır. Maç öncesindeki Dixon–Coles düşük skor düzeltmesi canlıya koşullu olarak taşınmaz; bu sürümde buna ait yeni bir doğruluk artışı iddia edilmez.

- Mayıs 2026 sonuna kadar oluşturulmuş takım puanları daha eski bir tahminde kullanılamaz.
- Hazır puanlarda zaten işlenmiş sonuçlar tekrar puan güncellemesine sokulmaz.
- Yeni takım gücü kuponları ayrı model sürümüyle kaydedilir; eski kalibrasyon sonuçları yeni sürüme karıştırılmaz.
- Önceki kilitli maç ve kupon tahminleri yeniden yazılmaz.

## Yeniden üretme

### İlk yarı kartı için ayrı kaynak denetimi

StatsBomb Open Data'nın Euro 2024 turnuvasındaki 51 maçının olay kayıtları ayrıca kontrol edildi. Kaynak commit'i, 52 dosyanın SHA-256 değerleri ve sonuçlar `public/statsbomb-card-audit.json` içindedir; veri sağlayıcısı StatsBomb'dur. Kart türü, dönem ve takım kimliği kontrolü ile 49 maçın ilk yarı kart toplamı çıkarılabildi. İkinci sarı/çift kart anlamı belirsiz iki maç eksik sayıldı.

Yalnız önceki turnuva maçlarından takım başına tam beş kayıt şartı uygulandığında tek bir karşılaşma tahmine uygun kaldı. Bu sayı, modelin ilk yarı kart doğruluğunu veya kalibrasyonunu kanıtlamaz. Tek maçın Brier/log loss sonucu sadece işlemin yeniden üretilebilmesi için raporlanır; performans iyileşmesi iddiasında kullanılmaz. Turnuva öncesi maçlar bu veri setinde yoktur. Maç olaylarının kaynakta bildirildiği adet kullanılır; İddaa kart puanı eşleşmesi varsayılmaz.

Tekrarlamak için: `python scripts/audit-statsbomb-cards.py --cache-dir /gecici/veri --output /rapor.json --ref 4b73468fc5b0f1950f9f66fada70ad3a4f9327cb`.

### Lig modellerinin sezon karşılaştırması

1. Veri aynasını klonlayın ve JSON raporundaki `sourceCommit` sürümüne geçin.
2. Projede bağımlılıkları kurun.
3. `node scripts/evaluate-models.mjs /veri/aynasinin/yolu /rapor.json` çalıştırın.

Betik eski v28 lig/saha hesabını sabit bir karşılaştırıcı olarak tutar ve yayımlanan takım gücü kodunu aynı veriyle çalıştırır. Brier, log loss, isabet, lig ayrıntıları ve veri özetleri rapora yazılır.
