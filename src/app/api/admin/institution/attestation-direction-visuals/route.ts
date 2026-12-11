import type { NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { cardJson, requireCardOrigin, safeCardAsset } from "@/lib/server/school-cards";
import { defaultCardConfiguration, type CardConfiguration } from "@/lib/school-cards";
import { parseSchoolCyclesSettings } from "@/lib/school-cycles";
import { isBilingualSchool } from "@/lib/school-student-programs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const slots = ["french", "arabic"] as const;

async function context() {
  const client = await getSupabaseServerClient();
  const service = getSupabaseServiceClient();
  const access = await requireInstitutionRole(client, service, ["admin", "super_admin"]);
  if ("error" in access) return { error: cardJson({ error: access.error }, access.error === "unauthorized" ? 401 : 403) } as const;
  const [school, stored] = await Promise.all([
    service.from("institutions").select("settings_json").eq("id", access.instId).single(),
    service.from("school_card_settings").select("configuration,revision").eq("institution_id", access.instId).maybeSingle(),
  ]);
  if (school.error || stored.error) return { error: cardJson({ error: "configuration_indisponible" }, 503) } as const;
  if (!isBilingualSchool(parseSchoolCyclesSettings(school.data.settings_json))) return { error: cardJson({ error: "enseignement_non_bilingue" }, 403) } as const;
  return { service, instId: access.instId, user: access.user,
    config: (stored.data?.configuration || defaultCardConfiguration()) as CardConfiguration,
    revision: Number(stored.data?.revision || 0) } as const;
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await context();
    if ("error" in ctx) return ctx.error;
    const enabled = ctx.config.documentPolicies?.attestations === true;
    const visuals: Partial<Record<typeof slots[number], { stamp?: string; signature?: string }>> = {};
    if (enabled && req.nextUrl.searchParams.get("images") === "1") {
      for (const slot of slots) {
        const output: { stamp?: string; signature?: string } = {};
        for (const kind of ["stamps", "signatures"] as const) {
          const asset = ctx.config[kind]?.[slot];
          const prefix = `school-cards/${ctx.instId}/${slot}/${kind}/`;
          if (!asset || !safeCardAsset(ctx.instId, asset) ||
            !asset.original.startsWith(prefix) || !asset.processed.startsWith(prefix)) continue;
          const result = await ctx.service.storage.from("signatures").download(asset.processed);
          if (result.error || !result.data) continue;
          const bytes = Buffer.from(await result.data.arrayBuffer());
          if (bytes.length > 5 * 1024 * 1024 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") continue;
          output[kind === "stamps" ? "stamp" : "signature"] = `data:image/png;base64,${bytes.toString("base64")}`;
        }
        visuals[slot] = output;
      }
    }
    return cardJson({ ok: true, enabled, visuals });
  } catch { return cardJson({ error: "visas_indisponibles" }, 503); }
}

export async function POST(req: NextRequest) {
  if (!requireCardOrigin(req)) return cardJson({ error: "origine_invalide" }, 403);
  try {
    const ctx = await context();
    if ("error" in ctx) return ctx.error;
    const body = await req.json().catch(() => null);
    if (typeof body?.enabled !== "boolean" || (body.enabled && body.confirmedByDirectors !== true))
      return cardJson({ error: "autorisation_des_directeurs_requise" }, 400);
    const configuration: CardConfiguration = { ...ctx.config, documentPolicies: {
      cards: ctx.config.documentPolicies?.cards === true,
      bulletins: ctx.config.documentPolicies?.bulletins === true,
      attestations: body.enabled,
      other: false,
    } };
    const record = { institution_id: ctx.instId, configuration, revision: ctx.revision + 1,
      updated_by: ctx.user.id, updated_at: new Date().toISOString() };
    const result = ctx.revision === 0
      ? await ctx.service.from("school_card_settings").insert(record).select("revision").single()
      : await ctx.service.from("school_card_settings").update(record).eq("institution_id", ctx.instId)
        .eq("revision", ctx.revision).select("revision").maybeSingle();
    if (result.error || !result.data) return cardJson({ error: "configuration_modifiee_recharger" }, 409);
    return cardJson({ ok: true, enabled: body.enabled });
  } catch { return cardJson({ error: "enregistrement_impossible" }, 503); }
}
