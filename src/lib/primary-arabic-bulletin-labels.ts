/**
 * Arabic display names for the existing EPC primary subjects.
 * Presentation only: never creates, renames, or rewrites a database subject.
 * Verify local pedagogical terminology with the Arabic teaching director.
 */
const SUBJECT_ARABIC: Record<string, string> = {
  "apprentissage des lettres": "تعلم الحروف",
  "lecture": "القراءة",
  "lecture du coran": "قراءة القرآن الكريم",
  "mémorisation du coran": "حفظ القرآن الكريم",
  "règles de lecture du coran (tajwid)": "أحكام التجويد",
  "interprétation du coran (tafsir)": "تفسير القرآن الكريم",
  "écriture et dictée": "الكتابة والإملاء",
  "écriture": "الكتابة",
  "dictée": "الإملاء",
  "expression orale": "التعبير الشفهي",
  "grammaire arabe": "قواعد اللغة العربية",
  "conjugaison arabe": "تصريف الأفعال",
  "poème": "المحفوظات",
  "chant": "الأناشيد",
  "dessin": "الرسم",
  "coran (poème) et écriture": "القرآن الكريم والمحفوظات والكتابة",
  "coran (règles de jurisprudence) et écriture": "القرآن الكريم وأحكام الفقه والكتابة",
  "coran (révision des poèmes mémorisés) et écriture": "القرآن الكريم ومراجعة المحفوظات والكتابة",
  "coran": "القرآن الكريم",
  "psalmodie du coran": "ترتيل القرآن الكريم",
  "traduction du coran": "ترجمة معاني القرآن الكريم",
  "hadith (tradition prophétique)": "الحديث النبوي",
  "jurisprudence et croyance (al-muslim as-saghîr)": "الفقه والعقيدة (المسلم الصغير)",
  "leçons élémentaires": "الدروس الأساسية",
  "biographie du prophète (saw)": "السيرة النبوية",
  "jurisprudence islamique (fiqh)": "الفقه الإسلامي",
  "jurisprudence (fiqh)": "الفقه الإسلامي",
  "croyance (tawhid)": "العقيدة (التوحيد)",
  "unicité divine (tawhîd)": "التوحيد",
  "mathématiques": "الرياضيات",
  "chants et dessin": "الأناشيد والرسم",
  "dessin et chants": "الرسم والأناشيد",
};

export function primaryArabicSubjectLabel(name: string): string | null {
  return SUBJECT_ARABIC[name.normalize("NFKC").trim().toLocaleLowerCase("fr")] || null;
}

// French equivalents of native Arabic names used on EPC's bilingual report cards.
// Display only: preserve the exact Arabic subject identifier and stored marks.
const EPC_NATIVE_SUBJECT_FRENCH: Readonly<Record<string, string>> = {
  "الإملاء": "Dictée",
  "التجويد": "Règles de lecture du Coran (Tajwid)",
  "التفسير": "Interprétation du Coran (Tafsir)",
  "الحديث": "Hadith (tradition prophétique)",
  "الحديث النبوي": "Hadith (tradition prophétique)",
  "الحساب": "Calcul",
  "الخط": "Calligraphie",
  "السيرة": "Biographie du Prophète (SAW)",
  "السيرة النبوية": "Biographie du Prophète (SAW)",
  "الصرف": "Morphologie arabe",
  "تصريف الأفعال": "Conjugaison arabe",
  "الفقه": "Jurisprudence islamique (Fiqh)",
  "الفقه الإسلامي": "Jurisprudence islamique (Fiqh)",
  "القرآن": "Coran",
  "القرآن الكريم": "Coran",
  "القراءة": "Lecture",
  "النحو": "Grammaire arabe",
  "حفظ القرآن": "Mémorisation du Saint Coran",
  "حفظ القرآن الكريم": "Mémorisation du Saint Coran",
  "قراءة القرآن": "Lecture du Saint Coran",
  "قراءة القرآن الكريم": "Lecture du Saint Coran",
  "المحفوظات": "Poème"
};

export function epcNativeArabicSubjectFrenchLabel(name: string): string | null {
  const normalized = name.normalize("NFKC")
    .replace(/[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u200C-\u200F\u061C]/gu, "")
    .trim().replace(/\s+/gu, " ");
  return Object.prototype.hasOwnProperty.call(EPC_NATIVE_SUBJECT_FRENCH, normalized)
    ? EPC_NATIVE_SUBJECT_FRENCH[normalized] : null;
}

export const EPC_PRIMARY_ARABIC_SUBJECT_COUNT = Object.keys(SUBJECT_ARABIC).length;

// Institution-local presentation overrides. No grades or catalog names are changed.
export const PRIMARY_ARABIC_LABEL_SETTINGS_KEY = "primary_arabic_bulletin_labels_v1";
const SUBJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function labelRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
export function validatePrimaryArabicLabelOverrides(value: unknown): Record<string, string> | null {
  const rows = labelRecord(value);
  if (!rows || Object.keys(rows).length > 250) return null;
  const labels: Record<string, string> = {};
  for (const [id, raw] of Object.entries(rows)) {
    if (!SUBJECT_ID.test(id) || typeof raw !== "string") return null;
    const label = raw.trim().normalize("NFC");
    if (!label) continue;
    if (label.length > 120 || !/\p{Script=Arabic}/u.test(label)
      || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(label)) return null;
    labels[id] = label;
  }
  return labels;
}
export function readPrimaryArabicLabelOverrides(settings: unknown): Record<string, string> {
  return validatePrimaryArabicLabelOverrides(labelRecord(settings)?.[PRIMARY_ARABIC_LABEL_SETTINGS_KEY]) ?? {};
}
export function primaryArabicDisplayOverride(labels: Record<string, string>, id: string, cycle: string, track: string): string | undefined {
  return cycle === "primary" && track === "arabic" ? labels[id] : undefined;
}

// EPC follows the validated French primary grading thresholds, translated for its Arabic track.
import { ciPrimaryFrenchAppreciation } from "./primary-french-reference-ci";
const ARABIC_APPRECIATIONS: Record<string, string> = {
  "Très bien": "جيد جدًا",
  "Bien": "جيد",
  "Assez bien": "حسن",
  "Passable": "مقبول",
  "Médiocre": "ضعيف",
  "Mal": "سيئ",
  "Travail très mal": "ضعيف جدًا",
};
export function primaryArabicAppreciation(score: number | null | undefined, denominator: number): string | null {
  const french = ciPrimaryFrenchAppreciation(score, denominator);
  return french ? ARABIC_APPRECIATIONS[french] ?? null : null;
}
