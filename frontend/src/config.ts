import { isAddress } from "ethers";

function readChainId(raw: string | undefined): number {
  const value = Number(raw ?? "31337");
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`VITE_CHAIN_ID must be a positive integer, got "${raw}"`);
  }
  return value;
}

const rawAddress = (import.meta.env.VITE_CONTRACT_ADDRESS ?? "").trim();

export const config = {
  chainId: readChainId(import.meta.env.VITE_CHAIN_ID),
  chainName: import.meta.env.VITE_CHAIN_NAME || "Local EVM",
  rpcUrl: import.meta.env.VITE_RPC_URL || "http://127.0.0.1:8545",
  /** Null until blockchain/ hands over a deployed address (TH05). */
  contractAddress: isAddress(rawAddress) ? rawAddress : null,
} as const;
