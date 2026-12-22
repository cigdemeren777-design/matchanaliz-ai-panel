# Denetim kapsamı ve başlangıç kanıtları — sürüm 48 çalışması

Bu belge `ed7997196dc3618049d673eaa72a004bec287f69` (yayın 47) başlangıcının salt okunur envanteridir. Başlangıç durumunu ve kanıt sınırlarını kaydeder; diğer denetim değişikliklerinin tamamlandığını veya canlı kaynakların yeniden doğrulandığını tek başına iddia etmez. Yalnız bu belge oluşturuldu; çalışma alanı/veritabanı kullanıcı kayıtları okunmadı, değiştirilmedi, dışarıya mesaj gönderilmedi.

## Sayfalar ve veri akışı

Uygulama `app/dashboard.tsx` içinde URL hash'iyle seçilen 11 görünüm kullanır. Gerçek veri/işlem alt bileşenlerdedir; ana görünüm düğmesinin varlığı iş akışının tamamlandığı anlamına gelmez.

| Görünüm / bölüm | Uygulama | Veri ve önemli kapsam |
| --- | --- | --- |
| Genel bakış | `dashboard.tsx`, `reporting.tsx` | Ortak başlangıç arşivi + oturum sahibinin düzenlemeleri. 1.000 ileri maç sayacı iki ayrı kohortu toplar. Doğrulanmış ileri sonuç sayacı yalnız ilk 500 kohortuna aittir. |
| Maç ve kupon analizi | `analysis/workspace.tsx` | Lig/takım araması, belirsiz aday seçimi, bir/iki görünür analiz yuvası; kupon aktarımıyla ek fikstürler de analiz havuzuna alınır. |
| Beklenen maçlar | `upcoming.tsx`, `upcoming-fixtures.ts` | Türkiye günü/haftası; kaynakta belirli tarih ve saati bulunan fikstürler. Farklı kaynak kimlikleri fiziksel maç açısından yinelenmeden gösterilmelidir. |
| Güncel skor modeli | `model.ts`, `ratings.ts`, `score-markets.ts` | Tam maç, ilk yarı ve diğer desteklenen skor olayları. Son form ile uzun dönem takım/lig verisi ayrı girdilerdir. |
| Kadro ve oyuncu şutu | `match-insights-panel.tsx`, `match-insights.ts` | ESPN etkinlik/kadro/oyuncu özetleri; doğrulanmış/muhtemel ilk 11 ayrımı. 1+/2+/3+ isabetli şut yüzdeleri sayım modelidir, gerçek oyuncu bahsi fiyatı değildir. |
| Korner/kart | `count-panel.tsx`, `count-history.ts`, `set-pieces.ts`, `count-model.ts` | Bağlı lig sayımları, ESPN geçmiş karşılaşma/olayları veya açıkça elle girilen sayımlar. Kart adedi, kart puanı değildir. Eksik ilk yarı olaylarını sıfır saymak geçerli değildir. |
| Maça özel öneriler | `recommendation-panel.tsx` | Farklı pazar ailelerinden üç olasılık alternatifi + gerçek fiyatlı yüksek oran alternatifleri. Bunlar aynı maçtan bağımsız birleşik bahisler değildir. |
| Günlük/manüel kupon | `daily-coupon-panel.tsx`, `recommendation-data.ts`, `recommendations.ts` | Türkiye bugün veya açık seçilmiş ileri tarihli fikstürler. Kaynakları yeniden tarar, gerçek İddaa fiyatlarıyla seçim yapar, aktarırken yeniden hesaplar. |
| Serbest kupon | `recommendation-explorer.ts` | Kullanıcı sınırları, maç başına tek tercih, sınırlı beam araması; bütün kombinasyonların veya küresel en iyinin bulunduğu iddiası yoktur. |
| Kupon incelemesi / OCR | `coupon-panel.tsx`, `coupon.ts`, `ocr.ts` | Görsel tarayıcıda Tesseract ile işlenir; okunan metin onaylanıp eşleştirilir. Skor olaylarında aynı maçtaki birleşim ortak olay üzerinden hesaplanır; desteklenmeyen korner birleşimi reddedilir. |
| Maçı sor | `questions.ts`, `QuestionPanel` | Yerel kural/sorgu çözümleyici, genel amaçlı dil modeli değil. Kaynak/model bağlamı, sınırlı takip soruları ve oturum içi geçmiş vardır. OpenAI API kullanıcı kararıyla ertelenmiştir. |
| Geçmiş test | `reporting.tsx`, `historical-test.json` | 500 geçmiş maçın dondurulmuş Poisson + L2 ve lig baz oranı tahminleri; güncel sıcak Dixon–Coles testinin yerine geçmez. |
| İlk ileri test | `seed.json:pros`, `forward-results.json` | İlk 500 kilitli Poisson tahmini, ortak sonuç arşivi, kişisel sonuç düzenlemeleri ve ayrı karşılaştırma modelleri. |
| Yeni günlük 500 | `daily-series-panel.tsx`, `public/daily-series-20261116.json` | 19 Kasım–6 Aralık 2026, 18 gün, 29 lig. Salt okunur dondurulmuş 500 maç / 1.500 alternatif; gerçek oranların tamamı null. |
| Turlar / tüm arşiv / işler | `data/categories.ts`, `dashboard.tsx` | Aynı maçların farklı kategori/model tahminleri ayrı bağımsız maç değildir. Görevler model başarısı ölçütü değildir. |
| Gerçek kupon geri bildirimi | `coupon-reports-panel.tsx`, `data/coupon-reports.ts` | Oturuma özel JSON içe aktarma, önizleme, dışa aktarma ve kaldırma. Bildirilen sonuçlar bağımsız doğrulanmış model performansına katılmaz. |
| İstek kutusu | `change-requests.tsx`, `change-request-state.ts` | Kullanıcı kendi isteğini, yetkili sahip inceleme kuyruğunu görür. |
| Tema | `theme-script.ts`, `theme-toggle.tsx`, `globals.css` | Boyama öncesi yerel tercih; küçük 44×44 px anahtar. Kullanıcı tercihi localStorage'dadır. |

