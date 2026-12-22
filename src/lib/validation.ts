import { z } from "zod";

export const GMAIL_DOMAIN = "@gmail.com";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isGmailAddress(email: string): boolean {
  const normalized = normalizeEmail(email);
  // RFC-friendly basic check + strict @gmail.com domain
  return /^[a-z0-9](?:[a-z0-9._%+-]*[a-z0-9])?@gmail\.com$/i.test(normalized);
}

export const gmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Adresse email invalide.")
  .refine(isGmailAddress, {
    message: "Seules les adresses @gmail.com sont autorisées.",
  });
