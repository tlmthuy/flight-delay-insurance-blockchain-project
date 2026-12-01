import { useEffect, useState } from "react";

// The contract checks deadlines against block.timestamp, which can run ahead of
// the wall clock when a local chain is time-warped for the demo. We estimate
// chain time as wall clock + max(0, latestBlock.timestamp − wall clock at fetch).
// This is a display estimate only; the contract decides at confirmation time.

const POLL_MS = 5000;

export interface ChainTime {
  /** Estimated chain time, Unix seconds. */
  now: number;
  source: "chain" | "browser";
  blockNumber: number | null;
}

async function fetchLatestBlock(rpcUrl: string): Promise<{ number: number; timestamp: number }> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["latest", false] }),
  });
  const body = await res.json();
  if (!body.result) throw new Error(body.error?.message ?? "No block returned");
  return { number: Number(body.result.number), timestamp: Number(body.result.timestamp) };
}

export function useChainTime(rpcUrl: string): ChainTime {
  const [offset, setOffset] = useState(0);
  const [source, setSource] = useState<ChainTime["source"]>("browser");
  const [blockNumber, setBlockNumber] = useState<number | null>(null);
  const [wall, setWall] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => setWall(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const block = await fetchLatestBlock(rpcUrl);
        if (cancelled) return;
        setOffset(Math.max(0, block.timestamp - Math.floor(Date.now() / 1000)));
        setBlockNumber(block.number);
        setSource("chain");
      } catch {
        if (cancelled) return;
        setOffset(0);
        setBlockNumber(null);
        setSource("browser");
      }
    };
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [rpcUrl]);

  return { now: wall + offset, source, blockNumber };
}
