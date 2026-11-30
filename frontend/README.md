# DApp, ví và dashboard

Quốc Anh phụ trách module này. Đọc [Policy V1](../docs/insurance-policy-v1.md) và [giao nhận tích hợp](../shared/README.md) để thống nhất điều khoản hiển thị, giá trị wei, trạng thái và mã giao dịch. Frontend dùng quote của `risk/` và ABI, chain ID, địa chỉ deploy từ `blockchain/`.

## Trạng thái hiện tại

| Phần | Trạng thái |
| --- | --- |
| QA02 — chọn chuyến, xem báo giá | Có giao diện trên **fixture mẫu** (`src/fixtures/flights.json`): giờ địa phương tại sân bay và UTC, hạn mua, hạn báo giá 15 phút, phí/payout bằng wei, điều kiện Policy V1. |
| QA03 — ví và local chain | Kết nối ví EIP-1193 (MetaMask), theo dõi đổi tài khoản/mạng, báo sai mạng, đề nghị chuyển hoặc thêm mạng local. |
| QA04 — mua policy | **Chưa có.** Nút mua bị khóa và hiện lý do cho tới khi có địa chỉ contract, ABI (TH05) và báo giá có chữ ký (NG07). |

Fixture hiện tại là **dữ liệu mẫu để dựng giao diện**: lịch bay, ngày bay và xác suất là số minh họa, không lấy từ Kaggle 2015 hay từ mô hình. Ngày bay đặt ở tương lai để kiểm tra hạn mua. Báo giá mẫu chưa được ký. Khi Nguyên bàn giao fixture chung (NG01) và dịch vụ báo giá, thay phần đọc fixture trong `src/services/quoteService.ts` và giữ nguyên kiểu `Quote` trong `src/types.ts`.

## Công nghệ

React 19 + TypeScript, Vite 8, ethers v6, Vitest. Phiên bản chính xác nằm trong `package-lock.json`. Frontend chỉ phụ thuộc ABI và địa chỉ contract, nên không bị ảnh hưởng dù contract cuối cùng viết bằng Solidity hay Vyper.

## Cài đặt và chạy

Yêu cầu Node.js 20.19+ hoặc 22.12+ (đã thử với Node 24).

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local   # sửa giá trị nếu cần
npm run dev                          # mở http://localhost:5173
```

| Lệnh | Việc làm |
| --- | --- |
| `npm run dev` | Chạy dev server. |
| `npm test` | Chạy unit test (quy tắc Policy V1, định dạng, điều kiện mua, smoke test giao diện). |
| `npm run typecheck` | Kiểm tra kiểu TypeScript. |
| `npm run build` | Typecheck và build ra `dist/`. |

`npm test` chạy qua `scripts/run-vitest.mjs`. Trên Windows, terminal VS Code hay mở thư mục với chữ ổ đĩa thường (`d:\…`), khiến Vitest báo "failed to find the current suite". Script chuẩn hóa chữ ổ đĩa trước khi chạy.

## Cấu hình (`.env.local`)

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `VITE_CHAIN_ID` | `31337` | Chain ID mà ví phải dùng. Anvil và Hardhat mặc định đều là 31337. |
| `VITE_CHAIN_NAME` | `Local EVM` | Tên mạng khi đề nghị ví thêm mạng. |
| `VITE_RPC_URL` | `http://127.0.0.1:8545` | RPC local, dùng để đọc giờ của block và để ví thêm mạng. |
| `VITE_CONTRACT_ADDRESS` | trống | Địa chỉ contract do `blockchain/` bàn giao. Để trống thì nút mua bị khóa. |

Không đặt private key hay mnemonic vào các biến `VITE_*`: mọi biến này được đóng gói vào mã chạy trên trình duyệt.

## Thiết lập ví local

1. Chạy local chain (`anvil` hoặc `npx hardhat node`) tại `127.0.0.1:8545`.
2. Trong MetaMask, import một tài khoản thử nghiệm do local chain in ra. Chỉ dùng cho demo, không gửi tiền thật vào địa chỉ này.
3. Mở DApp, bấm **Kết nối ví**. Nếu ví đang ở mạng khác, bấm **Chuyển sang Local EVM (31337)**. DApp sẽ đề nghị thêm mạng nếu ví chưa có.
4. Sau khi khởi động lại local chain, MetaMask có thể báo lỗi nonce. Vào *Settings → Advanced → Clear activity tab data* cho tài khoản đó.

## Thời gian dùng để kiểm tra hạn

Contract so hạn mua và hạn báo giá với `block.timestamp`, có thể chạy trước giờ thực khi local chain được tua thời gian cho demo. DApp ước lượng giờ của chain bằng `giờ máy + max(0, timestamp block mới nhất − giờ máy lúc đọc)` và hiển thị ở góc trên. Nếu không kết nối được RPC, DApp dùng giờ máy và báo rõ. Đây chỉ là ước lượng để hiển thị, contract vẫn quyết định khi xác nhận giao dịch.

## Việc tiếp theo

- QA01: chốt với Nguyên và Thùy bản đề xuất [shared/integration-v1.md](../shared/integration-v1.md). Kiểu dữ liệu trong `src/types.ts` và fixture mẫu đã theo bản này (`flightKey`, `flightId = keccak256(flightKey)`, quote dạng EIP-712). Khi bản đề xuất đổi, cập nhật cả hai và chạy lại `npm test`.
- QA04: nối `getSigner()` trong `src/web3/useWallet.ts` với hàm mua của contract, gửi đúng `premiumWei`, chỉ báo đã mua khi receipt thành công.
