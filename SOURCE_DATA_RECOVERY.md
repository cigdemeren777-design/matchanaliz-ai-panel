# ESPN oyuncu verisi ve kaynak istemcisi düzeltmesi

19 Kasım 2026. Önceki v56 kaynak durumunun devamıdır. Bu değişiklik ekran açıklamalarını genişletmez; gelen verinin okunmasını ve sağlayıcı isteklerinin yürütülmesini düzeltir.

## Giderilen veri kaybı

- ESPN oyuncu istatistiklerinde sayısal `value` yanında yalnız `displayValue` bulunan yanıtlar da var. İsabetli şut adedi artık her iki biçimden okunur; iki alan varsa eşit olmaları gerekir. Boş, kesirli, negatif, çelişkili veya yinelenen kayıt kabul edilmez. Gerçek sıfır korunur.
- `subbedIn` ve `subbedOut` birer boolean veya `{didSub, clock}` nesnesi olabilir. `{didSub:false}` artık oyuna giriş sayılmaz. Nesnedeki doğrulanmış saatler kullanılır.
- Oyuncu satırında `plays` bulunmadığında değişiklik ve kırmızı kart saatleri maçın `keyEvents` listesinden oyuncu ve takım kimliğiyle okunabilir. Değişiklik yönü, iki katılımcının aynı kadroda tekil bulunması, devre ve saat doğrulanır. Birden fazla kaynaktaki saat veya kart adedi çelişiyorsa oyuncunun tahmini bastırılır.
- Beş gerçek maç, yeterli oynama süresi, oyuncu kimliği, ilk 11 ve maç öncesi kesim koşulları kaldırılmadı. Tek kayıt beş maç gibi çoğaltılmaz. Veri yokken yüzde üretilmez.

## Somut önce/sonra kontrolü

Testteki ESPN `401879286` tarihsel yanıt alıntısı, aşağıdaki bağımsız depodaki sabit kaynak dosyasından alındı. V56 ayrıştırıcısı bu kayıtta iki takım için de **0** saha oyuncusu gözlemi okuyordu; yeni ayrıştırıcı aynı alanlardan **14 + 14 = 28** gözlem okuyor. Bu gözlemler şut ve süre kayıtlarıdır; 28 tahmin veya güncel maç verisi değildir. Tek maçtan tahmin üretilmediği ayrıca sınanır.

- [Sabit kaynak dosyası](https://github.com/godver3/mediastorm/blob/1b2d02f003cbc73e6e2482165470382795d97a2e/backend/services/sports/testdata/eng.1-captured.json)
- Yerel alıntı: `tests/fixtures/espn-captured-player-summary.json`; kaynak açıklaması dosyanın `provenance` alanında.
- Yeni kontroller: `tests/player-source-schema.test.mjs`.

Bağımsız uyumluluk kontrolünde, Sportsdataverse'in değiştirilmemiş kaynak yakalamalarında EPL `740966` için 15+15, MLS `761656` için 15+12 saha oyuncusu gözlemi eski sürümle aynı kaldı. Penaltıyla biten UCL kaydı normal süre oyuncu modeline alınmadı.

- [Sportsdataverse kaynak yakalamaları ve açıklaması](https://github.com/sportsdataverse/sportsdataverse-py/tree/7e5d16cb96129103919aac48abfa6ca5c59d97cb/tests/fixtures/espn/soccer)
- `{didSub:false}` biçimi için [2024 tarihli gerçek ESPN örneği](https://github.com/probberechts/soccerdata/issues/482) ve [birincil uyumluluk düzeltmesi](https://github.com/probberechts/soccerdata/commit/2fa2778ae379f9ac338930a5459facb245a4d7c4).

Bunlar tarihsel kaynak/kod uyumluluğu kontrolleridir. Yakalamalar yalnız test klasöründedir; üretim fikstürüne, geçmişine veya kullanıcı kayıtlarına eklenmedi.

## Kaynak isteklerinin yürütülmesi

- Her API isteğinin kendi kuyruğu var; aynı anda en fazla dört sağlayıcı okuması yapılır. 11 saniyelik bağlantı zaman aşımı kuyruktan çıktıktan sonra başlar; bekleme süresi bu bütçeyi tüketmez.
- Açık bağlantı ve yanıt okuma Promise'leri farklı Cloudflare Worker istekleri arasında paylaşılmaz. Paylaşılan önbellekte yalnız tamamen okunmuş veri saklanır. Aynı API isteği içindeki yinelenen istekler birleştirilir.
- HTTP hatasının gövdesi kapatılır; hata ve JSON okuma sonrasında kuyruk kapasitesi serbest bırakılır. Yavaş dönen eski bir istek, daha yeni bir önbellek sonucunu ezmez.
- Bu davranış `tests/espn-fetch-queue.test.mjs` içinde kuyruk, zaman aşımı başlangıcı, bağlantı sahipliği, yeniden deneme ve yarış durumlarıyla sınanır.

## Açık doğrulama sınırı

Tam test paketi **269/269** geçti. Son tür kontrolü düzeltmesinden sonra ilgili **21/21** test, `npx tsc --noEmit` ve `npm run build` ayrıca geçti. Bu sayılar futbol tahmin isabeti değildir.

Çalışma ortamının güncel durumu `network_policy.mode=restricted` ve `state=enforced`. ESPN, İddaa ve canlı site bu ortamın izinli hedefleri arasında değil. Bu çalışma o politikayı değiştiremez; tünel 403, ESPN'in üretim sunucusuna verdiği yanıt olarak yorumlanamaz. Tarayıcı aracı yine sandbox başlangıç hatası verdi. Canlı oyuncu API'si web aracıyla da okunamadı.

Bu nedenle güncel gece maçlarının tamamında kaynak erişiminin ve son beş maç kapsamının düzeldiği henüz kanıtlanmadı. Sağlayıcının kadroyu yayımlamaması veya istatistiği hiç sunmaması, ayrıştırıcı düzeltmesiyle veriye dönüşmez. `all` takviminin doğrulanmamış organizasyon alanından yeni eşleşme veya sahte geçmiş üretilmedi. Yeni ücretli sağlayıcı/anahtar, LLM bağlantısı veya erişim politikasını aşan bir yöntem eklenmedi.

Kilitli beş dosyanın SHA-256 değerleri v55/v56 ile aynıdır. 1.000 kilitli maç, model önselleri, mevcut site kimliği, public erişim ve D1 kayıtları korunur. Test ve yayın sonuçları teslim mesajında ayrıca belirtilir; başarılı yayın tek başına gerçek sağlayıcı kapsamını doğrulamaz.
