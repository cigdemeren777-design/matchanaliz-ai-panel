# 20 Kasım maç arama düzeltmesi

Maçkolik kısa adları (Ath. Bilbao, Espanyol, Troyes, Le Havre, vb.) ve `v` ayracı artık aramada tanınır. Jong/rezerv ve kadın takım ayrımı korunur. 20 Kasım programındaki 26 örnek eşleşme arama regresyonunda kontrol edildi; bu test canlı kaynak erişimi kanıtı değildir.

Mobil istemci normal lig fikstürlerini aynı kaynaktaki `/api/league-fixtures` üzerinden alır. Böylece tarayıcının doğrudan GitHub/OpenLigaDB bağlantısına bağımlılık kalkar. Sunucu izin verilen lig/sezonlarla sınırlıdır; keyfi URL vekili değildir. Ana kaynak başarısız olduğunda ESPN programı yedeklenir. Danimarka, Norveç, Portekiz kupası kaynaklarındaki saati boş satırlar için ESPN kesin saatli yaklaşan programı eklenir; saat veya skor üretilmez. Saudi Pro League kataloğa eklendi; kaynak erişimi olmadığında kayıt uydurulmaz.

İlk kaynakta bulunan kesin saatli kayıt korunur. Ek programdan maç sonucu çıkarılmaz. Kilitli kuponlar ve beş korunan veri dosyası değiştirilmedi. TypeScript, üretim derlemesi ve otomatik testlerle kontrol edilir; canlı mobil tarayıcıda doğrulama yapılmış sayılmaz.
