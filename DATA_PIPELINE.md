# Kalıcı kaynak verisi: ilk uygulama

20 Kasım 2026. Kaynak toplama/depolama ve kapsam ölçümü için ilk aşama. Tüm kaynak boşluklarının kapandığı, başka sağlayıcı bağlandığı veya yeni tahmin başarısı kanıtlandığı anlamına gelmez.

## İşleyen akış

- Worker, mevcut D1 `DB` bağlamını her HTTP isteğine ayrı taşır. Kullanıcı çalışma alanı ve kilitli tahmin tabloları değişmez.
- Kart/korner ve oyuncu API'leri önce güncel kalıcı kaynak yanıtını kullanabilir; yoksa sağlayıcıya gider. İstek içi açık bağlantılar başka Worker isteğine taşınmaz. Kalıcı önbellekte yalnız okunmuş ve küçültülmüş kamusal veri bulunur.
- Kadınlar ve uluslararası fikstür API'lerinin ESPN yanıtları da saklanır. Organize kaynak kodu ve tam sorgu yolu anahtara dahildir; kadın ve erkek verileri birleşmez.
- Sağlayıcıdan alınan ham yanıt ile ayrıştırılmış maç kanıtı ayrıdır. Ayrıştırılmış kayıt, program ve özet kimliği/tarihi/takım yönü tutarlı olduğunda yazılır. Kart/korner veya oyuncu alanının boş olması sıfır sayılmaz; alan bazında kapsam gösterilir.
- Analiz ekranındaki “Veri deposu ve geçmişi tamamlama” alanı gerçek depo sayılarını okur. “Seçili maçların geçmişini tamamla”, yalnız seçili en fazla iki analiz maçının mevcut kart/korner ve oyuncu API'lerini sırayla tarar. Kupon listesi veya kilitli tahminler değişmez.
- Kaynak hataları 30 saniyeden 15 dakikaya kadar artan beklemeyle yeniden denenir. Manuel yenileme bu beklemeyi aşmaz. Kaynak yeniden yanıt verdiğinde bekleme kaydı temizlenir.

## Eski verinin sınırları

Bir kaynak hatasında, en fazla 90 günlük saklama süresi içinde bulunan ve tamamlandığı doğrulanan maç özeti kullanılabilir. Eski program listesi, devam eden maç, açıklanmamış kadro veya oran geri getirilmez. Kullanılan tarihsel yanıtın kaynak gözlem zamanı arayüzde korunur. Eski yanıt bellek önbelleğine yeniymiş gibi yazılmaz.

Oranlar kalıcı kaynak yanıtından çıkarılır. Mevcut bellekteki oran karşılaştırmasında da gerçek gözlem zamanı korunur; önbellek okuması fiyatı tazeleştirmez. Geçmiş yanıttan güncel fiyat üretilmez.

Kaynak yanıtı başına 750 KB sınırı, 90 gün saklama ve yaklaşık 50 MB toplam önbellek hedefi vardır. Temizlik sınırlı gruplarla yalnız yeni kaynak tablolarında yapılır. Ayrıştırılmış kamusal maç kayıtları en son gözlenen 10.000 kayıtla sınırlıdır. Bunlar kullanıcıların 1.000 kilitli tahmini değildir. Bilinçli boyut sınırları nedeniyle “kalıcı”, sunucu yeniden başlatmalarından bağımsız saklama demektir; sınırsız arşiv değildir.

## Veri tabanı

`0003_crazy_kang.sql` yalnız üç yeni tablo ve indekslerini oluşturur:

- `matchanaliz_source_snapshots`: kamusal kaynak yanıtları ve özgün gözlem/geçerlilik zamanları.
- `matchanaliz_source_failures`: kaynak durumu ve kontrollü yeniden deneme zamanı. Hata gövdesi, gizli başlık veya istisna mesajı yazılmaz.
- `matchanaliz_source_matches`: kimliği doğrulanmış tamamlanmış maçların alan bazında ayrıştırılmış kanıtı ve ayrıştırıcı sürümü.

Eski SQL dosyaları ve uygulanmış şemalar değiştirilmedi. Kayıt, kupon ve çalışma alanı tablolarına veri taşıma/güncelleme yok. Depo sorunu gerçek sağlayıcı yanıtının gösterilmesini engellemez; kayıt başarısızlığı ayrıca bildirilir.

## Doğrulama

293/293 tam test, TypeScript ve üretim derlemesi geçti. Yeni 8 test gerçek SQLite üzerinde yeni göçü çalıştırır: soğuk Worker yeniden kullanımı, tam zaman korunması, hatada tamamlanmış geçmiş, program/kadro geri getirmeme, bekleme/iyileşme, kimlik doğrulama, NULL ayrımı, kadın/erkek ayrımı, saklama süresi ve iki analiz API'sinin aynı kaydı depodan kullanması sınanır. Kullanıcı tablosundaki kontrol kaydı değişmez.

Tarihsel yakalanmış ESPN test verisinde 28 saha oyuncusu gözlemi tek maç olarak kaydedilir; bu veri üretim deposuna yüklenmez ve tek maç beş maç tahmini olarak sunulmaz. Gerçek maç kapsamı yalnız üretim verisiyle ölçülür. Yerel Wrangler D1 göçleri ayrıca uygulandı.

Mevcut 1X2 performans ekranına organizasyon filtresi eklendi; Brier, log loss, isabet ve kalibrasyon mevcut uygun sonuç kayıtlarından hesaplanır. Yeni başarı oranı veya kart/korner/oyuncu kalibrasyonu uydurulmadı.

## Devam eden kapsam

Bu aşama analiz açıldığında ve seçili maç tarandığında veri toplar. Zamanlanmış arka plan görevi, yeni ücretli kaynak veya abonelik etkinleştirilmedi. Kaynak erişimi engelliyse veya istatistik sunulmuyorsa depo onu üretmez; panel gerçekten yazılan veri sayısını gösterir. Güncel gece maçlarının tam son-beş kapsamı ve gerçek mobil uçtan uca doğrulama hâlâ ayrıca ölçülmelidir. Sonraki iş, üretim kapsamını gözleyip eksik alanları sağlayıcı bazında tamamlamak ve yeterli ileri sonuç biriktiğinde pazar/organizasyon bazında ölçümü genişletmektir.
