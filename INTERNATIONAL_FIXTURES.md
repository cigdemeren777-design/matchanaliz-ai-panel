# Milli takım fikstür kapsamı

CONCACAF Uluslar Ligi ve Gold Cup, hazırlık maçları, Dünya Kupası ve altı konfederasyonun Dünya Kupası eleme fikstürleri milli takım organizasyon listesine eklendi. Bunlar kulüp liglerinin open-matchday dosyalarıymış gibi okunmaz; sunucudaki izinli ESPN organizasyon kodları üzerinden alınır. Ocak–Haziran döneminde kulüp sezon başlangıcı yerine takvim yılı kullanılır.

Canada/Kanada ve Guatemala/Guatemela/Guetemala eşleşmeleri eklendi. Kanada–Guatemala resmi kaydı 16 Kasım 2026 20:00 EST, yani 17 Kasım 2026 01:00 UTC / 04:00 TSİ'dir. Dolayısıyla 16 Kasım TSİ “bugün” listesinde olması beklenmez. Maç araması, haftalık görünüm ve yeni “Gece · 00–06” filtresi kullanılabilir. Kupon üretiminde de ayrı “Gece maçları” kaynağı bulunur. Saat 06.00'dan önce mevcut, daha sonra sıradaki gece seçilir; başlamış karşılaşmalar bu kapsama alınmaz.

Birincil kaynaklar: https://www.canadasoccer.com/match/6748/ ve https://news.canadasoccer.com/canmnt-to-face-guatemala-in-202627-concacaf-nations-league-quarterfinals . Her iki kaynak 16 Kasım'da web araştırma aracıyla okundu. Canlı ESPN ham uç noktasının ortam erişimi daha önce engellenmişti; yeni adaptör gerçek canlı yanıtla doğrulandı diye sunulmaz.

ESPN başarısız veya boş dönerse CONCACAF için 17 Kasım'da kontrol edilen resmî Kasım programındaki 32 fikstür, açıkça tarihli ve canlı olmayan kısmi kayıt olarak kullanılabilir. Meksika–Jamaika kaydı 18 Kasım 2026 02.30 UTC / 05.30 TSİ'dir. Yedek kayıtlar maç başına başlangıçtan altı saat sonra sona erer; skor ve oran üretilmez. Başarılı sağlayıcının açık iptal/çelişki kayıtları eski takvimle yeniden canlandırılmaz. Diğer organizasyonların kaynak hataları örtülmez. ESPN sorgusu mevcut UTC gününden bir gün önce başlayıp ileri 90 günü kapsar; gece yarısı karşılaşmaları sorgu dışında kalmaz.

Meksika/Mexico, Jamaika/Jamaica ve ilgili bölge adları eşleştirmeye eklendi. Gece kupon modunda takım/maç arama vardır. Boş arama tüm geceyi; dolu arama yalnız eşleşen maçları tarar. Ad/tarih seçimi kupon hesabında ve aktarımdaki kapsam kontrolünde korunur. Arama geçmiş maçları model girdisinden silmez; değişiklik eski sonuçları ve bekleyen aktarımı geçersizleştirir.

Yeni sürümde doğrulanmış normal süre geçmişi yeterli olan ve saha bilgisi bilinen milli takımlar için ayrı deneysel Poisson modeli kullanılabilir. Kanada–Guatemala örneği hesaplanır. Veri yetersiz, eski veya saha bilgisi belirsizse tahmin üretilmez. Yalnız maç geneli gol/skor pazarları desteklenir; devre, korner, kart ve oyuncu istatistiği bu arşivden türetilmez. Canlı milli takım modeli ve otomatik sonuç takibi bağlı değildir. Uzatma/penaltı dahil olabilecek final skorları normal süre sonucu gibi aktarılmaz. Hiçbir sabit tahmin veya mevcut 1.000 ileri kayıt değiştirilmedi.

Veri yapımı, 90 dakika ayrıştırması ve kapsam sınırlamaları `NATIONAL_HISTORY_PROVENANCE.md`; sabit parametreli kronolojik tanısal karşılaştırma `NATIONAL_MODEL_VALIDATION.md` içinde açıklanır. Bu değerlendirme kalibrasyon veya kârlılık kanıtı değildir. Gerçek İddaa oranı bulunmayan tahmin otomatik oynanabilir kupon sayılmaz.

Yeni testler takım yönü, Türkçe/İngilizce/yanlış yazılmış adlar, TSİ tarih farkı, belirsiz/iptal/çelişkili kayıtlar, kaynak geri dönüşünün süresi ve keyfi kaynak/yıl reddini kapsar.