### İki ileri kohortun birleştirilme sınırı

Başlangıçta yeni günlük 500, `baseMatches`/`workspace.results` tabanlı ilk 500 sonuç akışına eklenmemiştir. Ayrı statik seri görünümünde sunulur; bu görünümde otomatik sonuç eşitlemesi yoktur. Dolayısıyla **1.000 tahmin kaydı** sayısı doğrudur; **1.000 maçın sonuçları otomatik izleniyor/ölçüldü** iddiası doğru değildir. Yeni serideki 1.500 seçim de 1.500 bağımsız karşılaşma değildir. Bu ayrım sonraki değişikliklerde de görünür kalmalıdır.

## API, kimlik ve saklama haritası

| Uç | Başlangıç davranışı / sınır |
| --- | --- |
| `GET/PUT /api/records` | ChatGPT oturumu zorunlu. Kullanıcı kimliğine göre tek workspace JSON'u; revizyonla iyimser eşzamanlılık; yazmada aynı origin; private/no-store yanıtlar. Kişisel sonuçlar ortak kilitli tahmin yüzdelerinin üzerine yazılmaz. |
| `GET/POST /api/tracked-coupons` | Oturum sahibinin kuponları. Sunucu modeli yeniden hesaplar ve başlama öncesinde kilitler. Başlangıç kapsamı en fazla 3 maç / 4 seçim, temel model, tam maç skoruyla sonuçlanabilen pazarlar ve en az %40 kupon olasılığıdır. |
| `POST /api/tracked-coupons/sync` | Başlangıçta kişisel içerik döndürmeyen sınırlandırılmış genel eşitleme tetikleyicisi. 15 dakikalık DB lease; en fazla 8 sonuçlanmamış kayıt. Sonuçlar, dondurulmuş tahminlerden ayrı yazılır. |
| `GET /api/iddaa-odds` | Public/no-store; takım/saat sınırları. Bülten, olay detayı ve pazar yapılandırması okunur. Yalnız benzersiz yönlü takım/saat eşleşmesi olan etkinlik döner; başlama sırasında prematch/live dönüşümü yeniden kontrol edilir. |
| `GET /api/nations-league` | Geçerli çift yıl edition; UEFA grup aşaması. Yanıt public `max-age=120, s-maxage=300`. |
| `GET /api/match-insights` | ESPN skor tahtası, etkinlik özeti, kadrolar ve takım programları. İstenen gerçek karşılaşmaya eşleşme ve tarih kesimi gerekir. |
| `GET /api/match-count-history` | ESPN takım programı ve karşılaşma özetlerinden sayım geçmişi. `refresh=1` sunucu cache bypass'ına iletilir; no-store HTTP yanıtı tek başına upstream cache'in atlandığını göstermez. |
| `GET/POST/PATCH /api/change-requests` | Oturum zorunlu; yazmalar aynı-origin. Kullanıcı/sahip yetki ayrımı; atomik bir dakika gönderim sınırı. |
| `GET /api/change-requests/signal` | Önceki tamamlanmış saatte yeni istek olup olmadığını veren public boolean sinyal. İstek içeriği/kimliği dönmez. |

