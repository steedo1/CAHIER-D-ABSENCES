//src/app/admin/ui/sidebar-nav.tsx
"use client";

import { SchoolContextLink as Link, SchoolNavigationSidebarSelector, useSchoolNavigation } from "@/components/admin/SchoolNavigationProvider";
import { usePathname, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  Ban,
  School,
  Users,
  Puzzle,
  UserRoundCheck,
  Inbox,
  BarChart3,
  Settings,
  ShieldCheck,
  NotebookPen,
  BookOpen,
  FileSpreadsheet,
  FileText,
  MessageSquare,
  HeartPulse,
  Trophy,
  History,
  SlidersHorizontal,
  BookOpenCheck,
  Copy,
} from "lucide-react";
import React from "react";
import type { AppRole } from "@/lib/auth/role";
import { startVisiblePoll } from "@/lib/visible-poll";
import { useRelayCapability } from "@/components/RelayCapabilityProvider";
import { isFileCorrespondentPathAllowed } from "@/lib/auth/file-correspondent";
import { isBilingualSchool } from "@/lib/school-student-programs";
import { isBilingualGeneralDirectorFinanceEligible } from "@/lib/bilingual-general-director-finance";

type NavItem = {
  href: string;
  label: string;
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  badge?: string;
  matchTab?: string;
  exact?: boolean;
};

type PendingAbsenceCountResponse =
  | {
      ok: true;
      items?: Array<{ id: string }>;
      meta?: {
        count?: number;
      };
    }
  | {
      ok: false;
      error?: string;
    };

type PendingGradePublicationCountResponse =
  | {
      ok: true;
      items?: Array<{ id?: string; evaluation_id?: string }>;
      meta?: {
        count?: number;
      };
    }
  | {
      ok: false;
      error?: string;
    };

type Accent = "emerald" | "violet" | "sky" | "amber" | "cyan";

const SIDEBAR_WIDTH_KEY = "mc_admin_sidebar_width";
const DEFAULT_SIDEBAR_WIDTH = 352;
const MIN_SIDEBAR_WIDTH = 320;
const MAX_SIDEBAR_WIDTH = 460;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getHrefPath(href: string): string {
  return href.split("?")[0]?.split("#")[0] || href;
}

function getHrefTab(href: string): string | null {
  const query = href.includes("?") ? (href.split("?")[1] ?? "") : "";
  if (!query) return null;
  return new URLSearchParams(query).get("tab");
}

function isPathActive(
  pathname: string | null,
  item: NavItem,
  currentTab: string | null,
): boolean {
  const hrefPath = getHrefPath(item.href);
  const pathActive =
    pathname === hrefPath ||
    (!item.exact && (pathname?.startsWith(hrefPath + "/") ?? false));

  if (!pathActive) return false;

  const targetTab = item.matchTab ?? getHrefTab(item.href);
  if (!targetTab) return true;

  return currentTab === targetTab;
}

function groupHasActiveItem(
  pathname: string | null,
  items: NavItem[],
  currentTab: string | null,
): boolean {
  return items.some((item) => isPathActive(pathname, item, currentTab));
}

function getAccentClasses(accent: Accent, active: boolean) {
  const base = {
    emerald: {
      bar: active ? "bg-emerald-400" : "bg-transparent",
      dot: "bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-500/25",
      activeBg:
        "bg-gradient-to-r from-emerald-500/12 via-slate-800/95 to-slate-800/95 border-emerald-500/20",
      activeRing: "shadow-[0_0_0_1px_rgba(16,185,129,0.10)]",
    },
    violet: {
      bar: active ? "bg-violet-400" : "bg-transparent",
      dot: "bg-violet-400/15 text-violet-300 ring-1 ring-violet-500/25",
      activeBg:
        "bg-gradient-to-r from-violet-500/12 via-slate-800/95 to-slate-800/95 border-violet-500/20",
      activeRing: "shadow-[0_0_0_1px_rgba(139,92,246,0.10)]",
    },
    sky: {
      bar: active ? "bg-sky-400" : "bg-transparent",
      dot: "bg-sky-400/15 text-sky-300 ring-1 ring-sky-500/25",
      activeBg:
        "bg-gradient-to-r from-sky-500/12 via-slate-800/95 to-slate-800/95 border-sky-500/20",
      activeRing: "shadow-[0_0_0_1px_rgba(14,165,233,0.10)]",
    },
    amber: {
      bar: active ? "bg-amber-400" : "bg-transparent",
      dot: "bg-amber-400/15 text-amber-300 ring-1 ring-amber-500/25",
      activeBg:
        "bg-gradient-to-r from-amber-500/12 via-slate-800/95 to-slate-800/95 border-amber-500/20",
      activeRing: "shadow-[0_0_0_1px_rgba(245,158,11,0.10)]",
    },
    cyan: {
      bar: active ? "bg-cyan-400" : "bg-transparent",
      dot: "bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-500/25",
      activeBg:
        "bg-gradient-to-r from-cyan-500/12 via-slate-800/95 to-slate-800/95 border-cyan-500/20",
      activeRing: "shadow-[0_0_0_1px_rgba(6,182,212,0.10)]",
    },
  } as const;

  return base[accent];
}

function CountBadge({ count }: { count: number }) {
  return (
    <span className="ml-auto inline-flex min-w-[22px] shrink-0 items-center justify-center rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm ring-1 ring-red-400/40">
      {count > 99 ? "99+" : count}
    </span>
  );
}

function TextBadge({ text }: { text: string }) {
  return (
    <span className="ml-auto shrink-0 rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-200 ring-1 ring-white/10">
      {text}
    </span>
  );
}

/* =========================
   Hors groupes
========================= */
const PARENT_CONNECT_ITEM: NavItem = { href: "/admin/parent-connect", label: "Parent Connect", Icon: Users };

const TOP_LEVEL_ITEMS: NavItem[] = [
  { href: "/admin/dashboard", label: "Tableau de bord", Icon: LayoutDashboard },
];

