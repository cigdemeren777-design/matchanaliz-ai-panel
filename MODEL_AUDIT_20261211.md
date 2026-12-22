# MatchAnaliz model ve veri denetimi · 11 Aralık 2026

Denetim canlı v197 sürümü ve `98ed95b9d74f5dbb48cc339e17e812bc5a4e7346` kaynak koduyla başladı. Günlük ve ilk 500 tahminin kaynak dosyaları kendi SHA-256 değerleriyle doğrulandı. Günlük serinin 500 maçında 218 iki kaynaklı final, bir ertelenen maç ve 281 doğrulanamamış maç var. 506 / 643 kilitli seçim isabetli. Aynı kaynak örneklemiyle önceki isabet taraması, tek kaynaklı final veya ayrı kaynakta doğrulanmamış dönem bilgisi üzerinden de seçim puanlayarak 887 seçimi hesaba katıyordu. Çelişen devre bilgisi olduğunda doğrulanmış final, kesinleştirdiği seçimleri sonuçlandırabilir. Hansa Rostock – Havelse 2–0 maçında deplasmanın golsüz bitirmesi devre 1X seçimini kesinleştirir.

Kilitli seçimlerde ilk yarı 0,5 Üst için model ortalaması %79,7, gerçekleşme %64,7 (22 / 34). X2 için model ortalaması %80,6, gerçekleşme %50,0 (11 / 22). Bu örnekler genel lig performansından ayrı bir kilitli seçim grubuna ait.

## Fikstür ve veri kapsamı

11 Aralık 04:20 TSİ itibarıyla açık kaynakta 30 organizasyon tarandı. 11–14 Aralık tarihli 217 fikstürün 207'sinde gol ve ilk yarı hesaplandı. Kalan 10 fikstür Trendyol 1. Lig'e ait. Kaynakta sezonun ilk haftaları ve ayrıntılı istatistikler eksik. TFF kesintisi senaryosunda 10 maçın yönü ve başlama saati alternatif programla eşleşti. Portal aynı TFF kimliklerini döndürdü.

1–10 Aralık arşiv örnekleminde 327 normal süre finali, 199 devre skoru ve kart, korner, takım isabetli şutu için ayrı ayrı 189 kayıt bulundu. Bu arşiv dosyalarında ilk yarı kart ve korner verisi bulunmadı. Maç kartı ayrıca ESPN ve diğer ayrıntı kaynaklarını kullanıyor. Kadınlar Şampiyonlar Ligi ayrı ESPN ve UEFA rotasında ve bu arşiv örnekleminin dışında. [Lig, kaynak ve SHA-256 dökümü](public/data-coverage-20261211.json)

281 doğrulanamamış günlük kaydın 113'ünde eşleşen bir final adayı, 148'inde farklı saatli aday, 17'sinde aday yok. Üç maç taranan organizasyon kapsamı dışında. Farklı saatli adayların 131'i tam bir saat erken. 15 saat farkı daha önce çapraz kontrol edilmiş maç kaydında da mevcut. Olası ikinci kaynaklar da kontrol edildi. OpenFootball ve FPL aynalarında bu dönem için bitmiş maç bulunamadı. Football-Data tablosu ile birincil arşivde aynı veri sağlayıcısına dayanan satırlar bağımsız ikinci final sayılmadı.

## Model karşılaştırması

Altı lig ve beş sezondan 7.752 maç. 2022/23 ile 2023/24 eğitim, 2024/25 aday seçimi, 2025/26 ve 2026/27 test için kullanıldı. Her aday maç günü öncesindeki skorlardan ve tahmin hatalarından yararlandı. Yakın dönem lig ve takım hatası, gol formu ve lig içi dinlenme aralığı bileşimleri değerlendirildi. Aynı maçlar gün bazında eşleştirildi.

| 2026/27 testi | Maç | Brier mevcut → aday | Log-loss mevcut → aday |
|---|---:|---:|---:|
| İlk yarı 0,5 Üst | 496 | 0,19397 → 0,19392 | 0,57580 → 0,57571 |
| X2 | 497 | 0,20870 → 0,20862 | 0,60434 → 0,60391 |
| Maç 1,5 Üst | 497 | 0,15883 → 0,15872 | 0,49685 → 0,49658 |
| Maç 2,5 Üst | 497 | 0,23573 → 0,23569 | 0,66412 → 0,66405 |

Bu dönemde tüm adayların Brier farkı için %95 güven aralığı sıfırı kapsadı. Örneğin X2 farkı −0,00111 ile +0,00082 arasında. Maç 1,5 Üst adayı, Aralık alt örnekleminde Brier hatasını 0,14322'den 0,14369'a çıkardı. Canlı model seçimi önceki doğrulamaya dayanıyor.

Mevcut bağlamsal kart ve şut modelini sade taban modelle tamamlanmış maçlarda tekrar karşılaştırdım. Bu geriye dönük kontrol, modelin yayın tarihinden önceki maçlarda yeniden hesaplandı.

| Pazar | Maç | Brier taban → bağlam |
|---|---:|---:|
| Toplam 5+ kart | 41 | 0,19263 → 0,18868 |
| Ev sahibi 4+ isabetli şut | 63 | 0,12989 → 0,12351 |
| Deplasman 4+ isabetli şut | 54 | 0,26726 → 0,25596 |

İleri testte Süper Lig, Serie A ve Premier League için iki modelin tahmini aynı anda, başlama vuruşundan 1–5 saat önce kilitleniyor. Panel, sonuçlanan seçim sayısını ve aynı seçimlerdeki Brier ve log-loss değerlerini gösteriyor. 29 yaklaşan maçta 59 eşleştirilmiş tahmin hesaplama provası yapıldı. Bu prova sonucu olan canlı kilit sayısına eklenmedi.
