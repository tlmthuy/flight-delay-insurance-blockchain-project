import { formatEther } from "ethers";

/** Format wei as ETH without float rounding, trimming trailing zeros. */
export function formatEth(wei: bigint | string): string {
  const value = typeof wei === "string" ? BigInt(wei) : wei;
  const text = formatEther(value);
  return text.endsWith(".0") ? text.slice(0, -2) : text;
}

/** Local wall-clock time at a given airport, e.g. "20/12/2026 08:00 (EST)". */
export function formatAirportTime(unixSeconds: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZoneName: "short",
  }).formatToParts(new Date(unixSeconds * 1000));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")} (${get("timeZoneName")})`;
}

export function formatUtc(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().replace("T", " ").replace(/:\d{2}\.\d{3}Z$/, " UTC");
}

/** "2 ngày 3 giờ", "14:05", ... for countdowns. Negative input returns "0:00". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (days > 0) return `${days} ngày ${hours} giờ`;
  if (hours > 0) return `${hours} giờ ${minutes} phút`;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