D1 tabloları: `matchanaliz_workspaces` (owner/revision/JSON), `matchanaliz_change_requests`, `matchanaliz_tracked_coupons` ve `matchanaliz_coupon_sync`. Runtime kullanıcı verileri bu alt denetimde okunmamıştır. Ortak kaynak JSON'ları, statik raporlar ve public arşiv; kullanıcı finansal kuponlarıyla aynı saklama alanı değildir.

## Kaynaklar ve cache kapsamı

| Kaynak | Kullanım | Başlangıç cache / yenilik sınırı |
| --- | --- | --- |
| open-matchday, GitHub raw CSV | Lig fikstürü ve tamamlanmış sonuç/istatistikler | Client feed havuzu 5 dakika; eksik/başarısız kaynakta 15 saniye. Her kaynak isteği 10 saniye timeout, CSV yanıtı 2 MB sınırı. Kaynak yalnız bağlı lig kapsamını garanti eder. |
| OpenLigaDB | Alman ana ligi, bazı canlı güncellemeler | Feed 45 saniye; görünür analizde canlı yoklama 60 saniye. Canlı skor/dakika her ligi kapsamaz; manuel canlı giriş ayrı kaynak olarak etiketlenir. |
| UEFA `match.uefa.com` | Uluslar Ligi grup aşaması, lig seviyesi LA/LB/LC/LD | API/HTTP yukarıdaki uluslar ligi cache'i; public kaynak yine canlı erişimle ayrıca doğrulanmalıdır. |
| İddaa sportsbookv2 | Gerçek olay ve pazar fiyatları | Bülten/detay prematch 30 saniye, live 10 saniye; yapılandırma 24 saat; en fazla 128 upstream cache girdisi. UI istek paylaşımı 10 saniye, periyodik yenileme prematch 30 / live 15 saniye, saat göstergesi 5 saniye. Quote kabul eşiği 60 saniye; ağ süresi konservatif yaşa eklenir. |
| ESPN soccer API | Kadro, oyuncu, olay, korner/kart ve yardımcı piyasa bilgisi | Ortak in-process promise cache en fazla 160 yol. Skor tahtası 5 dakika; güncel kadro özeti 2 dakika; oyuncu programı 15 dakika; geçmiş oyuncu özeti 1 saat; sayım programı 30 dakika ve geçmiş sayım özeti 6 saat. Hatalı istek cache'den çıkarılır. |
| Football-Data / openfootball arşivleri | Tarihsel skor kontrolü ve doğrulama raporları | Dondurulmuş dosyalar ve kaynak hash'leri. Farklı alan adı bulunması iki bağımsız istatistik üreticisi bulunduğunun kesin kanıtı değildir. |
| Dondurulmuş takım önbilgisi | `analysis/prior.json` | 2026 Mayıs sonuna kadar işlenmiş durum; `priorAvailableAt` öncesi tahminde kullanılamaz. Aynı eski sonuçlar yeniden işlenmemelidir. |

