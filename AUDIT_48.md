# MatchAnaliz AI — tamamlanan denetim

Başlangıç: `ed7997196dc3618049d673eaa72a004bec287f69` (yayın sürümü 47). Bu belge, `AUDIT_SCOPE_48.md`, `HISTORICAL_REPLAY_48.md` ve bağlantılı kanıt dosyalarıyla birlikte okunmalıdır. Ücretli API veya dil modeli eklenmedi; kullanıcı veritabanından gerçek kişisel kayıt okunmadı, bahis oynanmadı ve dışarıya mesaj gönderilmedi.

## Düzeltilen ve tekrar üretilen sorunlar

| Önem | Kök neden / önceki davranış | Düzeltme ve kanıt |
|---|---|---|
| Yüksek | Aynı maç farklı kaynak kimlikleriyle gelince manuel kuponda iki bağımsız olay gibi çarpılabiliyordu. | Fiziksel maç kimliğiyle tek ortak olay hesabı; çelişkili model kopyalarında hesap yapılmaz. Takip API'si de bu tekrarı reddeder. `fixture-coupon-audit`, `tracking-identity-api`. |
| Yüksek | Kupon aktarımı fiyat doğrulamasını beklerken kullanıcının yaptığı yeni düzenleme eski sonuçla ezilebiliyordu. | Değiştirme onayı ve bekleyen işlem, seçimler ile mevcut oran durumuna bağlandı; arada düzenleme varsa aktarım durur. Üç gerçek bileşen olay-akışı regresyonu: `transfer-ui-race`. |
| Orta | Tarih yazılmasına veya aynı takımların birden fazla karşılaşması olmasına rağmen arama en yakın maçı seçebiliyordu. | Türkiye takvim gününe göre açık tarih süzmesi; belirsiz eşleşmede açık seçim gerekir. Kadın, genç ve rezerv nitelemeleri erkek A takıma sessizce eşlenmez. `fixture-coupon-audit`. |
| Orta | Tarihi geçersiz kayıt “yaklaşan” kabul edilebiliyordu. | Geçersiz zamanlar uygun fikstür sayılmaz. `fixture-coupon-audit`. |
| Orta | Boşluksuz/tanınmayan OCR maç başlığı önceki maç bağlamını taşıyıp sonraki bahsi yanlış maça bağlayabiliyordu. | Bilinmeyen başlık önceki maç bağlamını temizler. `fixture-coupon-audit`. |
| Orta | OCR sürerken yazılan yeni manuel metin eski görsel sonucu tarafından ezilebiliyordu. | Metin/görsel sürüm kontrolü; yeni yazılan metin korunur. Aşırı uzun OCR metninin yalnız ilk bölümünün alındığı da açıkça belirtilir. `ocr-edit-race`. |
| Orta | Tamamlanmış aynı gün maçları önce kesin zamanla seçilip ardından tarih-only süzmesinde korner/kart geçmişinden çıkarılıyordu. | Normalize başlama zamanı korunur; en az iki saat önceki tamamlanmış kayıtlar kullanılabilir. Tarih-only ham kaynaklarda ihtiyatlı gün kesimi korunur. `set-piece-cutoff`. |
| Orta | Tekrarlı oyuncu kimlikleri veya şut alanları gözlemleri şişirebiliyor; 11 benzersiz oyuncu içermeyen satırlar açıklanmış kadro kabul edilebiliyordu. | Belirsiz/tekrarlı veriyle tahmin üretilmez; açıklanmış kadro tam 11 benzersiz, adlandırılmış oyuncu gerektirir. `player-shots`, `match-insights`. |
| Orta | İstek boyutu kontrolünden önce bütün gövde belleğe alınıyor; takip uç noktasında UTF-16 uzunluğu UTF-8 byte sınırının yerine kullanılıyordu. | Akış sırasında gerçek byte sınırı ve geçersiz UTF-8 kontrolü; büyük akış iptal edilir. `api-body-limits`. |
| Orta | Elle girilen “doğrulandı” sonucu bozuk skorla veya aynı alan adının son nokta/www çeşitlemeleriyle kaydedilebiliyordu. | Skor biçimi ve normalize kaynak alan adları denetlenir. Eski hatalı sonuçlar kilitli tahmin korunarak düzeltilebilir. `records-access`. |
| Düşük/Orta | Sağlayıcı uçlarında prototip özellik adları, boş veya kendi kendine karşılaşma girişleri gereksiz sağlayıcı çağrılarına ilerleyebiliyordu. | Girişte reddetme ve kendi özellik kontrolü. `provider-api-input`. |
| Orta | Eski arama/canlı yanıtı daha yeni seçimi, yeniden programlanan maçı veya manuel skoru ezebiliyordu. | İstek nesli, tam fikstür kimliği ve mevcut skor durumu kontrol edilir. `workspace-context`. |
| Düşük/Orta | Çok küçük ama pozitif ortak olasılık sayısal çarpımda sıfıra düşüp kesin %0 görünebiliyordu. | Log olasılık ve underflow durumu korunur; kupon ekranı ve soru yanıtı sayısal sınırın altındaki ihtimali imkânsız olaydan ayırır. Epsilon ile yüzde uydurulmaz. `fixture-coupon-audit`, `coupon-underflow-ui`. |
| Düşük/Orta | Serbest modun sonlu yüksek oranı incelemeye aktarılınca eski 1e15/üs gösterimi sınırında geçersiz olabiliyordu. | Sonlu büyük ondalık/bilimsel gösterim kabul edilir; Infinity, NaN ve bozuk ifadeler reddedilir. `fixture-coupon-audit`. |
| Düşük | Kişisel kayıtlar ilk yüklenirken seçilen kupon dosyasının önizlemesi loading→ready yeniden bağlanmasında silinebiliyordu. | Oturum grubu içindeki panel kimliği korunur; misafir geçişi ayrı kalır. Geciktirilmiş ilk GET sırasında dosya seçme, sonra kaydetme Chromium iş akışında test edildi. |
| Düşük | Günlük serinin 360 px başlığında indirme düğmesi yaklaşık 1 px dışarı taşıyor; bazı filtre/OCR alanlarının erişilebilir adı alan içeriğine karışabiliyordu. | Başlık flex yerleşimi ve açık alan etiketleri düzeltildi. Son 96 görünümde belge taşması 0 px. |

