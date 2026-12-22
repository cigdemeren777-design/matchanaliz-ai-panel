# Otomatik korner ve kart analizi

Korner/kart bölümündeki istatistik seçicisi, manuel çizgi alanı ve elle veri girişi kaldırıldı. Tek geçmiş isteği paylaşılır; maç kartı, ilk yarı kartı, maç korneri ve ilk yarı korneri aynı anda hesaplanır. Her bölüm beklenen toplam, alt/üst yüzdeleri ve otomatik merkez çizgisini gösterir. Kanıtlar ve kaynak kayıtları açılabilir; eksik veri sıfır sayılmaz.

Merkez çizgisi gösterilen satırlar arasında alt ve üst yüzdelerinin birbirine en yakın olduğu satırdır. En yüksek yüzdeyi verecek aşırı geniş sınırı seçmek, kârlılık veya kalibrasyon iddia etmek için kullanılmaz. Eşitlikte sabit artan çizgi sırası korunur.

Sadece doğru takımlar/saha yönü ve başlangıç saatiyle eşleşen, açık ve güncel maç öncesi İddaa korner fiyatları gerçek çizgilere kaynak olur. Eski, kapalı, çelişkili veya başka maça ait fiyatlar kullanılmaz; canlı fiyatlarla maç öncesi geçmiş model birleştirilmez. Bu veriler yoksa satırlar açıkça istatistik analizi için örnek çizgiler diye etiketlenir. Kart adedi ve İddaa kart puanı farklı olduğundan kart pazarları aynı modelmiş gibi fiyatlandırılmaz.

Hesaplama yöntemleri korunur: lig dağılımı mevcutsa negatif binom; son beş korner/ESPN toplamları için mevcut deneysel Poisson. Yeterli geçmiş yoksa yüzde yerine veri yetersizliği gösterilir. Manuel sayı girmeyi gerektiren yedek akış kaldırılmıştır.

Doğrulama: 241/241 otomatik test, TypeScript ve üretim derlemesi. Dört yeni regresyon; tamamlayıcı/monoton olasılıklar ve merkez seçimi, güncel eşleşmiş çizgi kuralları, dört panelde manuel alan olmaması, gerçek veri biçimindeki kayıtlarla dört otomatik tahmin. Son kaynak tablo düzeninden sonra bu dört kontrol tekrar geçti. Bu sürümde canlı sağlayıcı, fiziksel telefon ve gerçek tarayıcı etkileşimi ayrıca doğrulanmadı. Kilitli geçmiş tahminler ve model katsayıları değiştirilmedi.
