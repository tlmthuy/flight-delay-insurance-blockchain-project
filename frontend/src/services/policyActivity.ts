import { EventLog, JsonRpcProvider } from "ethers";
import { config } from "../config";
import { insurance } from "./insuranceClient";

export const eventNames = ["PolicyPurchased", "PolicySettled", "PayoutWithdrawn"] as const;
type EventName = (typeof eventNames)[number];

interface PolicyEvent {
  name: EventName;
  policyId: string;
  hash: string;
  block: number;
  index: number;
}

export function summarizePolicyEvents(events: PolicyEvent[]) {
  const counts = { PolicyPurchased: 0, PolicySettled: 0, PayoutWithdrawn: 0 };
  for (const event of events) counts[event.name] += 1;
  const recent = [...events].sort((a, b) => b.block - a.block || b.index - a.index).slice(0, 10);
  return { counts, recent };
}

export async function loadPolicyActivity() {
  const provider = new JsonRpcProvider(config.rpcUrl);
  try {
    const contract = await insurance(provider);
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(config.chainId)) throw new Error("RPC sai mạng cấu hình.");
    const to = await provider.getBlockNumber();
    if (await provider.getCode(await contract.getAddress(), to) === "0x") {
      throw new Error("Không tìm thấy contract trên mạng này.");
    }
    const from = Math.max(0, to - 999);
    const groups = await Promise.all(eventNames.map(async (name) => {
      const logs = await contract.queryFilter(contract.getEvent(name).fragment.name, from, to);
      return logs.map((log) => {
        if (!(log instanceof EventLog)) throw new Error("ABI không đọc được event policy.");
        return { name, policyId: log.args.policyId.toString(), hash: log.transactionHash,
          block: log.blockNumber, index: log.index };
      });
    }));
    return { from, to, ...summarizePolicyEvents(groups.flat()) };
  } finally {
    provider.destroy();
  }
}
