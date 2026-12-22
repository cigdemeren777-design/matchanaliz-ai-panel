# İddaa kaynak alanları: kanıt ve çalışma sözleşmesi

Bu belge, resmî oyun kuralı ile web bültenindeki teknik alanların yorumunu ayırır. Alan adlarının kısa olması veya belirli değerlerin sık görülmesi, tek başına resmî şema kanıtı değildir.

## Kanıt durumu

| Konu | Doğrulanan bilgi | Sınır |
|---|---|---|
| MBS iş kuralı | Resmî yardım, kupondaki maç/oyun sayısının seçilenlerin en yüksek MBS değerini sağlaması gerektiğini açıklar. | Belge `mbc` JSON alanını adlandırmaz. |
| Kanal farkları | Resmî Kral Fırsatlar açıklamasında iddaa.com/bayilere özel düşük MBS ve yüksek oran bulunabilir. | `odd`, `wodd` veya diğer ham alanların hangi kanala ait olduğunu eşleştirmez. |
| Etkinlik `mbc` | Ayrı üçüncü taraf ayrıştırıcılarda MBS olarak kullanılır. | Birincil teknik belge veya güncel resmî ön yüz koduyla alan eşleştirmesi doğrulanamadı. |
| Pazar `mbc` | Üçüncü taraf kaynaklarda etkinlik MBS'sinden ayrı saklanır; tarihsel resmî bültenler pazara özgü MBS istisnaları bulunduğunu gösterir. | Tarihsel istisna güncel kurala veya ham alanın anlamına otomatik genellenmez. |
| Pazar/sonuç `s` | Uygulama ihtiyaten sayısal `1` durumunu kabul eder. | Gerçek kapalı pazar örneği ve resmî enum görülmedi; `1=açık` resmî doğrulama iddiası değildir. |

Resmî kaynaklar:

- [MBS açıklaması](https://www.iddaa.com/yardim/detay/mbs-nedir-en-az-kac-tane-mac-isaretlemek-gerekir-226)
- [Kral Fırsatlar](https://www.iddaa.com/yardim/detay/kral-taci-ikonu-ne-anlama-gelir-13328)
- [Tarihsel bülten: 30 Kasım 2021](https://www.iddaa.com/dosyalar/bayimalzemeleri/30-11-2021-Bulten.pdf)

Destekleyici fakat resmî olmayan örnek: [iddaa-lab ayrıştırıcısı](https://github.com/batuhanlgn/iddaa-lab/blob/79013571ab9bb85cc71f428ece68a43820b41774/backend/app/sources/iddaa.py), etkinlik ve pazar `mbc` değerlerini ayrı taşır. Bu kaynak birincil sözleşme yerine kullanılmaz.

## Uygulanan ihtiyat sözleşmesi

- Etkinlik `mbc` ve pazar `mbc` ayrı tutulur. Pozitif, güvenli tam sayı değerler korunur; dört gibi ürünün üç maç sınırından büyük bilinen değerler kaybolmaz.
- Ham pazar alanı yoksa bilinen etkinlik kısıtı kullanılabilir. Pazar alanı açıkça geçersiz veya `null` ise etkinlik kısıtına sessizce geri dönülmez.
- Etkinlik kısıtı bilinmiyorsa yalnız pazar alanının varlığı onu doğrulanmış yapmaz; etkin kupon kısıtı `null` kalır.
- `quoteMinimumSelections(snapshot, marketId)`, aynı kotasyona ait bilinen etkinlik ve pazar kısıtlarının en yükseğini döndürür. Aynı seçim birden çok kayıtta varsa daha yüksek kısıt korunur; kayıtlardan biri geçersizse sonuç bilinmeyen kalır.
- Bu ihtiyatlı en-yüksek yaklaşım, gerçek kanala/pazara özgü daha düşük bir MBS fırsatını kullanmayabilir. Ama doğrulanmamış bir düşürmeyi yaparak uygunsuz kupon önermez.
- Fiyat tazeliği ve çelişkili fiyat kontrolü `quoteFor` ile ayrıca yapılır. Bir fiyatın listelenebilmesi, minimum maç kısıtının doğrulandığı veya kuponun bahis sitesinde kabul edileceği anlamına gelmez.
- `s` yoksa açık pazar kabul edilmez; açıkça `1` dışında değerler kotasyondan çıkarılır. `odd` korunur, `wodd` anlamı doğrulanmadan fiyat değişmez.

## Kesin teknik doğrulama için gereken kanıt

Güncel resmî web/mobil ön yüzünün bu alanları kullandığı kod veya aynı anda alınmış kimliksiz resmî ekran ve ham yanıt karşılaştırması gerekir. Özellikle farklı MBS'li seçimler ve gerçekten kapalı/açık pazar geçişleri izlenmelidir. Hesaba giriş veya gerçek bahis gönderimi bu salt veri doğrulaması için gerekli değildir.

Bu araştırma ortamında doğrudan resmî alan adlarına bağlantı CONNECT 403 ile engellendi; araştırma aracı resmî yardım metnini okuyabildi, ancak ham sportsbook yanıtını ve ön yüz scriptlerini sağlayamadı. Dolayısıyla bu belge alan yorumlarını resmî doğrulama yapılmış gibi yükseltmez.
