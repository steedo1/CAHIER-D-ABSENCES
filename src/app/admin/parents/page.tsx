// src/app/admin/students-by-class/page.tsx
"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import EducationScopeFilter from "@/components/admin/EducationScopeFilter";
import { resolveAttestationSignatories } from "@/lib/franco-arabic-document-signatories";
import { attestationPhotoUrlForCurrentOrigin } from "@/lib/attestation-photo-url";
import { documentNationalEmblem } from "@/lib/document-national-emblem";
import { parseSchoolCyclesSettings } from "@/lib/school-cycles";
import { isBilingualSchool, readStudentProgramSettings } from "@/lib/school-student-programs";
import { buildOrdinaryClassRosterCsv, ordinaryClassRosterCsvFilename } from "@/lib/class-roster-csv";
import { buildDobConnectExport } from "@/lib/dob-connect-export";
import {
  DEFAULT_EDUCATION_SCOPE,
  getClassLevelCode,
  normalizeClassEducationType,
  type EducationScopedClass,
  type EducationScopeValue,
} from "@/lib/education-scope";

/* =========================
   UI helpers
========================= */

function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={[
        "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm outline-none",
        "focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15",
        props.className ?? "",
      ].join(" ")}
    />
  );
}

function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={[
        "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm outline-none",
        "focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15",
        props.className ?? "",
      ].join(" ")}
    />
  );
}

function Button(
  props: ButtonHTMLAttributes<HTMLButtonElement> & {
    tone?: "emerald" | "white" | "slate" | "danger";
  }
) {
  const tone = props.tone ?? "emerald";

  const toneMap: Record<NonNullable<typeof tone>, string> = {
    emerald:
      "bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-800",
    white:
      "bg-white text-slate-900 ring-1 ring-slate-200 hover:bg-slate-50 active:bg-slate-100",
    slate: "bg-slate-900 text-white hover:bg-slate-800 active:bg-slate-950",
    danger: "bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-800",
  };

  const { tone: _tone, className, ...rest } = props;

  return (
    <button
      {...rest}
      className={[
        "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium shadow-sm transition",
        "disabled:cursor-not-allowed disabled:opacity-60",
        toneMap[tone],
        className ?? "",
      ].join(" ")}
    />
  );
}

function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
      {children}
    </span>
  );
}

