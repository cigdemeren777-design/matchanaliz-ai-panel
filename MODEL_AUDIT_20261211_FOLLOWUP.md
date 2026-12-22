# MatchAnaliz veri ve model denetimi · 11 Aralık 2026

Denetim canlı v200 (`6b8cd9607dd6d78faef51330cb4a74644f277523`) ile başladı. v199 canlı kupa skoru işlemesini, v200 Cluj arama adlarını değiştirmişti. Başlangıçta 475 test geçti. Kilitli dosyalar ve önceki sonuç kanıtları karşılaştırıldı.

## Arama ve veri kapsamı

11–14 Aralık kümesinde Open Matchday’in sabit sürümü ve mevcut resmî skor kayıtlarından 74 organizasyonda 334 yaklaşan karşılaşma alındı. Takımlar ve İstanbul tarihiyle 334 arama çalıştırıldı. Aynı girdiyle önce ve sonra 334 maç bulundu, 317 maçta gol ve ilk yarı hesaplandı. Arşiv verisiyle maç öncesi toplam kart, korner ve iki takım isabetli şutu için 150’şer analiz üretilebildi.

Analiz çıkmayan 17 maçtan 10’u Trendyol 1. Lig, beşi takım geçmişi yetersiz lig maçları, ikisi eleme veya kupa maçı. Trendyol arşivi 7. haftada başlıyor ve 108 normal süre skoru içeriyor. Devre skoru bulunmadı. Kasım sonrası 45 zaman sıralı maçta 1,5 Üst gol modeli Brier 0,15345, lig sıklığı 0,14870 verdi. Fikstürün TFF yedeği mevcut. Kaynak ve maç bazında engeller raporda listeleniyor. [Kaynak kapsaması](public/data-coverage-20261211-followup.json)

Üretim kayıtlarında milli takım programı isteklerinin 400 döndüğü görüldü. Sorgu gelecek yıla taşan geniş aralık kullanıyordu. Bu yanıtta o yıl içinde kalan daha dar sorgu deneniyor. Sağlayıcı geçerli bir boş fikstür gönderdiğinde panel bunu okuyabiliyor. Bu değişikliğin testinde hem 400 sonrası boş program hem 503 kesintisi denendi.

Kadınlar Şampiyonlar Ligi’nin teyitli UEFA programında 11–14 Aralık arasında maç yok. Konferans Ligi’nin lig aşaması ve normal süre sınırları mevcut test paketinde kontrol edildi. Ağ tüneli çalışma ortamından canlı TFF, UEFA, ESPN, İddaa ve panel uçlarına erişimi engelledi. Tarayıcı oturumu da başlatılamadı. Üretim veritabanı ve Worker kayıtları Sites üzerinden okunabildi.

## Günlük 500 ve dönem istatistikleri

Canlı panelin ESPN arşivinden 77 normal süre sonucu incelendi. FixtureDownload veya OpenLigaDB kökenli ayrı arşiv kaydıyla sekiz yeni final aynı maç ve skor üzerinde eşleşti. Sekiz maçta kilitli başlama saati ESPN ile aynıydı. CSV sonucu bir saat erken gösteriyordu ve takım yönü, lig, tur ve fikstür kimliği eşleşiyordu. İki kaynaklı final sayısı 218’den 226’ya çıktı. 666 ölçülebilen seçimden 523’ü isabetli. Bir maç ertelendi, 273 maç için ikinci bağımsız kanıt veya kesin eşleşme eksik.

Yeni maçlara yedi ilk yarı kart sonucu ve iki takım bazlı ilk yarı korner sonucu eklendi. Örneğin Lille – Auxerre maçının ilk yarısı 3–1 korner ve toplam üç kart içeriyor. Gaziantep – Amedspor’da doğrulanmış ilk yarı kartı sıfır. Dönem istatistiği kaynağı ve kaydedilme zamanı kart ve CSV’de gösteriliyor. Aralık üretim örneklemindeki 23 normal süre raporunda 20 ilk yarı kartı ve üç takım bazlı ilk yarı korneri bulundu.

Yeni kayıtlarda sekiz final, devre bilgisi ve varsa kaydedilmiş dönem istatistiği önceki kanıt satırlarına dokunmadan eklendi. Eski kilitli örnekleme göre İY 0,5 Üst 22/34’ten 22/35’e indi. X2 11/22. Bu oranlar kilitli seçimler için geçerli.

Maçın günlük verisine erişilemediğinde, aynı ligde yönü ve saati doğrulanan kayıtlı ESPN maç raporu kart, korner ve takım şutu sağlayabiliyor. Normal süreyi, kaynak zamanını, kadın ve A takım ayrımını, ters ev/deplasmanı ve çelişen finali test ettim. Kadro, oyuncu şutu ve İddaa’nın mevcut doğrulama kontrolleri tam test paketine dahil. Canlı kadro ve fiyat doluluğu için ayrı kaynak erişimi gerekiyor.

## Model ölçümleri

Altı ligin 7.752 maçında önceki günlere kadar bilinen verilerle tahminler yeniden hesaplandı. 2022/23 ve 2023/24 eğitim, 2024/25 aday seçimi, 2025/26 ve 2026/27 test dönemi. Dixon–Coles parametresini liglere göre değiştiren, gollerin dağılımını genişleten ve ilk yarı gol payını lig ve iki takımın gol beklentisiyle ayarlayan adaylar aynı maçlarda ölçüldü.

| Pazar | 2026/27 maç | Brier referans → aday | Log-loss referans → aday |
| --- | ---: | ---: | ---: |
| İlk yarı 0,5 Üst | 496 | 0,19397 → 0,19303 | 0,57580 → 0,57363 |
| X2 | 497 | 0,20870 → 0,20892 | 0,60434 → 0,60477 |
| Maç 1,5 Üst | 497 | 0,15883 → 0,15942 | 0,49685 → 0,49820 |
| Maç 2,5 Üst | 497 | 0,23573 → 0,23649 | 0,66412 → 0,66573 |

İlk yarı adayında 2025/26 testinde de Brier 0,20857’den 0,20787’ye indi. 2026/27 Brier farkının %95 güven aralığı −0,00249 ile +0,00070 arasında. Aday, üç pilot ligde ileri test için kaydediliyor. Canlı gol tahminlerinin seçimi, daha önce ölçülen modele dayanıyor.

Aralık geçmiş örnekleminde 10+ korner için 74 maçta Brier 0,25154 → 0,25117. 5+ kart için 41 maçta 0,19263 → 0,18868. Ev sahibi 4+ isabetli şut için 63 maçta 0,12989 → 0,12351, deplasman için 54 maçta 0,26726 → 0,25596. Aynı maçlarda karşılaştırılan bu ölçümler geçmiş verilerle yeniden hesaplandı.

Mevcut saatlik ileri test üç ligi birlikte kontrol ediyor. Kart ve takım şutunun yanında toplam 10+ korner ve ilk yarı 0,5 Üst adayını da maç önü kilitliyor. Statü ve iki modelin ölçümü aynı maç üzerinden kaydediliyor. Eski kilitler oluştuğu haliyle okunuyor. Yeni bir zamanlama veya veri tabanı göçü gerekmedi.
