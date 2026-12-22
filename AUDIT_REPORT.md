# Sayfa, veri ve model denetimi

## Kupon üretimi revizyonu · otomatik ve manuel kapsam

Eski v35 seçicisi salt olasılığa göre sıralıyor ve tam maçta 8,5'e, ilk yarıda 4,5'e kadar çizgileri aynı havuzda yarıştırıyordu. Gerçek 2025/26 tekrarındaki 1.698 uygun maçın 1.680'inde 8,5 alt ve 1.697'sinde ilk yarı 4,5 alt ilk üçe girdi. Bu matematiksel sıralama davranışıdır; bahis oranının model yüzdesinden üretildiği tespit edilmedi.

Yeni öneri havuzu tam maçta 1,5/2,5/3,5, ilk yarıda 0,5/1,5 çizgilerini; maç sonucu, çifte şans ve karşılıklı gol ailelerini kullanır. 2,5 alt/üst için ayrı, model yüzdesi en az %60 olan aday listeleri vardır; iki yönü doldurmak için zayıf maç eklenmez. Kupon politikası artık 1–3 farklı maç, tercih başına en az %60, ortak olasılık en az %40 ve toplam gerçek İddaa oranı 2,00–3,00 sınırıdır. Bu ürün risk filtresidir, kalibrasyon veya başarı garantisi değildir. Arama, üst oran sınırını da koruyan aralık ağacıyla yapılır ve küçük örneklerde bütün kombinasyonların sıralamasıyla karşılaştırılır.

Manuel seçimde bugünün ve ileri tarihin maçları açıkça tarih/organizasyon seçilerek eklenir. Bir veya üçten fazla aday girilebilir; her kupon yine en fazla üç maç içerir. Analizden listeye aktarım, kaldırma ve temizleme vardır. Üretim güncel fikstürü yeniden okuyup seçili kimlik/tarih/takımları doğrular; liste dışından maç eklenmez. Liste, kaynak tarihi veya mod değişirse eski sonuçlar görünmez ve istekler iptal edilir. Aktarım kaynak ve fiyatları yeniden okur; reschedule, kaynak kesintisi, düşük toplam oran veya risk eşiği ihlalinde reddedilir. Eksik fiyatlı maçlar kupona girmese de bağımsız analiz alternatifleri gösterilebilir.

Her tercih tarihli son beş lig kaydını, tam/ilk yarı skorunu, kaynak varsa isabetli şutu/korneri ve o geçmiş maçtan önceki rakip puan ortalamasını gösterir. Eksik değerler sıfır sayılmaz. Bu kaynakta tüm turnuvaların son beşi veya toplam şut kapsamı olduğu iddia edilmez. Son beş gerçekleşme sıklığı doğrudan tahmin yüzdesine çevrilmez; temel uzun dönem modeli değiştirilmemiştir.

Yeterli ayrı korner dağılımı ve gerçek eşleşmiş oran varsa merkez beklentinin yakınındaki korner alt/üst tercihleri de kuponlara alınır. Aynı maçtaki gol+korner veya çoklu korner için doğrulanmış ortak dağılım olmadığından bağımsız çarpım yapılmaz. Kart puanı ve oyuncu şutu pazarlarında sonuçlandırma/fiyat eşleştirmesi bağlı değildir; bu sınırlama arayüzde açıkça gösterilir. NaN fiyat veya zaman damgasının güncel oran sayılması engellenmiştir.

`scripts/evaluate-recommendations.mjs` aynı sezonun genişleyen geçmişiyle 2024/25 tanısal ve 2025/26 ayrı test üretir. Hedef maçın sonucu ve tahmin gününün tüm sonuçları dışarıda tutulur. 2025/26 2,5 alt adayları: 223 örnek, %56,95 gerçekleşme, %63,98 ortalama model yüzdesi, Brier 0,25077. 2,5 üst: 341 örnek, %59,82 gerçekleşme, %66,18 ortalama model yüzdesi, Brier 0,24322. Yaklaşık 6–7 puan aşırı güven arayüzde raporlanır. Değişen olayların ham isabetleri model doğruluğu artışı kanıtı değildir; sabit 2,5 olayının Brier değeri 0,246743 ile değişmemiştir. Rapor, 12 kaynak dosya özeti ve eski/yeni seçimler `public/recommendation-validation.json` içindedir. Geçmiş İddaa fiyatları yoktur: kupon kârlılığı, geçmişte 2,00 oran koşulu, korner/kart/oyuncu doğruluğu bu gol testinden çıkarılamaz.

