import { useEffect, useState } from "react";
import { DELAY_THRESHOLD_MINUTES } from "../lib/policyV1";
import { ACTIVE, ARRIVED, POLICY_STATUS, advanceOracleClock, purchaseError, readOraclePolicy, sendOracleAction } from "../services/insuranceClient";
import type { Flight } from "../types";
import { useDemoTransaction } from "../web3/useDemoTransaction";
import type { WalletState } from "../web3/useWallet";

export function OracleDemo({ wallet, flight, now }: { wallet: WalletState; flight: Flight; now: number }) {
  const [input, setInput] = useState("");
  const [policyId, setPolicyId] = useState("");
  const [delay, setDelay] = useState(String(DELAY_THRESHOLD_MINUTES));
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<Awaited<ReturnType<typeof readOraclePolicy>>>();
  const [error, setError] = useState<string>();
  const [advancing, setAdvancing] = useState(false);
  const tx = useDemoTransaction(() => setRevision((value) => value + 1));
  const account = wallet.isCorrectChain ? wallet.account : null;

  useEffect(() => {
    if (!account || !policyId) return;
    let active = true;
    readOraclePolicy(account, policyId, flight.flightId).then((value) => {
      if (active) { setState(value); setError(undefined); }
    }).catch((failure) => {
      if (active) { setState(undefined); setError(purchaseError(failure)); }
    });
    return () => { active = false; };
  }, [account, policyId, flight.flightId, revision]);

  function send(action: "record" | "settle") {
    if (!account) return;
    void tx.run(async () => sendOracleAction(await wallet.getSigner(), account, policyId, flight.flightId, action, Number(delay)));
  }

  async function advanceClock() {
    if (!account || advancing) return;
    setAdvancing(true);
    setError(undefined);
    try {
      await advanceOracleClock(await wallet.getSigner(), account, policyId, flight.flightId);
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(purchaseError(failure));
    } finally {
      setAdvancing(false);
    }
  }

  const validId = /^[1-9]\d{0,77}$/.test(input) && BigInt(input) < 2n ** 256n;
  const validDelay = /^\d+$/.test(delay) && Number(delay) <= 2 ** 31 - 1;
  const locked = tx.busy || tx.waiting || advancing;

  return (
    <details className="panel oracle-demo">
      <summary>Oracle demo · Hardhat local</summary>
      <div className="oracle-controls">
        <p className="muted small">Chọn chuyến trong danh sách, chuyển sang ví oracle được cấp quyền trên Local EVM rồi nhập mã policy đã mua.</p>
        <p><strong>{flight.carrier} {flight.flightNumber}</strong> · {flight.origin} → {flight.destination}</p>
        <form className="demo-actions" onSubmit={(event) => {
          event.preventDefault();
          if (!validId || !account || locked) return;
          setState(undefined);
          setError(undefined);
          setPolicyId(input);
          setRevision((value) => value + 1);
        }}>
          <label>Mã policy<input inputMode="numeric" value={input} disabled={locked} onChange={(event) => {
            setInput(event.target.value);
            setPolicyId("");
            setState(undefined);
            setError(undefined);
          }} /></label>
          <button className="button button-secondary" disabled={!validId || !account || locked}>Kiểm tra policy</button>
        </form>
        {error && <p className="text-error" role="alert">{error}</p>}
        {state && <>
          <p role="status"><strong>Policy #{policyId}</strong> · {POLICY_STATUS[state.status]}</p>
          {state.resultKind === ARRIVED && <p>Đã ghi kết quả đến trễ {state.delay} phút.</p>}
          {state.status === ACTIVE && (state.resultKind
            ? <button className="button" disabled={locked} onClick={() => send("settle")}>Xử lý Policy #{policyId}</button>
            : <>
              {now < state.departure && <>
                <p className="muted small">Tua giờ Hardhat local tới lúc khởi hành có thể đóng hạn mua của các chuyến khác.</p>
                <button className="button button-secondary" disabled={locked} onClick={() => void advanceClock()}>Tua giờ local đến lúc khởi hành</button>
              </>}
              <div className="demo-actions">
                <label>Số phút đến trễ<input inputMode="numeric" value={delay} disabled={locked} onChange={(event) => setDelay(event.target.value)} /></label>
                <button className="button" disabled={!validDelay || locked || now < state.departure} onClick={() => send("record")}>Ghi kết quả đến trễ</button>
              </div>
            </>)}
        </>}
        {tx.busy && <p role="status">{tx.hash ? "Đang xác nhận giao dịch…" : "Kiểm tra yêu cầu trong MetaMask…"}</p>}
        {tx.hash && <p className="muted small">Giao dịch <code className="flight-id">{tx.hash}</code></p>}
        {tx.error && <p className="text-error" role="alert">{tx.error}</p>}
        {tx.waiting && !tx.busy && <button className="button button-secondary" onClick={() => void tx.run()}>Kiểm tra giao dịch oracle</button>}
      </div>
    </details>
  );
}
