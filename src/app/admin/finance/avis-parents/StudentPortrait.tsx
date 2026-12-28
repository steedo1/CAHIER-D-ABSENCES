"use client";

import { useState } from "react";
import { GraduationCap } from "lucide-react";
import type { AdminStudentRow } from "@/lib/admin-students-server";
import { noticeStudentPhotoPath } from "@/lib/finance/notice-student-photo";

export function StudentPortrait({ student, compact = false }: { student: AdminStudentRow | undefined; compact?: boolean }) {
  const size = compact ? "h-12 w-10" : "h-36 w-28";
  const name = student?.full_name || student?.matricule || "Élève inconnu";
  const src = noticeStudentPhotoPath(student?.photo_url, student?.id);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return src && failedSrc !== src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={`Photo de ${name}`} loading="eager" onError={() => setFailedSrc(src)}
      className={`parent-notice-student-photo ${size} shrink-0 rounded-2xl border-4 border-white object-cover shadow-lg ring-1 ring-slate-300`} />
  ) : (
    <div className={`parent-notice-student-photo ${size} grid shrink-0 place-items-center rounded-2xl border-4 border-white bg-gradient-to-br from-slate-100 to-slate-200 shadow-lg ring-1 ring-slate-300`} aria-label={`Photo non disponible pour ${name}`}>
      <GraduationCap className={compact ? "h-5 w-5 text-slate-400" : "h-12 w-12 text-slate-400"} />
    </div>
  );
}
