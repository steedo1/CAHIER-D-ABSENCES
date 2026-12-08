import StaffManager from "@/components/admin/StaffManager";
import ProfessionalCardSettings from "@/components/admin/ProfessionalCardSettings";
import ProfessionalOrders from "@/components/admin/ProfessionalOrders";
export const dynamic = "force-dynamic";
export const metadata = { title: "Personnel — Mon Cahier" };
export default function PersonnelPage() {
  return <main className="mx-auto max-w-5xl space-y-4 p-3 sm:p-5">
    <h1 className="text-2xl font-bold text-slate-900">Personnel</h1>
    <StaffManager standalone />
    <ProfessionalCardSettings />
    <ProfessionalOrders />
  </main>;
}
