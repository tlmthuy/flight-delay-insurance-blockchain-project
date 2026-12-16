# Giao nhận tích hợp V1 — bản đề xuất (QA01)

**Trạng thái: ĐỀ XUẤT, chưa chốt.** Quốc Anh soạn ngày 30/11/2026 để Nguyên và Thùy góp ý. Mục nào được cả ba đồng ý thì đánh dấu *Đã chốt* và ghi vào [decision log](../docs/decision-log.md). Căn cứ nghiệp vụ là [Policy V1](../docs/insurance-policy-v1.md). Nếu tài liệu này mâu thuẫn với Policy V1 thì làm theo Policy V1 và sửa tài liệu này.

Tên hàm, event và lỗi ở mục 4 là **mong muốn của phía DApp**. Thùy là người quyết định interface của contract. Nếu đổi tên, chỉ cần cập nhật bảng ở mục 4.

## 1. Nhánh làm việc

| Module | Người phụ trách | Nhánh | Trạng thái |
| --- | --- | --- | --- |
| `frontend/` | Quốc Anh | `feat/qa02-qa03-dapp-shell` | Có khung DApp chạy trên fixture mẫu, ví và kiểm tra mạng |
| `risk/` | Nguyên | — | Chưa có nhánh trên remote |
| `blockchain/` | Thùy | — | Chưa có nhánh trên remote |

## 2. Luồng tích hợp

```mermaid
sequenceDiagram
    autonumber
    actor U as Hành khách (ví)
    participant D as DApp (frontend/)
    participant Q as Dịch vụ báo giá (risk/)
    participant C as Contract (blockchain/)
    participant O as Mock oracle (vận hành)

    Note over C,O: Trước khi mở bán: admin cấp vốn, đăng ký chuyến<br/>registerFlight(flightId, giờ đi UTC, giờ đến UTC)
    U->>D: Chọn chuyến
    D->>Q: Xin báo giá (flightKey, ví mua)
    Q-->>D: Quote + chữ ký EIP-712 (hiệu lực ≤ 15 phút)
    U->>D: Bấm Mua
    D->>C: buyPolicy(quote, signature), value = premiumWei
    C-->>D: Receipt + PolicyPurchased → policy Active
    O->>C: recordResult(flightId, kết quả cuối cùng)
    C-->>D: FlightResultRecorded
    D->>C: settlePolicy(policyId) — ai gọi cũng được
    C-->>D: PolicySettled → Claimable hoặc Closed
    U->>D: Rút tiền (nếu Claimable)
    D->>C: withdrawPayout(policyId) — chỉ ví mua
    C-->>D: PayoutWithdrawn → Paid
```

## 3. Dữ liệu trao đổi

### 3.1 Quy ước chung

| Loại | Quy ước | Ví dụ |
| --- | --- | --- |
| Số tiền | Đơn vị **wei**. Trong JSON là **chuỗi số nguyên thập phân**; on-chain là `uint256`. Không dùng số thực. | `"500000000000000"` = 0,0005 ETH |
| Thời điểm | **Unix seconds UTC**. Trong JSON là số nguyên; on-chain là `uint64`. | `1797771600` = 2026-12-20 13:00 UTC |
| Giờ hiển thị | DApp đổi sang giờ địa phương bằng tên múi giờ IANA đi kèm từng sân bay trong fixture. Không tự suy múi giờ từ mã sân bay. | `America/New_York` |
| Địa chỉ | Hex 0x, dạng checksum (EIP-55). So sánh không phân biệt hoa thường. | `0xf39F…2266` |
| Hash / nonce | Hex 0x đủ 32 byte (`bytes32`). | `0x45ee…da7a` |
| Độ trễ đến | Số phút **có dấu** (`int32`), âm là đến sớm. | `-15`, `120` |
| Xác suất | Chuỗi thập phân trong `[0, 1]`, chỉ dùng để hiển thị và tính phí ngoài chuỗi. Không đưa lên chain. | `"0.05"` |

### 3.2 Định danh chuyến bay

- **`flightKey`** (dạng đọc được, dùng trong JSON, log và UI): `{CARRIER}-{NUMBER}-{ORIGIN}-{DEST}-{YYYY-MM-DD}`.
  - `CARRIER`: mã IATA 2 ký tự, viết hoa.
  - `NUMBER`: số hiệu chuyến, thêm số 0 ở đầu cho đủ 4 chữ số.
  - `ORIGIN`, `DEST`: mã IATA 3 ký tự của sân bay, viết hoa.
  - `YYYY-MM-DD`: ngày khởi hành theo **giờ địa phương tại sân bay đi**.
  - Ví dụ: `AA-0100-JFK-LAX-2026-12-20`.
