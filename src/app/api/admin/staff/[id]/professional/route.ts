import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { getStaffScope, getEditableStaffTarget } from "@/lib/server/staff-access";
import { cardJson, requireCardOrigin } from "@/lib/server/school-cards";
import { readLimited, ProductionError } from "@/lib/server/production-nexa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const bucket = "staff-photos";
const maxBytes = 5 * 1024 * 1024;
const denied = () => cardJson({ error: "Origine de la requête non autorisée." }, 403);

async function scope(req: NextRequest, context: Context) {
  const { id } = await context.params;
  const access = await getStaffScope(req);
  if (!access.ok) return { error: access.response } as const;
  // Card-only details do not change Auth, roles or credentials. Local administrators
  // may edit card details of local directors/finance staff, but not global/shared accounts.
  // The existing account-identity route retains its original stricter authorization.
  const target = await getEditableStaffTarget({ ...access.scope, isSuperAdmin: true }, id);
  if (!target.ok) return { error: target.response } as const;
  return { service: access.scope.service, institutionId: access.scope.institutionId, id,
    role: target.role, path: access.scope.institutionId + "/" + id + "/portrait.jpg" } as const;
}
const defaults: Record<string,string> = {teacher:"Enseignant", educator:"Éducateur", infirmier:"Infirmier",
  file_correspondent:"Correspondant fichier", finance_manager:"Gestionnaire financier", admin:"Administrateur"};
export async function GET(req: NextRequest, context: Context) {
  const s = await scope(req, context);
  if ("error" in s) return s.error;
  if (req.nextUrl.searchParams.get("photo") === "1") {
    const { data, error } = await s.service.storage.from(bucket).download(s.path);
    if (error || !data) return cardJson({ error: "Photo indisponible." }, 404);
    return new NextResponse(await data.arrayBuffer(), { headers: { "Content-Type": "image/jpeg",
      "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff" } });
  }
  const { data, error } = await s.service.from("staff_professional_profiles").select("function_label,matricule")
    .eq("institution_id", s.institutionId).eq("profile_id", s.id).maybeSingle();
  if (error) return cardJson({ error: "Fiche professionnelle indisponible." }, 503);
  return cardJson({ functionLabel: data?.function_label || defaults[s.role] || "", matricule: data?.matricule || "" });
}
export async function PATCH(req: NextRequest, context: Context) {
  if (!requireCardOrigin(req)) return denied();
  const s = await scope(req, context);
  if ("error" in s) return s.error;
  try {
    const body = JSON.parse((await readLimited(req, 8192)).toString("utf8"));
    if (!body || typeof body.functionLabel !== "string" || typeof body.matricule !== "string")
      return cardJson({ error: "Fonction et matricule attendus." }, 400);
    const functionLabel = body.functionLabel.trim(), matricule = body.matricule.trim();
    if (!functionLabel || functionLabel.length > 160 || matricule.length > 80 || /[\r\n\u0000-\u001f]/.test(functionLabel + matricule))
      return cardJson({ error: "Informations professionnelles invalides." }, 400);
    const { error } = await s.service.from("staff_professional_profiles").upsert({
      institution_id: s.institutionId, profile_id: s.id, function_label: functionLabel,
      matricule, updated_at: new Date().toISOString()
    }, { onConflict: "institution_id,profile_id" });
    if (error) return cardJson({ error: "Enregistrement impossible." }, 503);
    return cardJson({ ok: true, functionLabel, matricule });
  } catch (e) { return cardJson({ error: "Données invalides." }, e instanceof ProductionError ? e.status : 400); }
}
export async function PUT(req: NextRequest, context: Context) {
  if (!requireCardOrigin(req)) return denied();
  const s = await scope(req, context);
  if ("error" in s) return s.error;
  try {
    if (!/^image\/(jpeg|png|webp)$/.test(req.headers.get("content-type") || ""))
      return cardJson({ error: "Choisissez une image JPEG, PNG ou WebP." }, 415);
    const bytes = await readLimited(req, maxBytes);
    const source = sharp(bytes, { limitInputPixels: 24000000, failOn: "error" });
    const meta = await source.metadata();
    if (!["jpeg","png","webp"].includes(meta.format || "") || (meta.pages || 1) !== 1)
      return cardJson({ error: "Format photo non accepté." }, 415);
    // Re-encoding removes EXIF metadata; no original photo is kept.
    const jpeg = await source.rotate().resize(600,800,{ fit:"inside", withoutEnlargement:true })
      .flatten({background:"#ffffff"}).jpeg({quality:88}).toBuffer();
    const { error } = await s.service.storage.from(bucket).upload(s.path, jpeg, { contentType:"image/jpeg", upsert:true, cacheControl:"0" });
    if (error) return cardJson({ error: "Stockage de la photo indisponible." }, 503);
    return cardJson({ ok:true });
  } catch (e) { return cardJson({ error: "Photo invalide ou trop volumineuse (5 Mo maximum)." }, e instanceof ProductionError ? e.status : 400); }
}