Manuel arama ve belirsiz eşleşmeler, seçili kapsam, ileri tarih, tek maç/üçten fazla aday, liste değişimi, kupon sınırları, fiyat eskimesi/değişimi, kaynak tekrar okuma, korner bağımlılığı ve son beş eksik/sıfır ayrımı test edilir. 111 otomatik test, TypeScript, üretim derlemesi ve dört manuel adaylı sunucu render kontrolü geçti. Yönetilen önizleme bu turda da `relay could not open browser port 4173: timed out waiting for relay readiness` hatası verdi; gerçek tarayıcı/mobil etkileşimi doğrulanamadı. Resmî İddaa bültenine doğrudan bağlantı denemesi `CONNECT tunnel failed, response 403` ile ortam ağında engellendi. Gerçek sağlayıcı bağlantısı otomatik sentetik API testleriyle doğrulanmış sayılmaz.

Kullanıcıdaki Portekiz–Danimarka ekranında son beş maçın ilk yarı kart verileri doğrulanamıyordu. İnceleme, yalnız maç anlatımını okuyan ve devre başlangıcı işaretlerini zorunlu tutan ayrıştırıcının ESPN'in ayrıca sunduğu `keyEvents` listesini kullanmadığını ortaya çıkardı.

## Düzeltilen sorunlar

- Kart olayları listesi, devre ve takım kimliğiyle okunur; tam maç kart toplamlarıyla uzlaştırılır. Açık futbol saati, dönem alanı yoksa devreyi belirleyebilir; 45+ uzatmaları ilk yarıda kalır. Uzun olay kimlikleri kabul edilir.
- Eksik olay, kart toplamı çelişkisi, ikinci sarı sayım belirsizliği ve gerçek veri olmayan sıfırlar ayrı nedenlerle gösterilir. Kaynakta olmayan kart veya yüzde üretilmez.
- Son beş maç kuralı korunur. Eksik kayıt daha eski maçla değiştirilmez. İndirme dosyası doğrulama yöntemi ve nedenlerini de içerir.
- Kart kayıtlarını yeniden kontrol etme, altı saatlik eski kaynak önbelleğini atlar. Maçın tarihi veya takım bilgisi değişirse eski maçın verisi gösterilmez.
- Canlı analiz, maç öncesindeki takım gücü gol hızlarını korur. Maç başladı diye farklı bir temel modele geçilmez. Kalan süre hesabı hâlâ bağımsız Poisson varsayımına dayanır.
- Oturum geçersizleşince kişisel kayıtlar, düzenleme pencereleri ve kuponlar temizlenir. Geç yanıtlar eski kişisel verileri yeniden ekleyemez.

## Kontrol kapsamı

### Kupon üretimi ve takım üstünlüğü

Maça özel öneriler dört pazar ailesinin en yüksek olasılıklı seçimlerinden üç alternatif gösterir. Günlük kupon üreticisi Türkiye günündeki başlamamış maçlarda doğrulanmış İddaa fiyatlarını tarar, aynı maçtan yalnız bir tercih kullanır ve 1–3 maçlı, toplam oranı en az 2,00 olan en yüksek model olasılıklı üç farklı kuponu döndürür. Sonuçlar erişilen organizasyonlar ve 60 saniyelik fiyat tazeliğiyle sınırlıdır; bahis yoğunluğu ölçümü yoktur. Aktarımda oran ve model yeniden okunur. Mevcut kuponun değiştirilmesi açıkça seçilir; üç ayrı maç analiz alanlarından bağımsız olarak hesaplanıp takip edilebilir.

Korner/kart üstünlüğünde mevcut takım dağılımları karşılaştırılır. Lig modeli yoksa son beş maçın doğrulanmış takım/rakip adetleriyle deneysel Poisson yedeği kullanılır. Eksik ilk yarı takım korneri, tam maç toplamından türetilmez. Sarı ve kırmızı birer karttır; İddaa kart puanıyla eşlenmez. Bu karşılaştırmalar canlı sayılara koşullanmaz ve otomatik kuponlara alınmaz.

Yeni testler kupon aramasını 25 farklı sentetik veri kümesindeki bütün kombinasyonlarla karşılaştırır. Fiyat eskimesi, fiyat değişimi, eksik pazar, 2,00 sınırı, tarih geçişi, aynı maçın tekrarı, üç maçın aktarımı/takip şeması ve korner/kart takım yönü ayrıca sınanır. Sentetik kupon fiyatları gerçek İddaa fiyatı olarak sunulmaz.

