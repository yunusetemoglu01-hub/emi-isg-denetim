EMİ İSG DENETİM v0.6.19 – OTURUM YENİLEME TEST SÜRÜMÜ

Bu sürümde Supabase otomatik token yenileme zamanlayıcısı kapatılmıştır. Saklanan oturum korunur; uygulama görünür ve internet bağlantısı mevcutken oturumun bitmesine 2 dakikadan az kaldığında kontrollü refreshSession çağrısı yapılır. Aynı anda birden fazla yenileme isteği başlatılmaz.

ÖNEMLİ:
- Bu paket yerel test içindir. GitHub/Vercel'e yüklemeyin.
- Mevcut .env dosyanızı eski proje klasörünüzden kopyalayın; .env dosyasını asla paylaşmayın veya GitHub'a yüklemeyin.
- Önce npm ci, sonra npm run build, sonra npm run preview çalıştırın.
- İlk olarak normal internet bağlantısında giriş yapın. Ardından sekmeyi gizleyip geri getirerek Network kayıtlarını kontrol edin.
- Çevrimdışı test ve gerçek bağlantı testi ayrı yapılmalıdır.
- Bu kaynak paketin npm build doğrulaması bu çalışma ortamında tamamlanamadı; yerel build çıktısı görülmeden başarılı kabul etmeyin.
