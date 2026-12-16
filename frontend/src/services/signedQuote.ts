import { isAddress, isHexString } from "ethers";
import { DELAY_THRESHOLD_MINUTES, PAYOUT_WEI, POLICY_VERSION, purchaseDeadline, quoteExpiry } from "../lib/policyV1";
import type { Flight, Quote } from "../types";
import { QUOTE_DOMAIN_NAME, QUOTE_DOMAIN_VERSION } from "./quoteService";

export type SignedQuote = Quote & { signature: string };

export const quoteTypes = {
  Quote: [
    { name: "buyer", type: "address" },
    { name: "flightId", type: "bytes32" },
    { name: "scheduledDepartureUtc", type: "uint64" },
    { name: "premiumWei", type: "uint256" },
    { name: "payoutWei", type: "uint256" },
    { name: "delayThresholdMinutes", type: "uint16" },
    { name: "purchaseDeadlineUtc", type: "uint64" },
    { name: "issuedAtUtc", type: "uint64" },
    { name: "expiresAtUtc", type: "uint64" },
    { name: "nonce", type: "bytes32" },
    { name: "policyVersion", type: "string" },
    { name: "modelVersion", type: "string" },
  ],
};

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || !value || Array.isArray(value)) throw new Error("File báo giá có cấu trúc không hợp lệ.");
  return value as Record<string, unknown>;
}

function unsignedInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseSignedQuote(json: string): SignedQuote {
  const { domain, message, display, signature } = record(JSON.parse(json));
  const { name, version, chainId, verifyingContract } = record(domain);
  const { buyer, flightId, scheduledDepartureUtc, premiumWei, payoutWei, delayThresholdMinutes, purchaseDeadlineUtc,
    issuedAtUtc, expiresAtUtc, nonce, policyVersion, modelVersion } = record(message);
  const { flightKey, probability, safetyLoading = "0" } = record(display);

  if (name !== QUOTE_DOMAIN_NAME || version !== QUOTE_DOMAIN_VERSION || !unsignedInteger(chainId) || chainId === 0
    || typeof verifyingContract !== "string" || !isAddress(verifyingContract)) {
    throw new Error("Domain của báo giá không hợp lệ.");
  }
  if (typeof buyer !== "string" || !isAddress(buyer) || !isHexString(flightId, 32) || !isHexString(nonce, 32)
    || !isHexString(signature, 65) || typeof modelVersion !== "string" || !modelVersion.trim()) {
    throw new Error("Báo giá thiếu chữ ký hoặc thông tin định danh hợp lệ.");
  }
  if (typeof premiumWei !== "string" || !/^[1-9][0-9]{0,77}$/.test(premiumWei) || BigInt(premiumWei) >= 2n ** 256n
    || payoutWei !== PAYOUT_WEI.toString() || policyVersion !== POLICY_VERSION || delayThresholdMinutes !== DELAY_THRESHOLD_MINUTES
    || !unsignedInteger(scheduledDepartureUtc) || !unsignedInteger(purchaseDeadlineUtc)
    || !unsignedInteger(issuedAtUtc) || !unsignedInteger(expiresAtUtc)
    || purchaseDeadlineUtc !== purchaseDeadline(scheduledDepartureUtc)
    || expiresAtUtc !== quoteExpiry(issuedAtUtc, scheduledDepartureUtc) || expiresAtUtc <= issuedAtUtc) {
    throw new Error("Điều khoản hoặc thời hạn báo giá không khớp Policy V1.");
  }
  if (typeof safetyLoading !== "string" || !/^0(?:\.0+)?$/.test(safetyLoading)) {
    throw new Error("Báo giá mua theo Policy V1 phải có phụ phí bằng 0.");
  }
  if (typeof flightKey !== "string" || typeof probability !== "string" || !/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(probability)) {
    throw new Error("Thông tin hiển thị của báo giá không hợp lệ.");
  }

  return {
    domain: { name, version, chainId, verifyingContract },
    message: { buyer, flightId, scheduledDepartureUtc, premiumWei, payoutWei, delayThresholdMinutes, purchaseDeadlineUtc,
      issuedAtUtc, expiresAtUtc, nonce, policyVersion, modelVersion },
    display: { flightKey, probability, safetyLoading },
    signature,
  };
}

export function quoteContextError(
  quote: SignedQuote, flight: Flight, buyer: string | null, chainId: number, contractAddress: string | null, now: number,
): string | null {
  if (!buyer || quote.message.buyer?.toLowerCase() !== buyer.toLowerCase()) return "Báo giá không thuộc ví đang kết nối.";
  if (!contractAddress || quote.domain.chainId !== chainId
    || quote.domain.verifyingContract?.toLowerCase() !== contractAddress.toLowerCase()) return "Báo giá thuộc mạng hoặc contract khác.";
  if (quote.display.flightKey !== flight.flightKey || quote.message.flightId.toLowerCase() !== flight.flightId.toLowerCase()
    || quote.message.scheduledDepartureUtc !== flight.scheduledDepartureUtc) return "Báo giá không thuộc chuyến đang chọn.";
  if (now >= quote.message.purchaseDeadlineUtc) return "Đã qua hạn mua bảo hiểm.";
  if (now < quote.message.issuedAtUtc) return "Báo giá chưa đến giờ hiệu lực trên chain.";
  if (now >= quote.message.expiresAtUtc) return "Báo giá đã hết hạn. Nạp file đã ký mới.";
  return null;
}
