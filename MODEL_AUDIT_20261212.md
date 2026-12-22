# MatchAnaliz model denetimi · 12 Aralık 2026

Başlangıç sürümü v210 (8104a2b). Aynı kaynak kesitiyle yapılan sayım 12 Aralık 09.35 UTC itibarıyla 12–15 Aralık TSİ programını kapsar. Open Matchday arşivinin son güncellemesi 11 Aralık 14.30 UTC. Kupa elemeleri ve ertelenen karşılaşmalar dahil tüm maçlar için sonuç garantisi yoktur.

| Aynı fikstürler | v210 | Yeni hesap |
| --- | ---: | ---: |
| Bulunan maç | 315 | 315 |
| Gol ve devre analizi | 293 | 305 |
| Maç kartı ve korneri | 147 | 183 |
| İki takımın isabetli şut modeli | 41 | 174 |

Dokuz 1. Lig maçı TFF arşiviyle aynı kimlik, takım sırası ve saatte bulundu. Karşılaştırılan geçmiş 107 karşılaşmanın skorları, Soccerway kaynağı gösteren Open Matchday ile Santra'nın API-Football çıktısında uyuşuyor. İskoçya'daki iki alt ligde üç eşleşme için kısaltmalar düzeltildi. Kalan on maçın sekizi kupa, biri Arjantin elemesi, birinde Brisbane için yeterli lig geçmişi yok.

## Geriye dönük karşılaştırma

12 ligde eğitim 2019/20–2022/23, yöntem seçimi 2023/24, ana test 2024/25–2025/26. Her iki yöntem aynı maç ve çizgide puanlandı. İkili pazarlarda isabet daha olası tarafın yüzde 50 eşiğindeki doğruluğudur. Maç sonucu için en olası sınıf ve üç sınıfın toplam Brier kaybı kullanıldı. Brier ve logaritmik kayıpta düşük değer iyidir.

| Pazar | Maç | Önceki isabet | Yeni isabet | Önceki Brier | Yeni Brier |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 X 2 | 6.794 | %51,31 | %52,38 | 0,59789 | 0,58703 |
| X2 | 6.794 | %64,28 | %65,84 | 0,21769 | 0,21225 |
| Toplam 2,5 gol | 6.794 | %55,06 | %57,01 | 0,24648 | 0,24220 |
| İlk yarı 0,5 gol | 6.791 | %71,67 | %71,64 | 0,20167 | 0,20024 |
| 5+ kart | 6.791 | %61,69 | %63,11 | 0,22986 | 0,22531 |
| 10+ korner | 6.791 | %55,56 | %56,63 | 0,24622 | 0,24521 |
| Ev sahibi 4+ isabetli şut | 6.627 | %66,89 | %68,37 | 0,21235 | 0,19988 |
| Deplasman 4+ isabetli şut | 6.627 | %58,04 | %61,79 | 0,23935 | 0,22672 |

Geçmiş tamamlanmış maçlardaki marjı çıkarılmış ortalama piyasa fiyatlarıyla rakip gücü ve gol temposu tahmin edildi. Hedef karşılaşmanın fiyatı ve önceki altı günün fiyatları kullanılmadı. Takım formu ayrı hesaplandı. Düşük skor düzeltmeli ortak skor tablosu maç, gol, çifte şans ve birleşik seçimleri besler. Şut, korner ve kart tahmininde takımın ürettiği ve rakibin izin verdiği olaylar ile negatif binom ve önceki dağılım birlikte kullanılır. Şut eşiği 1'den 10'a yükselirken olasılık artamaz. Çelişkili, yetersiz veya geç gözlenmiş geçmişte yeni hesap devre dışı kalır.

Geçmiş dosyalar sonradan düzeltilmiş olabilir. Ayrıca 7 Ekim–7 Aralık döneminde maçtan en az bir saat önce kaydedilen kaynak sürümleriyle 881 maçı tekrar hesapladık. 1 X 2 isabeti %55,85'ten %57,09'a çıktı. Brier 0,57600'dan 0,56717'ye indi. 2,5 golde Brier 0,23956'dan 0,23980'e çıktı. Geriye dönük hesaplar gerçek ileri test sayılmaz. Eğitimde yer almayan 10 ligde 7.251 maçta 1 X 2 isabeti %47,10'dan %48,13'e, Brier 0,62804'ten 0,62061'e geçti.

## Kilitli arşiv

İlk 500 ile günlük 500 ayrı ölçülür. Günlük 500'de 226 mevcut sonuca 212 yeni çift kaynaklı sonuç eklendi. 438 maçta 1.288 değerlendirilebilir seçimin 1.007'si isabetli. 61 maçta yeterli kanıt yok, bir maç ertelendi. İlk 500'de 160 doğrulanmış sonuca 181 yeni sonuç eklendi. Mevcut sonuç ve tahmin dosyaları aynen korunuyor. Yeni kanıtlar ve 33 kaydın ek ayrıntıları ayrı dosyada, kendi gözlem zamanlarıyla okunur. Değişmiş programın eski ve yeni saatleri ayrı saklanır.

İlk yarı 0,5 Üst 36/57, X2 33/51 tuttu. İkisinde de ortalama kilit olasılığı gerçekleşmeden yüksekti. Bu sonuç tek başına sakatlık veya hakem gibi nedenleri kanıtlamaz. Kilit anındaki girdileri bulunan 185 maçın 551 seçiminde tekrar hesaplanan Brier 0,15867'den 0,15762'ye indi. Eski tahminlerin değerleri değiştirilmedi.
