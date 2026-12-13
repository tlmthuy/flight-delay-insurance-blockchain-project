import { useEffect, useState } from "react";

// Use the pending block's timestamp for the next transaction and the last
// mined block's number for display. Local chain time can differ from wall time.
// This is a display estimate only; the contract decides at confirmation time.

const POLL_MS = 5000;

export interface ChainTime {
  /** Estimated chain time, Unix seconds. */
  now: number;
  source: "chain" | "browser";
  blockNumber: number | null;
}

async function fetchBlockTime(rpcUrl: string, tag: "latest" | "pending"): Promise<{ number: number | null; timestamp: number }> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: [tag, false] }),
  });
  const body = await res.json();
  if (!body.result) throw new Error(body.error?.message ?? "No block returned");
  return { number: body.result.number === null ? null : Number(body.result.number), timestamp: Number(body.result.timestamp) };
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
        const [latest, pending] = await Promise.all([
          fetchBlockTime(rpcUrl, "latest"), fetchBlockTime(rpcUrl, "pending").catch(() => null),
        ]);
        if (cancelled) return;
        const chainTimestamp = Math.max(latest.timestamp, pending?.timestamp ?? latest.timestamp);
        setOffset(chainTimestamp - Math.floor(Date.now() / 1000));
        setBlockNumber(latest.number);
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