function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-slate-200/70 ${className}`} />;
}

/* =========================
   Types
========================= */

type ClassRow = EducationScopedClass & {
  id: string;
  name: string;
  level: string;
  label?: string | null;
};

type StudentRow = {
  id: string;
  full_name: string;
  full_name_ar?: string | null;
  /** Lecture pédagogique seulement : ne jamais créer, transférer ni supprimer une inscription depuis cette ligne. */
  pedagogical_link?: boolean;
  first_name?: string | null;
  last_name?: string | null;
  class_id: string | null;
  class_label: string | null;
  matricule?: string | null;
  gender?: string | null;
  level?: string | null;

  // Champs additionnels compatibles avec le bulletin
  birthdate?: string | null;
  birth_date?: string | null;
  birth_place?: string | null;
  nationality?: string | null;
  is_repeater?: boolean | null;
  is_affecte?: boolean | null;
  parent_names?: string | null;
  parent_contact?: string | null;
  is_scholarship?: boolean | null;

  // Photo élève
  photo_url?: string | null;
  student_photo_url?: string | null;
};

type InstitutionSettings = {
  institution_name?: string | null;
  institution_label?: string | null;
  name?: string | null;
  institution_logo_url?: string | null;
  institution_phone?: string | null;
  institution_email?: string | null;
  institution_region?: string | null;
  institution_postal_address?: string | null;
  institution_status?: string | null;
  institution_head_name?: string | null;
  institution_head_title?: string | null;
  settings_json?: unknown;
  country_name?: string | null;
  country_motto?: string | null;
  ministry_name?: string | null;
  institution_code?: string | null;
  arabic_direct_enrollment?: boolean;
};

type SearchStudentRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  matricule: string | null;
  class_id: string | null;
  class_label: string | null;
};

/* =========================
   Helpers
========================= */

function nomAvantPrenoms(full: string): string {
  // /api/admin/students fournit déjà full_name dans l'ordre officiel : NOM puis prénom(s).
  // On normalise uniquement l'espacement, sans réinverser l'identité.
  return (full || "").trim().replace(/\s+/g, " ") || "-";
}

function studentOfficialName(student: StudentRow): string {
  const lastName = (student.last_name || "").trim();
  const firstName = (student.first_name || "").trim();
  const fromParts = [lastName, firstName].filter(Boolean).join(" ").trim();

  // L'API /api/admin/students construit deja full_name en ordre officiel :
  // NOM puis prenom(s). On ne doit donc pas reinverser ici, sinon
  // l'attestation affiche les identites dans le mauvais ordre.
  return fromParts || (student.full_name || "").trim() || "-";
}

function norm(s: string) {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function escapeHtml(input: string | null | undefined) {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeSlug(input: string | null | undefined) {
  return String(input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function computeAcademicYearFromDate(date = new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  return month >= 9 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

function formatDateLongFr(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toLocaleDateString("fr-FR");
  }
}

function formatDateShortFr(dateLike: string | null | undefined) {
  if (!dateLike) return "—";
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return String(dateLike);
  return d.toLocaleDateString("fr-FR");
}

function institutionDisplayName(cfg: InstitutionSettings) {
  return (
    (cfg.institution_name || "").trim() ||
    (cfg.institution_label || "").trim() ||
    (cfg.name || "").trim() ||
    "Etablissement scolaire"
  );
}

function buildAttestationHtml(args: {
  cfg: InstitutionSettings;
  academicYear: string;
  rows: StudentRow[];
  fallbackClassLabel?: string;
  classEducationTypes: ReadonlyMap<string, string>;
  selectedEducationType: EducationScopeValue["educationType"];
  arabicSelection?: boolean;
  arabicClassIds?: ReadonlySet<string>;
  attestationVisuals?: Partial<Record<"french" | "arabic", { stamp?: string; signature?: string }>>;
}) {
  const { cfg, academicYear, rows, fallbackClassLabel, classEducationTypes, selectedEducationType } = args;

  const today = formatDateLongFr(new Date());

  const place =
    (cfg.institution_region || "").trim() ||
    (cfg.institution_postal_address || "").trim() ||
    "................";

  const countryName =
    (cfg.country_name || "").trim() || "REPUBLIQUE DE COTE D'IVOIRE";
  const nationalEmblem = documentNationalEmblem(countryName);

  const countryMotto =
    (cfg.country_motto || "").trim() || "Union - Discipline - Travail";

  const ministryName =
    (cfg.ministry_name || "").trim() || "MINISTERE DE L'EDUCATION NATIONALE";

  const institutionName = institutionDisplayName(cfg);
  const institutionStatus = (cfg.institution_status || "").trim();
  const institutionRegion = (cfg.institution_region || "").trim();
  // La direction régionale dépend de l'établissement : pour le CSCA,
  // institution_region = "ABOISSO". On évite de figer cette ville pour tous.
  const regionalLocality = institutionRegion
    .replace(/^(?:DRENAET|DRENA|DREN)\b[\s:-]*/i, "")
    .replace(/^(?:DE\s+|D['’]\s*)/i, "")
    .trim();
  const regionalDirectorateBase = !institutionRegion
    ? ""
    : /^DIRECTION R[EÉ]GIONALE\b/i.test(institutionRegion)
      ? institutionRegion
      : `DIRECTION REGIONALE DE L'EDUCATION NATIONALE ET DE L'ALPHABETISATION ET DE L'ENSEIGNEMENT TECHNIQUE ${/^[AEIOUYHÀÂÉÈÊÎÏÔÙÛÜ]/i.test(regionalLocality) ? "D'" : "DE "}${regionalLocality}`;
  // Compatibilité avec les directions régionales déjà saisies intégralement
  // dans les paramètres des établissements : rétablir « ET » s'il manque.
  const regionalDirectorateNormalized = regionalDirectorateBase.replace(
    /(EDUCATION NATIONALE)\s+DE L['’]ALPHAB[EÉ]TISATION\b/i,
    "$1 ET DE L'ALPHABETISATION",
  );
  const institutionPostalAddress = (cfg.institution_postal_address || "").trim();
  const institutionPhone = (cfg.institution_phone || "").trim();
  const institutionEmail = (cfg.institution_email || "").trim();
  const institutionCode = (cfg.institution_code || "").trim();
  // One certificate per pupil; both teaching directors sign in a bilingual school.
  const signatories = resolveAttestationSignatories(cfg);
  const dualSignatures = signatories.length > 1;
  const introduction = dualSignatures
    ? `Nous soussignés, ${signatories.map(signer => `<strong>${escapeHtml(signer.name)}</strong>`).join(" et ")},
       <strong>directeurs des études</strong> du <strong>${escapeHtml(institutionName)}</strong>, attestons que l'élève :`
    : `Je soussigné(e), <strong>${escapeHtml(signatories[0].name)}</strong>,
       <strong>${escapeHtml(signatories[0].title)}</strong> du <strong>${escapeHtml(institutionName)}</strong>, atteste que l'élève :`;
  const logoUrl = (cfg.institution_logo_url || "").trim();

  const visaSources: Record<string, string> = {};
  for (const slot of ["french", "arabic"] as const) {
    for (const kind of ["stamp", "signature"] as const) {
      const value = args.attestationVisuals?.[slot]?.[kind];
      if (typeof value === "string" && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value)) visaSources[slot + "-" + kind] = value;
    }
  }

  const pages = rows.map((student, idx) => {
    // Dans un établissement mixte, on utilise le type de la classe de l'élève
    // plutôt que celui de l'établissement ou d'un filtre global.
    const studentEducationType =
      classEducationTypes.get(student.class_id || "") || selectedEducationType;
    const isTechnicalEducation =
      studentEducationType !== "general_secondary" && studentEducationType !== "all";
    const regionalDirectorate = isTechnicalEducation
      ? regionalDirectorateNormalized.replace(
          /(ALPHABETISATION)(?!\s+ET DE L['’]ENSEIGNEMENT TECHNIQUE)(\s+(?:D['’]|DE\s+))/i,
          "$1 ET DE L'ENSEIGNEMENT TECHNIQUE$2",
        )
      : regionalDirectorateNormalized.replace(
          /\s+ET DE L['’]ENSEIGNEMENT TECHNIQUE\b/i,
          "",
        );

    const classLabel =
      (student.class_label || "").trim() ||
      (fallbackClassLabel || "").trim() ||
      "-";

    const birthDateLabel = formatDateShortFr(
      student.birthdate || student.birth_date || null
    );

    const birthPlaceLabel = (student.birth_place || "").trim() || "—";
    const parentNames = (student.parent_names || "").trim();

    const scholarshipLabel =
      student.is_scholarship === true
        ? "boursier"
        : student.is_scholarship === false
        ? "non boursier"
        : "boursier / non boursier";

    const photoUrl =
      attestationPhotoUrlForCurrentOrigin(
        student.photo_url || student.student_photo_url,
        window.location.origin,
      ) || "";

    const ref = `AF-${safeSlug(academicYear).toUpperCase()}-${safeSlug(
      classLabel
    ).toUpperCase()}-${String(idx + 1).padStart(4, "0")}`;

    const bilingual = dualSignatures && (args.arabicSelection === true || args.arabicClassIds?.has(student.class_id || ""));
    const ar = (text: string) => `<span class="ar-label" lang="ar" dir="rtl">${text}</span>`;
    const label = (fr: string, arabic: string) => bilingual ? `${ar(arabic)} ${fr}` : fr;
    const visual = (slot: "french" | "arabic") =>
      (["stamp", "signature"] as const).map(kind => slot + "-" + kind)
        .filter(key => !!visaSources[key])
        .map(key => '<img class="attestation-visa" data-visa="' + key + '" alt="Visa de direction" />').join("");
    return `
      <section class="page${bilingual ? " bilingual-attestation" : ""}">
        <div class="sheet">
          <div class="sheet-border"></div>

          <header class="top">
            <div class="republic${nationalEmblem ? " republic-with-emblem" : ""}">
              ${nationalEmblem ? '<img class="national-emblem" alt="Armoiries de la République de Côte d’Ivoire" width="68" height="60" />' : ""}
              <div class="country">${escapeHtml(countryName)}</div>
              <div class="motto">${escapeHtml(countryMotto)}</div>
              <div class="ministry">${escapeHtml(ministryName)}</div>
              ${regionalDirectorate ? `<div class="regional-directorate">${escapeHtml(regionalDirectorate)}</div>` : ""}
            </div>

            <div class="institution-row">
              <div class="logo-wrap">
                ${
                  logoUrl
                    ? `<img src="${escapeHtml(logoUrl)}" alt="Logo etablissement" class="logo" />`
                    : `<div class="logo-placeholder">LOGO</div>`
                }
              </div>

              <div class="institution">
                <div class="institution-name">${escapeHtml(institutionName)}</div>
                ${
                  institutionStatus
                    ? `<div class="institution-sub">${escapeHtml(institutionStatus)}</div>`
                    : ""
                }
                ${
                  institutionRegion
                    ? `<div class="institution-meta">${escapeHtml(institutionRegion)}</div>`
                    : ""
                }
                ${
                  institutionPostalAddress
                    ? `<div class="institution-meta">${escapeHtml(
                        institutionPostalAddress
                      )}</div>`
                    : ""
                }
                ${
                  institutionPhone || institutionEmail
                    ? `<div class="institution-meta">${escapeHtml(
                        [institutionPhone, institutionEmail].filter(Boolean).join(" - ")
                      )}</div>`
                    : ""
                }
                ${
                  institutionCode
                    ? `<div class="institution-meta">Code etablissement : ${escapeHtml(
                        institutionCode
                      )}</div>`
                    : ""
                }
              </div>
            </div>
          </header>

          <main class="content">
            <div class="title-wrap">
              <div class="doc-ref">Ref. : ${escapeHtml(ref)}</div>
              ${bilingual ? `<div class="ar-title" lang="ar" dir="rtl">شهادة المواظبة المدرسية</div>` : ""}
              <h1>ATTESTATION DE FREQUENTATION</h1>
            </div>

            ${bilingual ? `<p class="arabic-body" lang="ar" dir="rtl">نشهد نحن مديري الدراسات بالمؤسسة بأن التلميذ المذكور أدناه مسجل بصفة رسمية ويتابع دراسته بانتظام.</p>` : ""}
            <p class="body">
              ${introduction}
            </p>

            <div class="student-box">
              <div class="student-main">
                <div class="student-left">
                  <div class="row">
                    <span class="label">${label("Nom et prénoms", "الاسم الكامل")}</span>
                    <span class="value">${escapeHtml(studentOfficialName(student))}${bilingual && student.full_name_ar?.trim() ? `<span class="ar-name" lang="ar" dir="rtl">${escapeHtml(student.full_name_ar)}</span>` : ""}</span>
                  </div>
                  <div class="row">
                    <span class="label">${label("Matricule", "رقم التسجيل")}</span>
                    <span class="value">${escapeHtml(student.matricule || "-")}</span>
                  </div>
                  <div class="row">
                    <span class="label">${label("Classe", "القسم")}</span>
                    <span class="value">${escapeHtml(classLabel)}</span>
                  </div>
                  <div class="row">
                    <span class="label">${label("Année scolaire", "السنة الدراسية")}</span>
                    <span class="value">${escapeHtml(academicYear)}</span>
                  </div>
                  <div class="row">
                    <span class="label">${label("Date de naissance", "تاريخ الميلاد")}</span>
                    <span class="value">${escapeHtml(birthDateLabel)}</span>
                  </div>
                  <div class="row">
                    <span class="label">${label("Lieu de naissance", "مكان الميلاد")}</span>
                    <span class="value">${escapeHtml(birthPlaceLabel)}</span>
                  </div>
                  ${
                    parentNames
                      ? `<div class="row">
                    <span class="label">${label("Parent(s) / tuteur(s)", "ولي الأمر")}</span>
                    <span class="value">${escapeHtml(parentNames)}</span>
                  </div>`
                      : ""
                  }
                </div>

                <div class="student-photo">
                  ${
                    photoUrl
                      ? `<img src="${escapeHtml(photoUrl)}" alt="Photo eleve" class="student-photo-img" />`
                      : `<div class="student-photo-placeholder">PHOTO</div>`
                  }
                </div>
              </div>
            </div>

            ${bilingual ? `<p class="arabic-body" lang="ar" dir="rtl">يتابع دراسته خلال السنة الدراسية المذكورة أعلاه${student.is_scholarship === true ? " بصفته مستفيدا من منحة دراسية" : student.is_scholarship === false ? " دون منحة دراسية" : ""}.</p>` : ""}
            <p class="body justified">
              est régulièrement inscrit(e) dans notre établissement et y suit
              effectivement les cours en qualité de <strong>${escapeHtml(
                scholarshipLabel
              )}</strong> au titre de l'année scolaire susmentionnée.
            </p>

            ${bilingual ? `<p class="arabic-body" lang="ar" dir="rtl">سُلّمت هذه الشهادة للمعني بالأمر للإدلاء بها عند الحاجة.</p>` : ""}
            <p class="body justified">
              La présente attestation lui est delivrée pour servir et valoir ce que
              de droit.
            </p>

            <div class="signature-wrap${dualSignatures ? " signature-wrap-dual" : ""}">
              ${dualSignatures ? `<div class="signature-date">Fait à ${escapeHtml(place)} le ${escapeHtml(today)}</div>` : ""}
              ${signatories.map((signer, index) => `<div class="signature-box">
                ${dualSignatures ? "" : `<div>Fait à ${escapeHtml(place)} le ${escapeHtml(today)}</div>`}
                <div class="signature-title">${escapeHtml(signer.signatureTitle)}</div>
                ${signer.teachingLabel ? `<div class="signature-teaching">${escapeHtml(signer.teachingLabel)}</div>` : ""}
                ${bilingual ? `<div lang="ar" dir="rtl">${index === 0 ? "مدير الدراسات الفرنسية" : "مدير الدراسات العربية"}</div>` : ""}
                <div class="signature-space">${bilingual ? visual(index === 0 ? "french" : "arabic") : ""}</div>
                <div class="signature-name">${escapeHtml(signer.name)}</div>
              </div>`).join("")}
            </div>
          </main>

          <div class="document-branding">Mon Cahier — La plateforme complète de gestion scolaire | www.mon-cahier.com</div>
        </div>
      </section>
    `;
  });

  return `
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Attestations de fréquentation</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #eef2f7;
      color: #0f172a;
      font-family: "Times New Roman", Georgia, serif;
    }

    body {
      padding: 12px;
    }

    .page {
      width: 210mm;
      height: 297mm;
      margin: 0 auto 10px auto;
      page-break-after: always;
      break-after: page;
      overflow: hidden;
    }

    .page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    .sheet {
      position: relative;
      width: 100%;
      height: 297mm;
      background: white;
      padding: 13mm 13mm 18mm 13mm;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .sheet-border {
      position: absolute;
      inset: 10mm;
      border: 1.4px solid #cbd5e1;
      pointer-events: none;
    }

    .top {
      position: relative;
      z-index: 1;
      flex: 0 0 auto;
    }

    .republic {
      text-align: center;
      margin-bottom: 7mm;
    }

    .republic-with-emblem {
      position: relative;
      min-height: 18mm;
      padding: 0 21mm;
    }

    .national-emblem {
      position: absolute;
      right: 0;
      top: 0;
      width: 18mm;
      height: 16mm;
      object-fit: contain;
    }

    .country {
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.3px;
      text-transform: uppercase;
    }

    .motto {
      margin-top: 3px;
      font-size: 11.5px;
      font-style: italic;
    }

    .ministry {
      margin-top: 6px;
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      line-height: 1.25;
    }

    .regional-directorate {
      margin-top: 3px;
      font-size: 9.5px;
      font-weight: 600;
      line-height: 1.25;
      text-transform: uppercase;
    }

    .institution-row {
      display: grid;
      grid-template-columns: 78px 1fr;
      gap: 12px;
      align-items: start;
      margin-bottom: 5mm;
    }

    .logo-wrap {
      width: 78px;
      height: 78px;
      border: 1px solid #cbd5e1;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #fff;
    }

    .logo {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }

    .logo-placeholder {
      font-size: 12px;
      color: #64748b;
      font-weight: 600;
    }

    .institution {
      padding-top: 2px;
    }

    .institution-name {
      font-size: 15px;
      font-weight: 700;
      text-transform: uppercase;
      line-height: 1.15;
    }

    .institution-sub {
      margin-top: 3px;
      font-size: 11.5px;
      font-weight: 600;
    }

    .institution-meta {
      margin-top: 2px;
      font-size: 11px;
      line-height: 1.25;
    }

    .content {
      position: relative;
      z-index: 1;
      margin-top: 4mm;
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }

    .title-wrap {
      text-align: center;
      margin-bottom: 7mm;
    }

    .doc-ref {
      text-align: right;
      font-size: 11px;
      margin-bottom: 6px;
      color: #334155;
      font-family: Arial, Helvetica, sans-serif;
    }

    h1 {
      margin: 0;
      font-size: 19px;
      text-transform: uppercase;
      text-decoration: underline;
      letter-spacing: 0.4px;
    }

    .body {
      font-size: 14px;
      line-height: 1.55;
      margin: 0 0 4mm 0;
    }

    .justified {
      text-align: justify;
    }

    .student-box {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      padding: 8px 10px;
      margin: 4mm 0 5mm 0;
    }

    .student-main {
      display: grid;
      grid-template-columns: 1fr 30mm;
      gap: 10px;
      align-items: start;
    }

    .student-left {
      min-width: 0;
    }

    .student-box .row {
      display: grid;
      grid-template-columns: 42mm 1fr;
      gap: 8px;
      padding: 3px 0;
      border-bottom: 1px dashed #cbd5e1;
      font-size: 13px;
    }

    .student-box .row:last-child {
      border-bottom: none;
    }

    .student-box .label {
      font-weight: 700;
    }

    .student-box .value {
      font-weight: 600;
    }

    .student-photo {
      width: 30mm;
      height: 38mm;
      border: 1px solid #cbd5e1;
      background: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    .student-photo-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .student-photo-placeholder {
      font-size: 11px;
      color: #64748b;
      font-weight: 700;
      letter-spacing: 0.4px;
    }

    .signature-wrap {
      margin-top: auto;
      display: flex;
      justify-content: flex-end;
      padding-top: 4mm;
    }

    .signature-box {
      width: 82mm;
      text-align: center;
      font-size: 13px;
      line-height: 1.45;
    }

    .signature-wrap-dual {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 8mm;
      row-gap: 2mm;
      break-inside: avoid;
    }

    .signature-wrap-dual .signature-box {
      width: auto;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .signature-date {
      grid-column: 1 / -1;
      text-align: right;
      font-size: 13px;
    }

    .signature-teaching {
      font-size: 12px;
    }

    .signature-title {
      margin-top: 8px;
      font-weight: 700;
    }

    .signature-space {
      height: 24mm;
    }

    .signature-name {
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .document-branding {
      position: absolute;
      left: 13mm;
      right: 13mm;
      bottom: 5mm;
      z-index: 2;
      text-align: center;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 8px;
      line-height: 1.2;
      font-weight: 700;
      color: #475569;
      letter-spacing: 0.1px;
      white-space: nowrap;
    }

    .bilingual-attestation .sheet { padding-top: 11mm; }
    .bilingual-attestation .republic { margin-bottom: 3mm; }
    .bilingual-attestation .institution-row { margin-bottom: 2mm; }
    .bilingual-attestation .content { margin-top: 1mm; }
    .bilingual-attestation .title-wrap { margin-bottom: 3mm; }
    .bilingual-attestation .body { font-size: 12px; line-height: 1.35; margin-bottom: 2mm; }
    .bilingual-attestation .student-box { margin: 1mm 0 2mm; padding: 4px 8px; }
    .bilingual-attestation .student-box .row { grid-template-columns: 58mm 1fr; font-size: 12px; padding: 2px 0; }
    .ar-title, .arabic-body, .ar-label, .ar-name { font-family: Arial, "Times New Roman", serif; }
    .ar-title { font-size: 23px; font-weight: bold; margin-bottom: 2px; }
    .arabic-body { font-size: 15px; line-height: 1.35; margin: 0 0 1mm; text-align: right; }
    .ar-label { display: block; font-size: 12px; }
    .ar-name { display: block; text-align: right; }
    .bilingual-attestation .signature-wrap { padding-top: 1mm; }
    .bilingual-attestation .signature-space { display: flex; justify-content: center; align-items: center; gap: 2mm; height: 22mm; }
    .attestation-visa { max-width: 45%; max-height: 21mm; object-fit: contain; }
    @media print {
      body {
        padding: 0;
        background: white;
      }

      .page {
        margin: 0;
      }
    }
  </style>
</head>
<body>
  ${pages.join("\n")}
  <script>
    (function () {
      // One inline source per print batch, shared by every certificate image.
      // No Render image route, remote request or Supabase object is required.
      var nationalEmblemSource = ${JSON.stringify(nationalEmblem || "")};
      var visaSources = ${JSON.stringify(visaSources)};
      document.querySelectorAll(".attestation-visa").forEach(function (img) { img.src = visaSources[img.dataset.visa] || ""; });
      var emblems = Array.from(document.querySelectorAll(".national-emblem"));
      emblems.forEach(function (img) { img.src = nationalEmblemSource; });
      // A blob: print document must wait for the protected photos to finish.
      // DOMContentLoaded does not guarantee that external images are decoded.
      function imageReady(img) {
        if (img.complete) {
          return img.naturalWidth > 0 && img.decode
            ? img.decode().catch(function () {})
            : Promise.resolve();
        }
        return new Promise(function (resolve) {
          var finished = false;
          var timeout;
          function done() {
            if (finished) return;
            finished = true;
            clearTimeout(timeout);
            resolve();
          }
          timeout = setTimeout(done, 12000);
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
          if (img.complete) done();
        }).then(function () {
          return img.naturalWidth > 0 && img.decode
            ? img.decode().catch(function () {})
            : undefined;
        });
      }
      window.addEventListener("DOMContentLoaded", async function () {
        var photos = Array.from(document.querySelectorAll(".student-photo-img"));
        await Promise.all(emblems.map(imageReady));
        await Promise.all(photos.map(imageReady));
        await Promise.all(Array.from(document.querySelectorAll(".attestation-visa")).map(imageReady));
        photos.forEach(function (img) {
          if (img.naturalWidth > 0) return;
          var placeholder = document.createElement("div");
          placeholder.className = "student-photo-placeholder";
          placeholder.textContent = "PHOTO";
          img.replaceWith(placeholder);
        });
        try {
          window.focus();
          window.print();
        } catch (e) {}
      }, { once: true });
    })();
  </script>
</body>
</html>
  `;
}

