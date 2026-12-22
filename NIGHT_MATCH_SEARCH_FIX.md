# Gece maçlarının bulunması ve gece modu araması

Kök nedenler: Meksika/Mexico ve Jamaika/Jamaica arama eşanlamları eksikti. ESPN milli takım kaynağı kesildiğinde eski tarihli yedek yalnız Kanada–Guatemala'yı içeriyordu ve kısa süre sonra tamamen bitiyordu. Gece modu kupon bölümünde takım adı girişi yoktu. TSİ gece aralığı hesabında bu örnek için bir hata bulunmadı.

CONCACAF'ın resmî Kasım programı https://www.concacaf.com/competitions/nations-league/news/2026-27-concacaf-nations-league-november-schedule-confirmed 17 Kasım 2026 web araştırmasıyla okundu. Programdaki 32 fikstür yapılandırılmış tarihli yedek olarak eklendi; ilk saat ET (UTC−05) alınarak UTC'ye çevrildi. Meksika–Jamaika 17 Kasım 21.30 ET = 18 Kasım 02.30 UTC = 05.30 TSİ. Saha koşulu açık olmayan kayıtta tarafsızlık uydurulmadı. Ayrıntılı veri yoksa fikstür göstermek tahmin üretme onayı değildir.

Canlı ESPN veri yolu bir gün geri/90 gün ileri UTC aralığı sorgular. Erişim başarısız/boş ise yalnız belgelenmiş CONCACAF penceresi yedeklenir. Başarılı fakat kısmi sağlayıcı listesinde eksik kalan resmî program kayıtları da etiketlenerek eklenir. Aynı yönlü maç için yakındaki açık sağlayıcı kaydı varsa (iptal/çelişki/yeni saat dahil) takvimle değiştirilmez. Yedek, maç başına başlangıç +6 saatte sona erer; canlı bülten veya güncel oran diye sunulmaz. İddaa JSON uç noktası bu ortamda ağ tüneli 403 hatası verdi; canlı veriyle uçtan uca doğrulama iddiası yoktur.

Gece kupon moduna takım/maç alanı, arama düğmesi ve tarih/organizasyonlu aday listesi eklendi. Seçim adları ve tarihi alana taşır. Boş alan tüm geceyi, dolu alan yalnız eşleşen gece maçlarını tarar. Gece dışı/başlamış/başka tarihli maçlar dışarıda kalır. Aday araması model geçmişini filtrelemez. Arama değişikliği sonuçları geçersizleştirir; aktarım izinli kimliklerle sınırlı kalır. Mevcut manuel ve günlük modlar korunur.

Regresyonlar: Türkçe/İngilizce ülke adları ve milli/genç/kadın takım ayrımı; resmî Meksika–Jamaika saati; yedek bitişi; UTC sınırı ve iptal; gece araması ve liste dışı seçim engeli; SSR arama alanı; gerçek bileşen olay işleyicisi kontrollü hook testiyle arama değişirken bekleyen aktarımın reddi. Bu kontroller canlı sağlayıcı veya fiziksel mobil uygulama testi değildir.

Teslim kontrolü: 248/248 otomatik test, TypeScript ve üretim derlemesi geçti. Ana kuponun kişisel düzenlemelerini koruyan eski aktarım testleri de geçti. Önceki 1.000 kilitli tahmin, sonuç arşivi ve kulüp önselinin hashleri korundu. Bu sürüm için etkileşimli gerçek tarayıcı ölçümü yapılmadı.
