import { formatEth } from "../lib/format";
import { PAYOUT_WEI } from "../lib/policyV1";
import { CLAIMABLE, sendWithdrawal } from "../services/insuranceClient";
import { useDemoTransaction } from "../web3/useDemoTransaction";
import type { WalletState } from "../web3/useWallet";

interface Props {
  wallet: WalletState;
  id: string;
  status?: number;
  flightId: string;
  onConfirmed(): void;
}

export function PolicyWithdrawal({ wallet, id, status, flightId, onConfirmed }: Props) {
  const tx = useDemoTransaction(onConfirmed);
  const account = wallet.account;

  return <>
    {status === CLAIMABLE && <button className="button" disabled={!account || !wallet.isCorrectChain || tx.busy || tx.waiting}
      onClick={() => account && void tx.run(async () => sendWithdrawal(await wallet.getSigner(), account, id, flightId))}>
      Rút {formatEth(PAYOUT_WEI)} ETH
    </button>}
    {tx.busy && <p>{tx.hash ? "Đang xác nhận giao dịch rút…" : "Kiểm tra yêu cầu rút trong MetaMask…"}</p>}
    {tx.hash && <p className="muted small">Giao dịch rút <code className="flight-id">{tx.hash}</code></p>}
    {tx.error && <p className="text-error">{tx.error}</p>}
    {tx.waiting && !tx.busy && <button className="button button-secondary" onClick={() => void tx.run()}>Kiểm tra giao dịch rút</button>}
  </>;
}
