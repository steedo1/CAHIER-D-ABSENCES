import { filterParentConnectStudentIds } from "@/lib/parent-connect/server";
import { selectOfficialParentBulletins } from "@/lib/parent-connect/official-bulletins";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers });

export async function GET() {
  try {
    const srv = getSupabaseServiceClient();
    const jar = await cookies();
    const deviceId = jar.get("parent_device")?.value || "";
    if (!deviceId) return respond({ ok: true, items: [] });
    const { data: links, error: linksErr } = await srv
      .from("parent_device_children").select("student_id").eq("device_id", deviceId);
    if (linksErr) throw linksErr;
    const linkedStudentIds = Array.from(new Set((links || []).map((row: any) => String(row.student_id || "").trim()).filter(Boolean)));
    const studentIds = await filterParentConnectStudentIds(srv, linkedStudentIds);
    if (!studentIds.length) return respond({ ok: true, items: [] });

    const rows: Record<string, any>[] = [];
    // Read-only registry. No draft, new QR, or official document is generated here.
    for (let start = 0; ; start += 100) {
      const { data, error } = await srv.from("official_document_issues")
        .select("id,institution_id,document_type,source_id,source_version,beneficiary_id,academic_year,period_key,period_label,issued_at,status,snapshot,bulletin_qr_codes(code,bulletin_key,official_issue_id,payload,created_at,expires_at,revoked)")
        .eq("document_type", "bulletin")
        .in("beneficiary_id", studentIds)
        .order("issued_at", { ascending: false }).order("id", { ascending: false })
        .range(start, start + 99);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < 100) break;
    }
    return respond({ ok: true, items: selectOfficialParentBulletins(rows, studentIds) });
  } catch (error) {
    console.error("[parent.bulletins] official registry read failed", error);
    return respond({ ok: false, error: "Bulletins temporairement indisponibles." }, 503);
  }
}