- **`flightId`** (dùng on-chain, kiểu `bytes32`): `keccak256(utf8(flightKey))`.
  - ethers: `id(flightKey)`; web3.py: `Web3.keccak(text=flight_key)`; Solidity: `keccak256(bytes(flightKey))`.
  - Ví dụ trên cho `0x45ee70b5fad6ce3dd61a80a12f7051a7596d56d701b2a0f26220158b885ada7a`.
- **Giờ khởi hành UTC** không nằm trong chuỗi `flightKey`, nhưng được khóa ở hai chỗ: contract lưu khi `registerFlight` và báo giá ký kèm `scheduledDepartureUtc`. Contract từ chối quote có giờ đi khác giờ đã đăng ký. Như vậy định danh vẫn gồm đủ các thành phần Policy V1 yêu cầu.
- **Lưu ý cho Nguyên (cần kiểm tra):** cộng đồng Kaggle ghi nhận dữ liệu tháng 10/2015 dùng mã sân bay dạng số 5 chữ số thay cho mã IATA. Cần ánh xạ sang IATA hoặc loại tháng này khi tạo `flightKey`.

### 3.3 Danh mục chuyến (fixture)

Do Nguyên tạo, đặt tại `shared/fixtures/flights.json`, gồm danh sách chuyến theo mẫu [flight.example.json](examples/flight.example.json). DApp và script đăng ký chuyến của Thùy đọc chung file này.

| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| `flightKey`, `flightId` | string, bytes32 | Như mục 3.2. Có cả hai để khỏi tính lại khi tra cứu. |
| `carrier`, `carrierName`, `flightNumber` | string | `flightNumber` giữ dạng gốc (`"100"`). |
| `origin`, `originCity`, `originTimeZone` | string | Múi giờ IANA. |
| `destination`, `destinationCity`, `destinationTimeZone` | string | |
| `scheduledDepartureUtc`, `scheduledArrivalUtc` | integer | Unix seconds UTC. |
| `finalResult` | object \| null | Kết quả dùng cho kịch bản demo: `{"kind":"Arrived","arrivalDelayMinutes":125}`, `{"kind":"Cancelled"}`, `{"kind":"Diverted"}` hoặc `null` nếu chưa có. Script mock oracle đọc trường này. |

### 3.4 Báo giá

Báo giá được ký theo **EIP-712** (typed structured data). Lý do chọn:

- Chuẩn này bắt buộc có chain ID và địa chỉ contract trong domain, đúng yêu cầu của Policy V1 §2.
- Python ký được bằng `eth_account` (`encode_typed_data`), ethers v6 dựng được dữ liệu, Solidity kiểm tra bằng OpenZeppelin `EIP712` + `ECDSA`.
- Nếu nhóm chuyển sang Vyper vẫn làm được (snekmate có module EIP-712).

```text
Domain:  name = "ANTsFlightInsurance", version = "1", chainId, verifyingContract

Quote(
  address buyer,
  bytes32 flightId,
  uint64  scheduledDepartureUtc,
  uint256 premiumWei,
  uint256 payoutWei,
  uint16  delayThresholdMinutes,
  uint64  purchaseDeadlineUtc,
  uint64  issuedAtUtc,
  uint64  expiresAtUtc,
  bytes32 nonce,
  string  policyVersion,
  string  modelVersion
)
```

Ví dụ đầy đủ: [quote.example.json](examples/quote.example.json). Đây là dữ liệu minh họa: địa chỉ là tài khoản và địa chỉ deploy mặc định của Anvil/Hardhat, `signature` để `null`, `modelVersion` chỉ là tên ví dụ.

| Quy tắc | Bên áp dụng |
| --- | --- |
| `premiumWei = max(1, ceil(p × payoutWei))`, dùng phép tính số nguyên hoặc thập phân. Policy V1 dùng phụ phí 0%. Mức phụ phí khác dùng trong mô phỏng T7. | Dịch vụ báo giá. DApp có hàm tương tự để kiểm tra fixture. |
| `payoutWei = 10^16`, `delayThresholdMinutes = 120`, `policyVersion = "V1"`. | Contract kiểm tra đúng các hằng số V1. |
| `purchaseDeadlineUtc = scheduledDepartureUtc − 86400`; `expiresAtUtc = min(issuedAtUtc + 900, purchaseDeadlineUtc)`. | Dịch vụ báo giá tính; contract kiểm tra lại. |
| Giao dịch hợp lệ khi `block.timestamp < expiresAtUtc` và `block.timestamp < purchaseDeadlineUtc` (đúng mốc là bị từ chối). | Contract. |
| `nonce` là 32 byte ngẫu nhiên. Contract đánh dấu nonce đã dùng, nên dịch vụ báo giá không cần lưu trạng thái. | Dịch vụ báo giá tạo; contract chống dùng lại. |
| `msg.sender == buyer` và `msg.value == premiumWei`. | Contract. |

