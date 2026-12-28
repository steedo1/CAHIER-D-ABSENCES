// All student portraits on these documents must use the current browser origin
// so its session cookie reaches the existing protected photo route.
export function noticeStudentPhotoPath(photoUrl?: string | null, studentId?: string | null): string | null {
  if (!photoUrl || !studentId) return null;
  try {
    const url = new URL(photoUrl, "https://mon-cahier.invalid");
    if (!["http:", "https:"].includes(url.protocol)) return null;
    const expectedPath = "/api/media/student-photo/" + encodeURIComponent(studentId);
    if (url.pathname !== expectedPath) return null;
    const version = url.searchParams.get("v");
    return expectedPath + (version && /^\d+$/.test(version) ? "?v=" + version : "");
  } catch {
    return null;
  }
}