function openPrintDocument(html: string, reservedWindow?: Window | null) {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const win = reservedWindow || window.open(url, "_blank");
  if (reservedWindow) reservedWindow.location.href = url;
  if (!win) {
    URL.revokeObjectURL(url);
    throw new Error(
      "Impossible d'ouvrir la fenetre de l'attestation. Verifiez le bloqueur de pop-up."
    );
  }

  const revoke = () => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  };

  try {
    win.addEventListener(
      "load",
      () => {
        setTimeout(revoke, 15000);
      },
      { once: true }
    );
  } catch {
    setTimeout(revoke, 15000);
  }

  try {
    win.focus();
  } catch {}
}

/* =========================
   Page
========================= */

export default function AdminStudentsByClassPage() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [teachingRoster, setTeachingRoster] = useState<{ classId: string; items: StudentRow[] } | null>(null);
  const [teachingRosterLoading, setTeachingRosterLoading] = useState(false);
  const [teachingRosterError, setTeachingRosterError] = useState<string | null>(null);
  const [teachingRosterRefresh, setTeachingRosterRefresh] = useState(0);
  const [cfg, setCfg] = useState<InstitutionSettings>({});
  const [academicYear, setAcademicYear] = useState("");

  const [educationScope, setEducationScope] = useState<EducationScopeValue>(
    DEFAULT_EDUCATION_SCOPE,
  );
  const level = educationScope.levelCode;
  const classId = educationScope.classId;
  // Arabic lists combine administrative enrollments and verified teaching links.
  const selectedClass = classes.find((row) => row.id === classId);
  const classPrograms = useMemo(() =>
    readStudentProgramSettings(cfg.settings_json).years[academicYear]?.classes, [cfg.settings_json, academicYear]);
  const selectedTracks = classPrograms?.[classId]?.tracks;
  const isArabicClassSelection = selectedTracks?.length
    ? selectedTracks.length === 1 && selectedTracks[0] === "arabic"
    : Boolean(selectedClass && /(?:^|[\s—-])(?:arabe|arabic|ar)(?:$|[\s—-])/i.test(
      String(selectedClass.name || selectedClass.label || ""),
    ));
  // Restrict the new CSV action to ordinary schools, not bilingual programs.
  // Wait for verified school settings rather than assuming a missing setting
  // means a school is ordinary during the initial loading state.
  const ordinarySchoolCsvEnabled = cfg.settings_json != null &&
    !isBilingualSchool(parseSchoolCyclesSettings(cfg.settings_json));
  const isPrimaryClassSelection = /^(?:MAT|CP[12]|CE[12]|CM[12])$/i.test(
    String(selectedClass?.level || level || "").trim(),
  );
  const canEnrollArabicOnly = cfg.arabic_direct_enrollment === true;
  const isEpcFrenchClass = canEnrollArabicOnly && selectedTracks?.length === 1 && selectedTracks[0] === "french";
  const usesTeachingActions = isArabicClassSelection || isEpcFrenchClass;
  const teaching = isArabicClassSelection ? "arabic" : "french";
  const teachingLabel = isArabicClassSelection ? "arabe" : "française";
  const usesTeachingRoster = isArabicClassSelection ||
    Boolean(isEpcFrenchClass && classPrograms?.[classId]?.linkedStudentIds?.length);
  const frenchClasses = isArabicClassSelection ? classes.filter(row => {
    const tracks = classPrograms?.[row.id]?.tracks;
    return tracks?.length === 1 && tracks[0] === "french";
  }) : [];
  const [q, setQ] = useState("");

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [loading, setLoading] = useState(true);
  const [docsLoading, setDocsLoading] = useState(false);
  const [attestationVisaEnabled, setAttestationVisaEnabled] = useState<boolean | null>(null);
  const [attestationVisaSaving, setAttestationVisaSaving] = useState(false);
  const bilingualAttestationSchool = cfg.settings_json != null && isBilingualSchool(parseSchoolCyclesSettings(cfg.settings_json));
  useEffect(() => {
    setAttestationVisaEnabled(null);
    if (!bilingualAttestationSchool) return;
    const controller = new AbortController();
    fetch("/api/admin/institution/attestation-direction-visuals", { cache: "no-store", signal: controller.signal })
      .then(async res => { if (res.ok) { const data = await res.json(); if (!controller.signal.aborted) setAttestationVisaEnabled(data.enabled === true); } })
      .catch(() => {});
    return () => controller.abort();
  }, [bilingualAttestationSchool, cfg.settings_json]);
  const [dobExporting, setDobExporting] = useState(false);
  const [authErr, setAuthErr] = useState(false);
  const [role, setRole] = useState<string | null | undefined>(undefined);
  const [msg, setMsg] = useState<string | null>(null);

  const [editing, setEditing] = useState<null | {
    id: string;
    first_name: string;
    last_name: string;
    matricule: string;
  }>(null);

  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignMode, setAssignMode] = useState<"new" | "transfer" | "add">("new");
  const [assigning, setAssigning] = useState(false);
  const [frenchClassId, setFrenchClassId] = useState("");

  const [form, setForm] = useState({
    new_last_name: "",
    new_first_name: "",
    new_matricule: "",
    new_is_affecte: "",
    new_is_boarder: "",
    transfer_matricule: "",
  });

  const [identitySearch, setIdentitySearch] = useState({
    last_name: "",
    first_name: "",
  });
  const searchName = identitySearch.last_name.trim();
  const searchGivenNames = identitySearch.first_name.trim();
  const searchReady = usesTeachingActions ? searchName.split(/\s+/).length >= 2 :
    searchName.length >= 2 && Boolean(searchGivenNames);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [spellingSuggestions, setSpellingSuggestions] = useState(false);
  const [searchItems, setSearchItems] = useState<SearchStudentRow[]>([]);
  const [selectedStu, setSelectedStu] = useState<SearchStudentRow | null>(null);

  const searchAbort = useRef<AbortController | null>(null);

  const canCreateOrEditStudents =
    role === "admin" ||
    role === "super_admin" ||
    role === "founder" ||
    role === "file_correspondent";
  const isFinanceRole = role === "finance_manager" || role === "finance";
  const canTransferOrRemoveStudents =
    canCreateOrEditStudents || isFinanceRole;
  const financeTransferOnly = isFinanceRole && !canCreateOrEditStudents;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch("/api/auth/role", { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!cancelled) setRole(json?.role ? String(json.role) : null);
      } catch {
        if (!cancelled) setRole(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  function resetAssign() {
    setFrenchClassId("");
    setAssignMode(financeTransferOnly ? "transfer" : "new");
    setForm({
      new_last_name: "",
      new_first_name: "",
      new_matricule: "",
      new_is_affecte: "",
      new_is_boarder: "",
      transfer_matricule: "",
    });
    setIdentitySearch({ last_name: "", first_name: "" });
    setSearchItems([]);
    setSearchError(null);
    setSearchHasMore(false);
    setSelectedStu(null);
  }

  async function loadInstitutionAndYears() {
    let currentYear = "";

    try {
      const [settingsRes, yearsRes] = await Promise.all([
        fetch("/api/admin/institution/settings", { cache: "no-store" }),
        fetch("/api/admin/institution/academic-years", { cache: "no-store" }),
      ]);

      if (settingsRes.status === 401 || yearsRes.status === 401) {
        setAuthErr(true);
        return;
      }

      const settingsJson = await settingsRes.json().catch(() => ({}));
      if (settingsRes.ok) {
        setCfg({
          institution_name: settingsJson?.institution_name ?? "",
          institution_label: settingsJson?.institution_label ?? "",
          name: settingsJson?.name ?? "",
          institution_logo_url: settingsJson?.institution_logo_url ?? "",
          institution_phone: settingsJson?.institution_phone ?? "",
          institution_email: settingsJson?.institution_email ?? "",
          institution_region: settingsJson?.institution_region ?? "",
          institution_postal_address:
            settingsJson?.institution_postal_address ?? "",
          institution_status: settingsJson?.institution_status ?? "",
          institution_head_name: settingsJson?.institution_head_name ?? "",
          institution_head_title: settingsJson?.institution_head_title ?? "",
          settings_json: settingsJson?.settings_json ?? {},
          country_name: settingsJson?.country_name ?? "",
          country_motto: settingsJson?.country_motto ?? "",
          ministry_name: settingsJson?.ministry_name ?? "",
          institution_code: settingsJson?.institution_code ?? "",
          arabic_direct_enrollment: settingsJson?.arabic_direct_enrollment === true,
        });
      }

      const yearsJson = await yearsRes.json().catch(() => ({}));
      if (yearsRes.ok && yearsJson?.ok && Array.isArray(yearsJson.items)) {
        const items = yearsJson.items as Array<{
          code?: string | null;
          start_date?: string | null;
          is_current?: boolean;
        }>;

        const mapped = items
          .map((row, idx) => ({
            id: String(idx),
            code: String(row.code || "").trim(),
            start_date: row.start_date ? String(row.start_date) : "",
            is_current: row.is_current === true,
          }))
          .filter((x) => x.code);

        mapped.sort((a, b) => {
          const ak = a.start_date || a.code;
          const bk = b.start_date || b.code;
          return ak.localeCompare(bk);
        });

        const current = mapped.find((y) => y.is_current);
        currentYear =
          current?.code ||
          mapped[mapped.length - 1]?.code ||
          computeAcademicYearFromDate();
      } else {
        currentYear = computeAcademicYearFromDate();
      }
    } catch {
      currentYear = computeAcademicYearFromDate();
    } finally {
      setAcademicYear(currentYear || computeAcademicYearFromDate());
    }
  }

  useEffect(() => {
    (async () => {
      setLoading(true);
      setMsg(null);

      try {
        const [classesRes, studentsRes] = await Promise.all([
          fetch("/api/admin/classes?limit=999", { cache: "no-store" }),
          fetch("/api/admin/students", { cache: "no-store" }),
        ]);

        if (classesRes.status === 401 || studentsRes.status === 401) {
          setAuthErr(true);
          setLoading(false);
          return;
        }

        const [classesJson, studentsJson] = await Promise.all([
          classesRes.json().catch(() => ({})),
          studentsRes.json().catch(() => ({})),
        ]);

        if (!classesRes.ok || !studentsRes.ok) {
          throw new Error(
            classesJson?.error || studentsJson?.error || "HTTP_ERROR"
          );
        }

        setClasses((classesJson.items || []) as ClassRow[]);
        setStudents((studentsJson.items || []) as StudentRow[]);

        await loadInstitutionAndYears();
      } catch (e: any) {
        setMsg(e?.message || "Erreur de chargement");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    setTeachingRoster(null);
    setTeachingRosterError(null);
    if (!classId || !usesTeachingRoster) {
      setTeachingRosterLoading(false);
      return;
    }

    const controller = new AbortController();
    setTeachingRosterLoading(true);
    (async () => {
      try {
        const response = await fetch(
          `/api/admin/classes/${encodeURIComponent(classId)}/roster`,
          { cache: "no-store", signal: controller.signal },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload?.error || "ROSTER_UNAVAILABLE");
        // Do not infer membership from labels or create extra enrollments:
        // the backend verifies institution, year, cycle, and explicit links.
        if (payload?.class?.teaching_track !== teaching) {
          throw new Error("L’enseignement de cette classe n’est pas configuré.");
        }
        const classLabel = String(payload.class.label || selectedClass?.name || "");
        const rows: StudentRow[] = (payload.students || []).map((student: StudentRow) => ({
          ...student,
          class_id: classId,
          class_label: classLabel,
          level: selectedClass ? getClassLevelCode(selectedClass) : null,
          pedagogical_link: teaching === "arabic" || student.pedagogical_link === true,
        }));
        if (!controller.signal.aborted) setTeachingRoster({ classId, items: rows });
      } catch (error) {
        if (!controller.signal.aborted) setTeachingRosterError(
          error instanceof Error ? error.message : "Impossible de charger les élèves de cet enseignement.",
        );
      } finally {
        if (!controller.signal.aborted) setTeachingRosterLoading(false);
      }
    })();
    return () => controller.abort();
  }, [classId, usesTeachingRoster, teaching, teachingRosterRefresh, selectedClass]);

  const classLevelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of classes) {
      map.set(c.id, getClassLevelCode(c));
    }
    return map;
  }, [classes]);

  const studentsFiltered = useMemo(() => {
    let list = students;
    if (classId && usesTeachingRoster) {
      const actualById = new Map(students.map((row) => [row.id, row]));
      list = (teachingRoster?.classId === classId ? teachingRoster.items : [])
        .map((row) => ({
          ...(actualById.get(row.id) || {}),
          ...row,
          photo_url: actualById.get(row.id)?.photo_url || row.photo_url || null,
        })) as StudentRow[];
    }

    if (level) {
      list = list.filter(
        (s) => (s.level ?? classLevelById.get(s.class_id || "") ?? "") === level
      );
    }

    if (classId) {
      list = list.filter((s) => s.class_id === classId);
    }

    if (q.trim()) {
      const k = norm(q.trim());
      list = list.filter((s) => {
        const full = s.full_name || "";
        const display = nomAvantPrenoms(full);
        return (
          norm(full).includes(k) ||
          norm(display).includes(k) ||
          norm(s.matricule ?? "").includes(k)
        );
      });
    }

    return [...list].sort((a, b) =>
      nomAvantPrenoms(a.full_name).localeCompare(
        nomAvantPrenoms(b.full_name),
        undefined,
        { sensitivity: "base" }
      )
    );
  }, [students, level, classId, q, classLevelById, usesTeachingRoster, teachingRoster]);

  const total = studentsFiltered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pageSafe = Math.min(Math.max(1, page), totalPages);
  const startIdx = (pageSafe - 1) * pageSize;
  const endIdx = startIdx + pageSize;
  const pageItems = studentsFiltered.slice(startIdx, endIdx);

  const pageIds = useMemo(() => pageItems.map((s) => s.id), [pageItems]);

  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));

  const somePageSelected =
    pageIds.length > 0 && pageIds.some((id) => selectedIds.has(id));

  const selectedStudents = useMemo(() => {
    return studentsFiltered.filter((s) => selectedIds.has(s.id));
  }, [studentsFiltered, selectedIds]);

  useEffect(() => {
    setPage(1);
  }, [level, classId, q, pageSize]);

  useEffect(() => {
    setSelectedIds((prev) => {
      const visibleIds = new Set(studentsFiltered.map((s) => s.id));
      const next = new Set<string>();
      prev.forEach((id) => {
        if (visibleIds.has(id)) next.add(id);
      });
      return next;
    });
  }, [studentsFiltered]);

  useEffect(() => {
    searchAbort.current?.abort();
    setSearchError(null);
    setSearchItems([]);
    setSearchHasMore(false);
    setSpellingSuggestions(false);
    if (!assignOpen || assignMode === "new") {
      setSearchBusy(false);
      return;
    }

    if (!searchReady) {
      setSearchBusy(false);
      return;
    }

    setSearchBusy(true);
    const ctrl = new AbortController();
    searchAbort.current = ctrl;

    const tid = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ academic_year: academicYear, limit: "50" });
        if (usesTeachingActions) params.set("full_name", searchName);
        else {
          params.set("last_name", searchName);
          params.set("first_name", searchGivenNames);
        }
        const res = await fetch(`/api/admin/students/search?${params}`, {
          signal: ctrl.signal, cache: "no-store",
        });
        const json = await res.json().catch(() => ({}));
        if (ctrl.signal.aborted) return;

        if (res.ok) {
          setSearchItems(Array.isArray(json?.items) ? json.items : []);
          setSearchHasMore(json?.has_more === true);
          setSpellingSuggestions(json?.spelling_suggestions === true);
        } else {
          setSearchError(res.status === 401
            ? "Votre session a expiré. Reconnectez-vous pour rechercher un élève."
            : "La recherche des élèves a échoué. Réessayez.");
        }
      } catch (e: any) {
        if (!ctrl.signal.aborted && e?.name !== "AbortError") {
          setSearchError("Impossible de rechercher les élèves. Vérifiez votre connexion puis réessayez.");
        }
      } finally {
        if (!ctrl.signal.aborted) setSearchBusy(false);
      }
    }, 250);

    return () => {
      clearTimeout(tid);
      ctrl.abort();
    };
  }, [assignOpen, assignMode, searchName, searchGivenNames, searchReady, academicYear, searchAttempt, usesTeachingActions]);

  function toggleStudentSelection(studentId: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
  }

  function toggleSelectAllPage(checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      pageIds.forEach((id) => {
        if (checked) next.add(id);
        else next.delete(id);
      });
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function openEdit(student: StudentRow) {
    const fullParts = (student.full_name || "").trim().split(/\s+/).filter(Boolean);
    const first_name = (student.first_name || "").trim() || fullParts.slice(1).join(" ");
    const last_name = (student.last_name || "").trim() || fullParts[0] || "";

    setEditing({
      id: student.id,
      first_name,
      last_name,
      matricule: student.matricule || "",
    });
  }

  async function saveEdit() {
    if (!editing) return;

    setSaving(true);
    setMsg(null);

    try {
      const res = await fetch(
        `/api/admin/students/${encodeURIComponent(editing.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            first_name: editing.first_name || null,
            last_name: editing.last_name || null,
            matricule: editing.matricule || null,
          }),
        }
      );

      const json = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setAuthErr(true);
        return;
      }

      if (!res.ok) throw new Error(json?.error || "SAVE_FAILED");

      setStudents((prev) =>
        prev.map((s) =>
          s.id === editing.id
            ? {
                ...s,
                first_name: editing.first_name || null,
                last_name: editing.last_name || null,
                full_name:
                  [editing.last_name, editing.first_name]
                    .filter(Boolean)
                    .join(" ") || s.full_name,
                matricule: editing.matricule || null,
              }
            : s
        )
      );

      setEditing(null);
      setMsg("Eleve mis a jour");
    } catch (e: any) {
      setMsg(e?.message || "Erreur de sauvegarde");
    } finally {
      setSaving(false);
    }
  }

  async function removeFromClass(student: StudentRow) {
    if (!student.class_id || student.pedagogical_link) return;

    const ok = window.confirm(
      `RETIRER = SUPPRIMER DÉFINITIVEMENT. Supprimer ${nomAvantPrenoms(
        student.full_name
      )} de la base de données ? Ses inscriptions, appels, notes et données financières seront aussi effacés. Cette action est irréversible. Pour changer de classe, utilisez Transférer.`
    );

    if (!ok) return;

    setRemovingId(student.id);
    setMsg(null);

    try {
      const res = await fetch("/api/admin/enrollments/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ class_id: student.class_id, student_id: student.id }),
      });

      const json = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setAuthErr(true);
        return;
      }

      if (!res.ok) throw new Error(json?.error || "REMOVE_FAILED");

      setStudents((prev) => prev.filter((x) => x.id !== student.id));

      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(student.id);
        return next;
      });

      setMsg("Élève supprimé définitivement de la base de données");
    } catch (e: any) {
      setMsg(e?.message || "Erreur lors du retrait");
    } finally {
      setRemovingId(null);
    }
  }

  function exportSelectedOrdinaryClassCsv() {
    if (!ordinarySchoolCsvEnabled || !classId || !selectedClass || loading) {
      setMsg("Choisissez une classe d'un établissement ordinaire avant l'export CSV.");
      return;
    }
    // Export the entire loaded class, independently of pagination, checkboxes
    // and the on-screen search. No extra Supabase/Render request is made.
    const label = selectedClass.name || selectedClass.label || selectedClass.level || "Classe";
    const year = academicYear || computeAcademicYearFromDate();
    try {
      const { csv, count } = buildOrdinaryClassRosterCsv({
        classId,
        classLabel: label,
        academicYear: year,
        students,
      });
      if (!count) {
        setMsg("Aucun élève dans cette classe à exporter.");
        return;
      }
      const name = ordinaryClassRosterCsvFilename({
        institutionName: institutionDisplayName(cfg),
        classLabel: label,
        academicYear: year,
      });
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      setMsg(`Export CSV : ${count} élève${count > 1 ? "s" : ""} de la classe ${label}.`);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Impossible de générer le fichier CSV.");
    }
  }

  async function exportDobConnectExcel() {
    if (loading || dobExporting || !ordinarySchoolCsvEnabled ||
        educationScope.educationType !== "general_secondary") return;
    setDobExporting(true);
    setMsg(null);
    try {
      // Même source locale que la liste de classe : aucune requête Supabase,
      // aucun fichier enregistré sur Render et aucune donnée fictive.
      const targetClasses = classes.filter(row =>
        normalizeClassEducationType(row) === "general_secondary" &&
        (!classId || row.id === classId) &&
        (!level || getClassLevelCode(row) === level));
      const output = buildDobConnectExport({
        institutionCode: String(cfg.institution_code || ""),
        classes: targetClasses,
        students,
      });
      if (!output.count) {
        setMsg("Aucun élève correspondant à exporter vers DOB CONNECT.");
        return;
      }
      const XLSX = await import("xlsx");
      const sheet = XLSX.utils.aoa_to_sheet(output.rows, { cellDates: true });
      // Le modèle fourni exige 14 colonnes et ces intitulés, dès la ligne 1.
      sheet["!cols"] = [12, 13, 12, 19, 24, 30, 9, 16, 23, 17, 15, 17, 12, 14]
        .map(wch => ({ wch }));
      for (let rowIndex = 2; rowIndex <= output.rows.length; rowIndex++) {
        const cell = sheet[`H${rowIndex}`];
        if (cell?.t === "d") cell.z = "dd/mm/yyyy";
      }
      const workbook = XLSX.utils.book_new();
      // Nom de l'onglet préservé, même si le modèle contient plusieurs niveaux.
      XLSX.utils.book_append_sheet(workbook, sheet, "4eme1");
      const data = XLSX.write(workbook, { bookType: "xlsx", type: "array", cellDates: true });
      const url = URL.createObjectURL(new Blob([data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const filename = "DOB_CONNECT_" + (academicYear || "annee_scolaire")
        .replace(/[^a-zA-Z0-9_-]/g, "_") +
        (classId ? "_classe" : "_etablissement") + ".xlsx";
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      setMsg("Export DOB CONNECT : " + output.count + " élève(s)." +
        (output.missingClassNumbers.length
          ? " Attention : numéro de classe non renseigné pour " +
            output.missingClassNumbers.join(", ") + ". Complétez-le avant l'import."
          : ""));
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Impossible de générer le fichier DOB CONNECT.");
    } finally {
      setDobExporting(false);
    }
  }

  function openClassListPdf() {
    if (!classId) {
      setMsg("Choisissez d'abord une classe avant d'exporter la liste PDF.");
      return;
    }

    const qs = new URLSearchParams();
    const year = academicYear || computeAcademicYearFromDate();
    if (year) qs.set("academic_year", year);

    const url = `/admin/classes/liste/${encodeURIComponent(classId)}${qs.toString() ? `?${qs.toString()}` : ""}`;
    const win = window.open(url, "_blank", "noopener,noreferrer");

    if (!win) {
      setMsg("Impossible d'ouvrir la liste PDF. Verifiez le bloqueur de pop-up du navigateur.");
      return;
    }

    try {
      win.focus();
    } catch {}
  }

  async function toggleAttestationVisas() {
    if (attestationVisaEnabled === null || attestationVisaSaving) return;
    const enabled = !attestationVisaEnabled;
    if (enabled && !window.confirm("Confirmez-vous que les deux directeurs ont autorisé l’utilisation de leurs signatures et cachets sur les attestations de fréquentation arabes ?")) return;
    setAttestationVisaSaving(true);
    try {
      const res = await fetch("/api/admin/institution/attestation-direction-visuals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled, confirmedByDirectors: enabled }) });
      if (!res.ok) throw Error("Impossible de modifier l’autorisation des visas.");
      setAttestationVisaEnabled(enabled);
      setMsg(enabled ? "Visas numériques autorisés pour les attestations arabes." : "Visas numériques désactivés.");
    } catch (error) { setMsg(error instanceof Error ? error.message : "Erreur de configuration."); }
    finally { setAttestationVisaSaving(false); }
  }

  async function generateAttestations(rows: StudentRow[], label: string) {
    if (!rows.length) {
      setMsg(`Aucun eleve pour ${label}.`);
      return;
    }

    setDocsLoading(true);
    setMsg(null);
    let reservedWindow: Window | null = null;
    let warning = "";
    try {
      const cls = classes.find((c) => c.id === classId);
      const arabicSelection = isArabicClassSelection && selectedTracks?.length === 1 && selectedTracks[0] === "arabic";
      const arabicClassIds = new Set(Object.entries(classPrograms || {}).filter(([, policy]) => policy.tracks.length === 1 && policy.tracks[0] === "arabic").map(([id]) => id));
      let attestationVisuals: Parameters<typeof buildAttestationHtml>[0]["attestationVisuals"];
      if (bilingualAttestationSchool && (arabicSelection || rows.some(row => arabicClassIds.has(row.class_id || "")))) {
        reservedWindow = window.open("about:blank", "_blank");
        if (!reservedWindow) throw Error("Impossible d’ouvrir la fenêtre d’impression.");
        try {
          const response = await fetch("/api/admin/institution/attestation-direction-visuals?images=1", { cache: "no-store" });
          if (response.ok) {
            const data = await response.json();
            if (data.enabled) {
              attestationVisuals = data.visuals;
              if (!attestationVisuals?.french?.signature || !attestationVisuals?.arabic?.signature || !attestationVisuals?.french?.stamp || !attestationVisuals?.arabic?.stamp) warning = " Certains visas sont manquants : signature manuelle nécessaire.";
            } else warning = " Visas numériques non autorisés : signature manuelle nécessaire.";
          } else warning = " Visas numériques indisponibles : signature manuelle nécessaire.";
        } catch { warning = " Visas numériques indisponibles : signature manuelle nécessaire."; }
      }

      const html = buildAttestationHtml({
        cfg,
        academicYear: academicYear || computeAcademicYearFromDate(),
        rows,
        fallbackClassLabel: cls?.name || cls?.label || "",
        classEducationTypes: new Map(
          classes.map((studentClass) => [studentClass.id, normalizeClassEducationType(studentClass)]),
        ),
        selectedEducationType: educationScope.educationType,
        arabicSelection,
        arabicClassIds,
        attestationVisuals,
      });

      openPrintDocument(html, reservedWindow);

      setMsg(
        `${rows.length} attestation${rows.length > 1 ? "s" : ""} prete${
          rows.length > 1 ? "s" : ""
        } a imprimer${warning}`
      );
    } catch (e: any) {
      reservedWindow?.close();
      setMsg(e?.message || "Impossible de generer les attestations");
    } finally {
      setDocsLoading(false);
    }
  }

  function chooseStudent(it: SearchStudentRow) {
    setSelectedStu(it);
    setForm((f) => ({ ...f, transfer_matricule: "" }));
  }

  async function submitAssign() {
    if (!classId) {
      setMsg("Choisissez d'abord une classe.");
      return;
    }

    if (!canCreateOrEditStudents && assignMode === "new") {
      setAssignMode("transfer");
      setMsg("Le gestionnaire financier peut transferer un eleve existant, mais ne peut pas creer une nouvelle fiche eleve.");
      return;
    }

    setAssigning(true);
    setMsg(null);

    try {
      let body: unknown;
      const creatingArabicStudent = isArabicClassSelection && assignMode === "new";
      const creatingFrenchHome = creatingArabicStudent && (!canEnrollArabicOnly || Boolean(frenchClassId));
      const enrollmentClassId = creatingFrenchHome ? frenchClassId : classId;

      if (assignMode === "new") {
        if (creatingFrenchHome && !frenchClasses.some(row => row.id === enrollmentClassId)) {
          throw new Error("Choisissez la classe française pour ouvrir le dossier de l’élève.");
        }
        const first_name = form.new_first_name.trim();
        const last_name = form.new_last_name.trim();
        const matricule = form.new_matricule.trim();
        if (!first_name || !last_name) {
          throw new Error("Renseignez le nom et au moins un prénom.");
        }

        body = {
          action: creatingArabicStudent && !creatingFrenchHome ? "create_arabic" : "create_and_assign",
          class_id: enrollmentClassId,
          ...(creatingFrenchHome ? { create_only: true } : {}),
          first_name: first_name || null,
          last_name: last_name || null,
          matricule: matricule || null,
          is_affecte:
            form.new_is_affecte === ""
              ? null
              : form.new_is_affecte === "true",
          is_boarder:
            form.new_is_boarder === ""
              ? null
              : form.new_is_boarder === "true",
        };
      } else {
        const matricule = form.transfer_matricule.trim();
        if (!selectedStu?.id && !matricule) {
          throw new Error("Renseignez un matricule ou sélectionnez un élève dans la recherche.");
        }
        body = {
          ...(usesTeachingActions ? { operation: assignMode } : { action: "assign" }),
          ...(isEpcFrenchClass ? { teaching } : {}),
          class_id: classId,
          ...(selectedStu?.id ? { student_id: selectedStu.id } : { matricule }),
        };
      }

      const teachingOperation = usesTeachingActions && assignMode !== "new";
      const post = (path: string, payload: unknown) => fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      let res = await post(
        teachingOperation ? "/api/admin/classes/arabic-link" : "/api/admin/enrollments/assign",
        body,
      );
      let json = await res.json().catch(() => ({}));
      const administrativeTransfer = canEnrollArabicOnly && teachingOperation && assignMode === "transfer" && res.status === 409 &&
        json?.error === `${teaching}_administrative_transfer_required`;
      if (administrativeTransfer) {
        res = await post("/api/admin/enrollments/assign", {
          action: isArabicClassSelection ? "assign_arabic" : "assign",
          class_id: classId,
          student_id: json.student_id,
          source_class_id: json.source_class_id,
        });
        json = await res.json().catch(() => ({}));
      }

      if (res.status === 401) {
        setAuthErr(true);
        return;
      }

      if (!res.ok) {
        const messages: Record<string, string> = {
          invalid_origin: "Adresse du site non autorisée. Ouvrez Mon Cahier sur https://www.mon-cahier.com puis réessayez.",
          arabic_class_not_configured: "Cette classe n'est pas configurée pour l'enseignement arabe.",
          french_class_not_configured: "Cette classe n’est pas configurée pour l’enseignement français.",
          arabic_home_not_configured: "L’élève doit avoir une inscription administrative dans l’enseignement arabe.",
          french_transfer_required: "L’élève suit déjà le français. Choisissez « Transférer un élève » pour changer sa classe française.",
          french_add_required: "L’élève suit l’arabe seul. Choisissez « Ajouter à un autre enseignement ».",
          prior_french_class_requires_review: "Vérifiez le rattachement français actuel avant le transfert.",
          multiple_french_links_require_review: "Plusieurs rattachements français existent. Vérifiez le dossier avant de transférer.",
          french_class_full: "Cette classe française a atteint sa limite de rattachements.",
          other_teaching_would_be_lost: "Cette destination rendrait le rattachement à l’autre enseignement indisponible. Choisissez une classe compatible.",
          administrative_source_changed: "La classe d’origine a changé. Vérifiez l’inscription avant de réessayer.",
          french_home_not_configured: "Configurez d'abord l'enseignement français dans la classe administrative de l'élève.",
          student_has_no_home_class: "Inscrivez d'abord cet élève dans sa classe administrative française.",
          student_not_same_level_or_cycle: "Les niveaux et cycles français/arabe peuvent différer entre primaire et secondaire. Vérifiez la configuration des deux classes.",
          student_not_same_cycle_or_eligible_level: isEpcFrenchClass
            ? "Vérifiez le cycle et le niveau des deux classes. Si l’une relève de la maternelle, choisissez une classe compatible."
            : "Vérifiez que les deux classes ont un cycle activé et un niveau renseigné. Les parcours français/arabe sont indépendants au primaire et au secondaire.",
          student_home_ambiguous_for_year: "Plusieurs inscriptions administratives sont actives : vérifiez la fiche de l'élève.",
          prior_arabic_class_requires_review: "L'ancienne affectation arabe doit être vérifiée avant ce transfert.",
          multiple_arabic_links_require_review: "Plusieurs affectations arabes existent : corrigez-les avant de continuer.",
          settings_changed_reload_required: "La répartition a changé : réessayez après actualisation.",
          save_failed: "Enregistrement impossible. Aucun rattachement nouveau n'a été confirmé. Réessayez après avoir vérifié la connexion.",
          arabic_class_full: "Cette classe arabe a atteint sa limite de rattachements.",
          arabic_transfer_required: "Cet élève suit déjà l’enseignement arabe dans une autre classe. Choisissez « Transférer un élève ».",
          arabic_add_required: "Cet élève suit actuellement le français seul. Choisissez « Ajouter à un autre enseignement ».",
          arabic_administrative_source_required: "La classe arabe d’origine a changé. Vérifiez l’inscription de l’élève avant de réessayer.",
          student_not_found: "Élève introuvable dans cet établissement.",
        };
        throw new Error(messages[String(json?.error)] || json?.error || "ASSIGN_FAILED");
      }

      if (teachingOperation && !administrativeTransfer) {
        setTeachingRosterRefresh((value) => value + 1);
        setAssignOpen(false);
        resetAssign();
        const otherClass = isArabicClassSelection ? "sa classe française" : "sa classe arabe";
        setMsg(json?.already_present
          ? `Cet élève figure déjà dans cette classe ${teachingLabel}.`
          : json?.transferred
            ? `Élève transféré dans cette classe ${teachingLabel}. Il reste inscrit dans ${otherClass}.`
            : `Élève ajouté à cette classe ${teachingLabel}. Il reste inscrit dans ${otherClass}.`);
        await loadInstitutionAndYears();
        return;
      }

      const stu = json?.student as {
        id: string;
        first_name: string | null;
        last_name: string | null;
        matricule: string | null;
        photo_url?: string | null;
      };

      if (!stu?.id) throw new Error("Reponse incomplete: student manquant.");

      const cls = classes.find((c) => c.id === enrollmentClassId);
      const full =
        [stu.last_name || "", stu.first_name || ""].filter(Boolean).join(" ").trim() ||
        "-";

      setStudents((prev) => {
        const existing = prev.find((x) => x.id === stu.id);
        const class_label = cls?.name || cls?.label || null;
        const levelOfClass = cls?.level || null;

        if (existing) {
          return prev.map((x) =>
            x.id === stu.id
              ? {
                  ...x,
                  first_name: stu.first_name || null,
                  last_name: stu.last_name || null,
                  full_name: full,
                  class_id: enrollmentClassId,
                  class_label,
                  matricule: stu.matricule,
                  photo_url: stu.photo_url || x.photo_url || null,
                  level: levelOfClass,
                }
              : x
          );
        }

        return [
          ...prev,
          {
            id: stu.id,
            first_name: stu.first_name || null,
            last_name: stu.last_name || null,
            full_name: full,
            class_id: enrollmentClassId,
            class_label,
            matricule: stu.matricule,
            photo_url: stu.photo_url || null,
            level: levelOfClass,
          },
        ];
      });

      if (creatingFrenchHome) {
        resetAssign();
        setAssignMode("add");
        setSelectedStu({
          ...stu,
          class_id: enrollmentClassId,
          class_label: cls?.name || cls?.label || null,
        });
        setMsg("Dossier créé dans la classe française. Confirmez maintenant l’ajout à la classe arabe.");
        return;
      }
      setAssignOpen(false);
      resetAssign();
      if (creatingArabicStudent || administrativeTransfer) {
        setTeachingRosterRefresh((value) => value + 1);
        setMsg(creatingArabicStudent ? "Élève inscrit dans la classe arabe." : `Élève transféré dans la classe ${teachingLabel}.`);
        return;
      }

      const financeTransfer = json?.finance_transfer as
        | {
            attempted?: boolean;
            moved_charges?: number;
            preserved_paid_amount?: number;
            warnings?: string[];
          }
        | undefined;

      if (assignMode === "new") {
        setMsg("Eleve ajoute et inscrit");
      } else if (financeTransfer?.attempted) {
        const moved = Number(financeTransfer.moved_charges || 0);
        const preserved = Number(financeTransfer.preserved_paid_amount || 0);
        const warning = financeTransfer.warnings?.[0];

        setMsg(
          [
            `Eleve transfere : ${moved} dette${moved > 1 ? "s" : ""} rattachee${moved > 1 ? "s" : ""} a la nouvelle classe`,
            preserved > 0
              ? `${preserved.toLocaleString("fr-FR")} F deja encaisses conserves`
              : null,
            warning || null,
          ]
            .filter(Boolean)
            .join(" — "),
        );
      } else {
        setMsg("Eleve transfere");
      }
    } catch (e: any) {
      setMsg(e?.message || "Erreur lors de l'operation");
    } finally {
      setAssigning(false);
    }
  }

  if (authErr) {
    return (
      <main className="mx-auto max-w-6xl p-6">
        <div className="rounded-2xl border bg-white p-6 shadow-sm">
          <div className="text-sm text-slate-700">
            Votre session a expire.{" "}
            <a className="text-emerald-700 underline" href="/login">
              Se reconnecter
            </a>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="relative overflow-hidden rounded-3xl border border-slate-800/20 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 px-5 py-5 text-white shadow-sm md:px-7 md:py-6">
        <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(60%_50%_at_100%_0%,white,transparent_70%)]" />

        <div className="relative z-10 flex flex-col gap-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight md:text-2xl">
                Liste des eleves par classe
              </h1>
              <p className="mt-1 text-sm text-white/80">
                Selectionnez le type d'enseignement, la formation si necessaire,
                le niveau et la classe avant de gerer les eleves et les documents.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                tone="white"
                onClick={openClassListPdf}
                disabled={loading || !classId}
                title={
                  classId
                    ? "Ouvrir la liste de classe officielle puis l'enregistrer en PDF"
                    : "Choisissez d'abord une classe"
                }
              >
                Liste PDF (classe)
              </Button>
              {cfg.institution_code === "E020684" && isPrimaryClassSelection && classId &&
                (role === "admin" || role === "super_admin") ? (
                  <a href={`/admin/classes/moyennes-compositions/${encodeURIComponent(classId)}?academic_year=${encodeURIComponent(academicYear)}`}
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">
                    Moyennes faibles (composition)
                  </a>
                ) : null}
              {ordinarySchoolCsvEnabled && educationScope.educationType === "general_secondary" ? (
                <Button
                  tone="white"
                  onClick={() => void exportDobConnectExcel()}
                  disabled={loading || dobExporting}
                  title="Exporter les élèves au format exact d'import DOB CONNECT (.xlsx), sans requête supplémentaire"
                >
                  {dobExporting ? "Export en cours…" : "Export DOB CONNECT (Excel)"}
                </Button>
              ) : null}
              {ordinarySchoolCsvEnabled ? (
                <Button
                  tone="white"
                  onClick={exportSelectedOrdinaryClassCsv}
                  disabled={loading || !classId}
                  title={classId
                    ? "Exporter tous les élèves de la classe au format CSV (Excel), sans nouvelle requête"
                    : "Choisissez d'abord une classe"}
                >
                  Export CSV (classe)
                </Button>
              ) : null}

            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              tone="slate"
              onClick={() => generateAttestations(selectedStudents, "la selection")}
              disabled={loading || docsLoading || selectedStudents.length === 0}
              title={
                selectedStudents.length > 0
                  ? "Generer les attestations des eleves coches"
                  : "Cochez d'abord au moins un eleve"
              }
            >
              {docsLoading ? "Generation..." : "Generer attestations selectionnees"}
              {selectedStudents.length > 0 ? ` (${selectedStudents.length})` : ""}
            </Button>

            <Button
              tone="white"
              onClick={() => generateAttestations(pageItems, "la page")}
              disabled={loading || docsLoading || pageItems.length === 0}
            >
              Attestations (page)
            </Button>

            <Button
              tone="white"
              onClick={() => generateAttestations(studentsFiltered, "tous les resultats")}
              disabled={loading || docsLoading || studentsFiltered.length === 0}
            >
              Attestations (tous)
            </Button>
            {bilingualAttestationSchool && attestationVisaEnabled !== null && (
              <Button tone="white" onClick={toggleAttestationVisas} disabled={attestationVisaSaving || docsLoading}>
                {attestationVisaEnabled ? "Désactiver les visas arabes" : "Autoriser les visas arabes"}
              </Button>
            )}

            {selectedStudents.length > 0 ? (
              <Button tone="white" onClick={clearSelection} disabled={docsLoading}>
                Vider la selection
              </Button>
            ) : null}

            <div className="ml-auto flex items-center gap-2 text-xs text-white/80">
              <span>Annee scolaire :</span>
              <Badge>{academicYear || computeAcademicYearFromDate()}</Badge>
            </div>
          </div>
        </div>
      </header>

      <div className="space-y-3">
        <EducationScopeFilter
          value={educationScope}
          onChange={setEducationScope}
          classes={classes}
          allowAllEducationTypes={false}
          showLevel
          showClass
          disabled={loading}
          title="Périmètre de la liste des élèves"
          educationTypeLabelOverride={
            isPrimaryClassSelection
              ? isArabicClassSelection ? "Primaire — enseignement arabe" : "Primaire"
              : undefined
          }
        />

        <section className="rounded-2xl border bg-white p-5 shadow-sm">
          <div className="max-w-2xl">
            <div className="mb-1 text-xs text-slate-600">
              Recherche dans la classe choisie (nom ou matricule)
            </div>
            <Input
              placeholder="Ex : KOUASSI / 20166309J"
              value={q}
              disabled={!classId}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </section>
      </div>

      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-700">
            <span>Eleves</span>
            {classId ? <Badge>{total}</Badge> : null}
            {selectedStudents.length > 0 ? (
              <Badge>{selectedStudents.length} selectionne(s)</Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canTransferOrRemoveStudents ? (
              <Button
                tone="slate"
                onClick={() => {
                  setAssignMode(isArabicClassSelection ? "add" : financeTransferOnly ? "transfer" : "new");
                  setMsg(null);
                  setAssignOpen(true);
                }}
                disabled={!classId || loading}
                title={
                  classId
                    ? isArabicClassSelection
                      ? "Gérer les inscriptions dans cette classe arabe"
                      : financeTransferOnly
                        ? "Transferer un eleve existant dans cette classe"
                        : "Ajouter ou transferer un eleve dans cette classe"
                    : "Choisissez une classe d'abord"
                }
              >
                {usesTeachingActions ? "Ajouter / Transférer" :
                  financeTransferOnly ? "Transferer un eleve" : "Ajouter / Transferer"}
              </Button>
            ) : null}

            <span className="text-xs text-slate-600">Par page :</span>

            <Select
              value={String(pageSize)}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="w-24"
            >
              {[10, 25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>

            <div className="text-xs text-slate-600">
              Page {pageSafe} / {totalPages}
            </div>

            <Button
              tone="white"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={pageSafe <= 1}
            >
              {"<-"} Prec.
            </Button>

            <Button
              tone="white"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={pageSafe >= totalPages}
            >
              Suiv. {"->"}
            </Button>
          </div>
        </div>

        {loading || (usesTeachingRoster && teachingRosterLoading) ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : !classId ? (
          <div className="rounded-xl border bg-slate-50 p-4 text-sm text-slate-700">
            Choisissez d'abord une <b>classe</b>.
          </div>
        ) : usesTeachingRoster && teachingRosterError ? (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Impossible de charger cette liste : {teachingRosterError}
          </div>
        ) : pageItems.length === 0 ? (
          <div className="rounded-xl border bg-slate-50 p-4 text-sm text-slate-700">
            Aucun eleve pour cette page ou ce filtre.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-100">
                <tr>
                  <th className="w-14 px-3 py-2 text-left">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      ref={(el) => {
                        if (el) {
                          el.indeterminate = !allPageSelected && somePageSelected;
                        }
                      }}
                      onChange={(e) => toggleSelectAllPage(e.target.checked)}
                      title="Selectionner toute la page"
                      className="h-4 w-4 rounded border-slate-300"
                    />
                  </th>

                  <th className="w-14 px-3 py-2 text-left">N</th>
                  <th className="px-3 py-2 text-left">Nom et Prenoms</th>
                  <th className="px-3 py-2 text-left">Matricule</th>
                  <th className="px-3 py-2 text-left">Classe</th>
                  <th className="px-3 py-2 text-left">Actions</th>
                </tr>
              </thead>

              <tbody>
                {pageItems.map((student, i) => {
                  const numero = startIdx + i + 1;
                  const zebra = i % 2 === 0 ? "bg-white" : "bg-slate-50";
                  const checked = selectedIds.has(student.id);

                  return (
                    <tr
                      key={student.id}
                      className={`border-t ${zebra} hover:bg-slate-100`}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            toggleStudentSelection(student.id, e.target.checked)
                          }
                          className="h-4 w-4 rounded border-slate-300"
                          title={`Selectionner ${nomAvantPrenoms(student.full_name)}`}
                        />
                      </td>

                      <td className="px-3 py-2 tabular-nums">{numero}</td>
                      <td className="px-3 py-2">
                        {isArabicClassSelection && student.full_name_ar ? (
                          <span lang="ar" dir="rtl" className="font-medium" title={student.full_name}>
                            {student.full_name_ar}
                          </span>
                        ) : nomAvantPrenoms(student.full_name)}
                      </td>
                      <td className="px-3 py-2">{student.matricule || "-"}</td>
                      <td className="px-3 py-2">{student.class_label || "-"}</td>

                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            tone="white"
                            onClick={() => generateAttestations([student], "cet eleve")}
                            disabled={docsLoading}
                          >
                            Attestation
                          </Button>

                          {canTransferOrRemoveStudents && !student.pedagogical_link ? (
                            <>
                              {canCreateOrEditStudents ? (
                                <Button tone="white" onClick={() => openEdit(student)}>
                                  Modifier
                                </Button>
                              ) : null}

                              <Button
                                tone="danger"
                                onClick={() => removeFromClass(student)}
                                disabled={!student.class_id || removingId === student.id}
                                title="Supprimer définitivement l'élève et ses données associées"
                              >
                                {removingId === student.id ? "Retrait..." : "Retirer"}
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {msg && (
          <div className="mt-3 text-sm text-slate-700" aria-live="polite">
            {msg}
          </div>
        )}
      </section>

      {canCreateOrEditStudents && editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-semibold">Modifier l'eleve</h3>
              <button
                onClick={() => setEditing(null)}
                className="text-slate-500 hover:text-slate-700"
              >
                X
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <div className="mb-1 text-xs text-slate-600">Prenom(s)</div>
                <Input
                  value={editing.first_name}
                  onChange={(e) =>
                    setEditing({ ...editing, first_name: e.target.value })
                  }
                  placeholder="Ex : ANGE"
                />
              </div>

              <div>
                <div className="mb-1 text-xs text-slate-600">Nom</div>
                <Input
                  value={editing.last_name}
                  onChange={(e) =>
                    setEditing({ ...editing, last_name: e.target.value })
                  }
                  placeholder="Ex : KOUASSI"
                />
              </div>

              <div className="md:col-span-2">
                <div className="mb-1 text-xs text-slate-600">Matricule</div>
                <Input
                  value={editing.matricule}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      matricule: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="Ex : 20166309J"
                />
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <Button onClick={saveEdit} disabled={saving}>
                {saving ? "Enregistrement..." : "Enregistrer"}
              </Button>
              <Button tone="white" onClick={() => setEditing(null)} disabled={saving}>
                Annuler
              </Button>
            </div>
          </div>
        </div>
      )}

      {canTransferOrRemoveStudents && assignOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-semibold">
                {isArabicClassSelection
                  ? "Ajouter / Transférer — enseignement arabe"
                  : financeTransferOnly
                    ? "Transferer un eleve"
                    : "Ajouter / Transferer un eleve"}
              </h3>

              <button
                onClick={() => {
                  setAssignOpen(false);
                  resetAssign();
                }}
                className="text-slate-500 hover:text-slate-700"
                aria-label="Fermer"
                disabled={assigning}
              >
                X
              </button>
            </div>

            <div className="mt-4">
              {usesTeachingActions ? (
                <>
                  <div className="mb-3 flex flex-wrap gap-2">
                    {canCreateOrEditStudents && (
                      <Button tone={assignMode === "new" ? "emerald" : "white"}
                        disabled={assigning} onClick={() => { setAssignMode("new"); setMsg(null); }}>
                        Nouvel élève
                      </Button>
                    )}
                    <Button tone={assignMode === "transfer" ? "emerald" : "white"}
                      disabled={assigning} onClick={() => { setAssignMode("transfer"); setMsg(null); }}>
                      Transférer un élève
                    </Button>
                    <Button tone={assignMode === "add" ? "emerald" : "white"}
                      disabled={assigning} onClick={() => { setAssignMode("add"); setMsg(null); }}>
                      Ajouter à un autre enseignement
                    </Button>
                  </div>
                  <p className="mb-3 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">
                    {isEpcFrenchClass ? assignMode === "new" ? "Inscrivez un nouvel élève dans cette classe française."
                      : assignMode === "transfer" ? "L’élève quitte sa classe française actuelle. Il conserve sa classe arabe s’il en a une."
                        : "Ajoutez un élève inscrit en arabe à cette classe française. Il figurera dans les deux listes."
                      : assignMode === "new" ? canEnrollArabicOnly
                      ? "Inscrivez l’élève directement dans cette classe arabe. S’il suit aussi le français, vous pouvez choisir sa classe française."
                      : "Créez le dossier dans une classe française, puis ajoutez l’élève à cette classe arabe."
                      : assignMode === "transfer" ? "Déplacez l’élève de sa classe arabe actuelle vers cette classe. Il conserve sa classe française s’il en a une."
                        : "Ajoutez un élève déjà inscrit en français à cette classe arabe. Il figurera dans les deux listes."}
                  </p>
                </>
              ) : canCreateOrEditStudents ? (
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <Button
                    tone={assignMode === "new" ? "emerald" : "white"}
                    onClick={() => setAssignMode("new")}
                  >
                    Nouvel eleve
                  </Button>

                  <Button
                    tone={assignMode === "transfer" ? "emerald" : "white"}
                    onClick={() => setAssignMode("transfer")}
                  >
                    Transferer
                  </Button>
                </div>
              ) : (
                <div className="mb-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                  Selectionnez un eleve existant : sa classe et ses donnees financieres seront transferees vers la classe choisie.
                </div>
              )}

              {assignMode === "new" && canCreateOrEditStudents ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {isArabicClassSelection && (
                    <label className="text-xs text-slate-600 md:col-span-2">
                      {canEnrollArabicOnly ? "Classe française (si l’élève suit aussi le français)" : "Classe française"}
                      <Select value={frenchClassId} onChange={e => setFrenchClassId(e.target.value)}>
                        <option value="">{canEnrollArabicOnly ? "Arabe uniquement" : "Choisir la classe française"}</option>
                        {frenchClasses.map(row => <option key={row.id} value={row.id}>{row.name || row.label}</option>)}
                      </Select>
                    </label>
                  )}
                  <div>
                    <div className="mb-1 text-xs text-slate-600">Nom</div>
                    <Input
                      value={form.new_last_name}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          new_last_name: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="Ex : AMON"
                    />
                  </div>

                  <div>
                    <div className="mb-1 text-xs text-slate-600">Prenom(s)</div>
                    <Input
                      value={form.new_first_name}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          new_first_name: e.target.value,
                        }))
                      }
                      placeholder="Ex : ANGE ARISTIDE"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <div className="mb-1 text-xs text-slate-600">
                      Matricule <span className="text-slate-400">(optionnel)</span>
                    </div>
                    <Input
                      value={form.new_matricule}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          new_matricule: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="Ex : 20166309J"
                    />
                  </div>

                  <div>
                    <div className="mb-1 text-xs text-slate-600">
                      Statut de scolarite (optionnel)
                    </div>
                    <Select
                      value={form.new_is_affecte}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          new_is_affecte: e.target.value,
                        }))
                      }
                    >
                      <option value="">Choisir...</option>
                      <option value="true">Affecte</option>
                      <option value="false">Non affecte</option>
                    </Select>
                  </div>

                  <div>
                    <div className="mb-1 text-xs text-slate-600">
                      Statut d'internat (optionnel)
                    </div>
                    <Select
                      value={form.new_is_boarder}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          new_is_boarder: e.target.value,
                        }))
                      }
                    >
                      <option value="">Choisir...</option>
                      <option value="true">Interne</option>
                      <option value="false">Externe</option>
                    </Select>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <div className="mb-1 text-xs text-slate-600">
                      Par matricule (rapide)
                    </div>
                    <Input
                      value={form.transfer_matricule}
                      onChange={(e) => {
                        setForm((f) => ({
                          ...f,
                          transfer_matricule: e.target.value.toUpperCase(),
                        }));
                        setSelectedStu(null);
                        setIdentitySearch({ last_name: "", first_name: "" });
                        setSearchItems([]);
                      }}
                      placeholder="Ex : 20166309J"
                    />
                  </div>

                  <div>
                    <div className="mb-1 text-xs text-slate-600">
                      Ou rechercher par identité
                    </div>
                    <div className={usesTeachingActions ? "" : "grid grid-cols-1 gap-2 sm:grid-cols-2"}>
                      <Input
                        value={identitySearch.last_name}
                        maxLength={usesTeachingActions ? 160 : undefined}
                        onChange={(e) => {
                          setIdentitySearch((current) => ({
                            ...current,
                            last_name: e.target.value.toUpperCase(),
                          }));
                          setSelectedStu(null);
                          setForm((current) => ({
                            ...current,
                            transfer_matricule: "",
                          }));
                        }}
                        placeholder={usesTeachingActions ? "Nom et prénom(s)" : "Nom (ex : KOUASSI)"}
                        aria-label={usesTeachingActions ? "Nom et prénom(s) de l’élève" : "Nom de l'élève à transférer"}
                      />
                      {!usesTeachingActions && <Input
                        value={identitySearch.first_name}
                        onChange={(e) => {
                          setIdentitySearch((current) => ({
                            ...current,
                            first_name: e.target.value,
                          }));
                          setSelectedStu(null);
                          setForm((current) => ({
                            ...current,
                            transfer_matricule: "",
                          }));
                        }}
                        placeholder="Au moins un prénom"
                        aria-label="Prénom de l'élève à transférer"
                      />}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {usesTeachingActions ? "Saisissez le nom et au moins un prénom, puis vérifiez le matricule avant de choisir."
                        : "Renseignez le nom exact et au moins un prénom, puis choisissez l’élève correspondant."}
                    </div>

                    <div className="mt-2 max-h-56 overflow-auto rounded-xl border">
                      {searchBusy ? (
                        <div className="p-3 text-sm text-slate-600">Recherche...</div>
                      ) : searchError ? (
                        <div role="alert" className="p-3 text-sm text-red-700">
                          <p>{searchError}</p>
                          <button type="button" className="mt-2 font-semibold underline"
                            onClick={() => setSearchAttempt((attempt) => attempt + 1)}>
                            Réessayer
                          </button>
                        </div>
                      ) : !searchReady ? (
                        <div className="p-3 text-sm text-slate-500">
                          Saisissez le nom et au moins un prénom.
                        </div>
                      ) : searchItems.length === 0 ? (
                        <div className="p-3 text-sm text-slate-500">
                          Aucun élève ne correspond à cette identité.
                        </div>
                      ) : (
                        <>
                          {spellingSuggestions && (
                            <div className="border-b border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                              Orthographe proche. Vérifiez l’identité et le matricule avant de choisir.
                            </div>
                          )}
                          {searchItems.length > 1 && (
                            <div className="border-b border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                              Plusieurs résultats correspondent au nom et au prénom saisis.
                              Vérifiez les prénoms complets, le matricule et la classe avant de choisir.
                            </div>
                          )}
                          {searchHasMore && (
                            <div className="border-b p-3 text-xs text-slate-600">
                              D’autres élèves correspondent. Ajoutez un prénom pour préciser la recherche.
                            </div>
                          )}
                          <ul className="divide-y">
                            {searchItems.map((it) => {
                              const ln = (it.last_name || "").toUpperCase();
                              const fn = (it.first_name || "").trim();
                              const nm = [ln, fn].filter(Boolean).join(" ");
                              const isSelected = selectedStu?.id === it.id;
                              const arabicClass = isArabicClassSelection && classes.find(row =>
                                classPrograms?.[row.id]?.linkedStudentIds?.includes(it.id));

                              return (
                                <li
                                  key={it.id}
                                  className="flex items-center justify-between gap-2 p-2 hover:bg-slate-50"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate font-medium">
                                      {nm || "-"}
                                    </div>
                                    <div className="text-xs text-slate-500">
                                      {it.matricule
                                        ? `Matricule : ${it.matricule}`
                                        : "Sans matricule"}
                                      {it.class_label
                                        ? ` - Classe : ${it.class_label}`
                                        : ` - Non inscrit${academicYear ? ` en ${academicYear}` : " dans une classe active"}`}
                                    </div>
                                    {arabicClass && (
                                      <div className="text-xs text-slate-500">
                                        Classe arabe actuelle · {arabicClass.name || arabicClass.label}
                                      </div>
                                    )}
                                  </div>

                                  <Button
                                    tone={isSelected ? "emerald" : "white"}
                                    onClick={() => chooseStudent(it)}
                                    disabled={isSelected}
                                  >
                                    {isSelected ? "Sélectionné" : "Choisir"}
                                  </Button>
                                </li>
                              );
                            })}
                          </ul>
                        </>
                      )}
                    </div>

                    {selectedStu && (
                      <div className="mt-2 text-xs text-emerald-700">
                        Selectionne : {(selectedStu.last_name || "").toUpperCase()}{" "}
                        {selectedStu.first_name || ""}{" "}
                        {selectedStu.matricule
                          ? `- ${selectedStu.matricule}`
                          : "(sans matricule)"}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {msg && (
                <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {msg}
                </div>
              )}
              <div className="mt-5 flex items-center gap-2">
                <Button
                  onClick={submitAssign}
                  disabled={
                    assigning ||
                    !classId ||
                    (assignMode === "new" && isArabicClassSelection && !canEnrollArabicOnly && !frenchClassId) ||
                    (assignMode !== "new" && !selectedStu && !form.transfer_matricule.trim())
                  }
                >
                  {assigning
                    ? "Traitement..."
                    : assignMode === "new"
                      ? isArabicClassSelection
                        ? canEnrollArabicOnly && !frenchClassId ? "Inscrire en arabe" : "Inscrire en français"
                        : "Ajouter dans la classe"
                      : assignMode === "add" ? `Ajouter à la classe ${teachingLabel}` : "Transférer vers la classe"}
                </Button>

                <Button
                  tone="white"
                  onClick={() => {
                    setAssignOpen(false);
                    resetAssign();
                  }}
                  disabled={assigning}
                >
                  Annuler
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