Dịch vụ trả cho DApp một JSON gồm `domain`, `message`, `signature` và khối `display` (`flightKey`, `probability`, `safetyLoading` bằng `"0"` hoặc bỏ qua ở fixture cũ). Khối `display` không được ký, chỉ để hiển thị. Báo giá M1 gắn mã băm của manifest lần train vào `modelVersion` trong phần đã ký. DApp gửi `message` và `signature` vào `buyPolicy`. Cách DApp gọi dịch vụ (HTTP endpoint hay file đã sinh sẵn) quyết định ở D4.

## 4. Interface contract mà DApp cần

### 4.1 Hàm

| Hàm (đề xuất) | Ai gọi | DApp dùng để |
| --- | --- | --- |
| `buyPolicy(Quote q, bytes signature) payable returns (uint256 policyId)` | Hành khách | Mua policy. |
| `settlePolicy(uint256 policyId)` | Bất kỳ ai | Nút "Xử lý policy" khi đã có kết quả. |
| `withdrawPayout(uint256 policyId)` | Ví mua | Rút 0,01 ETH, chuyển `Claimable → Paid`. |
| `getPolicy(uint256 policyId) view` | — | Đọc `buyer, flightId, premiumWei, payoutWei, purchasedAt, status`. |
| `policyIdOf(address buyer, bytes32 flightId) view returns (uint256)` | — | Chặn sớm trên UI quy tắc một ví một chuyến (0 là chưa mua). |
| `getFlight(bytes32 flightId) view` | — | Đọc `registered, scheduledDepartureUtc, scheduledArrivalUtc, resultKind, arrivalDelayMinutes, resultRecordedAt`. |
| `totalReserved()`, `totalOwed()`, `availableSurplus()` view | — | Hiển thị chỉ số quỹ trên dashboard (QA06). |
| `registerFlight`, `recordResult`, `fund`, `withdrawSurplus` | Admin / oracle | DApp không gọi trong luồng hành khách. Có thể có trang vận hành, xem D3. |

Danh sách policy của một ví lấy từ event `PolicyPurchased` lọc theo `buyer`, không cần mảng on-chain.

### 4.2 Enum

| Enum | Giá trị (theo thứ tự) |
| --- | --- |
| `PolicyStatus` | `None`, `Active`, `Claimable`, `Paid`, `Closed` |
| `FlightResultKind` | `None`, `Arrived`, `Cancelled`, `Diverted` |

### 4.3 Event

| Event | Tham số (`indexed` để lọc) |
| --- | --- |
| `FlightRegistered` | `flightId` indexed, `scheduledDepartureUtc`, `scheduledArrivalUtc` |
| `PolicyPurchased` | `policyId` indexed, `buyer` indexed, `flightId` indexed, `premiumWei`, `payoutWei`, `nonce` |
| `FlightResultRecorded` | `flightId` indexed, `kind`, `arrivalDelayMinutes`, `oracle` |
| `PolicySettled` | `policyId` indexed, `status` (Claimable/Closed), `amountOwedWei` |
| `PayoutWithdrawn` | `policyId` indexed, `to` indexed, `amountWei` |
| `PoolFunded`, `SurplusWithdrawn` | `from`/`to` indexed, `amountWei` |

### 4.4 Lỗi (custom error) và thông báo trên DApp

| Error | Tình huống (Policy V1) | DApp hiển thị |
| --- | --- | --- |
| `InvalidSignature` | Chữ ký không phải của signer được cấp quyền | Báo giá không hợp lệ. Lấy báo giá mới. |
| `WrongBuyer` | `msg.sender ≠ buyer` | Báo giá phát hành cho ví khác. |
| `QuoteExpired` | Quá `expiresAtUtc` | Báo giá đã hết hạn. Lấy báo giá mới. |
| `PurchaseClosed` | Quá hạn mua 24h | Đã qua hạn mua. |
| `FlightFinalized` | Chuyến đã có kết quả cuối cùng | Chuyến đã có kết quả, ngừng bán. |
| `FlightNotRegistered` / `DepartureMismatch` | Chuyến chưa đăng ký hoặc giờ đi lệch | Chuyến chưa mở bán trên contract. |
| `NonceUsed` | Dùng lại báo giá | Báo giá đã được dùng. |
| `WrongPremium` | `msg.value ≠ premiumWei` | Số tiền gửi không khớp phí. |
| `InvalidTerms` | Payout, ngưỡng hoặc phiên bản khác V1 | Điều khoản báo giá không hợp lệ. |
| `AlreadyInsured` | Ví đã mua chuyến này | Ví này đã mua bảo hiểm cho chuyến này. |
| `InsufficientReserve` | Quỹ không đủ dự trữ | Quỹ tạm hết sức chứa. |
| `NoResult` | Xử lý khi chưa có kết quả | Chưa có kết quả chuyến bay. |
| `PolicyNotActive` | Xử lý lần hai | Policy đã được xử lý. |
| `NotPolicyOwner` / `NotClaimable` | Rút sai ví, rút khi chưa đủ điều kiện hoặc rút lần hai | Ví này không có khoản để rút cho policy này. |
| `TransferFailed` | Chuyển ETH thất bại | Rút tiền thất bại, khoản tiền vẫn được giữ. |
| `NotOracle`, `ResultAlreadyRecorded`, `ResultConflict`, `ResultTooEarly`, `ExceedsSurplus` | Lỗi quyền và lỗi vận hành | Hiện tên lỗi cho người vận hành. |

