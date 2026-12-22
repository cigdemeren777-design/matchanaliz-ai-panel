# Milli takım ayrıntıları: kaynak ve tekrar denetimi

## Kanıtlanan kod hataları

1. `international-catalog` CONCACAF ve diğer milli takım organizasyonlarını fikstür aramasında tanıyordu; `espnLeagues` ayrıntı izin listesinde bunlar yoktu. Hem istemci hem kart/korner ve oyuncu API'leri istek yapmadan bu organizasyonları reddediyordu. Aynı izinli katalog artık ayrıntı servislerinde de kullanılır.
2. Milli takım son maçlarını farklı organizasyonlardan toplama yolu yalnız UEFA Nations League için özeldi. Paylaşılan organizasyon seçimi CONCACAF Uluslar Ligi, Gold Cup, ilgili eleme, hazırlık ve Dünya Kupası maçlarını kapsayacak şekilde genişletildi. Kulüp yolu korundu. Maç kimliği, takım yönü, başlangıç zamanı, bitiş ve tahmin öncesi kesim kontrolleri korunur.
3. ForecastCard içinde LivePanel, MatchInsightsPanel ve TeamNewsPanel aynı kardeş React key değerini (fixture.id) kullanıyordu. Bunlara ayrı live-/players-/news- anahtarları verildi. Bu yapısal hata yinelenen eski DOM düğümlerine neden olabilir; ekrandaki dokuz kopya bu ortamda gerçek tarayıcıda yeniden üretilemedi. Fiziksel maç tekrarı koruması ayrıca yerinde durur.

Oyuncu başlığına maç adları eklendi. Takım başına alınan maç ve kadro kayıt sayıları gösterilir. Veri yokken boş piyasa karşılaştırması gösterilmez. Tahmin, oyuncu dakikası/şut verisi yeterli değilse hâlâ bastırılır; bağlantı kurulması veri kapsamı garantisi değildir.

## Araştırılan birincil kaynaklar

- CONCACAF resmî ilk maç raporu: https://www.concacaf.com/competitions/nations-league/news/jamaica-defeats-mexico-in-nations-league-quarterfinals-first-leg . Jamaika–Meksika 3–2 ve maç olayları doğrulanabiliyor. Bu rapor tam takım korner/kart adedi, ilk yarı korneri ve her oyuncunun son beş isabetli şut kaydını sağlamıyor.
- CONCACAF resmî oyuncu sayfası: https://es.concacaf.com/competitions/nations-league/matches/7ce3462f517942558c00087506c0edfb/jam-vs-mex/stats_player . Arama indeksinde tek maçın bazı oyuncu şut/dakika liderleri var; doğrudan açılış başarısız. İlk üç lider tam kadro veya beş maçlık örneklem yerine kullanılmadı.
- ESPN public soccer veri yolu (uygulamanın mevcut kaynağı): `site.api.espn.com/apis/site/v2/sports/soccer/concacaf.nations.league/scoreboard`. Çalışma ortamındaki HTTP isteği ağ tünelinden 403 aldı; web açma aracı da uç noktaya erişemedi. Üretimde gerçek API'den tüm alanların geldiği doğrulanmış sayılmaz.
- Yayındaki uygulamanın aynı oyuncu API'sine web üzerinden erişim denemesi de başarısız oldu. CUA tarayıcısı sandbox hatasıyla başlatılamadı. Böylece gerçek mobil/üretim uçtan uca kontrolü yapılamadı.

Eksik veriyi sıfır veya başka maç verisiyle doldurmak, toplam korneri ikiye bölüp ilk yarı üretmek, kart puanını kart adedi saymak ve tek maçın oyuncu liderlerini beş maç tahmini diye sunmak yapılmadı. Her alanın kesin doldurulduğu veya tahminin kesin gerçekleşeceği iddia edilmez.

## Kontroller

251/251 otomatik test ve TypeScript geçti. Yeni üç regresyon: milli takım ayrıntı kapsamı; kontrollü kaynak yanıtlarıyla iki takımın beş maç kart, korner, ilk yarı ve oyuncu alanlarının API üzerinden taşınması; tekrarlanan zaman güncellemelerinde gerçek ForecastCard kardeş anahtarlarının benzersizliği ve tek oyuncu bileşeni. Bunlar gerçek sağlayıcı erişiminin yerine geçmez. Son piyasa görünürlük düzeninden sonra ilgili kontroller tekrar çalıştırıldı ve üretim derlemesi alındı. Kilitli 1.000 tahmin ve kulüp model parametreleri değiştirilmedi.
