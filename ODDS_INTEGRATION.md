# İddaa oran bağlantısı

Kaynak, İddaa'nın web bülteninin kullandığı `https://sportsbookv2.iddaa.com/sportsbook/` adresidir. Başka bir şirketin oranı İddaa etiketiyle gösterilmez. Hiçbir fiyat model olasılığından türetilmez.

## Veri akışı

- `/api/iddaa-odds` yalnız takım adları ve başlama saati kabul eder; çağrılacak alan adı veya adres kullanıcı girdisinden alınmaz.
- Maç öncesi bülten `events?st=1&type=0&version=0`, canlı bülten `events?st=1&type=1&version=0` üzerinden okunur.
- Futbol, iki takımın yönü ve başlama saati kontrol edilir. Beş dakikadan fazla saat farkı veya birden çok aday varsa eşleştirme yapılmaz. `il` bayrağı canlı maç kanıtı olarak kullanılmaz.
- Eşleşen etkinliğin `event/{id}` detayı, korner/kart/oyuncu gibi ilave pazarlar için okunur. Etkinlik kimliği ve takımları tekrar kontrol edilir. Detay isteği başarısızsa veya doğrulanmış maç detayında pazar alanı eksikse güncel bülten kullanılır. Geçerli detay listesi bir pazarı kaldırdığında bültendeki eski oran kullanılmaz.
- Pazar adları `get_market_config` yanıtından okunur. Belgelenmiş pazar eşleşmeleri ve açık sonuç adları dışındaki seçenekler model seçimine otomatik bağlanmaz; kaynak listesinden görülebilir.
- Canlı fiyatlar yalnız canlı pazar ad alanından alınır. Maç başladıktan sonra maç öncesi fiyatına geri dönülmez.
- API anahtarı veya üye hesabı kullanılmaz. Bahis gönderme, ödeme ve hesap işlemi yapılmaz.

## Güncellik ve kapsam

Sayfa görünürken canlıda 15, maç öncesinde 30 saniyede bir kontrol vardır. Sunucu tamamlanmış bülten ve detay yanıtlarını kısa süre saklar. Önbellekten okunan oran ilk alınma saatini korur. Bir dakikadan eski oranlar fiyat olarak gösterilmez. Sekmeye dönüşte yenileme yapılır.

Gösterilen saat, yanıtın alınma saatidir; sağlayıcının oranı son değiştirdiği zaman olarak sunulmaz. Ağ hatasında fiyat uydurulmaz. Oranı 1 veya daha düşük olan, açıkça askıya alınmış veya geçersiz seçimler çıkarılır. Kaynakta sayısal durum kodlarının anlamı doğrulanmadığı için bir fiyatın bulunması pazarın hâlen açık olduğu garantisi olarak gösterilmez.

İddaa'nın kart ödeme kuralı, modelin sarı+kırmızı kart adediyle aynı olmayabilir. Bu nedenle kart pazarları kaynak listesindedir; aynı çizgideki model kart yüzdesine otomatik eşleştirilmez. Ayrı seçim fiyatları çarpılarak resmî kupon toplam oranı üretilmez.

## Doğrulama sınırı

Geliştirme ortamının alan adı politikası gerçek `sportsbookv2.iddaa.com` bağlantısını HTTP CONNECT 403 ile engelledi. Kullanıcı ortam ayarına erişemediğini bildirdi. Doğrudan güncel bülten ve CORS kapsamı bu ortamda doğrulanamadı; uygulama erişilemeyen kaynağı açık bir durum mesajıyla ele alır.

Şema ve pazar kodları için kamusal teknik referans: `https://github.com/batuhanlgn/iddaa-lab` deposundaki İddaa kaynak tanımları. Referans, canlı erişimin başarılı olduğuna dair kanıt sayılmadı. Çevrimdışı testler yanlış maç, dönem/çizgi eşleşmesi, canlı/maç öncesi ayrımı, askıdaki fiyatlar, eski fiyatlar, kısmi veri ve önbellek saatini kontrol eder.

Yayımdaki kullanımda bağlantı alınamıyorsa resmî bülten bağlantısı kullanılabilir. Bu durumda bütün bahislerde canlı fiyat erişimi sağlanmış sayılmaz.