İddaa'nın resmî minimum bahis sayısı kuralı ile ham `mbc` alanı eşleştirmesi ayrı iddialardır. `s=1` açıklık yorumu, `odd`/`wodd` farkı teknik belge veya gerçek karşı örnek olmadan kesinleştirilmemelidir; başlangıç belgesi `PROVIDER_FIELD_CONTRACT.md` bu ayrımı kaydeder. Cache'deki fiyatın bulunması maçın şu an uygulamada açık olduğunun garantisi değildir.

## Model ve kilit yolları

- `calculateForecast`: hedef maç ile o andan önce tamamlanmış geçmişin kesişimini kullanır; maç bitişine konservatif 2 saat ekler. Normal liglerde 30 lig maçı ve ilgili saha koşulunda takım başına en az 3 maç; Uluslar Ligi seviyesinde farklı minimumlar vardır. Normal lig verisinde en yeni sonuç 28 günden eskiyse güncel hesap durur.
- Temel lig/saha Poisson hesabı ile yeterli takım geçmişinde `goalRates` takım gücü hesabı ayrıdır. `basis:"claude"` bir model yolu etiketidir; Claude veya başka bir dil modeli API çağrısını göstermez. Görünür etiket takım gücü Dixon–Coles'tur.
- `ratings.ts` önbilgi sonrası sıcak yol ile mevcut sezon verisine dayanan soğuk yolu ayırır. Hücum/savunma durumları kronolojik güncellenir; mevcutsa şut bilgisi gol sinyaline karışır. Dixon–Coles düşük skor düzeltmesi ve yarı bazlı Poisson süreçleri skor olaylarını üretir.
- İlk yarı için yetersiz geçmişte sabit 0,44 gol payı önbilgisi vardır; yeterli yarı skoru gelince daraltılmış oran kullanılır. Bu, her maç için bağımsız ölçülmüş ilk yarı isabet başarısı değildir.
- Korner/kart ve oyuncu şut modelleri ayrı sayım/dağılım varsayımlarına dayanır. Bir pazarın model yüzdesi olması aynı çizgi ve ödeme kuralıyla gerçek İddaa fiyatının eşleştiğini göstermez.
- `marketLens`/Shin ve `marketReferenceFor` fiyatlardan türetilen piyasa dönüşümleridir. Bunlar skor geçmişinden bağımsız yeni bir tahmin kanıtı gibi sayılmamalıdır.
- Standart kupon preset'i %60 seçim / %40 kupon, en çok 3 maç ve 2,00–3,00 toplam fiyat kullanır. Serbest modun kullanıcı sınırları ayrı; 256 beam araması, açıkça belirtilen budama ve sayfalama vardır. Hesap bütçesi, bütün kombinasyonların incelendiği anlamına gelmez.
- Maç içi skor seçimleri ortak skor olayında hesaplanır. Aynı maçın gol+korner gibi ortak modeli olmayan birleşimleri hesaplanamaz. Farklı maçların çarpımı bağımsızlık varsayımıdır.
- Online deneysel düzeltme, ayrı kilitli takip kuponlarından aynı olasılık aralığında en az 30 bağımsızlaştırılmış kayıt ister; sadece kazanan bildirimlerden öğrenmez. Bu örneklem tüm maç/pazarların temsilî kalibrasyonu değildir.

## 1.000 ileri maçın bağımsız sayım kontrolü

