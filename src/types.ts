export type CheckStatus = "pending" | "compliant" | "non_compliant" | "not_applicable";

export type InspectionItem = {
  id: string;
  category: string;
  text: string;
  status: CheckStatus;
  note: string;
  photoName?: string;
  photoDataUrl?: string;
  findingMainId?: string;
  findingMain?: string;
  findingSubId?: string;
  findingSub?: string;
  followupId?: string;
  followupStatus?: "open" | "in_progress" | "completed";
  followupResponsible?: string;
  followupDueDate?: string;
  correctiveAction?: string;
  closureNote?: string;
  closurePhotoName?: string;
  closurePhotoDataUrl?: string;
  closedBy?: string;
  closedAt?: string;
  isClosed?: boolean;
  enerjisaActionNo?: string;
  penaltyAmount?: string;
  siteChief?: string;
  criticality?: string;
};

export type Inspection = {
  id: string;
  createdAt: string;
  projectCode: string;
  region: string;
  contractor: string;
  inspector: string;
  inspectorRole?: string;
  inspectionType?: "individual" | "joint";
  coInspector?: string;
  coInspectorRole?: string;
  coInspectorId?: string;
  inspectorId?: string;
  coInspectorSignature?: string;
  sitePersonnel?: { id?: string; full_name: string; job_title?: string }[];
  crew: string;
  inspectionDate: string;
  items: InspectionItem[];
  responsible: string;
  dueDate: string;
  findingDescription: string;
  inspectorSignature?: string;
  auditeeSignature?: string;
  auditeeName?: string;
  syncStatus: "local" | "synced";
};

export const CATEGORIES = [
  "İşe Özel Gereklilikler",
  "Kişisel Koruyucu Donanımlar",
  "İş Ekipmanlarının Durumu",
  "Çalışma Alanı ve Yol Güvenliği",
  "Elektriksel Güvenlik",
  "Yüksekte Çalışmalar",
  "Kaldırma-Taşıma İşlemleri",
  "Kapalı Alan ve Yeraltı Kazı Çalışmaları",
  "Çevre Yönetimi",
  "Diğer"
];