const INFIRMARY_ITEMS: NavItem[] = [
  { href: "/admin/infirmerie/dashboard", label: "Tableau infirmerie", Icon: BarChart3 },
  { href: "/admin/infirmerie", label: "Billets infirmerie", Icon: HeartPulse },
];

const PREDICTION_ITEMS: NavItem[] = [
  {
    href: "/admin/notes/predictions",
    label: "Prédiction de réussite",
    Icon: BarChart3,
    badge: "IA",
  },
];

/* =========================
   Groupe : Correspondant fichier
========================= */
const FILE_CORRESPONDENCE_ITEMS: NavItem[] = [
  { href: "/admin/cartes-scolaires", label: "Cartes scolaires", Icon: ShieldCheck },
  {
    href: "/admin/notes/conseil-classe",
    label: "Conseil de classe",
    Icon: FileText,
  },
  {
    href: "/admin/bulletins",
    label: "Bulletins",
    Icon: FileSpreadsheet,
  },
  {
    href: "/admin/notes/bilan",
    label: "Bilan trimestriel / annuel",
    Icon: FileText,
  },
  { href: "/admin/rapport-trimestriel", label: "Rapport trimestriel", Icon: FileSpreadsheet },
  {
    href: "/admin/notes/matrices",
    label: "Matrices trimestrielles",
    Icon: FileSpreadsheet,
  },
  {
    href: "/admin/notes/matrice-annuelle",
    label: "Matrice annuelle",
    Icon: FileSpreadsheet,
  },
  {
    href: "/admin/notes/non-classes",
    label: "Élèves non classés",
    Icon: UserRoundCheck,
  },
];

/* =========================
   Groupe : Statistiques
========================= */
const STATISTICS_ITEMS: NavItem[] = [
  { href: "/admin/finance/statistiques-generales", label: "Statistiques générales", Icon: BarChart3 },
  { href: "/admin/export-moyennes", label: "Export DESPS", Icon: FileSpreadsheet },
  { href: "/admin/notes/rapports-scolaires", label: "Rapports scolaires", Icon: FileText },
];

/* =========================
   Groupe : Gestion conduite
========================= */
const CONDUCT_MANAGEMENT_ITEMS: NavItem[] = [
  {
    href: "/admin/regles-conduite",
    label: "Règles de conduite",
    Icon: ShieldCheck,
  },
  {
    href: "/admin/conduite",
    label: "Moyenne de conduite",
    Icon: BarChart3,
  },
];

/* =========================
   Groupe : Distinctions
========================= */
const DISTINCTION_ITEMS: NavItem[] = [
  {
    href: "/admin/distinctions",
    label: "Palmarès élèves",
    Icon: Trophy,
    exact: true,
  },
  {
    href: "/admin/distinctions/regles",
    label: "Règles d’éligibilité",
    Icon: SlidersHorizontal,
  },
  {
    href: "/admin/distinctions/historique",
    label: "Historique",
    Icon: History,
  },
];

/* =========================
   Groupe : Organisation scolaire
========================= */
const ORGANISATION_ITEMS: NavItem[] = [
  {
    href: "/admin/organisation-pedagogique",
    label: "Organisation pédagogique",
    Icon: BookOpenCheck,
  },
  { href: "/admin/classes", label: "Créer vos classes", Icon: School },
  { href: "/admin/users", label: "Utilisateurs & rôles", Icon: Users },
  {
    href: "/admin/affectations",
    label: "Attribution des classes",
    Icon: Puzzle,
  },
  { href: "/admin/parents", label: "Liste des classes", Icon: UserRoundCheck },
  {
    href: "/admin/import",
    label: "Import classes-enseignants",
    Icon: Inbox,
    badge: "OCT",
  },
  {
    href: "/admin/import-emplois-du-temps",
    label: "Emploi du temps",
    Icon: Inbox,
  },
  ...PREDICTION_ITEMS,
];

/* =========================
   Groupe : Administration & services
========================= */
const ADMIN_ITEMS: NavItem[] = [
  { href: "/admin/personnel", label: "Personnel", Icon: Users },
  { href: "/admin/cartes-scolaires", label: "Cartes scolaires", Icon: ShieldCheck },
  {
    href: "/admin/communication",
    label: "Communication",
    Icon: MessageSquare,
  },
  {
    href: "/admin/autorisations",
    label: "Autorisation absences",
    Icon: FileText,
  },
  {
    href: "/admin/finance",
    label: "Gestion financière",
    Icon: FileSpreadsheet,
    badge: "PRO",
  },
];

const ADMIN_PAYROLL_ITEM: NavItem = {
  href: "/admin/finance/payroll",
  label: "Paie des enseignants",
  Icon: FileSpreadsheet,
  badge: "PAIE",
};

const DUPLICATA_RECEIPT_ITEM: NavItem = {
  href: "/admin/duplicata/recus",
  label: "Reçus",
  Icon: FileText,
};

const DUPLICATA_BULLETIN_ITEM: NavItem = {
  href: "/admin/duplicata/bulletins",
  label: "Bulletins",
  Icon: FileSpreadsheet,
};

const ADMIN_DUPLICATA_CORRESPONDENCE_ITEM: NavItem = {
  href: "/admin/duplicata/bulletins",
  label: "Duplicata",
  Icon: Copy,
};

const PAYMENT_CONTROL_ITEM: NavItem = { href: "/admin/finance/controle-paiements", label: "Contrôle des paiements", Icon: ShieldCheck };

const FINANCE_FULL_ITEMS: NavItem[] = [
  { href: "/admin/finance", label: "Tableau financier", Icon: LayoutDashboard },
  {
    href: "/admin/finance/statistiques-generales",
    label: "Statistiques générales",
    Icon: BarChart3,
  },
  {
    href: "/admin/finance/payments",
    label: "Encaissements",
    Icon: FileSpreadsheet,
  },
  { href: "/admin/finance/receipts", label: "Reçus", Icon: FileText },
  { href: "/admin/finance/arrears", label: "Impayés", Icon: BarChart3 },
  {
    href: "/admin/finance/avis-parents",
    label: "Avis aux parents",
    Icon: FileText,
  },
  {
    href: "/admin/finance/charges",
    label: "Charges élèves",
    Icon: FileSpreadsheet,
  },
  {
    href: "/admin/finance/fees",
    label: "Frais & catégories",
    Icon: FileSpreadsheet,
  },
  { href: "/admin/finance/expenses", label: "Dépenses", Icon: FileText },
  { href: "/admin/finance/reports", label: "Rapports", Icon: BarChart3 },
  PAYMENT_CONTROL_ITEM,
  {
    href: "/admin/finance/online-payments",
    label: "Paiement en ligne",
    Icon: FileSpreadsheet,
  },
  ADMIN_PAYROLL_ITEM,
];