| Kanıt | Başlangıçta doğrudan ölçülen sonuç |
| --- | --- |
| `seed.pros` | 500 satır, 500 benzersiz kimlik; tamamı kilitli; tamamında `predictedAt` var. |
| İlk 500 kilidi | `2026-11-05T23:08:52.574Z`; maç günleri 7 Kasım–20 Aralık 2026; tüm kilit günleri ilgili maç gününden önce. |
| İlk 500 model kapsamı | 9 lig; arşiv etiketi Poisson. Bu belge orijinal eğitim/veri üretiminin bağımsız zaman damgası doğrulaması değildir. |
| Ortak sonuç arşivi | İlk 500 içinde 48 `verified`, 452 bekleyen. Bunlar dosyanın durum etiketleridir; 48 kaynağa bu alt denetimde canlı tekrar bağlanılmadı. |
| Yeni seri | 500 benzersiz kayıt; 1.500 alternatif; 18 gün; 29 lig. Kilit `2026-11-16T08:41:21.718Z`. |
| Seri tarihi | 19 Kasım–6 Aralık 2026. Aradaki her Türkiye gününde en az bir maç; gün sayılarının toplamı 500. 17–18 Kasım için kayıt iddiası yok. |
| Eski/yeni fiziksel tekrar | `fixtureDayKey` takım normalizasyonu ve komşu günlerde eski kayıt kontrolüyle 0 çakışma; yeni kümede 0 yinelenen fiziksel anahtar. |
| Son beş geçmiş | Ortaklaştırılmış 1.172 geçmiş karşılaşma. Her takımın beş kimliği var; tüm geçmiş kayıtları kilitten en az 2 saat önce başlamış ve skor içeriyor. |
| Yeni seri fiyatları | 1.500 seçimin gerçek fiyatı da null. Ham yüzde aralığı yaklaşık %67,90–%98,42. Bu yüzdeler kalibre başarı veya gerçekleşmiş kâr değildir. |

### Koruma için SHA-256 başlangıç değerleri

Aşağıdaki dosyalar bu alt denetim sırasında `git show ed79971:<path>` baytlarıyla birebir karşılaştırıldı ve aynı bulundu.

| Dosya | SHA-256 |
| --- | --- |
| `app/data/seed.json` | `5631ddf7f58ff6cc53a10ad18929aedd78d80109019393c2a5cd87314ab35a21` |
| `app/data/forward-results.json` | `693dcf1c8fff58b2eb7648e5d7537c8285354cb97cb4d56f017a267c7d6af43d` |
| `app/data/reference-predictions.json` | `d967f26521d831fb52a0748ee84f9be49a5b0400761db522ccc0ace35d151154` |
| `app/data/category-predictions.json` | `8fcaabc6ce0b8686a399671115387a2c2a130cbef565419b3f215af9543a0916` |
| `app/data/historical-test.json` | `961197022661bec0f7c3353022d83c55df9e67348aa73b227c1be678404e846a` |
| `public/daily-series-20261116.json` | `f573999dc5ef6599114a9974ce57ffbc7fca3c4b1b50a140723c0732f5a231de` |
| `public/daily-series-sources-20261116.tar.gz` | `6e30eafd07764238b5afbc379db4c2dde1b3577aae9f4a09954f66673310aff3` |

## Metrik etiketleri ve kanıt düzeyleri

Geçmiş 500 satırın skorlarından ve arşivlenmiş tahmin tuple'larından Brier/log loss/isabet bağımsız yeniden toplandı:

| Dondurulmuş model | Ayrı maç | Üç sınıflı Brier | Log loss | İsabet |
| --- | ---: | ---: | ---: | ---: |
| Poisson + L2 arşivi | 500 | 0,6070149302 | 1,0126880073 | %49,4 |
| Lig baz oranı arşivi | 500 | 0,6537569729 | 1,0807406380 | %43,2 |

Bu değerler depodaki metriklerle kayan nokta toleransında aynı çıktı. Grafikteki ECE ise kaynak raporundan yükleniyor; bu alt denetimde yeni ECE tanımı/bölmesi seçilip yeniden ölçülmedi. Arşiv yüzdelerinin bugün yeniden hesaplanması, o geçmiş tahminlerin doğru zamanda ve sızıntısız üretildiğinin tek başına kanıtı değildir.

