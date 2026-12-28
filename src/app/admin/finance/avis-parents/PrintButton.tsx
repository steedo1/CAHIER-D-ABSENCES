"use client";

import { useState } from "react";
import { Printer } from "lucide-react";

export function PrintButton({ label = "Imprimer les avis affichés" }: { label?: string }) {
  const [preparing, setPreparing] = useState(false);

  async function printNotices() {
    if (preparing) return;
    setPreparing(true);
    try {
      // The printable copies are hidden on screen. Allow their eager portraits
      // and logo to finish decoding before the browser captures the page.
      const images = Array.from(document.querySelectorAll<HTMLImageElement>(".parent-notices-print-area img"));
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.allSettled(images.map(img => img.decode())),
        new Promise<void>(resolve => { timer = setTimeout(resolve, 8000); }),
      ]);
      if (timer) clearTimeout(timer);
      window.print();
    } finally {
      setPreparing(false);
    }
  }

  return (
    <button
      type="button"
      onClick={printNotices}
      disabled={preparing}
      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-70"
    >
      <Printer className="h-4 w-4" />
      {preparing ? "Préparation des avis…" : label}
    </button>
  );
}
