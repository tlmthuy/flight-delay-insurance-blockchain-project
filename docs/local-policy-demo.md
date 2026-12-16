# Demo Policy V1 trên Hardhat local

Chạy từ checkout ANTs. Dùng tài khoản thử nghiệm riêng cho đồ án. Mạng demo có chain ID `31337`, RPC `http://127.0.0.1:8545` và ETH thử nghiệm.

## Phạm vi nhánh và các điểm Nguyên cần rà

- Nhánh `codex/ants-policy-v1-demo` nối báo giá có chữ ký vào DApp, đọc lại policy theo ví/chuyến sau khi reload, ký báo giá M1 và bổ sung xử lý policy theo lô B2.
- Kiểm tra quote từ pipeline `risk/` nạp được vào DApp với đúng chain ID, contract, buyer, flight key, phí theo wei và hạn hiệu lực. Bước ký mặc định dùng fixture và gắn nhãn xác suất minh họa. Dùng bước M1 ở cuối trang khi có đủ artifact.
- Sau khi mua, reload DApp và kết nối lại cùng ví để xác nhận policy vẫn hiện. Đổi ví để kiểm tra policy cũ chỉ hiện cho người mua. Ghi lại bước tái hiện nếu kết quả khác.
- Khi chạy T1/T2/T7 trên Flights 2015, bàn giao CSV, biểu đồ và lệnh chạy cho người tổng hợp báo cáo. Trạng thái chạy Week 5 và các phép đo blockchain nằm trong [deviations](../results/DEVIATIONS.md) và [manifest](../results/RESULTS_MANIFEST.csv).

## Dựng chain và cấu hình DApp

Từ gốc repo, cài dependencies theo lockfile và tạo môi trường Python theo [README](../README.md). Mở node riêng:

```powershell
npm.cmd --prefix blockchain ci
npm.cmd --prefix frontend ci
Set-Location blockchain
npx.cmd hardhat node --hostname 127.0.0.1 --port 8545
```

Mở terminal khác ở gốc repo:

```powershell
npm.cmd --prefix blockchain run deploy:local
$deployment = Get-Content shared/deployments/local.json -Raw | ConvertFrom-Json
$catalog = Get-Content frontend/public/demo-flights.json -Raw | ConvertFrom-Json
$catalog.flights | Select-Object flightKey, scheduledDepartureUtc
@('VITE_CHAIN_ID=31337', 'VITE_RPC_URL=http://127.0.0.1:8545', "VITE_CONTRACT_ADDRESS=$($deployment.contractAddress)") |
  Set-Content -Encoding ascii frontend/.env.local
```

Deploy cấp vốn thử nghiệm, đăng ký chuyến và xuất ABI và danh mục vào `frontend/public/`. DApp lấy ABI và danh mục từ deployment này. Nếu fixture hết hạn, deploy tạo lịch demo còn mở bán. Các file sinh tự động nằm ngoài Git.

## Ký báo giá và mua bằng MetaMask

Quote signer là **tài khoản Hardhat #1**. Buyer là **tài khoản Hardhat #3**, đối chiếu địa chỉ `buyer` từ metadata. Dùng khóa thử nghiệm của signer khi CLI yêu cầu. CLI ký dữ liệu mẫu với Policy V1, `λ = 0` và hạn tối đa 15 phút.

```powershell
.\.venv\Scripts\python.exe -m scripts.sign_demo_quote --buyer $deployment.buyer --flight-key $catalog.flights[0].flightKey --output outputs/demo/quote.json
npm.cmd --prefix frontend run dev
```

Mở `http://127.0.0.1:5173`, kết nối MetaMask bằng tài khoản buyer trên mạng `31337`, chọn chuyến khớp quote và bấm **Nạp báo giá đã ký**. Bấm **Mua bảo hiểm** và xác nhận trong MetaMask. Lưu hash và policy ID hiển thị ứng với receipt thành công. Khi quote hết hạn, chạy lại CLI và nạp file mới trên cùng màn hình.

## Oracle và rút trên DApp