export const SEED_ITEMS: Omit<InspectionItem, "status" | "note">[] = [
  // 1. İşe Özel Gereklilikler
  { id: "i1", category: "İşe Özel Gereklilikler", text: "İş Öncesi Risk Analiz Formu" },
  { id: "i2", category: "İşe Özel Gereklilikler", text: "ÇMİ ve EKV" },
  { id: "i3", category: "İşe Özel Gereklilikler", text: "Görüntülü Teyit Kaydı" },
  { id: "i4", category: "İşe Özel Gereklilikler", text: "Eğitimler" },
  { id: "i5", category: "İşe Özel Gereklilikler", text: "Mesleki Eğitim/Yeterlilik (Ehliyet, Operatörlük, Sapancı, Süpervizör, Kaynak kesme, ağaç kesme vb.)" },
  // 2. Kişisel Koruyucu Donanımlar
  { id: "i6", category: "Kişisel Koruyucu Donanımlar", text: "Standartlara Uygunluğu" },
  { id: "i7", category: "Kişisel Koruyucu Donanımlar", text: "Deformasyon" },
  { id: "i8", category: "Kişisel Koruyucu Donanımlar", text: "Mevcut ve Kullanılıyor mu" },
  // 3. İş Ekipmanlarının Durumu
  { id: "i9", category: "İş Ekipmanlarının Durumu", text: "Kullanılan iş ekipmanları işe uygun mu?" },
  { id: "i10", category: "İş Ekipmanlarının Durumu", text: "İş ekipmanlarının periyodik kontrol raporları var mı? (Vinç, Sepetli Araç, Kazıcı Yükleyici, Sapan vb.)" },
  { id: "i11", category: "İş Ekipmanlarının Durumu", text: "Sepetli araç ve mobil vinç uygun mu? (Yağ kaçakları, kauçuk takoz, fiziksel deformasyon vb.)" },
  { id: "i12", category: "İş Ekipmanlarının Durumu", text: "Şaloma takımları uygun mu? (Hortum standardı, alev geri tepme vb.)" },
  // 4. Çalışma Alanı ve Yol Güvenliği
  { id: "i13", category: "Çalışma Alanı ve Yol Güvenliği", text: "Saha/sürüş güvenli mi? (Trafik, yaya vb. emniyet tedbirleri)" },
  { id: "i14", category: "Çalışma Alanı ve Yol Güvenliği", text: "Malzeme yerleşimleri planlı mı?" },
  // 5. Elektriksel Güvenlik
  { id: "i15", category: "Elektriksel Güvenlik", text: "Enerjisa tarafından Enerji Kesme Verme (EKV) Formu ile enerji kesilmiş mi?" },
  { id: "i16", category: "Elektriksel Güvenlik", text: "Enerji kontrolü yapılmış mı?" },
  { id: "i17", category: "Elektriksel Güvenlik", text: "Çalışılacak alan topraklanmış mı?" },
  { id: "i18", category: "Elektriksel Güvenlik", text: "Kilitleme Etiketleme yapılmış mı?" },
  // 6. Yüksekte Çalışmalar
  { id: "i19", category: "Yüksekte Çalışmalar", text: "Düşme tehlikesine karşı önlemler alınmış mı?" },
  { id: "i20", category: "Yüksekte Çalışmalar", text: "Sepetli araç ile yürütülen çalışmalar güvenli mi?" },
  { id: "i21", category: "Yüksekte Çalışmalar", text: "Merdiven ile yürütülen çalışmalar güvenli mi?" },
  { id: "i22", category: "Yüksekte Çalışmalar", text: "İskele ile yürütülen çalışmalar güvenli mi? (Standart vb.)" },
  // 7. Kaldırma-Taşıma İşlemleri
  { id: "i23", category: "Kaldırma-Taşıma İşlemleri", text: "Yük kaldırma-taşıma yöntemi uygun mu? (El ile yönlendirme, yük altına kişi girişi, sapanın kesilme riskine karşı önlem alınmış mı?)" },
  { id: "i24", category: "Kaldırma-Taşıma İşlemleri", text: "Kaldırma aksesuarları uygun mu? (Standart, deformasyon vb.)" },
  // 8. Kapalı Alan ve Yeraltı Kazı Çalışmaları
  { id: "i25", category: "Kapalı Alan ve Yeraltı Kazı Çalışmaları", text: "Kazı çalışmaları güvenli mi? (Göçme riskine karşı önlem, iksa/tahkimat, doğalgaz, elektrik altyapı tesisleri vb.)" },
  { id: "i26", category: "Kapalı Alan ve Yeraltı Kazı Çalışmaları", text: "Kazı alanı çevresinde önlem alınmış mı? (File, geçit vb.)" },
  { id: "i27", category: "Kapalı Alan ve Yeraltı Kazı Çalışmaları", text: "Kazı alanı içerisinde ek yapma için gerekli önlemler alınmış mı? (Doğalgaz, diğer enerjili olabilecek kablolar, su boruları vb.)" },
  // 9. Çevre Yönetimi
  { id: "i28", category: "Çevre Yönetimi", text: "Sızıntı-döküntü önlemleri alınmış mı, müdahale ekipmanı bulunuyor mu?" },
  { id: "i29", category: "Çevre Yönetimi", text: "Atıklar türlerine göre ayrıştırılıyor ve uygun depolanıyor mu?" },
  // 10. Diğer — fotoğrafta okunabilen iki madde
  { id: "i30", category: "Diğer", text: "Ölüm veya ciddi yaralanmaya neden olabilecek diğer konular" },
  { id: "i31", category: "Diğer", text: "Ekip içi ve ekipler arası iletişim eksikliği" },
  { id: "i32", category: "Diğer", text: "Jeneratör/Elektrikli El aletleri uygun mu?" },
  { id: "i33", category: "Diğer", text: "Ağaç Kesim Süreci uygun mu?" }
];
