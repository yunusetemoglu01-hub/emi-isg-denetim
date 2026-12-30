EMİ İSG DENETİM v0.6.20 – ÇEVRİMDIŞI PIN ERİŞİMİ (İLK TEST PAKETİ)

Bu sürüm, daha önce bu cihazda çevrimiçi oturum açmış kullanıcının çevrimdışı PIN tanımlayıp internet yokken yerel çalışma alanına erişebilmesi için geliştirme içerir. PIN PBKDF2-SHA-256 ile 210.000 iterasyonda türetilmiş hash ve rastgele salt olarak saklanır. Beş hatalı denemeden sonra 5 dakika kilit uygulanır.

Çevrimdışı PIN, Supabase oturumu oluşturmaz. Sunucu işlemleri, kullanıcı/personel yönetimi ve bulut senkronizasyonu çevrimdışı erişimde kullanılmamalıdır. İnternet geldiğinde kullanıcı normal hesabıyla yeniden giriş yapmalıdır.

ÖNEMLİ: Bu paket ilk geliştirme/test paketidir. Üretim ortamına yüklemeden önce npm ci, npm run build ve gerçek cihazda çevrimdışı PIN/yerel kayıt/senkronizasyon testleri tamamlanmalıdır.
