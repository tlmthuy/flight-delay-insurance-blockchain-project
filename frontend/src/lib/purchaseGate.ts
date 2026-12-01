import type { PurchaseBlock } from "./policyV1";

export interface PurchaseGateInput {
  account: string | null;
  isCorrectChain: boolean;
  timeBlock: PurchaseBlock | null;
  contractAddress: string | null;
  quoteSigned: boolean;
  quoteBuyer: string | null;
}

const TIME_MESSAGES: Record<PurchaseBlock, string> = {
  "flight-finalized": "Chuyến đã có kết quả cuối cùng nên ngừng bán.",
  "deadline-passed": "Đã qua hạn mua (phải mua sớm hơn 24 giờ trước giờ khởi hành).",
  "quote-expired": "Báo giá đã hết hạn. Lấy báo giá mới để tiếp tục.",
};

/** All reasons the Buy button is disabled, in the order the user should fix them. */
export function purchaseBlockers(input: PurchaseGateInput): string[] {
  const reasons: string[] = [];
  if (input.timeBlock) reasons.push(TIME_MESSAGES[input.timeBlock]);
  if (!input.account) reasons.push("Chưa kết nối ví.");
  else if (!input.isCorrectChain) reasons.push("Ví đang ở sai mạng.");
  else if (input.quoteBuyer?.toLowerCase() !== input.account.toLowerCase())
    reasons.push("Báo giá chưa phát hành cho ví đang kết nối.");
  if (!input.contractAddress) reasons.push("Chưa có địa chỉ contract (chờ blockchain/ bàn giao).");
  if (!input.quoteSigned) reasons.push("Báo giá mẫu chưa được ký (chờ dịch vụ báo giá từ risk/).");
  return reasons;
}
