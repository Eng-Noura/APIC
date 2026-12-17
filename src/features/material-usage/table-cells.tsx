"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export const Th = ({ children, left }: { children: React.ReactNode; left?: boolean }) => <th className={cn("px-3 py-2.5 font-semibold", left ? "text-left" : "text-right")}>{children}</th>;

export const Td = ({ children }: { children: React.ReactNode }) => <td className="px-3 py-2.5 text-right tabular-nums">{children}</td>;
