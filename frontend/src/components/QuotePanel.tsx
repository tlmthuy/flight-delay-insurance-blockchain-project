import type { Flight, Quote } from "../types";
import { formatAirportTime, formatDuration, formatEth, formatUtc, shortAddress } from "../lib/format";
import { DELAY_THRESHOLD_MINUTES, purchaseBlockReason, purchaseDeadline } from "../lib/policyV1";
import { purchaseBlockers } from "../lib/purchaseGate";
import { POLICY_STATUS } from "../services/insuranceClient";
import type { WalletState } from "../web3/useWallet";

interface Props {
  flight: Flight | null;
  quote: Quote | null;
  quoteError: string | null;
  now: number;
  wallet: WalletState;
  contractAddress: string | null;
  purchase: { phase: "signing" | "pending" | "confirmed" | "failed"; hash?: string; id?: string; status?: number; error?: string } | null;
  purchaseBlocked: boolean;
  onLoadQuote(file: File): void;
  onBuy(): void;
  onRefreshPurchase(): void;
}

const QUOTE_WARNING_SECONDS = 60;

export function QuotePanel({ flight, quote, quoteError, now, wallet, contractAddress, purchase, purchaseBlocked,
  onLoadQuote, onBuy, onRefreshPurchase }: Props) {
  if (!flight) {
    return (
      <section className="panel">
        <h2>Báo giá</h2>
        <p className="muted">Chọn một chuyến bay để xem báo giá và điều khoản.</p>
      </section>
    );
  }

  const deadline = purchaseDeadline(flight.scheduledDepartureUtc);
  const timeBlock = purchaseBlockReason(now, flight, quote?.message ?? null);
  const quoteLeft = quote ? quote.message.expiresAtUtc - now : 0;
  const blockers = purchaseBlockers({
    account: wallet.account,
    isCorrectChain: wallet.isCorrectChain,
    timeBlock,
    contractAddress,
    quoteSigned: Boolean(quote?.signature),
    quoteBuyer: quote?.message.buyer ?? null,
  });
  const canQuote = timeBlock !== "flight-finalized" && timeBlock !== "deadline-passed";

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>
            {flight.carrierName} · {flight.carrier} {flight.flightNumber}
          </h2>
          <p className="muted">
            {flight.originCity} ({flight.origin}) → {flight.destinationCity} ({flight.destination})
          </p>
        </div>
        <code className="flight-id" title={`flightId (bytes32) = keccak256("${flight.flightKey}")
${flight.flightId}`}>
          {flight.flightKey}
        </code>
      </div>

      <dl className="grid-2">
        <div>
          <dt>Khởi hành dự kiến (giờ {flight.origin})</dt>
          <dd>{formatAirportTime(flight.scheduledDepartureUtc, flight.originTimeZone)}</dd>
          <dd className="muted small">{formatUtc(flight.scheduledDepartureUtc)}</dd>
        </div>
        <div>
          <dt>Đến dự kiến (giờ {flight.destination})</dt>
          <dd>{formatAirportTime(flight.scheduledArrivalUtc, flight.destinationTimeZone)}</dd>
          <dd className="muted small">{formatUtc(flight.scheduledArrivalUtc)}</dd>
        </div>
        <div>
          <dt>Hạn mua (giờ {flight.origin})</dt>
          <dd>{formatAirportTime(deadline, flight.originTimeZone)}</dd>
          <dd className="muted small">
            {now < deadline ? `Còn ${formatDuration(deadline - now)}` : "Đã qua hạn mua"}
          </dd>
        </div>
        <div>
          <dt>Hiệu lực báo giá</dt>
          {quote && canQuote ? (
            <>
              <dd className={quoteLeft <= QUOTE_WARNING_SECONDS ? "text-warn" : ""}>
                {quoteLeft > 0 ? `Còn ${formatDuration(quoteLeft)}` : "Đã hết hạn"}
              </dd>
              <dd className="muted small">Hết hạn {formatUtc(quote.message.expiresAtUtc)}</dd>
            </>
          ) : (
            <dd className="muted">—</dd>
          )}
        </div>
      </dl>

      {canQuote && (
        <div className="quote-box">
          {quoteError && <p className="text-error">{quoteError}</p>}
          <label>
            Nạp báo giá đã ký{" "}
            <input type="file" accept=".json,application/json" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) onLoadQuote(file);
              event.currentTarget.value = "";
            }} />
          </label>
          {quote && (
            <>
              <div className="quote-numbers">
                <div>
                  <span className="label">Phí bảo hiểm</span>
                  <span className="big">{formatEth(quote.message.premiumWei)} ETH</span>
                  <span className="muted small">{quote.message.premiumWei} wei · chưa gồm gas</span>
                </div>
                <div>
                  <span className="label">Quyền lợi</span>
                  <span className="big">{formatEth(quote.message.payoutWei)} ETH</span>
                  <span className="muted small">trả một lần nếu đủ điều kiện</span>
                </div>
              </div>
              <p className="muted small">
                Xác suất phát sinh bồi thường ước tính {(Number(quote.display.probability) * 100).toFixed(1)}% · mô hình{" "}
                <code>{quote.message.modelVersion}</code> · policy {quote.message.policyVersion} · nonce{" "}
                <code>{shortAddress(quote.message.nonce)}</code> · cho ví {quote.message.buyer ? shortAddress(quote.message.buyer) : "chưa kết nối"}
              </p>
              {!quote.signature && (
                <p className="banner">
                  Báo giá mẫu từ fixture, chưa được ký và chưa dùng để mua được. Xác suất là số minh họa, không phải kết
                  quả mô hình.
                </p>
              )}
              {quote.signature && quote.message.modelVersion === "sample-fixture" && (
                <p className="muted small">Báo giá demo đã ký từ dữ liệu mẫu.</p>
              )}
            </>
          )}
        </div>
      )}

      <h3>Điều kiện chi trả (Policy V1)</h3>
      <ul className="terms">
        <li>
          Chuyến bị <strong>hủy</strong>, hoặc đến sân bay đích <strong>trễ từ {DELAY_THRESHOLD_MINUTES} phút</strong> trở
          lên so với giờ đến dự kiến (trễ đúng {DELAY_THRESHOLD_MINUTES} phút vẫn được chi trả).
        </li>
        <li>
          Chuyến <strong>chuyển hướng</strong> mà không bị hủy: kết thúc, không chi trả.
        </li>
        <li>
          Chưa có kết quả: policy giữ trạng thái chờ, quỹ vẫn giữ đủ tiền bồi thường. Có thể liên hệ hỗ trợ kèm giấy tờ
          xác minh.
        </li>
        <li>Mỗi ví chỉ mua một policy cho mỗi chuyến. Kết quả chuyến bay trong bản demo do oracle mô phỏng gửi.</li>
      </ul>

      <div className="buy-row">
        <button className="button" disabled={purchaseBlocked || blockers.length > 0} onClick={onBuy}>
          Mua bảo hiểm
        </button>
        {blockers.length > 0 && (
          <ul className="blockers">
            {blockers.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
      </div>
      {purchase && (
        <div className="quote-box" aria-live="polite">
          {purchase.phase === "signing" && <p>Đang chờ xác nhận trong MetaMask.</p>}
          {purchase.phase === "pending" && <p>Đang chờ xác minh giao dịch.</p>}
          {purchase.hash && <p>Giao dịch <code className="flight-id">{purchase.hash}</code></p>}
          {purchase.id && <p>Policy #{purchase.id} · {POLICY_STATUS[purchase.status ?? 0]}</p>}
          {purchase.status === 1 && <p className="muted small">Liên hệ nhóm hỗ trợ kèm mã policy nếu cần xác minh kết quả chuyến.</p>}
          {purchase.error && <p className="text-error">{purchase.error}</p>}
          {purchase.hash && purchase.phase !== "failed" && (
            <button className="button button-secondary" onClick={onRefreshPurchase}>Cập nhật trạng thái</button>
          )}
        </div>
      )}
    </section>
  );
}
