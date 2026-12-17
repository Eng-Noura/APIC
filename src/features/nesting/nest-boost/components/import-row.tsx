"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";

/** The three "other ways to add parts" under the drop zone share one look: icon, title and a line saying what it does. */
export type ImportTone = "blue" | "teal" | "violet";

export const importTones: Record<ImportTone, { card: string; icon: string; chevron: string }> = {
  blue: {
    card: "border-blue-200 bg-gradient-to-br from-blue-50 to-blue-50/40 hover:border-blue-300 hover:from-blue-100/70 dark:border-blue-500/30 dark:from-blue-500/10 dark:to-blue-500/5 dark:hover:border-blue-400/50",
    icon: "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300",
    chevron: "text-blue-500 dark:text-blue-300",
  },
  teal: {
    card: "border-teal-200 bg-gradient-to-br from-teal-50 to-teal-50/40 hover:border-teal-300 hover:from-teal-100/70 dark:border-teal-500/30 dark:from-teal-500/10 dark:to-teal-500/5 dark:hover:border-teal-400/50",
    icon: "bg-teal-100 text-teal-600 dark:bg-teal-500/20 dark:text-teal-300",
    chevron: "text-teal-500 dark:text-teal-300",
  },
  violet: {
    card: "border-violet-200 bg-gradient-to-br from-violet-50 to-violet-50/40 hover:border-violet-300 hover:from-violet-100/70 dark:border-violet-500/30 dark:from-violet-500/10 dark:to-violet-500/5 dark:hover:border-violet-400/50",
    icon: "bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300",
    chevron: "text-violet-500 dark:text-violet-300",
  },
};

/** The three "other ways to add parts" under the drop zone share one look: tinted card, icon tile, title + hint and a chevron. */
export const importRowCls = (tone: ImportTone) =>
  `group flex w-full items-center gap-3.5 rounded-2xl border p-3.5 text-left shadow-sm transition-all hover:-translate-y-px hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:translate-y-0 ${importTones[tone].card}`;

export function ImportRowBody({ icon, title, hint, tone }: { icon: React.ReactNode; title: string; hint: string; tone: ImportTone }) {
  return (
    <>
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${importTones[tone].icon}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold leading-tight text-foreground">{title}</span>
        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{hint}</span>
      </span>
      <ChevronRight className={`h-5 w-5 shrink-0 transition-transform group-hover:translate-x-0.5 ${importTones[tone].chevron}`} />
    </>
  );
}