Eski sürümden izole edilmiş kaynakta çalıştırılan 12 seçilmiş regresyonun 11'i başarısız, biri başarılıydı. Düzeltilen sürümde aynı kontroller geçer. Böylece bulgular yalnız yorum veya olasılık değildir. Testlerde kullanılan kaynaklar ve oturumlar sentetiktir; gerçek kullanıcı hesabı kullanıldığı iddia edilmez.

## Model kalitesi: ölçülen sonuç ve yayın kararı

Altı ligde 2024/25 dönemindeki **1.726** uygun maç üzerinde seçilen tutarlı gol hızı/denge ayarları mevcut modeli seçti: yoğunluk=1, dengesizlik=1. Koşulsuz bir katsayı değişikliği veya başarı artışı desteklenmedi. Model katsayıları ve önsel dosyası korunmuştur.

| Ayrı değerlendirme grubu | Maç | Başlangıç ve güncel 1X2 Brier | Log loss | 1X2 isabet |
|---|---:|---:|---:|---:|
| 2025/26, soğuk hesap yolu | 1.698 | 0,600955 | 1,005522 | %52,53 |
| 2026/27, üretimdeki sıcak yol tanısı | 240 | 0,546082 | 0,929113 | %58,33 |

Bu iki satır farklı maç gruplarıdır; %52,53→%58,33 bir önce/sonra iyileşme değildir. Aynı maçların başlangıç/güncel gol metrikleri değişmedi. Sıcak grupta 239 önselli takım gücü hesabı ve bir Poisson dönüşü vardır; veri 8 Kasım'a kadardır. Karşılaştırma için lig baz oranı Brier değerleri sırasıyla yaklaşık 0,653892 ve 0,633855'tir.

En az %60 model olasılıklı soğuk 2,5 Alt grubu: 223 maç, model ortalaması %63,98, gözlenen %56,95, Brier 0,2508. 2,5 Üst: 341 maç, model %66,18, gözlenen %59,82. Aşırı güven sınırlaması devam ediyor; bunu gizlemek için yüzdeler elle düşürülmedi/yükseltilmedi. Sıcak Alt grubundaki 11 örnek güvenilir genel sonuç için küçüktür.

2025/26 verileri önceki proje denetimlerinde görülmüştür; el değmemiş yeni test diye tanıtılmaz. Maç bazlı yeniden örnekleme, pazar bazlı kalibrasyon aralıkları, log loss, örneklem ve veri özetleri `public/audit-calibration-v48.json` dosyasındadır. Geçmiş gerçek İddaa fiyatları olmadığı için fiyat grubu başarısı, oynanabilirlik ve ROI ölçülmedi. Oyuncu şutu ve ilk yarı kart/korner sonuç kapsamı bu deneyde yeterli değildir.