/* =========================
   Groupe : Paramètres
========================= */
const SETTINGS_ITEMS: NavItem[] = [
  {
    href: "/admin/relais",
    label: "Mon Cahier Relais",
    Icon: Settings,
  },
  {
    href: "/admin/parametres?tab=security",
    label: "Accès & sécurité",
    Icon: ShieldCheck,
    matchTab: "security",
  },
  {
    href: "/admin/parametres?tab=school",
    label: "Établissement & horaires",
    Icon: School,
    matchTab: "school",
  },
  {
    href: "/admin/parametres?tab=academic-years",
    label: "Années scolaires",
    Icon: NotebookPen,
    matchTab: "academic-years",
  },
  {
    href: "/admin/parametres?tab=grading-periods",
    label: "Périodes d’évaluation",
    Icon: FileText,
    matchTab: "grading-periods",
  },
  {
    href: "/admin/parametres?tab=rapport-f",
    label: "Rapport F",
    Icon: FileSpreadsheet,
    matchTab: "rapport-f",
  },
  {
    href: "/admin/parametres?tab=coefficients",
    label: "Coefficients & sous-matières",
    Icon: FileSpreadsheet,
    matchTab: "coefficients",
  },
  {
    href: "/admin/parametres?tab=bulletin-models",
    label: "Modèles de bulletins",
    Icon: FileText,
    matchTab: "bulletin-models",
  },
];

/* =========================
   Groupe : Contrôle des appels
========================= */
const CALLS_CONTROL_ITEMS: NavItem[] = [
  {
    href: "/admin/absences/appels",
    label: "Surveillance des appels",
    Icon: BarChart3,
  },
  {
    href: "/admin/absences/appels-matrice",
    label: "Vue par créneau",
    Icon: BarChart3,
  },
  {
    href: "/admin/statistiques",
    label: "Contrôle enseignants",
    Icon: BarChart3,
  },
];

/* =========================
   Groupe : Cahier des absences
========================= */
const ABS_ITEMS: NavItem[] = [
  { href: "/admin/absences", label: "Matrice des absences", Icon: Ban },
  {
    href: "/admin/assiduite",
    label: "Assiduité & justifications",
    Icon: UserRoundCheck,
  },
  {
    href: "/admin/absences/appel-administratif",
    label: "Appel administratif",
    Icon: Users,
  },
];

/* =========================
   Groupe : Cahier de notes
========================= */
const NOTES_ITEMS: NavItem[] = [
  { href: "/admin/notes", label: "Vue d’ensemble", Icon: NotebookPen },
  {
    href: "/admin/notes/statistiques",
    label: "Registre des notes",
    Icon: NotebookPen,
  },
  {
    href: "/admin/notes/publication-requests",
    label: "Demandes de publication",
    Icon: FileText,
  },
  {
    href: "/admin/notes/publication-settings",
    label: "Paramètres de publication",
    Icon: Settings,
  },
  {
    href: "/admin/notes/evaluations",
    label: "Stats évaluations",
    Icon: NotebookPen,
  },
];

/* =========================
   Groupe : Cahier de texte
========================= */
const TEXTBOOK_ITEMS: NavItem[] = [
  {
    href: "/admin/cahier-de-texte",
    label: "Progressions & suivi",
    Icon: BookOpen,
  },
];

function NavLinkItem({
  item,
  pathname,
  currentTab,
  accent,
  pendingAbsenceCount = 0,
  pendingGradePublicationCount = 0,
  topLevel = false,
}: {
  item: NavItem;
  pathname: string | null;
  currentTab: string | null;
  accent: Accent;
  pendingAbsenceCount?: number;
  pendingGradePublicationCount?: number;
  topLevel?: boolean;
}) {
  const active = isPathActive(pathname, item, currentTab);
  const accentClasses = getAccentClasses(accent, active);

  const isAbsenceAuthorization = item.href === "/admin/autorisations";
  const isGradePublicationRequests =
    item.href === "/admin/notes/publication-requests";

  const showPendingAbsenceBadge =
    isAbsenceAuthorization && pendingAbsenceCount > 0;

  const showPendingGradePublicationBadge =
    isGradePublicationRequests && pendingGradePublicationCount > 0;

  return (
    <li key={item.href}>
      <Link
        href={item.href}
        prefetch={false}
        aria-current={active ? "page" : undefined}
        className={[
          "group relative flex items-center gap-3 overflow-hidden border transition-all duration-200",
          "focus:outline-none focus:ring-2 focus:ring-emerald-500/30",
          topLevel
            ? "min-h-[48px] rounded-xl px-3 py-2.5 text-sm"
            : "min-h-[40px] rounded-lg px-2.5 py-2 text-[13px]",
          active
            ? topLevel
              ? [
                  "border-white/10 text-white",
                  accentClasses.activeBg,
                  accentClasses.activeRing,
                ].join(" ")
              : [
                  "border-white/8 bg-white/[0.055] text-white",
                  "shadow-[inset_3px_0_0_rgba(255,255,255,0.10)]",
                ].join(" ")
            : topLevel
              ? [
                  "border-transparent text-slate-300",
                  "hover:border-white/8 hover:bg-white/[0.04] hover:text-white",
                ].join(" ")
              : [
                  "border-transparent text-slate-400",
                  "hover:bg-white/[0.045] hover:text-white",
                ].join(" "),
        ].join(" ")}
      >
        <span
          className={[
            "absolute left-0 top-1/2 -translate-y-1/2 rounded-r-full transition-all",
            topLevel ? "h-8 w-1.5" : "h-6 w-1",
            accentClasses.bar,
          ].join(" ")}
        />

        <span
          className={[
            "inline-flex shrink-0 items-center justify-center rounded-lg transition-all duration-200",
            topLevel ? "h-9 w-9" : "h-7 w-7",
            active
              ? accentClasses.dot
              : topLevel
                ? "bg-white/5 text-slate-300 ring-1 ring-white/8"
                : "bg-white/[0.035] text-slate-400 ring-1 ring-white/6",
            "group-hover:bg-white/10 group-hover:text-white",
          ].join(" ")}
        >
          <item.Icon className={topLevel ? "h-5 w-5" : "h-3.5 w-3.5"} />
        </span>

        <span
          className={[
            "min-w-0 flex-1 pr-2 whitespace-normal break-words leading-snug",
            topLevel ? "font-medium" : "font-medium",
          ].join(" ")}
        >
          {item.label}
        </span>

        {showPendingAbsenceBadge ? (
          <CountBadge count={pendingAbsenceCount} />
        ) : showPendingGradePublicationBadge ? (
          <CountBadge count={pendingGradePublicationCount} />
        ) : item.badge ? (
          <TextBadge text={item.badge} />
        ) : null}
      </Link>
    </li>
  );
}