`model-validation.json` ve `recommendation-validation.json` farklı veri/karşılaştırma kapsamlarıdır. Mevcut öneri doğrulaması 2025/26 soğuk yolunda 2,5 alt/üst seçim gruplarının aşırı güvenini açıklar; bugünkü sıcak yolu kanıtlamaz. Korner/kartta üç çizgi aynı karşılaşmayı üç bağımsız maç yapmaz. Oyuncu şutu, ilk yarı kartı ve canlı model için genel doğruluk artışı bu arşiv raporlarından çıkarılamaz.

Kişisel ekran görüntüsü bildiriminin ödeme hesabı kontrol edilebilir; ancak model sürümü/maç öncesi olasılık/bağımsız sonuç kaynağı olmadığı durumda Brier veya başarı oranı örneğine dönüşmez. Varsayımsal oranla `tutar × (p × oran − 1)` hesabı koşullu beklentidir, gerçekleşmiş getiri değildir.

## Test kanıtının sınırı

Başlangıç bildirimindeki sayı 185 otomatik testtir; kök ajan bunu çalışma günlüğünde yeniden doğrular. Bu envanterde 34 test dosyası görüldü. Test sayısı bahis isabet sayısı değildir.

| Test kümesi | Kapsadığı kanıt | Tek başına kanıtlamadığı |
| --- | --- | --- |
| `probabilities`, `model-chronology`, `live-model-continuity`, `live-and-markets` | Aritmetik, olay tamamlayıcılığı, kronoloji ve canlı koşullama regresyonları | Yeni sezonun kalibre başarısı |
| `first-half-*`, `count-*`, `player-shots`, `match-insights` | Eksik sıfır ayrımı, kaynak olay/oyuncu ayrıştırması, sayım hesabı | Gerçek sağlayıcıdaki tüm olayların eksiksizliği veya fiyat uyumu |
| `iddaa-odds`, `odds-clock`, `provider-field-contract`, `bookmaker-availability` | Yapay/source fixture sözleşmeleri, saat alanı ve olay eşleşmesi | Resmî belgelenmemiş ham alan anlamı veya o anda açık gerçek uygulama pazarı |
| `recommendations`, `recommendation-data`, `recommendation-explorer`, `manual-coupon-selection` | Üretim kuralları, aktarımda yenileme, altı maç aktarımı, sayfalama, MBS, manuel kapsam | Tam evrensel en iyi kupon veya kâr garantisi |
| `daily-series` | 500+500 sayımı, hash, günlük aralık, önceden tamamlanmış geçmiş, kaynak arşivinden üretim tekrarı | 500 gelecek maçın henüz oluşmamış sonuçları |
| `records-access`, `change-requests`, `coupon-tracking`, `coupon-reports` | Taklit oturum + SQLite/API sınırında sahiplik, revizyon, giriş/ödeme doğrulamaları | Yayındaki gerçek kullanıcı oturumunun bütün kimlik altyapısı |
| `question-context`, `team-news` | Kural tabanlı bağlam, takım/oyuncu ayrımı, eksik veri, senaryo | Genel amaçlı dil modeli veya keyfi soruya insan benzeri muhakeme |
| `roster-theme-regressions`, `unique-matches`, `result-notes` | Kaynak/SSR/VM düzeyinde tekrar, tema bootstrap ve not ayrımı | Her mobil cihaz/tarayıcıda gerçek etkileşim |

`BROWSER_VERIFICATION.md` içindeki eski 44 Chromium kaynak-istemci ölçümü v42'ye aittir. Yeni seriyi ve yüksek oran/sohbet akışlarını o ölçümlerle geçmiş saymak doğru değildir. Bu alt denetimde tarayıcı, gerçek İddaa oturumu, özel kullanıcı veritabanı veya dış belge erişimi denenmedi; canlı erişim ve nihai tarayıcı sonucu ana denetim raporunda ayrıca belirtilmelidir.
