/*
 * Module: utils
 * Purpose: the class-name merge every component uses.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
