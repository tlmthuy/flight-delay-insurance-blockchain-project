import { Contract, JsonRpcProvider, isError, type ContractTransactionResponse, type InterfaceAbi,
  type JsonRpcSigner, type TransactionReceipt } from "ethers";
import { config } from "../config";
import type { Flight } from "../types";
import type { FixtureFlight } from "./quoteService";
import { quoteContextError, type SignedQuote } from "./signedQuote";

const provider = new JsonRpcProvider(config.rpcUrl);

async function demoAsset<T>(name: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}${name}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Chưa có ${name}. Hãy triển khai contract local.`);
  return response.json() as Promise<T>;
}

export async function loadDemoFlights(): Promise<FixtureFlight[]> {
  const catalog = await demoAsset<{ chainId: number; contractAddress: string; flights: FixtureFlight[] }>("demo-flights.json");
  if (catalog.chainId !== config.chainId || catalog.contractAddress.toLowerCase() !== config.contractAddress?.toLowerCase()
    || !catalog.flights.length) throw new Error("Danh mục chuyến không khớp deployment trong cấu hình.");
  return catalog.flights;
}

async function insurance(runner: JsonRpcProvider | JsonRpcSigner = provider): Promise<Contract> {
  const address = config.contractAddress;
  if (!address) throw new Error("Chưa có địa chỉ contract local.");
  const { abi } = await demoAsset<{ abi: InterfaceAbi }>("FlightInsurance.json");
  return new Contract(address, abi, runner);
}

export const POLICY_STATUS = ["Không tìm thấy policy", "Chờ kết quả chuyến bay", "Đủ điều kiện rút", "Đã nhận bồi thường", "Kết thúc không chi trả"];

async function policyStatus(contract: Contract, policyId: string, buyer: string, flightId: string): Promise<number> {
  const policy = await contract.getPolicy(policyId);
  const status = Number(policy.status);
  if (!status || !POLICY_STATUS[status] || policy.buyer.toLowerCase() !== buyer.toLowerCase()
    || policy.flightId.toLowerCase() !== flightId.toLowerCase()) throw new Error("Không tìm thấy policy phù hợp trên deployment này.");
  return status;
}

export async function readPolicy(policyId: string, buyer: string, flightId: string): Promise<number> {
  if ((await provider.getNetwork()).chainId !== BigInt(config.chainId)) throw new Error("RPC đang ở sai mạng.");
  return policyStatus(await insurance(), policyId, buyer, flightId);
}

export async function findPolicy(buyer: string, flightId: string): Promise<{ id: string; status: number } | null> {
  if ((await provider.getNetwork()).chainId !== BigInt(config.chainId)) throw new Error("RPC đang ở sai mạng.");
  const contract = await insurance();
  const policyId = await contract.policyIdOf(buyer, flightId);
  if (policyId === 0n) return null;
  const id = policyId.toString();
  return { id, status: await policyStatus(contract, id, buyer, flightId) };
}

export async function verifyPurchase(receipt: TransactionReceipt, quote: SignedQuote): Promise<{ id: string; status: number }> {
  if (receipt.status !== 1) throw new Error("Giao dịch mua đã thất bại.");
  const contract = await insurance();
  const address = (await contract.getAddress()).toLowerCase();
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== address) continue;
    const event = contract.interface.parseLog(log);
    if (event?.name !== "PolicyPurchased") continue;
    const { buyer, flightId, policyId, premiumWei, payoutWei, nonce } = event.args;
    const message = quote.message;
    if (buyer.toLowerCase() !== message.buyer?.toLowerCase() || flightId.toLowerCase() !== message.flightId.toLowerCase()
      || premiumWei.toString() !== message.premiumWei || payoutWei.toString() !== message.payoutWei
      || nonce.toLowerCase() !== message.nonce.toLowerCase()) continue;
    const id = policyId.toString();
    return { id, status: await readPolicy(id, buyer, flightId) };
  }
  throw new Error("Không tìm thấy event mua khớp báo giá trong receipt.");
}

export async function purchaseReceipt(hash: string): Promise<TransactionReceipt | null> {
  if ((await provider.getNetwork()).chainId !== BigInt(config.chainId)) throw new Error("RPC đang ở sai mạng.");
  return provider.getTransactionReceipt(hash);
}

export async function sendPurchase(signer: JsonRpcSigner, flight: Flight, quote: SignedQuote): Promise<ContractTransactionResponse> {
  if ((await signer.provider.getNetwork()).chainId !== BigInt(config.chainId)
    || (await provider.getNetwork()).chainId !== BigInt(config.chainId)) throw new Error("Hãy chuyển ví sang mạng local đã cấu hình.");
  const block = await provider.getBlock("latest");
  if (!block) throw new Error("Không đọc được thời gian của chain local.");
  const buyer = await signer.getAddress();
  const issue = quoteContextError(quote, flight, buyer, config.chainId, config.contractAddress, block.timestamp);
  if (issue) throw new Error(issue);

  const contract = await insurance(signer);
  const address = await contract.getAddress();
  if (await provider.getCode(address) === "0x") throw new Error("Không có contract ở địa chỉ deployment đã cấu hình.");
  const registered = await contract.getFlight(quote.message.flightId);
  if (!registered.registered || registered.scheduledDepartureUtc !== BigInt(quote.message.scheduledDepartureUtc)) {
    throw new Error("Chuyến hoặc lịch khởi hành chưa khớp với contract.");
  }
  if (registered.resultKind !== 0n) throw new Error("Chuyến đã có kết quả cuối cùng nên ngừng bán.");
  const existing = await contract.policyIdOf(buyer, quote.message.flightId);
  if (existing !== 0n) throw new Error(`Ví đã mua chuyến này (policy #${existing}).`);
  return contract.buyPolicy(quote.message, quote.signature, { value: BigInt(quote.message.premiumWei) });
}

export function purchaseError(error: unknown): string {
  if (isError(error, "ACTION_REJECTED")) return "Bạn đã từ chối giao dịch trong MetaMask.";
  if (isError(error, "CALL_EXCEPTION")) {
    const reason = error.revert?.name ?? error.reason;
    if (reason) return `Contract từ chối giao dịch: ${reason}.`;
  }
  return error instanceof Error ? error.message : "Không thực hiện được giao dịch.";
}