## Doğrulama kapsamı

- Başlangıç kaynağı ayrı klasöre çıkarılarak **185/185** test ve TypeScript kontrolü tekrarlandı.
- Güncel sürümün tam test/derleme sonucu yayın yanıtında bildirilir; geliştirme sırasında 214 kontrol ve ayrıca OCR düzenleme yarışı kontrolü geçti.
- Gerçek sandboxlı Chromium 156: 320/360/768/1280 CSS piksel × açık/koyu tema; 11 ana görünüm ve ayrı kadro/pazar bileşeni: **96 görünüm**, 0 px belge taşması, 8 tema/kalıcılık kontrolü, 8 bileşen kontrolü, 8 iş akışı, JavaScript sayfa hatası yok.
- İş akışları: günlük seri tarih/isim süzmesi; varsayımsal beklenti hesabı; CSV indirme; geciktirilmiş kişisel kayıt yüklemesi sırasında dosya önizlemesi; kayıt/tekrar engelleme/silme. Oturum ve kayıt API'si taklittir; gerçek platform oturumunun kanıtı değildir.
- Ek gerçek tarayıcı OCR denemesi: yerel Türkçe/İngilizce dil dosyaları ve gerçek Tesseract worker ile yüksek kontrastlı sentetik PNG okundu; takım, MS1 seçimi ve 1,85 toplam oran çözüldü. Gerçek telefon fotoğraflarındaki okuma başarısı bu tek sentetik testten çıkarılamaz.
- Paylaşılan CUA aracı `the gaas-browser node_repl sandbox cannot be disabled` hatası verdi. Farklı sunucu açılmadı, ağ/sandbox kuralı aşılmadı. Kaynak bileşen tarayıcı testleri, yayındaki Worker veya fiziksel telefon/Safari testi değildir.

Kanıtlar: `public/browser-measurement-v48.json`, `public/browser-ocr-v48.json`, `public/source-access-v48.json`; tekrar üretim betiği `scripts/measure-browser.mjs`.

## Kayıtların korunması

İlk 500 ve yeni 500 farklı ileri maç, yeni serideki 1.500 alternatif ve 1.172 geçmiş kayıt denetlendi. Günlük serinin 18 gününde boş gün veya eski seriyle maç tekrarı bulunmadı. 1.000, saklanan ileri maç sayısıdır; bağımsız 1.500 maç veya 1.000 otomatik sonuç takibi değildir.

`seed.json`, `forward-results.json`, yeni günlük JSON/arşivi ve `prior.json` başlangıç SHA-256 değerleriyle eşleşir. En yeni 500 tahmin arşivlenmiş kaynaklardan yeniden hesaplanarak aynen tekrar üretildi. Kilitli tahminler ve ilk tahmin tarihleri yeniden yazılmadı. Kullanıcının kupon tutarları/genel arşiv verisi bu rapora eklenmedi; yalnız sentetik test örnekleri kullanıldı.

Yeni 500 seri ayrı, değişmez bir tahmin anlık görüntüsüdür; bütün sonuçların otomatik eşitlenmesi henüz bağlı değildir. Ekrandaki bekleyen durumlar bir sonuç doğrulaması veya ölçülen başarı sayılmaz.

## Devam eden doğrulama sınırları

open-matchday dosyası HTTP200 ile okundu. İddaa, ESPN, UEFA, OpenLigaDB ve panelin doğrudan HTTP erişimi bu çalıştırma ortamında CONNECT403 ile engellendi. Bu, yayın ortamının aynı kaynaklara erişemediğini tek başına kanıtlamaz. Canlı sağlayıcı / açık pazar / gerçek fiyat karşılaştırması tamamlandı diye sunulmaz.

`mbc`, `s`, `odd`, `wodd` ham alanları için yeni resmî teknik sözleşme bulunmadı. Önceki ihtiyatlı uygulama ve belirsizlik açıklamaları korunur. Ayrı alan adları otomatik olarak bağımsız veri sağlayıcısı demek değildir. Elle kaydedilen skor ve iki kaynak bağlantısı, panelin bu içerikleri otomatik indirip karşılaştırdığı anlamına gelmez; formda açıklandı.

Gerçek giriş yapılmış platform oturumu, platform kimlik başlıklarının altyapı doğrulaması, fiziksel telefon, gerçek bahis/ödeme ve gerçek kupon kârlılığı test edilmedi. API bağlantısı kullanıcı tarafından ertelendiği için soru bölümü kurallı, kaynak odaklı yardımcıdır; genel amaçlı sohbet modeli iddiası yoktur.
