import { useCallback, useEffect, useRef, useState } from "react";
import { isError, type ContractTransactionResponse, type TransactionReceipt } from "ethers";
import { config } from "./config";
import { listFlights, requestQuote } from "./services/quoteService";
import { findPolicy, hasLocalOracleDemo, loadDemoFlights, purchaseError, purchaseReceipt, readPolicy, sendPurchase, verifyPurchase } from "./services/insuranceClient";
import { parseSignedQuote, quoteContextError, type SignedQuote } from "./services/signedQuote";
import { DELAY_THRESHOLD_MINUTES, PAYOUT_WEI, purchaseBlockReason } from "./lib/policyV1";
import { formatEth } from "./lib/format";
import type { Quote } from "./types";
import { useChainTime } from "./web3/useChainTime";
import { useWallet } from "./web3/useWallet";
import { WalletBar } from "./components/WalletBar";
import { FlightList } from "./components/FlightList";
import { QuotePanel } from "./components/QuotePanel";
import { OracleDemo } from "./components/OracleDemo";
import { PolicyDashboard } from "./components/PolicyDashboard";

interface Purchase {
  context: string;
  quote: SignedQuote;
  phase: "signing" | "pending" | "confirmed" | "failed";
  hash?: string;
  id?: string;
  status?: number;
  error?: string;
}

const selectionKey = `ants:flight:${config.chainId}:${config.contractAddress}`;

function restoreSelection(): string | null {
  try { return typeof window === "undefined" ? null : window.sessionStorage.getItem(selectionKey); }
  catch { return null; }
}

