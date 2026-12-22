# İsabet taraması — kaynağa göre ayrım (21 Kasım 2026, Claude)

Kullanıcı %0 kupon sonucunun ve eski 500 arşivin ayrı görünmemesini sorgulamıştı. "Kilitli tahminlerin isabeti" paneline, iki ana yüzdenin altına kaynak tablosu eklendi:

| Kaynak | Ne sayılır |
|---|---|
| Kişisel kuponlar | Oturum sahibinin takip kuponlarındaki tekil seçimler (misafirde gizli) |
| İlk 500 arşiv | `TEST-0001…0500` kilitli kayıtlar (seed.json) |
| Günlük 500 seri | `DAILY-0001…0500` kilitli kayıtlar (daily-series-20261116.json) |

- Ayrım, dondurulmuş kayıt kimliğine göre yapılır; tarih veya model çıktısı kullanılmaz.
- Her satır kendi içinde `doğru / (doğru + yanlış)`; bekleyen/doğrulanamayan paydada değil.
- Aynı seçim hem kuponda hem arşivde varsa tabloda iki satırda görünür, genel yüzdede bir kez sayılır (panelde not var).
- Hesap, yüzde formülü, kilitli kayıtlar, veritabanı ve API sözleşmesi değişmedi; gözlemlere yalnız isteğe bağlı `group` alanı eklendi. Göç yok.

Değişen dosyalar: `app/analysis/accuracy.ts`, `lib/accuracy-scan.ts`, `app/analysis/accuracy-panel.tsx`, `app/globals.css`, `tests/accuracy.test.mjs`, `tests/accuracy-api.test.mjs`.

## Kontroller
- Değişiklik öncesi tam koşu: 304/304 (önceki devirde açık kalan tam koşu tamamlandı).
- Değişiklik sonrası: TypeScript, ESLint, üretim derlemesi geçti; 306/306 test (2 yeni test + API testine kişisel grup kontrolü).
- Beş korunan dosyanın SHA-256 değerleri aynı.
- Yayınlanmadı (Sites kimlik bilgisi bu ortamda yok). Gerçek tarayıcı/mobil görünüm kontrol edilmedi. İki kişisel kuponun neden başarısız sayıldığı canlı D1 verisi olmadan incelenemedi.