`scripts/evaluate-card-comparison.mjs` altı ligden 2025/26 kart verileriyle kronolojik test üretir; her tahminde aynı günün ve sonraki günlerin sonuçları dışarıda kalır. 1.769 tahminde en olası sonuç isabeti %45,85; çok sınıflı Brier 0,63606, lig frekansı baz çizgisi 0,64616 bulunmuştur. Kaynak dosyalarının SHA-256 özetleri `public/card-comparison-validation.json` içindedir. Bu rapor son beş maç yedeğini, ilk yarı kornerini, kupon kârlılığını veya gerçek İddaa fiyat erişimini doğrulamaz.

Oyuncu isabetli şut bölümü her takımın maç öncesindeki son beş tamamlanmış karşılaşmasını turnuvalar arasında birleştirir. Oyuncular bu penceredeki toplam isabetli şutlarına göre sıralanır; ilk 11 doğrulanmışsa tahmin adayları bu kadroya daraltılır. Her oyuncuda beş maçın bağlantısı, isabet ve dakika kaydı; 1+, 2+ ve 3+ Poisson kuyruk olasılıkları gösterilir. Eksik maç veya oynadığı bilinen oyuncunun eksik şut/süre kaydı sıfır sayılmaz, eski maçla doldurulmaz. En az üç görünüm/150 dakika ve beş takım maçının tamamının bulunması gerekir. Uzatmaya giden maçların 120 dakikalık toplamları 90 dakikalık veri gibi kullanılmaz.

Oyuncu beklenen değeri `(isabet + 0,5) / (dakika + 90) × ortalama dakika` olarak korunmuştur. Sabit önkabul ve oynama süresine koşullu Poisson varsayımı arayüzde açıklanır. Yeni testler 2+/3+ formüllerini, sıfır/eksik ayrımını, sıralamayı, ilk 11 filtresini, uzatma saati ayrıştırmayı ve her iki takımın API aktarımını denetler. Bunlar gerçek oyuncularda kalibrasyon veya tahmin başarısı ölçümü değildir.

Testler kart kaynaklarını, son beş maç sırasını, API uçtan uca veri aktarımını, tekrar okuma/önbelleği, maç ve pazar eşleştirmesini, oran eskimesini, gol dağılımlarını, yarı/maç ortak olaylarını, kupon bağımlılıklarını, gelecekteki veri sızıntısını ve kişisel kayıt erişimini kapsar. TypeScript ve üretim derlemesi ayrıca çalıştırılır. Sentetik test verileri gerçek Portekiz/Danimarka sonuçları olarak sunulmaz.

Altı liglik 2024/25 seçim ve 2025/26 ayrı test çalışması tekrar üretildi; tüm veri dosyası özetleri ve raporlanan metrikler önceki raporla aynı çıktı. Bu doğrulama ilk yarı kart modeli için başarı iddiası değildir.

StatsBomb Open Data'nın sabit kaynak sürümündeki 51 Euro 2024 maçının olay kayıtları ayrıca incelendi: 49 kullanılabilir ilk yarı kart toplamı ve iki belirsiz ikinci sarı kaydı. Takım başına tam beş geçmiş karşılaşma kuralıyla sadece bir tahmin üretilebildi. Bu örneklem genel başarı veya kalibrasyon iddiasına yetmez. Kaynak özetleri `public/statsbomb-card-audit.json`, yeniden üretim betiği `scripts/audit-statsbomb-cards.py` içindedir.

## Kalan sınırlar

Bu çalışma ortamında ESPN ve İddaa'ya doğrudan bağlantı ağ politikasıyla engellidir. Kullanıcının ekranındaki her gerçek maçın sağlayıcı yanıtı burada yeniden alınamadı; o maçların tamamı doğrulandı denemez. Kaynağı eksik veya belirsiz olan satırlar açıklamasıyla eksik kalır.

Tarayıcı başlatma aracı `the gaas-browser node_repl sandbox cannot be disabled`, yönetilen önizleme de `relay ... timed out waiting for relay readiness` hatası verdi. Görsel masaüstü/telefon etkileşimleri doğrulanamadı. Bu sınırlama otomatik kod/API testlerinin veya derlemenin geçtiği bilgisinden ayrıdır.

İddaa'nın resmî ilk yarı kart kuralı sarı=1, kırmızı=2 der. Modeldeki mevcut kart adediyle bu pazar eşit varsayılmaz. Gelecekteki futbol sonuçları için kesinlik veya kazanç garantisi yoktur.
