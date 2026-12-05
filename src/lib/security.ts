// Password and security, with the same calls Flackle's settings make (CONFIRMED from
// flackle.com/app, read-only inspection):
//   POST /api/auth/change-password {current_password, new_password}
//   POST /api/auth/change-email {new_email, password}
//   GET  /api/auth/2fa → {available, enabled, pending, backup_codes_remaining}
//   POST /api/auth/2fa/setup {password} → {secret, qr_svg}; POST /api/auth/2fa/confirm {code} → {backup_codes}
//   POST /api/auth/2fa/disable {password, code | backup_code}; POST /api/auth/2fa/backup-codes {password, code}
//   GET  /api/auth/sessions → {sessions: [{id, ip_address, user_agent, location, created_at, last_used_at, current}]}
//   DELETE /api/auth/sessions/{id}
//   GET  /api/auth/security-events → {events: [{event_type, user_agent, created_at}]}; POST …/clear
//   GET|POST /api/invites (closed-beta invite codes) {max_uses, grants_root}; DELETE /api/invites/{code}

import type { Rest } from "./flackle/rest";
import { useChat } from "./store";

function rest(): Rest | null {
  const b: any = useChat.getState().backend;
  return b?.kind === "live" ? (b.rest as Rest) : null;
}
const json = (body: unknown) => ({ body: JSON.stringify(body) });
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export async function changePassword(current: string, next: string) {
  await rest()?.request("/api/auth/change-password", { method: "POST", ...json({ current_password: current, new_password: next }) });
}

export async function changeEmail(newEmail: string, password: string) {
  await rest()?.request("/api/auth/change-email", { method: "POST", ...json({ new_email: newEmail, password }) });
}

export interface TwoFactor { available: boolean; enabled: boolean; pending: boolean; backupCodesLeft: number }

export async function loadTwoFactor(): Promise<TwoFactor> {
  const r = rest();
  if (!r) return { available: true, enabled: false, pending: false, backupCodesLeft: 0 };
  const j: any = await r.request("/api/auth/2fa");
  return { available: j?.available !== false, enabled: !!j?.enabled, pending: !!j?.pending, backupCodesLeft: Number(j?.backup_codes_remaining ?? 0) };
}

/** Starts turning on two-factor login: a secret for your authenticator app. */
export async function setupTwoFactor(password: string): Promise<{ secret: string; uri?: string; qrSvg?: string }> {
  const r = rest();
  if (!r) return { secret: "JBSWY3DPEHPK3PXP" };
  const j: any = await r.request("/api/auth/2fa/setup", { method: "POST", ...json({ password }) });
  const secret = String(j?.secret ?? j?.base32 ?? "");
  return { secret, uri: str(j?.otpauth_url) ?? str(j?.otpauth) ?? str(j?.uri), qrSvg: str(j?.qr_svg) };
}

/** Finishes turning it on with a code from the app; Flackle answers with backup codes. */
export async function confirmTwoFactor(code: string): Promise<string[]> {
  const r = rest();
  if (!r) return ["demo-1111", "demo-2222", "demo-3333"];
  const j: any = await r.request("/api/auth/2fa/confirm", { method: "POST", ...json({ code }) });
  return Array.isArray(j?.backup_codes) ? j.backup_codes.map(String) : [];
}

export async function disableTwoFactor(password: string, code: string) {
  const backup = code.trim().length > 6;
  await rest()?.request("/api/auth/2fa/disable", { method: "POST", ...json(backup ? { password, backup_code: code.trim() } : { password, code: code.trim() }) });
}

export async function newBackupCodes(password: string, code: string): Promise<string[]> {
  const r = rest();
  if (!r) return ["demo-4444", "demo-5555"];
  const j: any = await r.request("/api/auth/2fa/backup-codes", { method: "POST", ...json({ password, code: code.trim() }) });
  return Array.isArray(j?.backup_codes) ? j.backup_codes.map(String) : [];
}

/** The link authenticator apps open (otpauth://), for adding Flackle on this phone. */
export function otpauthLink(secret: string, account: string, uri?: string) {
  return uri ?? `otpauth://totp/Flackle:${encodeURIComponent(account)}?secret=${encodeURIComponent(secret)}&issuer=Flackle`;
}

export interface Session { id: string; device: string; ip?: string; location?: string; createdAt?: number; lastUsedAt?: number; current: boolean }

