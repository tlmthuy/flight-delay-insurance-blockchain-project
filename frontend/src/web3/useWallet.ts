import { useCallback, useEffect, useState } from "react";
import { BrowserProvider, getAddress, toQuantity, type JsonRpcSigner } from "ethers";
import { walletErrorMessage } from "./walletErrors";

export interface WalletTarget {
  chainId: number;
  chainName: string;
  rpcUrl: string;
}

export interface WalletState {
  hasProvider: boolean;
  account: string | null;
  chainId: number | null;
  isCorrectChain: boolean;
  busy: boolean;
  error: string | null;
  connect(): Promise<void>;
  switchChain(): Promise<void>;
  /** Signer for the connected account; used for transactions from QA04 on. */
  getSigner(): Promise<JsonRpcSigner>;
}

function firstAccount(value: unknown): string | null {
  return Array.isArray(value) && typeof value[0] === "string" ? getAddress(value[0]) : null;
}

export function useWallet(target: WalletTarget): WalletState {
  const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Read current state silently (no popup) and follow wallet changes.
  useEffect(() => {
    if (!ethereum) return;
    let active = true;
    ethereum.request({ method: "eth_accounts" }).then((a) => active && setAccount(firstAccount(a))).catch(() => {});
    ethereum.request({ method: "eth_chainId" }).then((c) => active && setChainId(Number(c))).catch(() => {});

    const onAccounts = (a: unknown) => {
      setAccount(firstAccount(a));
      setError(null);
    };
    const onChain = (c: unknown) => {
      setChainId(Number(c));
      setError(null);
    };
    ethereum.on?.("accountsChanged", onAccounts);
    ethereum.on?.("chainChanged", onChain);
    return () => {
      active = false;
      ethereum.removeListener?.("accountsChanged", onAccounts);
      ethereum.removeListener?.("chainChanged", onChain);
    };
  }, [ethereum]);

  const connect = useCallback(async () => {
    if (!ethereum) return;
    setBusy(true);
    setError(null);
    try {
      setAccount(firstAccount(await ethereum.request({ method: "eth_requestAccounts" })));
      setChainId(Number(await ethereum.request({ method: "eth_chainId" })));
    } catch (e) {
      setError(walletErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [ethereum]);

  const switchChain = useCallback(async () => {
    if (!ethereum) return;
    setBusy(true);
    setError(null);
    const chainIdHex = toQuantity(target.chainId);
    try {
      await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainIdHex }] });
    } catch (e) {
      const code = (e as { code?: number }).code;
      if (code !== 4902) {
        setError(walletErrorMessage(e));
        setBusy(false);
        return;
      }
      // Network unknown to the wallet: offer to add it.
      try {
        await ethereum.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: chainIdHex,
              chainName: target.chainName,
              rpcUrls: [target.rpcUrl],
              nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            },
          ],
        });
      } catch (addError) {
        setError(walletErrorMessage(addError));
      }
    }
    setBusy(false);
  }, [ethereum, target.chainId, target.chainName, target.rpcUrl]);

  const getSigner = useCallback(async () => {
    if (!ethereum) throw new Error("No injected wallet");
    return new BrowserProvider(ethereum).getSigner();
  }, [ethereum]);

  return {
    hasProvider: Boolean(ethereum),
    account,
    chainId,
    isCorrectChain: chainId === target.chainId,
    busy,
    error,
    connect,
    switchChain,
    getSigner,
  };
}
