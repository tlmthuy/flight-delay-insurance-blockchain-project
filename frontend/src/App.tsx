import { useCallback, useEffect, useRef, useState } from "react";
import { isError, type ContractTransactionResponse, type TransactionReceipt } from "ethers";
import { config } from "./config";
import { listFlights, requestQuote } from "./services/quoteService";
import { loadDemoFlights, purchaseError, purchaseReceipt, readPolicy, sendPurchase, verifyPurchase } from "./services/insuranceClient";
import { parseSignedQuote, quoteContextError, type SignedQuote } from "./services/signedQuote";
import type { Quote } from "./types";
import { useChainTime } from "./web3/useChainTime";
import { useWallet } from "./web3/useWallet";
import { WalletBar } from "./components/WalletBar";
import { FlightList } from "./components/FlightList";
import { QuotePanel } from "./components/QuotePanel";

interface Purchase {
  context: string;
  quote: SignedQuote;
  phase: "signing" | "pending" | "confirmed" | "failed";
  hash?: string;
  id?: string;
  status?: number;
  error?: string;
}

export default function App() {
  const wallet = useWallet(config);
  const chainTime = useChainTime(config.rpcUrl);
  const [flights, setFlights] = useState(listFlights);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ context: string; quote: Quote } | null>(null);
  const [signed, setSigned] = useState<{ context: string; quote: SignedQuote } | null>(null);
  const [fileError, setFileError] = useState<{ context: string; message: string } | null>(null);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const busy = useRef(false);
  const fileVersion = useRef(0);
  const submitted = useRef<ContractTransactionResponse | null>(null);

  // Read chain time through a ref so the clock tick does not re-request quotes.
  const nowRef = useRef(chainTime.now);
  nowRef.current = chainTime.now;

  const selectedFlight = flights.find((f) => f.flightKey === selectedId) ?? null;
  const context = `${wallet.chainId}:${config.contractAddress}:${wallet.account}:${selectedFlight?.flightId}`;
  const signedQuote = signed?.context === context ? signed.quote : null;
  const shownPurchase = purchase?.context === context ? purchase : null;
  const quoteIssue = signedQuote && selectedFlight
    ? quoteContextError(signedQuote, selectedFlight, wallet.account, config.chainId, config.contractAddress, chainTime.now)
    : null;

  useEffect(() => {
    if (!config.contractAddress) return;
    let active = true;
    loadDemoFlights().then((catalog) => {
      if (active) setFlights(catalog);
    }).catch((error) => {
      if (active) setCatalogError(purchaseError(error));
    });
    return () => { active = false; };
  }, []);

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
      const issue = quoteContextError(quote, selectedFlight, wallet.account, config.chainId, config.contractAddress, nowRef.current);
      if (issue) throw new Error(issue);
      setSigned({ context, quote });
    } catch (error) {
      if (fileVersion.current === version) setFileError({ context, message: purchaseError(error) });
    }
  }

  async function applyReceipt(attempt: Purchase, receipt: TransactionReceipt) {
    if (receipt.status !== 1) {
      setPurchase({ ...attempt, phase: "failed", error: "Giao dịch mua đã thất bại." });
      return;
    }
    const policy = await verifyPurchase(receipt, attempt.quote);
    setPurchase({ ...attempt, phase: "confirmed", id: policy.id, status: policy.status, error: undefined });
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
        setPurchase({ ...attempt, phase: "pending", error: isError(error, "TIMEOUT")
          ? "Chưa có receipt. Bấm Cập nhật trạng thái sau khi MetaMask xác nhận, thay thế hoặc hủy giao dịch."
          : purchaseError(error) });
      }
    }
  }

  async function buy() {
    if (busy.current || purchase?.phase === "pending" || !selectedFlight || !signedQuote || quoteIssue || !wallet.isCorrectChain) return;
    busy.current = true;
    let attempt: Purchase = { context, quote: signedQuote, phase: "signing" };
    submitted.current = null;
    setPurchase(attempt);
    try {
      const tx = await sendPurchase(await wallet.getSigner(), selectedFlight, signedQuote);
      submitted.current = tx;
      attempt = { ...attempt, hash: tx.hash, phase: "pending" };
      setPurchase(attempt);
      await waitForPurchase(attempt, tx, 30_000);
    } catch (error) {
      setPurchase({ ...attempt, phase: attempt.hash ? "pending" : "failed", error: purchaseError(error) });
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
        const receipt = await purchaseReceipt(attempt.hash);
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
        <div>
          <h1>ANTs Flight Insurance</h1>
          <p className="muted small">Bảo hiểm tham số trễ/hủy chuyến bay · bản demo trên local EVM, ETH thử nghiệm</p>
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

      <main className="layout">
        <FlightList flights={flights} selectedId={selectedId} now={chainTime.now} onSelect={setSelectedId} />
        <QuotePanel
          flight={selectedFlight}
          quote={signedQuote ?? (preview?.context === context ? preview.quote : null)}
          quoteError={catalogError ?? (fileError?.context === context ? fileError.message : quoteIssue)}
          now={chainTime.now}
          wallet={wallet}
          contractAddress={config.contractAddress}
          purchase={shownPurchase}
          purchaseBlocked={Boolean(catalogError || quoteIssue || fileError?.context === context || purchase?.phase === "signing"
            || purchase?.phase === "pending" || shownPurchase?.phase === "confirmed")}
          onLoadQuote={loadQuote}
          onBuy={buy}
          onRefreshPurchase={refreshPurchase}
        />
      </main>
    </div>
  );
}