### 4.5 Trạng thái hiển thị trên DApp

| `PolicyStatus` | Kết quả chuyến | DApp hiển thị |
| --- | --- | --- |
| `Active` | `None` | **Chờ kết quả chuyến bay** kèm mã policy và hướng dẫn liên hệ hỗ trợ |
| `Active` | đã có | **Đã có kết quả, chờ xử lý** kèm nút Xử lý policy |
| `Claimable` | — | **Đủ điều kiện rút 0,01 ETH** kèm nút Rút tiền |
| `Paid` | — | **Đã nhận bồi thường** kèm tx hash rút |
| `Closed` | `Arrived` hoặc `Diverted` | **Kết thúc, không chi trả** kèm lý do (trễ X phút < 120, hoặc chuyển hướng) |

### 4.6 Bàn giao từ `blockchain/`

Mỗi lần deploy local, xuất ra `shared/deployments/local.json` gồm `chainId`, `contractAddress`, `quoteSigner`, `oracle`, `deployBlock` và đường dẫn ABI `shared/abi/FlightInsurance.json`. ABI chỉ commit khi interface đổi. DApp đọc hai file này thay cho cấu hình tay.

## 5. Cần cả nhóm chốt

| Mã | Câu hỏi | Đề xuất của Quốc Anh |
| --- | --- | --- |
| D1 | Định dạng `flightKey` và cách hash ra `flightId` | Theo mục 3.2. |
| D2 | Ký quote bằng EIP-712 hay `personal_sign`/hash tự định nghĩa | EIP-712 (mục 3.4). |
| D3 | Mock oracle chạy bằng script hay có trang vận hành trong DApp | Script của Thùy cho test và demo chính. Trang vận hành đơn giản trong DApp là tùy chọn nếu còn thời gian, giúp video dễ theo dõi. |
| D4 | DApp lấy quote qua HTTP endpoint (FastAPI/Flask) hay file JSON đã ký sẵn | HTTP endpoint chạy local, vì báo giá cần gắn với ví mua và có hạn 15 phút. File ký sẵn chỉ dùng làm phương án dự phòng khi quay video. |
| D5 | Ngày bay trong demo: dữ liệu 2015 nằm trong quá khứ so với giờ chain | Giữ tuyến bay và giờ bay trong ngày từ dữ liệu 2015, dời ngày sang tương lai cho fixture demo và ghi rõ là dữ liệu mô phỏng. Khi cần qua mốc 24h hoặc qua giờ bay thì tua giờ chain (`evm_increaseTime` + mine). Mô hình vẫn huấn luyện và đánh giá trên ngày gốc. |
| D6 | Bộ ca demo: tab Tổng quan ghi "đúng giờ, trễ, hủy", Policy V1 §5 ghi "không đủ điều kiện, đủ điều kiện tự động, bồi thường sau xác minh" | Dùng bộ của Policy V1 cho video, và chạy thêm đúng giờ, trễ 120 phút, hủy, chuyển hướng trong kiểm thử tích hợp. Sửa lại tab Tổng quan cho khớp. |
| D7 | `withdrawPayout` theo từng policy hay rút gộp theo ví | Theo từng policy, để trạng thái `Paid` gắn với đúng một policy như bảng của Policy V1. |

## 6. Câu hỏi gửi giảng viên

1. **Stack:** Vyper + Ape + Anvil là bắt buộc hay khuyến nghị? Nếu nhóm giữ Solidity (đúng hồ sơ đăng ký) và chạy trên Anvil thì có được chấp nhận không?
2. **Testnet:** chỉ demo trên local EVM có đủ không, hay cần thêm một lần deploy lên Sepolia làm bằng chứng?
3. **Graph Analytics cho Mức 4:** phạm vi tối thiểu được chấp nhận là gì? Nhóm đề xuất đồ thị sân bay–tuyến bay từ dữ liệu 2015, tính PageRank/degree làm feature, rồi so sánh mô hình có và không có graph feature trên cùng temporal split, không làm GNN.
4. **Dữ liệu demo:** dùng lịch bay 2015 đã dời ngày sang tương lai cho demo on-chain (ghi rõ là mô phỏng) có phù hợp không?