export default function App() {
  const wallet = useWallet(config);
  const chainTime = useChainTime(config.rpcUrl);
  const [flights, setFlights] = useState(listFlights);
  const [catalogReady, setCatalogReady] = useState(!config.contractAddress);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [selectedId, setSelectedId] = useState(restoreSelection);
  const [preview, setPreview] = useState<{ context: string; quote: Quote } | null>(null);
  const [signed, setSigned] = useState<{ context: string; quote: SignedQuote } | null>(null);
  const [fileError, setFileError] = useState<{ context: string; message: string } | null>(null);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [policyLookup, setPolicyLookup] = useState<{
    context: string; policy: Awaited<ReturnType<typeof findPolicy>>; error?: string;
  } | null>(null);
  const [policyRefresh, setPolicyRefresh] = useState(0);
  const busy = useRef(false);
  const fileVersion = useRef(0);
  const submitted = useRef<ContractTransactionResponse | null>(null);
  const received = useRef<TransactionReceipt | null>(null);

  // Read chain time through a ref so the clock tick does not re-request quotes.
  const nowRef = useRef(chainTime.now);
  nowRef.current = chainTime.now;

  const selectedFlight = flights.find((f) => f.flightKey === selectedId) ?? null;
  const context = `${wallet.chainId}:${config.contractAddress}:${wallet.account}:${selectedFlight?.flightId}`;
  const signedQuote = signed?.context === context ? signed.quote : null;
  const shownPurchase = purchase?.context === context ? purchase : null;
  const currentLookup = policyLookup?.context === context ? policyLookup : null;
  const restoredPolicy = currentLookup?.policy;
  const displayPurchase = restoredPolicy && (!shownPurchase || shownPurchase.phase === "failed" || shownPurchase.phase === "confirmed")
    ? { phase: "confirmed" as const, ...restoredPolicy,
      hash: restoredPolicy.hash ?? (shownPurchase?.phase === "confirmed" ? shownPurchase.hash : undefined) }
    : shownPurchase;
  const lookupBuyer = catalogReady && !catalogError && config.contractAddress && wallet.isCorrectChain ? wallet.account : null;
  const lookingUpPolicy = Boolean(lookupBuyer && selectedFlight && !currentLookup);
  const quoteIssue = signedQuote && selectedFlight
    ? quoteContextError(signedQuote, selectedFlight, wallet.account, config.chainId, config.contractAddress, chainTime.now)
    : null;

  useEffect(() => {
    if (!config.contractAddress) return;
    let active = true;
    loadDemoFlights().then((catalog) => {
      if (active) { setFlights(catalog); setCatalogReady(true); }
    }).catch((error) => {
      if (active) { setCatalogError(purchaseError(error)); setCatalogReady(true); }
    });
    return () => { active = false; };
  }, [catalogRevision]);

  useEffect(() => {
    if (!catalogReady || selectedFlight || !flights.length) return;
    const firstAvailable = flights.find((flight) => !purchaseBlockReason(chainTime.now, flight, null));
    setSelectedId((firstAvailable ?? flights[0]).flightKey);
  }, [catalogReady, chainTime.now, flights, selectedFlight]);

  useEffect(() => {
    if (!catalogReady || !selectedFlight) return;
    try { window.sessionStorage.setItem(selectionKey, selectedFlight.flightKey); }
    catch { /* The flight can still be selected when storage is unavailable. */ }
  }, [catalogReady, selectedFlight]);

  useEffect(() => {
    if (!lookupBuyer || !selectedFlight) return;
    let active = true;
    findPolicy(lookupBuyer, selectedFlight.flightId).then((policy) => {
      if (active) setPolicyLookup({ context, policy });
    }).catch((error) => {
      if (active) setPolicyLookup((previous) => ({ context,
        policy: previous?.context === context ? previous.policy : null, error: purchaseError(error) }));
    });
    return () => { active = false; };
  }, [context, lookupBuyer, policyRefresh, selectedFlight]);

  const fetchPreview = useCallback(async () => {
    if (!selectedFlight) return;
    const quote = await requestQuote({ flightKey: selectedFlight.flightKey, buyer: wallet.account,
      chainId: config.chainId, contractAddress: config.contractAddress, now: nowRef.current }, flights);
    setPreview({ context, quote });
  }, [context, flights, selectedFlight, wallet.account]);

  useEffect(() => {
    setSigned(null);
    setFileError(null);
    fileVersion.current++;
    void fetchPreview().catch((error) => setFileError({ context, message: purchaseError(error) }));
  }, [context, fetchPreview]);

  async function loadQuote(file: File) {
    const version = ++fileVersion.current;
    setSigned(null);
    setFileError(null);
    if (!selectedFlight) return;
    try {
      const quote = parseSignedQuote(await file.text());
      if (fileVersion.current !== version) return;
      const issue = quoteContextError(quote, selectedFlight, wallet.account, config.chainId, config.contractAddress,
        Math.max(nowRef.current, quote.message.issuedAtUtc));
      if (issue) throw new Error(issue);
      setSigned({ context, quote });
    } catch (error) {
      if (fileVersion.current === version) setFileError({ context, message: purchaseError(error) });
    }
  }

  async function applyReceipt(attempt: Purchase, receipt: TransactionReceipt) {
    received.current = receipt;
    if (receipt.status !== 1) {
      setPurchase({ ...attempt, phase: "failed", error: "Giao dịch mua đã thất bại." });
      return;
    }
    const policy = await verifyPurchase(receipt, attempt.quote);
    setPurchase({ ...attempt, phase: "confirmed", id: policy.id, status: policy.status, error: undefined });
  }

  async function recoverLocalPurchase(attempt: Purchase): Promise<boolean> {
    const { buyer, flightId } = attempt.quote.message;
    if (!hasLocalOracleDemo || !buyer) return false;
    try {
      const hash = attempt.hash ?? (await findPolicy(buyer, flightId))?.hash;
      const receipt = hash ? await purchaseReceipt(hash) : null;
      if (receipt?.status !== 1) return false;
      await applyReceipt({ ...attempt, hash: receipt.hash }, receipt);
      return true;
    } catch {
      // A successful receipt still needs to match the signed quote.
      return false;
    }
  }

  async function waitForPurchase(attempt: Purchase, tx: ContractTransactionResponse, timeout: number) {
    try {
      const receipt = await tx.wait(1, timeout);
      if (receipt) await applyReceipt(attempt, receipt);
    } catch (error) {
      if (isError(error, "TRANSACTION_REPLACED")) {
        const replacement = { ...attempt, hash: error.replacement.hash };
        if (error.cancelled) setPurchase({ ...replacement, phase: "failed", error: "Giao dịch mua đã bị hủy hoặc thay thế." });
        else {
          try { await applyReceipt(replacement, error.receipt); }
          catch (verificationError) { setPurchase({ ...replacement, phase: "pending", error: purchaseError(verificationError) }); }
        }
      } else if (isError(error, "CALL_EXCEPTION") && error.receipt?.status === 0) {
        await applyReceipt(attempt, error.receipt);
      } else {
        if (await recoverLocalPurchase(attempt)) return;
        setPurchase({ ...attempt, phase: "pending", error: isError(error, "TIMEOUT")
          ? "Chưa có receipt. Bấm Cập nhật trạng thái sau khi MetaMask xác nhận, thay thế hoặc hủy giao dịch."
          : purchaseError(error) });
      }
    }
  }

  async function buy() {
    if (busy.current || purchase?.phase === "pending" || restoredPolicy || lookingUpPolicy
      || !selectedFlight || !signedQuote || quoteIssue || !wallet.isCorrectChain) return;
    busy.current = true;
    let attempt: Purchase = { context, quote: signedQuote, phase: "signing" };
    submitted.current = null;
    received.current = null;
    setPurchase(attempt);
    try {
      const tx = await sendPurchase(await wallet.getSigner(), selectedFlight, signedQuote);
      submitted.current = tx;
      attempt = { ...attempt, hash: tx.hash, phase: "pending" };
      setPurchase(attempt);
      await waitForPurchase(attempt, tx, 30_000);
    } catch (error) {
      if (!await recoverLocalPurchase(attempt)) {
        setPurchase({ ...attempt, phase: attempt.hash ? "pending" : "failed", error: purchaseError(error) });
        setPolicyRefresh((value) => value + 1);
      }
    } finally {
      busy.current = false;
    }
  }

  async function refreshPurchase() {
    const attempt = purchase;
    if (!attempt?.hash || busy.current) return;
    busy.current = true;
    try {
      if (attempt.id && attempt.quote.message.buyer) {
        const status = await readPolicy(attempt.id, attempt.quote.message.buyer, attempt.quote.message.flightId);
        setPurchase({ ...attempt, status, error: undefined });
      } else {
        const receipt = received.current?.hash === attempt.hash ? received.current : await purchaseReceipt(attempt.hash);
        if (receipt) await applyReceipt(attempt, receipt);
        else if (submitted.current?.hash === attempt.hash) await waitForPurchase(attempt, submitted.current, 5_000);
        else setPurchase({ ...attempt, error: "Chưa có receipt trên chain local. Kiểm tra lại sau khi giao dịch được xác nhận." });
      }
    } catch (error) {
      setPurchase({ ...attempt, error: purchaseError(error) });
    } finally {
      busy.current = false;
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}ants-mark.png`} alt="" width="38" height="38" />
          <div>
            <span className="brand-name">ANTs</span>
            <span className="brand-label">Flight Insurance</span>
          </div>
        </div>
        <WalletBar wallet={wallet} chainTime={chainTime} targetChainId={config.chainId} targetChainName={config.chainName} />
      </header>

      {purchase?.phase === "pending" && !shownPurchase && (
        <section className="panel" aria-live="polite">
          <p>Giao dịch đang chờ xác minh cho chuyến {purchase.quote.display.flightKey}, ví {purchase.quote.message.buyer}.</p>
          <p><code className="flight-id">{purchase.hash}</code></p>
          {purchase.error && <p className="text-error">{purchase.error}</p>}
          <button className="button button-secondary" onClick={refreshPurchase}>Cập nhật giao dịch đang chờ</button>
        </section>
      )}

      <main>
        {catalogError && <button className="button button-secondary" onClick={() => {
          setCatalogError(null);
          setCatalogReady(false);
          setCatalogRevision((value) => value + 1);
        }}>Tải lại danh mục chuyến bay</button>}
        <div className="workspace-heading">
          <div>
            <h1>Bảo hiểm chuyến bay</h1>
            <p>Chọn chuyến, xem báo giá và mua bảo hiểm bằng ví thử nghiệm.</p>
          </div>
          <dl className="policy-overview" aria-label="Điều khoản Policy V1">
            <div><dt>Quyền lợi cố định</dt><dd>{formatEth(PAYOUT_WEI)} <span>ETH</span></dd></div>
            <div><dt>Trễ đến từ</dt><dd>{DELAY_THRESHOLD_MINUTES} <span>phút</span></dd></div>
          </dl>
        </div>
        <div className="layout">
        <div className="departures-column">
          <FlightList flights={flights} selectedId={selectedId} now={chainTime.now} onSelect={setSelectedId} />
          <section className="panel coverage" aria-labelledby="coverage-heading">
            <h2 id="coverage-heading">Điều kiện chi trả</h2>
            <dl>
              <div><dt>Trễ từ {DELAY_THRESHOLD_MINUTES} phút hoặc hủy</dt><dd>Đủ điều kiện</dd></div>
              <div><dt>Chuyển hướng không hủy</dt><dd>Không chi trả</dd></div>
              <div><dt>Chưa có kết quả</dt><dd>Tiếp tục chờ</dd></div>
            </dl>
            <p className="muted small">Mỗi ví mua một policy cho mỗi chuyến. Oracle demo gửi kết quả mô phỏng.</p>
          </section>
          {hasLocalOracleDemo && config.contractAddress && catalogReady && !catalogError && selectedFlight &&
            <OracleDemo key={context} wallet={wallet} flight={selectedFlight} now={chainTime.now} />}
        </div>
        <QuotePanel
          flight={selectedFlight}
          quote={signedQuote ?? (preview?.context === context ? preview.quote : null)}
          quoteError={catalogError ?? (fileError?.context === context ? fileError.message : quoteIssue)}
          now={chainTime.now}
          wallet={wallet}
          contractAddress={config.contractAddress}
          purchase={displayPurchase}
          policyLookupError={currentLookup?.error ?? null}
          purchaseBlocked={Boolean(catalogError || quoteIssue || fileError?.context === context || purchase?.phase === "signing"
            || purchase?.phase === "pending" || displayPurchase?.phase === "confirmed" || lookingUpPolicy)}
          onLoadQuote={loadQuote}
          onBuy={buy}
          onRefreshPurchase={!restoredPolicy && shownPurchase?.hash
            ? refreshPurchase : () => setPolicyRefresh((value) => value + 1)}
        />
        </div>
        {config.contractAddress && catalogReady && !catalogError && <PolicyDashboard />}
      </main>
    </div>
  );
}
