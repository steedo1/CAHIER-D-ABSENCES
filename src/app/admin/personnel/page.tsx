import StaffManager from "@/components/admin/StaffManager";
export const dynamic = "force-dynamic";
export const metadata = { title: "Personnel — Mon Cahier" };
export default function PersonnelPage() {
  return <main className="mx-auto max-w-5xl space-y-4 p-3 sm:p-5">
    <h1 className="text-2xl font-bold text-slate-900">Personnel</h1>
    <StaffManager standalone />
  </main>;
}