function GroupSection({
  title,
  Icon,
  items,
  pathname,
  currentTab,
  open,
  onToggle,
  accent,
  badgeCount = 0,
  pendingAbsenceCount = 0,
  pendingGradePublicationCount = 0,
}: {
  title: string;
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  items: NavItem[];
  pathname: string | null;
  currentTab: string | null;
  open: boolean;
  onToggle: () => void;
  accent: Accent;
  badgeCount?: number;
  pendingAbsenceCount?: number;
  pendingGradePublicationCount?: number;
}) {
  const active = groupHasActiveItem(pathname, items, currentTab);
  const accentClasses = getAccentClasses(accent, active);

  const railClass: Record<Accent, string> = {
    emerald: "bg-emerald-400",
    violet: "bg-violet-400",
    sky: "bg-sky-400",
    amber: "bg-amber-400",
    cyan: "bg-cyan-400",
  };

  const labelClass: Record<Accent, string> = {
    emerald: "text-emerald-300",
    violet: "text-violet-300",
    sky: "text-sky-300",
    amber: "text-amber-300",
    cyan: "text-cyan-300",
  };

  return (
    <li className="mt-4">
      <div
        className={[
          "overflow-hidden rounded-2xl border backdrop-blur-sm transition-all duration-200",
          active
            ? "border-white/14 bg-white/[0.055] shadow-[0_14px_34px_rgba(0,0,0,0.24)]"
            : "border-white/8 bg-white/[0.022]",
        ].join(" ")}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className={[
            "group relative flex w-full items-center gap-3 px-3 py-3 text-left text-sm",
            "transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30",
            active ? "text-white" : "text-slate-200 hover:bg-white/[0.035]",
          ].join(" ")}
        >
          <span
            className={[
              "absolute bottom-3 left-0 top-3 w-1 rounded-r-full transition-all",
              active ? railClass[accent] : "bg-white/10",
            ].join(" ")}
            aria-hidden
          />

          <span
            className={[
              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all",
              active
                ? accentClasses.dot
                : "bg-white/5 text-slate-300 ring-1 ring-white/8",
            ].join(" ")}
          >
            <Icon className="h-4 w-4" />
          </span>

          <span className="min-w-0 flex-1 pr-2">
            <span
              className={[
                "mb-0.5 block text-[9px] font-black uppercase tracking-[0.22em]",
                active ? labelClass[accent] : "text-slate-500",
              ].join(" ")}
            >
              Module
            </span>

            <span className="block whitespace-normal break-words text-[14px] font-bold leading-snug tracking-[0.01em]">
              {title}
            </span>

            <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
              {items.length} rubrique{items.length > 1 ? "s" : ""}
            </span>
          </span>

          {badgeCount > 0 ? <CountBadge count={badgeCount} /> : null}

          <span
            className={[
              "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-all",
              open ? "rotate-90 bg-white/8 text-slate-200" : "bg-white/5",
            ].join(" ")}
            aria-hidden
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </span>
        </button>

        {open && (
          <div className="border-t border-white/6 px-2 pb-2 pt-2">
            <div className="relative pl-5">
              <span
                className={[
                  "absolute bottom-2 left-[10px] top-2 w-px rounded-full",
                  active ? "bg-white/16" : "bg-white/10",
                ].join(" ")}
                aria-hidden
              />

              <ul className="space-y-1.5">
                {items.map((item) => (
                  <NavLinkItem
                    key={item.href}
                    item={item}
                    pathname={pathname}
                    currentTab={currentTab}
                    accent={accent}
                    pendingAbsenceCount={pendingAbsenceCount}
                    pendingGradePublicationCount={pendingGradePublicationCount}
                  />
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

export default function SidebarNav({ role }: { role: AppRole | null }) {
  const { relayEnabled } = useRelayCapability();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab");
  const schoolNavigation = useSchoolNavigation();
  const specializedSettingsEnabled = Boolean(schoolNavigation);
  const directSchoolGradePublication = Boolean(schoolNavigation && isBilingualSchool(schoolNavigation.settings));
  // Presentation only; full finance access is re-verified against the role,
  // institution and enabled Finance Premium subscription on the server.
  const canGeneralDirectorViewFinance = Boolean(schoolNavigation &&
    role === "admin" &&
    isBilingualGeneralDirectorFinanceEligible(role, schoolNavigation.settings));

  const wrapperRef = React.useRef<HTMLDivElement | null>(null);
  const isResizingRef = React.useRef(false);

  const [pendingAbsenceCount, setPendingAbsenceCount] =
    React.useState<number>(0);
  const [pendingGradePublicationCount, setPendingGradePublicationCount] =
    React.useState<number>(0);
  const [sidebarWidth, setSidebarWidth] = React.useState<number>(
    DEFAULT_SIDEBAR_WIDTH,
  );

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SIDEBAR_WIDTH_KEY);
      if (!raw) return;

      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        setSidebarWidth(clamp(parsed, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH));
      }
    } catch {
      // no-op
    }
  }, []);

  React.useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth));
    } catch {
      // no-op
    }
  }, [sidebarWidth]);

  React.useEffect(() => {
    function handleMouseMove(event: MouseEvent) {
      if (!isResizingRef.current || !wrapperRef.current) return;

      const left = wrapperRef.current.getBoundingClientRect().left;
      const nextWidth = clamp(
        event.clientX - left,
        MIN_SIDEBAR_WIDTH,
        MAX_SIDEBAR_WIDTH,
      );
      setSidebarWidth(nextWidth);
    }

    function stopResize() {
      if (!isResizingRef.current) return;

      isResizingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", stopResize);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", stopResize);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, []);

  const startResize = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault();

      isResizingRef.current = true;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [],
  );

  const resetWidth = React.useCallback(() => {
    setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
  }, []);

  React.useEffect(() => {
    if (role !== "admin" && role !== "super_admin") return;
    let cancelled = false;

    async function loadPendingAbsenceCount(signal: AbortSignal) {
      const res = await fetch("/api/admin/absence-requests?status=pending&count_only=1", { cache: "no-store", signal });
      if (!res.ok) throw new Error(`counter_http_${res.status}`);
      const json = await res.json() as PendingAbsenceCountResponse;
      if (!json?.ok) throw new Error("counter_invalid_response");
      const count = typeof json.meta?.count === "number" ? json.meta.count
        : Array.isArray(json.items) ? json.items.length : 0;
      if (!cancelled) setPendingAbsenceCount(count);
    }

    const stop = startVisiblePoll(loadPendingAbsenceCount);
    return () => { cancelled = true; stop(); };
  }, [role]);

  React.useEffect(() => {
    if (directSchoolGradePublication || (role !== "admin" && role !== "super_admin" && role !== "educator")) return;
    let cancelled = false;

    async function loadPendingGradePublicationCount(signal: AbortSignal) {
      const res = await fetch("/api/admin/grades/publication-requests?status=submitted&count_only=1", { cache: "no-store", signal });
      if (!res.ok) throw new Error(`counter_http_${res.status}`);
      const json = await res.json() as PendingGradePublicationCountResponse;
      if (!json?.ok) throw new Error("counter_invalid_response");
      const count = typeof json.meta?.count === "number" ? json.meta.count
        : Array.isArray(json.items) ? json.items.length : 0;
      if (!cancelled) setPendingGradePublicationCount(count);
    }

    const stop = startVisiblePoll(loadPendingGradePublicationCount);
    return () => { cancelled = true; stop(); };
  }, [role, directSchoolGradePublication]);

  const isEducator = role === "educator";
  const isInfirmier = role === "infirmier";
  const isAdmin = role === "admin";
  const isFileCorrespondent = role === "file_correspondent";
  const isFinanceManager = role === "finance_manager";
  const isFinancePath = pathname?.startsWith("/admin/finance") ?? false;
  const isFounderFinance = role === "founder" && isFinancePath;
  const isFinanceOnlyShell =
    isFounderFinance || (role === null && isFinancePath);

  const topLevelItems = React.useMemo(
    () => (isFinanceOnlyShell || isInfirmier ? [] : TOP_LEVEL_ITEMS),
    [isFinanceOnlyShell, isInfirmier],
  );

  const infirmaryItems = React.useMemo(
    () =>
      INFIRMARY_ITEMS.filter((item) => {
        if (isFileCorrespondent || isFinanceManager || isFinanceOnlyShell) return false;
        if (isInfirmier) return item.href === "/admin/infirmerie";
        return true;
      }),
    [isFileCorrespondent, isFinanceManager, isFinanceOnlyShell, isInfirmier],
  );

  const duplicataItems = React.useMemo(() => {
    if (isFileCorrespondent || isEducator || isInfirmier) return [];
    if (isFinanceManager || isFinanceOnlyShell) {
      return [DUPLICATA_RECEIPT_ITEM];
    }
    if (isAdmin) return [];
    if (role === null) {
      if (pathname?.startsWith("/admin/duplicata/recus")) {
        return [DUPLICATA_RECEIPT_ITEM];
      }
      if (pathname?.startsWith("/admin/duplicata/bulletins")) {
        return [DUPLICATA_BULLETIN_ITEM];
      }
      return [];
    }
    return [DUPLICATA_RECEIPT_ITEM, DUPLICATA_BULLETIN_ITEM];
  }, [
    isAdmin,
    isFileCorrespondent,
    isEducator,
    isFinanceManager,
    isFinanceOnlyShell,
    isInfirmier,
    pathname,
    role,
  ]);

  const fileCorrespondenceItems = React.useMemo(() => {
    if (isInfirmier || isFinanceManager || isFinanceOnlyShell || isEducator) {
      return [];
    }

    if (!isAdmin) return FILE_CORRESPONDENCE_ITEMS;

    return FILE_CORRESPONDENCE_ITEMS.flatMap((item) =>
      item.href === "/admin/bulletins"
        ? [item, ADMIN_DUPLICATA_CORRESPONDENCE_ITEM]
        : [item],
    );
  }, [
    isAdmin,
    isEducator,
    isInfirmier,
    isFinanceManager,
    isFinanceOnlyShell,
  ]);

  const primaryInspectionEnabled = Boolean(
    isAdmin && schoolNavigation?.settings.enabled &&
    schoolNavigation.settings.enabledCycles.includes("primary")
  );
  const statisticsItems = React.useMemo(
    () => (isInfirmier || isEducator || isFinanceManager || isFinanceOnlyShell
      ? [] : primaryInspectionEnabled
        ? [...STATISTICS_ITEMS, {href: "/admin/inspection", label: "Inspection", Icon: FileSpreadsheet}]
        : STATISTICS_ITEMS),
    [isInfirmier, isEducator, isFinanceManager, isFinanceOnlyShell, primaryInspectionEnabled],
  );

  const conductManagementItems = React.useMemo(
    () =>
      isInfirmier || isFinanceManager || isFinanceOnlyShell
        ? []
        : isEducator || isFileCorrespondent
          ? CONDUCT_MANAGEMENT_ITEMS.filter((item) => item.href === "/admin/conduite")
          : CONDUCT_MANAGEMENT_ITEMS,
    [isFileCorrespondent, isInfirmier, isFinanceManager, isFinanceOnlyShell, isEducator],
  );

  const distinctionItems = React.useMemo(
    () =>
      isFileCorrespondent || isEducator || isInfirmier || isFinanceManager || isFinanceOnlyShell
        ? []
        : DISTINCTION_ITEMS,
    [isFileCorrespondent, isEducator, isInfirmier, isFinanceManager, isFinanceOnlyShell],
  );

  const organisationItems = React.useMemo(() => {
    if (isFileCorrespondent) {
      return [...ORGANISATION_ITEMS, PARENT_CONNECT_ITEM].filter((item) => isFileCorrespondentPathAllowed(item.href));
    }
    if (isInfirmier || isFinanceOnlyShell) return [];
    if (isFinanceManager) {
      return ORGANISATION_ITEMS.filter((item) => item.href === "/admin/parents");
    }
    if (isEducator) {
      return ORGANISATION_ITEMS.filter((item) => item.href !== "/admin/notes/predictions");
    }
    return ORGANISATION_ITEMS;
  }, [isFileCorrespondent, isEducator, isInfirmier, isFinanceManager, isFinanceOnlyShell]);

  const adminItems = React.useMemo(() => {
    if (isFileCorrespondent) return [];
    if (isFinanceOnlyShell || isFinanceManager) return [...FINANCE_FULL_ITEMS, PARENT_CONNECT_ITEM];

    return [...ADMIN_ITEMS, ...(isEducator || isInfirmier ? [] : [PARENT_CONNECT_ITEM])].flatMap((item) => {
      if (item.href === "/admin/personnel" && !isAdmin) return [];
      if (item.href === "/admin/cartes-scolaires" && !isAdmin && !isEducator) return [];
      if (item.href.startsWith("/admin/finance")) {
        if (isAdmin) return canGeneralDirectorViewFinance
          ? [item, PAYMENT_CONTROL_ITEM, ADMIN_PAYROLL_ITEM]
          : [ADMIN_PAYROLL_ITEM];
        if (isEducator) return [];
        if (item.href === "/admin/finance" && (role === "founder" || role === "super_admin")) return [item, PAYMENT_CONTROL_ITEM];
        return [item];
      }
      if (isEducator && item.href.startsWith("/admin/communication")) return [];
      return [item];
    });
  }, [isFileCorrespondent, isAdmin, isEducator, isFinanceManager, isFinanceOnlyShell, canGeneralDirectorViewFinance, role]);

  const callsControlItems = React.useMemo(
    () => (isFileCorrespondent || isInfirmier || isFinanceManager || isFinanceOnlyShell ? [] : CALLS_CONTROL_ITEMS),
    [isFileCorrespondent, isInfirmier, isFinanceManager, isFinanceOnlyShell],
  );
  const absItems = React.useMemo(
    () => (isFileCorrespondent || isInfirmier || isFinanceManager || isFinanceOnlyShell ? [] : ABS_ITEMS),
    [isFileCorrespondent, isInfirmier, isFinanceManager, isFinanceOnlyShell],
  );

  const textbookItems = React.useMemo(
    () => (isFileCorrespondent || isInfirmier || isFinanceManager || isFinanceOnlyShell ? [] : TEXTBOOK_ITEMS),
    [isFileCorrespondent, isInfirmier, isFinanceManager, isFinanceOnlyShell],
  );

  const notesItems = React.useMemo(
    () =>
      NOTES_ITEMS.filter((item) => {
        if (isFileCorrespondent) return item.href === "/admin/notes/statistiques";
        if (isInfirmier || isFinanceManager || isFinanceOnlyShell) return false;
        if (isEducator && item.href.startsWith("/admin/notes")) return false;
        if (directSchoolGradePublication && (item.href === "/admin/notes/publication-requests" ||
            item.href === "/admin/notes/publication-settings")) return false;
        return true;
      }),
    [isFileCorrespondent, isEducator, isInfirmier, isFinanceManager, isFinanceOnlyShell, directSchoolGradePublication],
  );

  const settingsItems = React.useMemo(
    () =>
      isInfirmier || isFinanceManager || isFinanceOnlyShell
        ? []
        : SETTINGS_ITEMS.filter(
            (item) => (item.matchTab !== "bulletin-models" || (isAdmin && specializedSettingsEnabled)) &&
              (isFileCorrespondent
                ? isFileCorrespondentPathAllowed(item.href)
                : relayEnabled || item.href !== "/admin/relais"),
          ),
    [isFileCorrespondent, isInfirmier, isFinanceManager, isFinanceOnlyShell, relayEnabled, isAdmin, specializedSettingsEnabled],
  );

  const infirmaryActive = groupHasActiveItem(
    pathname,
    infirmaryItems,
    currentTab,
  );

  const duplicataActive = groupHasActiveItem(
    pathname,
    duplicataItems,
    currentTab,
  );

  const fileCorrespondenceActive =
    !isEducator &&
    !isInfirmier &&
    !isFinanceManager &&
    !isFinanceOnlyShell &&
    groupHasActiveItem(pathname, fileCorrespondenceItems, currentTab);

  const statisticsActive = groupHasActiveItem(pathname, statisticsItems, currentTab);

  const conductManagementActive = groupHasActiveItem(
    pathname,
    conductManagementItems,
    currentTab,
  );

  const distinctionActive = groupHasActiveItem(
    pathname,
    distinctionItems,
    currentTab,
  );

  const organisationActive = groupHasActiveItem(
    pathname,
    organisationItems,
    currentTab,
  );

  const adminActive = groupHasActiveItem(pathname, adminItems, currentTab);

  const callsControlActive = groupHasActiveItem(
    pathname,
    callsControlItems,
    currentTab,
  );

  const absActive = groupHasActiveItem(pathname, absItems, currentTab);

  const textbookActive =
    !isInfirmier &&
    !isFinanceManager &&
    !isFinanceOnlyShell &&
    groupHasActiveItem(pathname, textbookItems, currentTab);

  const notesActive =
    !isEducator &&
    !isInfirmier &&
    !isFinanceManager &&
    !isFinanceOnlyShell &&
    groupHasActiveItem(pathname, notesItems, currentTab);

  const settingsActive = groupHasActiveItem(
    pathname,
    settingsItems,
    currentTab,
  );

  const [duplicataOpen, setDuplicataOpen] =
    React.useState<boolean>(duplicataActive);

  const [fileCorrespondenceOpen, setFileCorrespondenceOpen] =
    React.useState<boolean>(fileCorrespondenceActive);

  const [statisticsOpen, setStatisticsOpen] =
    React.useState<boolean>(statisticsActive);

  const [conductManagementOpen, setConductManagementOpen] =
    React.useState<boolean>(conductManagementActive);

  const [distinctionOpen, setDistinctionOpen] =
    React.useState<boolean>(distinctionActive);

  const [organisationOpen, setOrganisationOpen] =
    React.useState<boolean>(organisationActive);

  const [infirmaryOpen, setInfirmaryOpen] =
    React.useState<boolean>(infirmaryActive);

  const [adminOpen, setAdminOpen] = React.useState<boolean>(adminActive);

  const [callsControlOpen, setCallsControlOpen] =
    React.useState<boolean>(callsControlActive);

  const [absOpen, setAbsOpen] = React.useState<boolean>(absActive);

  const [textbookOpen, setTextbookOpen] =
    React.useState<boolean>(textbookActive);

  const [notesOpen, setNotesOpen] = React.useState<boolean>(notesActive);

  const [settingsOpen, setSettingsOpen] =
    React.useState<boolean>(settingsActive);

  React.useEffect(() => {
    if (duplicataActive) setDuplicataOpen(true);
  }, [duplicataActive]);

  React.useEffect(() => {
    if (fileCorrespondenceActive) setFileCorrespondenceOpen(true);
  }, [fileCorrespondenceActive]);

  React.useEffect(() => {
    if (statisticsActive) setStatisticsOpen(true);
  }, [statisticsActive]);

  React.useEffect(() => {
    if (conductManagementActive) setConductManagementOpen(true);
  }, [conductManagementActive]);

  React.useEffect(() => {
    if (distinctionActive) setDistinctionOpen(true);
  }, [distinctionActive]);

  React.useEffect(() => {
    if (organisationActive) setOrganisationOpen(true);
  }, [organisationActive]);

  React.useEffect(() => {
    if (infirmaryActive) setInfirmaryOpen(true);
  }, [infirmaryActive]);

  React.useEffect(() => {
    if (adminActive) setAdminOpen(true);
  }, [adminActive]);

  React.useEffect(() => {
    if (callsControlActive) setCallsControlOpen(true);
  }, [callsControlActive]);

  React.useEffect(() => {
    if (absActive) setAbsOpen(true);
  }, [absActive]);

  React.useEffect(() => {
    if (textbookActive) setTextbookOpen(true);
  }, [textbookActive]);

  React.useEffect(() => {
    if (notesActive) setNotesOpen(true);
  }, [notesActive]);

  React.useEffect(() => {
    if (settingsActive) setSettingsOpen(true);
  }, [settingsActive]);

  return (
    <div
      ref={wrapperRef}
      className="relative h-full min-h-0 shrink-0 overflow-visible"
      style={{
        width: `${sidebarWidth}px`,
        minWidth: `${sidebarWidth}px`,
      }}
    >
      <nav className="flex h-full min-h-0 flex-col overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
        <div className="shrink-0 border-b border-white/6 px-4 pb-3 pt-4">
          <div className="rounded-2xl border border-white/8 bg-white/[0.04] px-3 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.18)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              Navigation
            </div>
            <div className="mt-1 text-sm font-semibold text-white">
              Mon Cahier
            </div>
            <div className="text-xs leading-snug text-slate-400">
              Pilotage scolaire & suivi en temps réel
            </div>
          </div>
        </div>

        {isAdmin && <SchoolNavigationSidebarSelector />}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 pr-4">
          <ul className="space-y-1">
            {topLevelItems.map((item) => (
              <NavLinkItem
                key={item.href}
                item={item}
                pathname={pathname}
                currentTab={currentTab}
                accent="emerald"
                pendingAbsenceCount={pendingAbsenceCount}
                pendingGradePublicationCount={pendingGradePublicationCount}
                topLevel
              />
            ))}

            {statisticsItems.length > 0 && (
              <GroupSection
                title="Statistiques"
                Icon={BarChart3}
                items={statisticsItems}
                pathname={pathname}
                currentTab={currentTab}
                open={statisticsOpen}
                onToggle={() => setStatisticsOpen((value) => !value)}
                accent="sky"
              />
            )}

            {!isEducator &&
              !isInfirmier &&
              !isFinanceOnlyShell &&
              fileCorrespondenceItems.length > 0 && (
                <GroupSection
                  title="Correspondant fichier"
                  Icon={FileSpreadsheet}
                  items={fileCorrespondenceItems}
                  pathname={pathname}
                  currentTab={currentTab}
                  open={fileCorrespondenceOpen}
                  onToggle={() => setFileCorrespondenceOpen((v) => !v)}
                  accent="violet"
                />
              )}

            {duplicataItems.length > 0 && (
              <GroupSection
                title="Duplicata"
                Icon={Copy}
                items={duplicataItems}
                pathname={pathname}
                currentTab={currentTab}
                open={duplicataOpen}
                onToggle={() => setDuplicataOpen((v) => !v)}
                accent="violet"
              />
            )}

            {!isInfirmier && organisationItems.length > 0 && (
              <GroupSection
                title="Organisation scolaire"
                Icon={School}
                items={organisationItems}
                pathname={pathname}
                currentTab={currentTab}
                open={organisationOpen}
                onToggle={() => setOrganisationOpen((v) => !v)}
                accent="sky"
              />
            )}

            {!isInfirmier && adminItems.length > 0 && (
              <GroupSection
                title={
                  isFinanceOnlyShell || isFinanceManager
                    ? "Gestion financière"
                    : "Administration & services"
                }
                Icon={Settings}
                items={adminItems}
                pathname={pathname}
                currentTab={currentTab}
                open={adminOpen}
                onToggle={() => setAdminOpen((v) => !v)}
                accent="amber"
                badgeCount={
                  isFinanceManager || isFinanceOnlyShell
                    ? 0
                    : pendingAbsenceCount
                }
                pendingAbsenceCount={
                  isFinanceManager || isFinanceOnlyShell
                    ? 0
                    : pendingAbsenceCount
                }
                pendingGradePublicationCount={
                  isFinanceManager || isFinanceOnlyShell
                    ? 0
                    : pendingGradePublicationCount
                }
              />
            )}

            {!isInfirmier && !isFinanceManager &&
              !isFinanceOnlyShell &&
              callsControlItems.length > 0 && (
                <GroupSection
                  title="Contrôle des appels"
                  Icon={BarChart3}
                  items={callsControlItems}
                  pathname={pathname}
                  currentTab={currentTab}
                  open={callsControlOpen}
                  onToggle={() => setCallsControlOpen((v) => !v)}
                  accent="cyan"
                />
              )}

            {!isEducator &&
              !isInfirmier &&
              !isFinanceManager &&
              !isFinanceOnlyShell &&
              distinctionItems.length > 0 && (
                <GroupSection
                  title="Distinctions"
                  Icon={Trophy}
                  items={distinctionItems}
                  pathname={pathname}
                  currentTab={currentTab}
                  open={distinctionOpen}
                  onToggle={() => setDistinctionOpen((v) => !v)}
                  accent="amber"
                />
              )}

            {!isInfirmier && !isFinanceManager && conductManagementItems.length > 0 && (
              <GroupSection
                title="Gestion conduite"
                Icon={ShieldCheck}
                items={conductManagementItems}
                pathname={pathname}
                currentTab={currentTab}
                open={conductManagementOpen}
                onToggle={() => setConductManagementOpen((v) => !v)}
                accent="amber"
              />
            )}

            {!isInfirmier && !isFinanceManager &&
              !isFinanceOnlyShell &&
              absItems.length > 0 && (
                <GroupSection
                  title="Cahier des absences"
                  Icon={Ban}
                  items={absItems}
                  pathname={pathname}
                  currentTab={currentTab}
                  open={absOpen}
                  onToggle={() => setAbsOpen((v) => !v)}
                  accent="cyan"
                  pendingAbsenceCount={pendingAbsenceCount}
                  pendingGradePublicationCount={pendingGradePublicationCount}
                />
              )}

            {!isInfirmier && !isFinanceManager &&
              !isFinanceOnlyShell &&
              notesItems.length > 0 && (
                <GroupSection
                  title="Cahier de notes"
                  Icon={NotebookPen}
                  items={notesItems}
                  pathname={pathname}
                  currentTab={currentTab}
                  open={notesOpen}
                  onToggle={() => setNotesOpen((v) => !v)}
                  accent="violet"
                  badgeCount={pendingGradePublicationCount}
                  pendingAbsenceCount={pendingAbsenceCount}
                  pendingGradePublicationCount={pendingGradePublicationCount}
                />
              )}

            {!isInfirmier && !isFinanceManager &&
              !isFinanceOnlyShell &&
              textbookItems.length > 0 && (
                <GroupSection
                  title="Cahier de texte"
                  Icon={BookOpen}
                  items={textbookItems}
                  pathname={pathname}
                  currentTab={currentTab}
                  open={textbookOpen}
                  onToggle={() => setTextbookOpen((v) => !v)}
                  accent="emerald"
                  pendingAbsenceCount={pendingAbsenceCount}
                  pendingGradePublicationCount={pendingGradePublicationCount}
                />
              )}

            {infirmaryItems.length > 0 && (
              <GroupSection
                title="Infirmerie"
                Icon={HeartPulse}
                items={infirmaryItems}
                pathname={pathname}
                currentTab={currentTab}
                open={infirmaryOpen}
                onToggle={() => setInfirmaryOpen((v) => !v)}
                accent="emerald"
              />
            )}

            {!isInfirmier && !isFinanceManager &&
              !isFinanceOnlyShell &&
              settingsItems.length > 0 && (
                <GroupSection
                  title="Paramètres"
                  Icon={Settings}
                  items={settingsItems}
                  pathname={pathname}
                  currentTab={currentTab}
                  open={settingsOpen}
                  onToggle={() => setSettingsOpen((v) => !v)}
                  accent="amber"
                />
              )}
          </ul>
        </div>

        <div className="shrink-0 border-t border-white/6 px-4 py-4">
          <div className="rounded-2xl border border-white/8 bg-white/[0.03] px-3 py-3 text-[11px] text-slate-400">
            <div>© {new Date().getFullYear()} Mon Cahier</div>
            <div className="mt-1 text-[10px] text-slate-500">
              Conçu et développé par{" "}
              <span className="font-semibold text-slate-200">
                NEXA DIGITAL SARL
              </span>
            </div>
          </div>
        </div>
      </nav>

      <div
        onMouseDown={startResize}
        onDoubleClick={resetWidth}
        className="absolute right-[-8px] top-1/2 z-30 hidden h-24 w-4 -translate-y-1/2 cursor-col-resize items-center justify-center lg:flex"
        title="Glisser pour redimensionner • Double-clic pour réinitialiser"
        aria-hidden
      >
        <div className="flex h-20 w-3 items-center justify-center rounded-full border border-white/10 bg-slate-900/80 shadow-lg backdrop-blur">
          <div className="h-10 w-[3px] rounded-full bg-emerald-400/70 transition hover:bg-emerald-300" />
        </div>
      </div>
    </div>
  );
}
