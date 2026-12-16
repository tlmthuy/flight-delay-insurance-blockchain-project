import { useRef, useState } from "react";
import { isError, type ContractTransactionResponse, type TransactionReceipt } from "ethers";
import { purchaseError } from "../services/insuranceClient";

export function useDemoTransaction(onConfirmed: () => void) {
  const pending = useRef<ContractTransactionResponse | null>(null);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [hash, setHash] = useState<string>();
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string>();

  async function run(send?: () => Promise<ContractTransactionResponse>) {
    if (locked.current || (send ? pending.current : !pending.current)) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    if (send) setHash(undefined);
    try {
      if (send) {
        const tx = await send();
        pending.current = tx;
        setHash(tx.hash);
        setWaiting(true);
      }
      const receipt = await pending.current?.wait(1, 15_000);
      if (receipt) confirm(receipt);
    } catch (failure) {
      if (isError(failure, "TRANSACTION_REPLACED")) {
        if (failure.cancelled) {
          clearPending();
          setError("Giao dịch đã bị hủy trong MetaMask.");
        } else confirm(failure.receipt);
      } else if (isError(failure, "CALL_EXCEPTION") && failure.receipt) {
        confirm(failure.receipt);
      } else {
        setError(isError(failure, "TIMEOUT") ? "Chưa có xác nhận trên chain. Bấm kiểm tra lại giao dịch." : purchaseError(failure));
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function clearPending() {
    pending.current = null;
    setWaiting(false);
  }

  function confirm(receipt: TransactionReceipt) {
    clearPending();
    setHash(receipt.hash);
    if (receipt.status === 1) onConfirmed();
    else setError("Giao dịch thất bại trên chain.");
  }

  return { busy, hash, waiting, error, run };
}