1. Giữ nguyên node và địa chỉ contract. Sau khi mua, ghi lại **mã policy** và giữ chuyến đó được chọn. Trong terminal chạy Hardhat, lấy khóa thử nghiệm của **tài khoản #2** (oracle), nhập vào MetaMask và cấp quyền kết nối cho tài khoản đó với DApp trên Local EVM. Dùng tài khoản #3 cho bước mua và rút.
2. Mở **Oracle demo · Hardhat local**, nhập mã policy và bấm **Kiểm tra policy**. Nếu hiện nút **Tua giờ local đến lúc khởi hành**, bấm nút đó trước. Tua giờ có thể làm hết hạn mua các chuyến khác trên cùng node. Giữ **120** phút, bấm **Ghi kết quả đến trễ** rồi xác nhận với ví oracle.
3. Bấm **Xử lý Policy #…**, xác nhận trong MetaMask và kiểm tra trạng thái **Đủ điều kiện rút**. Nếu nhập độ trễ dưới 120 phút, Policy V1 kết thúc không chi trả.
4. Chuyển MetaMask về ví mua, kiểm tra địa chỉ trên DApp, rồi bấm **Rút 0.01 ETH** dưới policy và xác nhận. DApp hiển thị **Đã nhận bồi thường** và mã giao dịch rút khi xác nhận thành công.

## Oracle, settle và rút qua terminal

Trong terminal ở `blockchain/`, thay `1` bằng policy ID đã mua. Giữ nguyên node và địa chỉ contract. Sau bước `settle`, bấm **Cập nhật trạng thái** trên DApp để quan sát `Claimable`. Sau bước `withdraw`, cập nhật lại để xem `Paid`.

```powershell
$env:ANTS_DEMO_POLICY_ID = '1'
$env:ANTS_DEMO_DELAY_MINUTES = '120'
$env:ANTS_DEMO_STEP = 'record'
npx.cmd hardhat run scripts/demo_policy.js --network localhost
$env:ANTS_DEMO_STEP = 'settle'
npx.cmd hardhat run scripts/demo_policy.js --network localhost
$env:ANTS_DEMO_STEP = 'withdraw'
npx.cmd hardhat run scripts/demo_policy.js --network localhost
```

Script `record` tua block tới giờ khởi hành khi cần rồi dùng oracle được cấp quyền. Script `withdraw` tìm đúng buyer trong các tài khoản local và kiểm tra `PayoutWithdrawn` là `10^16` wei. Với ca 119 phút, dùng chuyến và policy khác, chạy `record` với `119`, rồi `settle` và kiểm tra `Closed`.

Kiểm tra `PurchaseClosed` và `NotOracle` bằng `npm.cmd --prefix blockchain test` từ gốc repo. Suite chạy trên chain Hardhat in-process, không thay trạng thái lượt quay. Khi reset node, deploy lại, cập nhật địa chỉ DApp nếu cần và ký lại quote trước khi mua. Kiểm tra MetaMask đang ở Local EVM. Nếu ví còn giữ nonce từ phiên cũ, xóa dữ liệu hoạt động và nonce của riêng mạng Local EVM trước khi thử lại.


## Báo giá bằng M1 đã huấn luyện

Sau bước deploy ở trên, dùng PowerShell từ gốc dự án. Nhánh demo có sẵn `m1.joblib`, `route_distances.csv` và `m1_manifest.json` từ cùng lần train trên Flights 2015 của Nguyên (`404599f`). Cài dependencies theo `requirements-results.txt` để dùng scikit-learn `1.9.1`. Có thể ký quote ngay với bộ này. Khi cần huấn luyện lại, chạy lệnh ML trong README với cờ `--m1-only` để xuất lại cùng lúc cả ba file. Chỉ nạp file `.joblib` từ nguồn nhóm tin cậy.

```powershell
$deployment = Get-Content shared/deployments/local.json -Raw | ConvertFrom-Json
$catalog = Get-Content frontend/public/demo-flights.json -Raw | ConvertFrom-Json
.\.venv\Scripts\python.exe -m scripts.sign_demo_quote --buyer $deployment.buyer --flight-key $catalog.flights[0].flightKey --m1 --output outputs/demo/quote_m1_signed.json
```

Dùng tài khoản thử Hardhat #1 để ký và ví #3 để mua. Lịch bay là dữ liệu demo. Xác suất do M1 2015 suy ra từ lịch, giờ địa phương và trung vị khoảng cách tuyến trong tập train. DApp hiển thị xác suất ngoài chữ ký. Chữ ký bảo vệ phí wei và `modelVersion`. Phụ phí khi mua theo Policy V1 bằng 0%. Quote có hạn tối đa 900 giây theo giờ chain. Ký lại trước khi quay video, sau khi reset hoặc khi đổi ví. Không đưa khóa hay file quote vào Git.
