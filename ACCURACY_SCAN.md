# Kilitli tahmin isabet taraması

20 Kasım 2026. Menüdeki “İsabet taraması” bölümü tek düğme ve iki yüzde içerir.

- Kupon isabeti: Bütün seçimleri değerlendirilebilen takip kuponlarından tam isabet edenlerin oranı.
- Modelin ölçülen isabeti: Takipteki kuponlar ve 1.000 maçlık sabit ileri tahmin arşivindeki tekil seçimlerin gerçekleşmiş isabeti.

Her yüzde `doğru / (doğru + yanlış)` hesabıdır. Bekleyen, desteklenmeyen, çelişkili veya doğrulanamayan kayıtlar paydada değildir. Veri yokken `—`, gerçek sıfır veya yüzde yüz isabette `%0` veya `%100` gösterilir. Bunlar model olasılığı ya da gelecekteki başarı garantisi değildir.

## Tarama kapsamı ve güvenilirlik

Kişisel kuponlar oturum sahibine göre sayfalanır; mevcut kupon listesindeki 50 görüntüleme sınırı taramaya uygulanmaz. Kuponların tamamı sonuçlanmadan kupon isabet yüzdesine alınmaz. Aynı maç/pazar birkaç kuponda bulunsa da model seçim isabetinde bir kez sayılır. Farklı alternatif seçimler bağımsız maç sayısı olarak sunulmaz; sayım birimi tekil seçimdir. Çelişen sonuçlar değerlendirme dışında kalır.

İlk 500 ileri kayıt ile günlük serinin 500 kaydı, kaynak hash'leri doğrulanarak üretilen salt okunur `accuracy-manifest.json` ile taranır. `scripts/build-accuracy-manifest.mjs` yalnız bu küçük türevi üretir; asıl dosyalara yazmaz. Eski tahminler güncel modelle yeniden hesaplanmaz. Geçmiş replay, alternatif model kopyaları, aynı 500 maçın tahmin turları ve kullanıcı tarafından bildirilen gerçek kupon kazançları genel paydayı şişirmez.

Sonuçlar, kaynak programındaki takım yönü, gün, bilinen kesin başlangıç ve maç kimliği kontrollerinden geçer. Yeniden kullanılan kimlik, tarih değişikliği, belirsiz eşleşme veya çelişen kaynak satırı doğru seçim gibi sayılmaz. Tam maç skoru, ilk yarı skoru ve korner alanları ayrı değerlendirilir. Eksik ilk yarı/korner sıfır değildir; kart puanı kart adediyle eşitlenmez. Kupon kaydındaki hazır `hit`/`won` işaretine körü körüne güvenilmez; sabit seçim, bulunan skor üzerinden tekrar değerlendirilir.

Önceden iki farklı kaynakla doğrulanmış 48 ileri sonuç erişim kesintisinde kullanılabilir. Kişisel takipte sunucu tarafından saklanmış tarihsel skorlar, yalnız yeni kaynağa ulaşılamadığında tekrar hesaplanabilir; kaynak açık bir kimlik/tarih çelişkisi verdiğinde eski sonuçla geçersiz kılınmaz.

Bu bölüm paneldeki kilitli kayıtların performansıdır. Gerçek İddaa hesabına giriş yapmaz, oynanmış bahisleri veya kâr/ROI'yi doğrulamaz. İlk test modeli ve daha sonraki model sürümlerinin kayıtları kapsamda olduğundan yüzde, yalnız en son modelin bağımsız ileri testi olarak yorumlanamaz.

## Uygulama

`POST /api/prediction-accuracy` küçük sayfalar döndürür. Kişisel kupon sayfaları oturum ve aynı kaynak denetimi ister; genel sabit model arşivi ziyaretçilere de açıktır. Özel kayıtlar başka kullanıcıya açılmaz. Tarama başlangıcı sabittir; tarama sırasında sonradan eklenen kuponlar bir sonraki taramaya kalır. Oturum değişikliği ve iptal edilen taramanın geç yanıtı, sonuçları karıştırmaz. Sonuçlar yalnız bütün sayfalar tamamlandığında yenilenir; hatada kısmi tarama tamamlanmış gösterilmez.

Kupon, olasılık, model sürümü, kilitli tercih veya sonuç tablosuna yazma yapılmaz. Veri tabanı göçü yoktur. Kaynak erişim sorunu yaşanırsa alınamayanlar yanlış sayılmaz; ekranda kısa bir not çıkar.

## Kontroller

301/301 tam test, TypeScript ve üretim derlemesi geçti. Yeni sekiz regresyon; gerçek SQLite ile 61 kişisel kuponun tamamına erişim ve kullanıcı ayrımı, kaynak/tarama zamanı kontrolleri, değişmez kayıtlar, boş payda, sıfır/yüz isabet, tekrar/çelişki, ilk yarı ve korner eksiklikleri, 1.000 kaydın tamamı, 48 doğrulanmış skor ve tarih değişikliği durumlarını kapsar.

Beş korunan dosyanın SHA-256 değerleri v59 ile aynıdır. Önizleme tarayıcı aktarımı `relay could not open browser port 4173` hatası verdi; gerçek tarayıcı/mobil uçtan uca ölçümü yapılmış sayılmaz. Otomatik test sayısı futbol isabet oranı değildir.
