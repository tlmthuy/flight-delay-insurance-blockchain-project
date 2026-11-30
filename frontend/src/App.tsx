import { useCallback, useEffect, useRef, useState } from "react";
import { config } from "./config";
import { listFlights, requestQuote } from "./services/quoteService";
import type { Quote } from "./types";
import { useChainTime } from "./web3/useChainTime";
import { useWallet } from "./web3/useWallet";
import { WalletBar } from "./components/WalletBar";
import { FlightList } from "./components/FlightList";
import { QuotePanel } from "./components/QuotePanel";

const flights = listFlights();

export default function App() {
  const wallet = useWallet(config);
  const chainTime = useChainTime(config.rpcUrl);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Read chain time through a ref so the clock tick does not re-request quotes.
  const nowRef = useRef(chainTime.now);
  nowRef.current = chainTime.now;

  const selectedFlight = flights.find((f) => f.flightKey === selectedId) ?? null;

  const fetchQuote = useCallback(async () => {
    if (!selectedId) return;
    setLoading(true);
    setQuoteError(null);
    try {
      setQuote(
        await requestQuote({
          flightKey: selectedId,
          buyer: wallet.account,
          chainId: config.chainId,
          contractAddress: config.contractAddress,
          now: nowRef.current,
        }),
      );
    } catch (e) {
      setQuote(null);
      setQuoteError(e instanceof Error ? e.message : "Không lấy được báo giá.");
    } finally {
      setLoading(false);
    }
  }, [selectedId, wallet.account]);

  // A quote binds flight and buyer: re-issue when either changes.
  useEffect(() => {
    setQuote(null);
    fetchQuote();
  }, [fetchQuote]);

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>ANTs Flight Insurance</h1>
          <p className="muted small">Bảo hiểm tham số trễ/hủy chuyến bay · bản demo trên local EVM, ETH thử nghiệm</p>
        </div>
        <WalletBar wallet={wallet} chainTime={chainTime} targetChainId={config.chainId} targetChainName={config.chainName} />
      </header>

      <main className="layout">
        <FlightList flights={flights} selectedId={selectedId} now={chainTime.now} onSelect={setSelectedId} />
        <QuotePanel
          flight={selectedFlight}
          quote={quote}
          quoteError={quoteError}
          loading={loading}
          now={chainTime.now}
          wallet={wallet}
          contractAddress={config.contractAddress}
          onRefreshQuote={fetchQuote}
        />
      </main>
    </div>
  );
}
