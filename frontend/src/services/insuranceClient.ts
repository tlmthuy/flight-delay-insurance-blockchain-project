import { Contract, JsonRpcProvider, ZeroAddress, getNumber, isError, type ContractTransactionResponse, type InterfaceAbi,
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

export async function insurance(runner: JsonRpcProvider | JsonRpcSigner = provider): Promise<Contract> {
  const address = config.contractAddress;
  if (!address) throw new Error("Chưa có địa chỉ contract local.");
  const { abi } = await demoAsset<{ abi: InterfaceAbi }>("FlightInsurance.json");
  return new Contract(address, abi, runner);
}

export const POLICY_STATUS = ["Không tìm thấy policy", "Chờ kết quả chuyến bay", "Đủ điều kiện rút", "Đã nhận bồi thường", "Kết thúc không chi trả"];
export const ACTIVE = 1;
export const CLAIMABLE = 2;
export const ARRIVED = 1;

export const hasLocalOracleDemo = config.chainId === 31337 && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(config.rpcUrl);

async function localNonceOverride(account: string): Promise<{ nonce?: number }> {
  if (!hasLocalOracleDemo) return {};
  // A restarted local chain can have a lower nonce than the wallet's stored activity.
  const nonce = await provider.send("eth_getTransactionCount", [account, "pending"]);
  return { nonce: getNumber(nonce) };
}

async function connectedContract(signer: JsonRpcSigner, account: string) {
  if (await signer.getAddress() !== account
    || (await signer.provider.getNetwork()).chainId !== BigInt(config.chainId)
    || (await provider.getNetwork()).chainId !== BigInt(config.chainId)) {
    throw new Error("Tài khoản hoặc mạng đã thay đổi. Kiểm tra lại MetaMask.");
  }
  const rpcHead = await provider.send("eth_getBlockByNumber", ["latest", false]);
  if (!rpcHead?.hash) throw new Error("Không đọc được block mới nhất của DApp.");
  const walletHeadAtHeight = await signer.provider.send("eth_getBlockByNumber", [rpcHead.number, false]);
  if (walletHeadAtHeight?.hash !== rpcHead.hash) {
    // A Hardhat reset can reuse a height that MetaMask still has cached.
    const walletHeadByHash = hasLocalOracleDemo
      ? await signer.provider.send("eth_getBlockByHash", [rpcHead.hash, false]).catch(() => null)
      : null;
    if (walletHeadByHash?.hash !== rpcHead.hash || walletHeadByHash.number !== rpcHead.number) {
      throw new Error("MetaMask chưa đọc được block mới của DApp. Kiểm tra RPC Local EVM rồi kết nối lại.");
    }
  }
  return insurance(signer);
}

export async function sendWithdrawal(signer: JsonRpcSigner, account: string, policyId: string, flightId: string) {
  const contract = await connectedContract(signer, account);
  if (await policyStatus(contract, policyId, account, flightId) !== CLAIMABLE) {
    throw new Error("Policy chưa đủ điều kiện rút hoặc đã được chi trả.");
  }
  return contract.withdrawPayout(policyId, await localNonceOverride(account)) as Promise<ContractTransactionResponse>;
}

export async function readOraclePolicy(account: string, policyId: string, flightId: string) {
  if (!hasLocalOracleDemo || (await provider.getNetwork()).chainId !== 31337n) throw new Error("Màn oracle dùng mạng Hardhat local.");
  const contract = await insurance();
  if (!await contract.oracles(account)) throw new Error("Hãy chọn tài khoản oracle được cấp quyền trong MetaMask.");
  const policy = await contract.getPolicy(policyId);
  if (policy.buyer === ZeroAddress || policy.flightId.toLowerCase() !== flightId.toLowerCase()) {
    throw new Error("Mã policy không thuộc chuyến đang chọn.");
  }
  const flight = await contract.getFlight(flightId);
  return { status: Number(policy.status), resultKind: Number(flight.resultKind),
    delay: Number(flight.arrivalDelayMinutes), departure: Number(flight.scheduledDepartureUtc) };
}

export async function sendOracleAction(
  signer: JsonRpcSigner, account: string, policyId: string, flightId: string, action: "record" | "settle", delay: number,
) {
  const contract = await connectedContract(signer, account);
  const state = await readOraclePolicy(account, policyId, flightId);
  if (state.status !== ACTIVE) throw new Error("Policy đã được xử lý.");
  if (action === "settle") {
    if (!state.resultKind) throw new Error("Hãy ghi kết quả chuyến bay trước.");
    return contract.settlePolicy(policyId, await localNonceOverride(account)) as Promise<ContractTransactionResponse>;
  }
  if (state.resultKind) throw new Error("Chuyến đã có kết quả cuối cùng.");
  if (!Number.isInteger(delay) || delay < 0 || delay > 2 ** 31 - 1) throw new Error("Nhập số phút trễ hợp lệ.");

  if (await pendingTimestamp() < state.departure) throw new Error("Cần tua giờ local đến lúc khởi hành trước.");
  return contract.recordResult(flightId, ARRIVED, delay, await localNonceOverride(account)) as Promise<ContractTransactionResponse>;
}

export async function advanceOracleClock(signer: JsonRpcSigner, account: string, policyId: string, flightId: string) {
  await connectedContract(signer, account);
  const state = await readOraclePolicy(account, policyId, flightId);
  if (state.status !== ACTIVE || state.resultKind) throw new Error("Policy hoặc chuyến đã được xử lý.");
  if (await pendingTimestamp() >= state.departure) return;
  await provider.send("evm_setNextBlockTimestamp", [state.departure]);
  await provider.send("evm_mine", []);
}

async function pendingTimestamp(): Promise<number> {
  const block = await provider.send("eth_getBlockByNumber", ["pending", false]).catch(() => null)
    ?? await provider.send("eth_getBlockByNumber", ["latest", false]);
  const timestamp = Number(block?.timestamp);
  if (!Number.isSafeInteger(timestamp)) throw new Error("Không đọc được thời gian của chain local.");
  return timestamp;
}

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

export async function findPolicy(buyer: string, flightId: string): Promise<{ id: string; status: number; hash?: string } | null> {
  if ((await provider.getNetwork()).chainId !== BigInt(config.chainId)) throw new Error("RPC đang ở sai mạng.");
  const contract = await insurance();
  const policyId = await contract.policyIdOf(buyer, flightId);
  if (policyId === 0n) return null;
  const id = policyId.toString();
  const status = await policyStatus(contract, id, buyer, flightId);
  const hash = hasLocalOracleDemo
    ? await provider.getBlockNumber().then((head) =>
      contract.queryFilter(contract.filters.PolicyPurchased(policyId, buyer, flightId), Math.max(0, head - 999), head))
      .then(([log]) => log?.transactionHash, () => undefined)
    : undefined;
  return { id, status, hash };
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
  const buyer = await signer.getAddress();
  const contract = await connectedContract(signer, buyer);
  const issue = quoteContextError(quote, flight, buyer, config.chainId, config.contractAddress, await pendingTimestamp());
  if (issue) throw new Error(issue);

  const address = await contract.getAddress();
  if (await provider.getCode(address) === "0x") throw new Error("Không có contract ở địa chỉ deployment đã cấu hình.");
  const registered = await contract.getFlight(quote.message.flightId);
  if (!registered.registered || registered.scheduledDepartureUtc !== BigInt(quote.message.scheduledDepartureUtc)) {
    throw new Error("Chuyến hoặc lịch khởi hành chưa khớp với contract.");
  }
  if (registered.resultKind !== 0n) throw new Error("Chuyến đã có kết quả cuối cùng nên ngừng bán.");
  const existing = await contract.policyIdOf(buyer, quote.message.flightId);
  if (existing !== 0n) throw new Error(`Ví đã mua chuyến này (policy #${existing}).`);
  return contract.buyPolicy(quote.message, quote.signature, {
    value: BigInt(quote.message.premiumWei),
    ...await localNonceOverride(buyer),
  });
}

export function purchaseError(error: unknown): string {
  if (isError(error, "ACTION_REJECTED")) return "Bạn đã từ chối giao dịch trong MetaMask.";
  if (hasLocalOracleDemo && error instanceof Error
    && /nonce too (high|low)|nonce has already been used/i.test(error.message)) {
    return "Nonce của MetaMask lệch với Hardhat local. Làm mới DApp và thử lại. Nếu lỗi lặp lại, xóa dữ liệu hoạt động và nonce của mạng Local EVM trong MetaMask.";
  }
  if ((error as { error?: { code?: number } } | null)?.error?.code === 4100) {
    return "MetaMask chưa cấp quyền cho ví này. Ngắt kết nối trang ANTs trong MetaMask rồi kết nối lại.";
  }
  if (isError(error, "CALL_EXCEPTION")) {
    const reason = error.revert?.name ?? error.reason;
    if (reason) return `Contract từ chối giao dịch: ${reason}.`;
  }
  return error instanceof Error ? error.message : "Không thực hiện được giao dịch.";
}
