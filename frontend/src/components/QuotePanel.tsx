import type { Flight, Quote } from "../types";
import { formatAirportTime, formatDuration, formatEth, formatUtc, shortAddress } from "../lib/format";
import { purchaseBlockReason, purchaseDeadline } from "../lib/policyV1";
import { purchaseBlockers } from "../lib/purchaseGate";
import { POLICY_STATUS } from "../services/insuranceClient";
import type { WalletState } from "../web3/useWallet";
import { PolicyWithdrawal } from "./PolicyWithdrawal";

interface Props {
  flight: Flight | null;
  quote: Quote | null;
  quoteError: string | null;
  now: number;
  wallet: WalletState;
  contractAddress: string | null;
  purchase: { phase: "signing" | "pending" | "confirmed" | "failed"; hash?: string; id?: string; status?: number; error?: string } | null;
  purchaseBlocked: boolean;
  policyLookupError: string | null;
  onLoadQuote(file: File): void;
  onBuy(): void;
  onRefreshPurchase(): void;
}

export function QuotePanel({ flight, quote, quoteError, now, wallet, contractAddress, purchase, purchaseBlocked, policyLookupError,
  onLoadQuote, onBuy, onRefreshPurchase }: Props) {
  if (!flight) {
    return (
      <section className="panel quote-panel empty-panel" aria-labelledby="quote-heading">
        <h2 id="quote-heading">Báo giá bảo hiểm</h2>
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
  const isFittedM1 = Boolean(quote?.signature && /^m1-logreg-2015-[0-9a-f]{16}$/.test(quote.message.modelVersion));

  return (
    <section className="panel quote-panel" aria-labelledby="quote-heading">
      <div className="panel-head">
        <h2 id="quote-heading">Báo giá bảo hiểm</h2>
        <span className="policy-tag">Policy V1</span>
      </div>
      <div className="itinerary">
        <div className="itinerary-header">
          <strong>{flight.carrier} {flight.flightNumber}</strong>
          <span>{flight.carrierName}</span>
        </div>
        <div className="itinerary-route">
          <div><strong>{flight.origin}</strong><span>{flight.originCity}</span></div>
          <span className="route-track" aria-hidden="true"><span /></span>
          <div><strong>{flight.destination}</strong><span>{flight.destinationCity}</span></div>
        </div>
        <dl className="schedule">
          <div>
            <dt>Khởi hành · giờ {flight.origin}</dt>
            <dd title={formatUtc(flight.scheduledDepartureUtc)}>{formatAirportTime(flight.scheduledDepartureUtc, flight.originTimeZone)}</dd>
          </div>
          <div>
            <dt>Đến nơi · giờ {flight.destination}</dt>
            <dd title={formatUtc(flight.scheduledArrivalUtc)}>{formatAirportTime(flight.scheduledArrivalUtc, flight.destinationTimeZone)}</dd>
          </div>
        </dl>
      </div>

      <dl className="deadlines">
        <div>
          <dt>Hạn mua · giờ {flight.origin}</dt>
          <dd>{now < deadline ? "Còn " + formatDuration(deadline - now) : "Đã qua hạn mua"}</dd>
          <dd className="muted small">{formatAirportTime(deadline, flight.originTimeZone)}</dd>
        </div>
        <div>
          <dt>Hiệu lực báo giá</dt>
          {quote && canQuote ? (
            <>
              <dd className={quoteLeft <= 60 ? "text-warn" : ""}>
                {quoteLeft > 0 ? "Còn " + formatDuration(quoteLeft) : "Đã hết hạn"}
              </dd>
              <dd className="muted small">Hết hạn {formatUtc(quote.message.expiresAtUtc)}</dd>
            </>
          ) : (
            <dd>—</dd>
          )}
        </div>
      </dl>

      {quoteError && <p className="text-error" role="alert">{quoteError}</p>}
      {canQuote && (
        <div className="quote-box quote-details">
          {quote && (
            <>
              <div className="quote-numbers">
                <div>
                  <span className="label">Phí bảo hiểm</span>
                  <span className="big">{formatEth(quote.message.premiumWei)} <span>ETH</span></span>
                  <span className="muted small">{quote.message.premiumWei} wei · chưa gồm gas</span>
                </div>
                <div>
                  <span className="label">Quyền lợi</span>
                  <span className="big">{formatEth(quote.message.payoutWei)} <span>ETH</span></span>
                  <span className="muted small">Trả một lần nếu đủ điều kiện</span>
                </div>
              </div>
              <p className="muted small quote-meta">
                <strong>{isFittedM1 ? "Xác suất M1 (2015)" : "Xác suất minh họa"}</strong> {(Number(quote.display.probability) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
                {quote.signature && " · Xác suất chỉ để hiển thị, phí wei đã ký"}
                {quote.message.buyer && <> · Ví <code>{shortAddress(quote.message.buyer)}</code></>}
              </p>
            </>
          )}
          <div className="quote-file">
            <label className="file-control">
              <span>{quote?.signature ? "Thay file báo giá" : "Nạp báo giá đã ký"}</span>
              <input type="file" accept=".json,application/json" onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) onLoadQuote(file);
                event.currentTarget.value = "";
              }} />
            </label>
            <span className="muted small">{quote?.signature ? "Đã nạp báo giá" : "Tệp JSON"}</span>
          </div>
        </div>
      )}

      <div className="buy-row">
        {blockers.length > 0 && (
          <ul className="blockers">
            {blockers.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        )}
        <button className="button" disabled={purchaseBlocked || blockers.length > 0} onClick={onBuy}>
          Mua bảo hiểm
        </button>
      </div>

      {purchase && (
        <div className="quote-box receipt" aria-live="polite">
          {purchase.phase === "signing" && <p>Đang chờ xác nhận trong MetaMask.</p>}
          {purchase.phase === "pending" && <p>Đang chờ xác minh giao dịch.</p>}
          {purchase.id && <p><strong>Policy #{purchase.id}</strong> · {POLICY_STATUS[purchase.status ?? 0]}</p>}
          {purchase.hash && <p className="muted small">Giao dịch <code className="flight-id">{purchase.hash}</code></p>}
          {purchase.status === 1 && <p className="muted small">Liên hệ nhóm hỗ trợ kèm mã policy nếu cần xác minh kết quả chuyến.</p>}
          {purchase.error && <p className="text-error">{purchase.error}</p>}
          {purchase.id && purchase.phase === "confirmed" && (
            <PolicyWithdrawal key={`${wallet.account}:${flight.flightId}:${purchase.id}`} wallet={wallet} id={purchase.id}
              status={purchase.status} flightId={flight.flightId} onConfirmed={onRefreshPurchase} />
          )}
          {(purchase.hash || purchase.id) && purchase.phase !== "failed" && (
            <button className="button button-secondary" onClick={onRefreshPurchase}>Cập nhật trạng thái</button>
          )}
        </div>
      )}
      {policyLookupError && (
        <div className="quote-box receipt" role="status">
          <p className="text-error">Không tra được policy: {policyLookupError}</p>
          {!purchase?.id && <button className="button button-secondary" onClick={onRefreshPurchase}>Thử tra lại policy</button>}
        </div>
      )}

      <details className="policy-terms">
        <summary>Thông tin giao dịch</summary>
        <p className="muted small">Mã chuyến <code className="flight-id" title={flight.flightId}>{flight.flightKey}</code></p>
        {quote?.signature && <p className="muted small">Mô hình <code>{quote.message.modelVersion}</code> · nonce <code>{shortAddress(quote.message.nonce)}</code></p>}
      </details>
    </section>
  );
}
