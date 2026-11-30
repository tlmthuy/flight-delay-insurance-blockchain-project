// Map EIP-1193 / JSON-RPC wallet errors to messages shown in the DApp.
// Contract custom errors will be added here once blockchain/ publishes the ABI.

interface ProviderErrorLike {
  code?: number | string;
  message?: string;
  info?: { error?: { code?: number } };
}

export function walletErrorMessage(error: unknown): string {
  const e = (error ?? {}) as ProviderErrorLike;
  const code = e.code ?? e.info?.error?.code;
  switch (code) {
    case 4001:
    case "ACTION_REJECTED":
      return "Bạn đã từ chối yêu cầu trong ví.";
    case -32002:
      return "Ví đang có một yêu cầu chờ xử lý. Mở ví để tiếp tục.";
    case 4100:
      return "Ví chưa cho phép DApp truy cập tài khoản này.";
    case 4902:
      return "Ví chưa có mạng này.";
    default:
      return e.message ? `Lỗi ví: ${e.message}` : "Lỗi ví không xác định.";
  }
}
