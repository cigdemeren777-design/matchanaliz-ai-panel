# Şike olma ihtimali kartı · geçmiş maç doğrulaması

23 Kasım 2026. Maç analizindeki kart, seçili resmî belgelerin yayımlanmış bulgularını gösterir. Eşleşme organizasyon, İstanbul tarihi ve ev sahibi / deplasman sırasını gerektirir. Takım geçmişi ayrı bir bölümde gösterilir. Kartın kuralları tahmin modeline veya kupon puanlamasına girmez.

## İncelenen maçlar

| Maç | Sahada kaydedilen skor | Resmî belgede belirtilen durum |
|---|---:|---|
| Güney Afrika – Senegal, 12.11.2016 | 2–1 | Hakeme verilen men cezası CAS’ta onandı. FIFA tekrar oynatma kararı açıkladı, iki federasyonun manipülasyona karışmadığını belirtti. [FIFA bildirimi](https://inside.fifa.com/tournaments/mens/worldcup/2018russia/news/south-africa-vs-senegal-world-cup-qualifier-to-be-replayed-in-november-2907241) · [CAS kararında saha skoru, paragraf 25](https://jurisprudence.tas-cas.org/Shared%20Documents/5356.pdf) |
| West Ham – Leicester, West Ham – Aston Villa, West Ham – Leeds ve Bournemouth – West Ham, 2022–2023 | 0–2, 1–1, 3–1, 1–1 | Dört maçtaki E5.1 iddiaları kanıtlanmadı. FA itiraz etmeyeceğini duyurdu. [İlk açıklama](https://www.thefa.com/news/2024/may/23/lucas-paqueta-charged-230524) · [Komisyon sonucu](https://www.thefa.com/news/2025/jul/31/paqueta-update-310725) · [İtiraz açıklaması](https://www.thefa.com/news/2025/sep/03/lucas-paqueta-update-030925) |
| Stallion Laguna – Khovd Western, 25.08.2025 | 6–1 | AFC, skoru etkilemek için anlaşmaya vardıkları gerekçesiyle iki kişiye yaptırım uyguladı. Belge teşebbüsle ilgili. [AFC karar listesi](https://assets.the-afc.com/downloads/disciplinary-matters/List-of-the-AFC-DEC-Decision-6-May-2026.pdf) · [Maç raporu](https://www.the-afc.com/en/club/afc_womens_champions_league.html/news/ps-group-a-stallion-laguna-fc-phi-6-1-khovd-western-fc-mng) |
| Elitspor – Turgutlu Belediyespor, 02.05.2010 | 1–30 | TFF Tahkim Kurulu ilk kararı kaldırdı ve skorun tek başına yeterli delil sayılamayacağını açıkladı. [Tahkim kararı](https://www.tff.org/default.aspx?ftxtID=10196&pageID=247) · [TFF fikstür arşivi](https://www.tff.org/Default.aspx?hafta=18&pageID=936) |

FIFA'nın maç bütünlüğü ekibi 2026 Dünya Kupası'nda izlenen 104 maçta şüpheli bahis faaliyeti veya manipülasyon işareti saptamadığını bildirdi. Bu turnuvanın Kanada–Katar maçı 6–0 bitti ve kontrol örneği olarak kullanıldı. [FIFA bütünlük raporu](https://inside.fifa.com/legal/integrity/news/no-suspicious-betting-activity-world-cup-2026) · [FIFA maç raporu](https://www.fifa.com/en/articles/canada-qatar-match-report-highlights)

## Ne doğrulandı?

- Yedi tarihli karşılaşma aramada bulunabiliyor. FIFA, TFF, AFC ve FA kayıtları uygun durumla gösteriliyor.
- Maç öncesi tarih kullanıldığında, daha sonra yayımlanan belgeler görünmüyor. Belgenin yalnız günü biliniyorsa, test için o günün UTC bitişinden önce görünür sayılmıyor.
- Rövanşa, başka organizasyona, başka tarihe ya da erkek/kadın veya yaş grubu farklı karşılaşmaya bir bildirim aktarılmıyor.
- FIFA'nın 2–1 örneği fark ve gol eşiklerinin altında. TFF'nin kaldırdığı kararda skor 1–30, FIFA kontrol maçında 6–0. Bu örneklerde skor eşiği güvenilir bir karar kuralı sunmuyor.
- Bu değerlendirme kaynak eşleştirme ve zaman doğrulamasıdır. Seçilmiş yedi maçtan ileriye dönük tespit oranı veya şike olasılığı ölçülemez.

Çalıştırma: `node --test tests/match-integrity*.test.mjs`.

Yeni bir kayıt için yetkili kurumun maçın kendisini, tarihini ve ilgili ihlal türünü açıkça belirten belgesi gerekir. Yaptırım, teşebbüs, iddia, kanıtlanamama ve kararın kaldırılması ayrı gösterilir. İtiraz ve kapanışta yeni belge eklenir, önceki belge tarihçede tutulur. Canlı kapsama ve güvenilir bir maç öncesi olasılık için farklı liglerde zaman damgalı, bağımsız gözlemler ve doğrulanmış bir ileri test gerekir.
