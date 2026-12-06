import type { SupabaseClient } from "@supabase/supabase-js";
import { assignedRosterEducatorId, educatorAssignmentMatchesRosterClass } from "@/lib/educator-level";

type RosterClass = Parameters<typeof educatorAssignmentMatchesRosterClass>[1];

/** Display-only resolution; do not grant permissions or infer from subject teachers. */
export async function loadAssignedCSCAEducator(
  srv: SupabaseClient,
  institutionId: string,
  classe: RosterClass,
): Promise<{ id: string; name: string } | null> {
  try {
    const [roles, assignments] = await Promise.all([
      srv.from("user_roles").select("profile_id").eq("institution_id", institutionId).eq("role", "educator"),
      srv.from("educator_class_assignments").select("profile_id,level,class_id").eq("institution_id", institutionId),
    ]);
    if (roles.error || assignments.error) return null;
    const ids = new Set<string>((roles.data ?? []).map(row => String(row.profile_id)));
    const id = assignedRosterEducatorId(assignments.data ?? [], classe, ids);
    if (!id) return null;
    const { data, error } = await srv.from("profiles").select("id,display_name").eq("id", id).maybeSingle();
    if (error) return null;
    const name = String(data?.display_name ?? "").trim();
    return name ? {id, name} : null;
  } catch { return null; }
}
