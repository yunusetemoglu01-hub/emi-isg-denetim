# EMİ İSG DENETİM v0.5

Bu sürümde PDF/yazdırma çıktısı, kullanıcının gönderdiği DI-F-774.05 örnek formunun tablo düzenine yaklaştırılmıştır:
- EMİ Grup başlık alanı ve denetim bilgi satırları
- Denetleyen / denetlenen imza kutuları
- Konu başlıkları ile Uygun / Uygun Değil / Kapsam Dışı sütunları
- Sağda aksiyon, açıklama ve fotoğraf alanı
- Form sonunda genel notlar ve Hizmete Özel ibaresi

Kontrol listesi son onaylanan 10 kategori düzenini korur. Örnek PDF'de görülen iki okunabilir "Diğer" maddesi de eklenmiştir: Jeneratör/Elektrikli El aletleri uygun mu? ve Ağaç Kesim Süreci uygun mu?

## Çalıştırma
Node.js 20+ önerilir.

```bash
npm install
npm run dev
```

PDF oluşturma/yazdırma, tarayıcının yazdırma penceresini açar. Hedef olarak "PDF olarak kaydet" seçilebilir.


## v0.6.0 – Uygunsuzluk takip modülü
- Her uygunsuzluk için takip numarası ve açık/ devam ediyor/ tamamlandı durumları.
- Sorumlu kişi, hedef bitiş tarihi ve düzeltici faaliyet kaydı.
- Giderilme fotoğrafı isteğe bağlıdır.
- Tamamlanan uygunsuzluklar İSG uzmanı onayıyla kapatılır.
- Kayıtlar bu aşamada cihazdaki IndexedDB veritabanında saklanır.


## Supabase bağlantısı (v0.6.3)

Proje klasöründeki `.env` dosyası, Supabase Project URL ve Publishable key ile hazırlanmıştır. `npm install` ve `npm run dev` komutlarını çalıştırın. Uygulama açıldığında Supabase e-posta/parola girişi gösterilir. Gizli service_role anahtarını tarayıcı uygulamasına eklemeyin.


## v0.6.4 Bulut senkronizasyonu

Dashboard üzerindeki "Bulutla senkronize et" düğmesi, yerel denetimleri `inspection_records` tablosuna aktarır ve aktif kullanıcının erişebildiği bulut kayıtlarını cihaza indirir. Senkronizasyon sırasında yerel bekleyen kayıtlar korunur.

\n## v0.6.5 - Şantiye şefi rolü
\nYeni rol anahtarı `site_chief` eklendi. Şantiye şefi, İSG uzmanı gibi tüm firma ve projelerde denetim yapabilir; tüm aktif kullanıcıların görebildiği denetim kayıtlarına erişir. Şantiye şefi ve İSG uzmanı denetim kayıtlarını güncelleyebilir; silme yetkisi yalnızca yöneticidedir.
\nSupabase SQL Editor'de `supabase/migrations/20261226_site_chief_role.sql` dosyasındaki migration bir kez çalıştırılmalıdır. Denetlenen firmalara e-posta gönderimi sonraki geliştirme aşamasıdır; bu sürüm e-posta göndermez.
