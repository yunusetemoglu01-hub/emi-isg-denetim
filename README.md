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

## v0.6.8 – Admin kullanıcı yönetimi

- Kullanıcı Yönetimi menüsü yalnızca `admin` rolüne görünür.
- Admin, e-posta daveti göndererek yeni kullanıcı oluşturabilir; ilk parola kullanıcı tarafından davet bağlantısında belirlenir.
- Admin kullanıcıların rolünü ve aktif/pasif durumunu değiştirebilir.
- Kullanıcı yönetimi işlemleri `supabase/functions/admin-users` Edge Function üzerinden yapılır. Service Role anahtarı tarayıcıya veya Vercel değişkenlerine eklenmez.

### Supabase'e Edge Function dağıtımı

Supabase Dashboard > Edge Functions > Deploy a new function bölümünden `admin-users` fonksiyonunu oluşturun ve `supabase/functions/admin-users/index.ts` içeriğini yükleyin. Ortam değişkenleri Supabase tarafından sağlanan `SUPABASE_URL`, `SUPABASE_ANON_KEY` ve `SUPABASE_SERVICE_ROLE_KEY` olmalıdır. `SUPABASE_SERVICE_ROLE_KEY` değerini asla istemciye, GitHub'a veya Vercel'in `VITE_` değişkenlerine koymayın.

Fonksiyonun `admin-users` adıyla dağıtılması gerekir. Davet e-postasındaki yönlendirme için Supabase Authentication > URL Configuration bölümünde uygulamanın Site URL ve Redirect URLs değerleri tanımlı olmalıdır.


## v0.6.9 – Ortak denetim ve rol kısıtlaması
- Bireysel / ortak denetim seçeneği eklendi.
- İSG Uzmanı ve Şantiye Şefi aktif kayıtlı kullanıcılardan seçilir.
- Ortak denetimde iki denetçi ve denetlenen kişi ayrı ayrı imza atar.
- Denetim tek kayıt olarak tutulur; liste ve PDF üzerinde ortak denetim ve iki denetçi gösterilir.
- Başlık Yönetimi yalnızca Admin ve İSG Uzmanı tarafından düzenlenebilir; Şantiye Şefi ve Görüntüleyici erişemez.
- Ortak denetçi seçim listesi için `supabase/migrations/20261228_joint_inspection_and_heading_roles.sql` migration dosyası Supabase SQL Editor'de bir kez çalıştırılmalıdır.

## v0.6.10 – Ortak denetim ve alt yüklenici personeli

Bu sürümde ortak denetimin iki denetçisi de İSG Uzmanı veya Şantiye Şefi olabilir. Aynı kullanıcı iki denetçi alanında seçilemez. Denetçi görevleri ve imzaları ayrı ayrı denetim kaydına yazılır. Eski denetim kayıtlarında bulunmayan yeni alanlar isteğe bağlıdır; eski kayıtlar korunur.

Alt yüklenici personel havuzu için Supabase SQL Editor üzerinden `supabase/migrations/20261228_contractor_personnel.sql` dosyasını bir kez çalıştırın. Personel ekleme, düzenleme ve pasife alma yetkisi Admin ve İSG Uzmanındadır. Şantiye Şefi aktif personel listesini okuyabilir; personel yönetemez. Yeni denetimde seçilen personelin adı ve görevi denetim kaydına anlık görüntü olarak eklenir.

Not: Alt yüklenici firma adı mevcut uygulamadaki firma metin alanıyla eşleştirilir. Eşleşme firma adının büyük/küçük harf farkını dikkate almaz; yazımın aynı olması gerekir.


## v0.6.13 – Çevrimdışı profil önbelleği
- Son başarılı ve aktif profil doğrulaması cihazda en fazla 12 saat tutulur.
- Ağ isteği başarısız olduğunda geçerli önbellek varsa kullanıcı çevrimdışı modda uygulamaya devam edebilir.
- İnternet geri geldiğinde profil Supabase üzerinden yeniden doğrulanır.
- Çıkışta ilgili kullanıcıya ait profil önbelleği temizlenir.
