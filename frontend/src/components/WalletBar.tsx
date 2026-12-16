import type { WalletState } from "../web3/useWallet";
import type { ChainTime } from "../web3/useChainTime";
import { formatUtc, shortAddress } from "../lib/format";

interface Props {
  wallet: WalletState;
  chainTime: ChainTime;
  targetChainId: number;
  targetChainName: string;
}

export function WalletBar({ wallet, chainTime, targetChainId, targetChainName }: Props) {
  return (
    <div className="wallet-bar">
      <div className="chain-clock" title="Hạn mua và hạn báo giá được tính theo giờ của chain">
        <span className={`dot ${chainTime.source === "chain" ? "dot-ok" : "dot-warn"}`} />
        {chainTime.source === "chain" ? (
          <span>
            Giờ chain {formatUtc(chainTime.now)} <span className="chain-block">· block #{chainTime.blockNumber}</span>
          </span>
        ) : (
          <span>Chưa kết nối RPC, đang dùng giờ máy {formatUtc(chainTime.now)}</span>
        )}
      </div>

      <div className="wallet-actions">
        {!wallet.hasProvider && (
          <a className="button button-secondary" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
            Cài ví (MetaMask)
          </a>
        )}
        {wallet.hasProvider && !wallet.account && (
          <button className="button" onClick={wallet.connect} disabled={wallet.busy}>
            {wallet.busy ? "Đang mở ví…" : "Kết nối ví"}
          </button>
        )}
        {wallet.account && !wallet.isCorrectChain && (
          <button className="button button-warn" onClick={wallet.switchChain} disabled={wallet.busy}>
            Chuyển sang {targetChainName} ({targetChainId})
          </button>
        )}
        {wallet.account && (
          <span className={`account-chip ${wallet.isCorrectChain ? "" : "account-chip-warn"}`} title={wallet.account}>
            {shortAddress(wallet.account)} · chain {wallet.chainId ?? "?"}
          </span>
        )}
      </div>
      {wallet.error && <p className="wallet-error">{wallet.error}</p>}
    </div>
  );
}