/** "Chrome on Windows" from a browser's user agent. */
export function deviceName(ua?: string): string {
  if (!ua) return "Unknown device";
  if (/okhttp|Flackle.*Android|Dalvik/i.test(ua)) return "Flackle app on Android";
  if (/CFNetwork|Flackle.*iOS/i.test(ua)) return "Flackle app on iPhone";
  if (/Electron/i.test(ua)) return `Flackle desktop on ${/Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : "Linux"}`;
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export async function loadSessions(): Promise<Session[]> {
  const r = rest();
  if (!r) return [{ id: "s1", device: "Flackle app on Android", current: true, lastUsedAt: Date.now(), location: "Denver, US" }, { id: "s2", device: "Chrome on Windows", current: false, lastUsedAt: Date.now() - 3600_000, location: "Denver, US" }];
  const j: any = await r.request("/api/auth/sessions");
  return (j?.sessions ?? []).map((s: any) => ({
    id: String(s.id),
    device: deviceName(s.user_agent),
    ip: str(s.ip_address),
    location: str(s.location),
    createdAt: s.created_at ? Date.parse(s.created_at) : undefined,
    lastUsedAt: s.last_used_at ? Date.parse(s.last_used_at) : undefined,
    current: !!s.current,
  }));
}

export async function endSession(id: string) {
  await rest()?.call(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE", ...json({}) });
}

export interface SecurityEvent { type: string; device: string; at?: number }

const EVENT_LABEL: Record<string, string> = {
  login: "Signed in", logout: "Signed out", login_failed: "Failed sign-in", password_changed: "Password changed", password_change: "Password changed",
  password_reset: "Password reset", password_reset_failed: "Failed password reset", email_changed: "Email changed", email_change: "Email changed",
  mfa_enabled: "Two-factor turned on", mfa_disabled: "Two-factor turned off", mfa_backup_code_used: "Backup code used",
  mfa_backup_codes_regenerated: "New backup codes made", session_revoked: "Device signed out",
};
export const eventLabel = (t: string) => EVENT_LABEL[t] ?? t.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export async function loadSecurityEvents(): Promise<SecurityEvent[]> {
  const r = rest();
  if (!r) return [{ type: "login", device: "Chrome on Windows", at: Date.now() - 7200_000 }];
  const j: any = await r.request("/api/auth/security-events");
  return (j?.events ?? []).map((e: any) => ({ type: String(e.event_type ?? "event"), device: deviceName(e.user_agent), at: e.created_at ? Date.parse(e.created_at) : undefined }));
}

export async function clearSecurityEvents() {
  await rest()?.call("/api/auth/security-events/clear", { method: "POST" });
}

// ---------------------------------------------------------------- closed-beta invites

export interface BetaInvite { code: string; uses: number; maxUses?: number; createdAt?: number }
export interface BetaInvites { canInvite: boolean; paused: boolean; quota?: number; reserved?: number; admin: boolean; invites: BetaInvite[]; joined: { name: string; at?: number }[] }

export async function loadBetaInvites(): Promise<BetaInvites> {
  const r = rest();
  if (!r) return { canInvite: true, paused: false, quota: 3, reserved: 1, admin: false, invites: [{ code: "OWL-7Q2K", uses: 0, maxUses: 1, createdAt: Date.now() - 86400000 }], joined: [] };
  const j: any = await r.request("/api/invites");
  const a = j?.access ?? {};
  return {
    canInvite: !!a.can_invite,
    paused: !!a.invites_paused,
    quota: a.quota != null ? Number(a.quota) : undefined,
    reserved: a.reserved != null ? Number(a.reserved) : undefined,
    admin: !!a.is_admin,
    invites: (j?.invites ?? []).map((x: any) => ({ code: String(x.code ?? x.id), uses: Number(x.uses ?? x.use_count ?? 0), maxUses: x.max_uses ? Number(x.max_uses) : undefined, createdAt: x.created_at ? Date.parse(x.created_at) : undefined })),
    joined: (j?.joined ?? []).map((x: any) => ({ name: String(x.display_name ?? x.username ?? x.user?.display_name ?? x.user?.username ?? "Someone"), at: x.joined_at || x.created_at ? Date.parse(x.joined_at ?? x.created_at) : undefined })),
  };
}

export async function createBetaInvite(maxUses: number): Promise<string> {
  const r = rest();
  if (!r) return "OWL-" + Math.random().toString(36).slice(2, 6).toUpperCase();
  const j: any = await r.request("/api/invites", { method: "POST", ...json({ max_uses: maxUses, grants_root: false }) });
  return String(j?.code ?? j?.invite?.code ?? "");
}

export async function deleteBetaInvite(code: string) {
  await rest()?.call(`/api/invites/${encodeURIComponent(code)}`, { method: "DELETE" });
}
