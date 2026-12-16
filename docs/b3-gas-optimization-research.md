# Giảm gas mua và rút trong B3

Rà soát ngày 13/12/2026. Trong pilot 30 hợp đồng cùng chuyến trễ 120 phút, B3 dùng thêm 182.160 gas ở bước mua và 154.230 ở bước rút. Tổng gas mua và rút của khách tăng 4,26%. B3 bỏ được bước xét riêng và giảm 2,26% gas toàn luồng. Mục tiêu của lần tối ưu này là giảm gas của khách đồng thời giữ quyền lợi và tổng tiền đã bảo chứng. [CSV pilot](../results/raw/B3_pilot_gas.csv)

Đầu ra `storageLayout` của Solidity 0.8.26 trên bản pilot xác nhận sáu trường của `Flight` cùng ở slot 0 của struct. `resultRecordedAt` bắt đầu tại byte 22 và chiếm 8 byte, nên còn đúng hai byte chưa dùng.

## Phương án ưu tiên

| Phương án | Vì sao đáng đo | Điều kiện kiểm chứng |
| --- | --- | --- |
| **Gói bộ đếm vào ô dữ liệu của chuyến** | B3 đang cộng wei vào một ô mapping riêng cho mỗi cặp chuyến và ngưỡng. Vì Policy V1 khóa mức chi trả `PAYOUT_WEI`, có thể đếm số hợp đồng rồi nhân khi chốt. Các trường của `Flight` hiện chiếm 30 byte theo quy tắc đóng gói Solidity. Đặt một bộ đếm `uint16` vào 2 byte còn lại để tận dụng ô dữ liệu chuyến đã đọc khi kiểm tra báo giá. Lần mua đầu tránh việc ghi từ 0 lên khác 0 ở một ô mapping mới. | Xác minh layout bằng đầu ra trình biên dịch. Dùng nhánh chứa phần vượt giới hạn ở ô riêng để giữ số đếm chính xác sau 65.535 và tránh áp thêm trần policy. Kiểm tra giá trị tại biên và theo dõi logic đếm của từng chuyến. Solidity lưu ý rằng ghi một trường đã đóng gói vẫn phải đọc, ghép và ghi lại cả ô. [Layout Solidity 0.8.26](https://docs.soliditylang.org/en/v0.8.26/internals/layout_in_storage.html) · [EIP-2200](https://eips.ethereum.org/EIPS/eip-2200#specification) · [EIP-2929](https://eips.ethereum.org/EIPS/eip-2929#sstore-changes) |
| **Suy ra payout cố định thay vì ghi lại trên mỗi policy** | `buyPolicy` đã buộc giá trị ký trong báo giá bằng `PAYOUT_WEI`, nhưng B2 và B3 đều lưu thêm một bản sao. Với hợp đồng thử nghiệm mới có payout cố định, có thể lấy hằng số khi tính nghĩa vụ, trả tiền và trả dữ liệu đọc. Solidity không cấp ô lưu trữ cho hằng số. Đây là cách giảm một lần ghi khi mua và một lần đọc khi rút nếu kiểm tra bytecode hoặc receipt xác nhận. | Giữ payout trong dữ liệu có chữ ký và tiếp tục xác thực giá trị đó. Giữ ABI đọc, bao gồm giá trị 0 khi policy chưa tồn tại. Benchmark cả B2 và B3 cùng áp dụng thay đổi để tách lợi ích của B3 khỏi tối ưu dùng chung. [Quy tắc Policy V1](insurance-policy-v1.md) · [Xác minh và lưu payout trong contract](../blockchain/contracts/ANTsFlightInsurance.sol) · [Hằng số trong Solidity](https://docs.soliditylang.org/en/v0.8.26/contracts.html#constant-and-immutable-state-variables) |
| **Dùng khóa chống gọi lặp bằng transient storage** | OpenZeppelin có `ReentrancyGuardTransient` dùng các lệnh EIP-1153. `TLOAD` và `TSTORE` có mức 100 gas mỗi lệnh theo đặc tả. Cách này có thể giảm phần gas của khóa trong giao dịch rút trên mạng hỗ trợ EIP-1153. Những thay đổi về gas hoàn của storage cũng làm công thức ước lượng từ opcode chưa đủ để suy ra gas của receipt. | Giữ dấu đã trả trong storage lâu dài. Kiểm tra thử rút lặp trong callback, nhiều lần gọi hợp lệ trong một giao dịch và giao dịch chuyển tiền bị hoàn nguyên. Nếu đo, áp dụng cơ chế khóa giống nhau ở các bản đối chứng. [OpenZeppelin](https://docs.openzeppelin.com/contracts/5.x/api/utils#ReentrancyGuardTransient) · [EIP-1153](https://eips.ethereum.org/EIPS/eip-1153#specification) · [EIP-3529](https://eips.ethereum.org/EIPS/eip-3529#specification) |

Với **ba ngưỡng cố định**, có thể thử ba bộ đếm 5 bit dùng chung 2 byte còn trống, mỗi ngưỡng có nhánh riêng để lưu phần vượt 31. Khi chốt, cộng cả nhóm hoặc chỉ các nhóm đủ điều kiện. Cách rộng hơn là gom ba bộ đếm vào một ô riêng theo chuyến. Cách đó dùng chung ô khi có nhiều ngưỡng, nhưng vẫn chịu lần ghi mới ở giao dịch mua đầu tiên. Uniswap V3 dùng chung một ô cho nhiều trạng thái tick. Đây là tiền lệ cho cách gói dữ liệu, với ý nghĩa khác bộ đếm bảo hiểm. [Mã TickBitmap của Uniswap V3](https://github.com/Uniswap/v3-core/blob/main/contracts/libraries/TickBitmap.sol) · [Nghiên cứu B3 và thiết kế nhiều ngưỡng](b3-settlement-research.md)

## Đối chiếu

Dùng cùng compiler, optimizer, hardfork, dữ liệu ký và trạng thái đầu để so ba bản **B2**, **B3 trước tối ưu** và **B3 gói bộ đếm**. Với mỗi chuyến, ghi riêng lần mua đầu, các lần mua sau, kết quả oracle, chi phí xét, rút, triển khai và tổng gas của khách. Có cả trường hợp một chuyến ít hợp đồng và nhiều hợp đồng, ca có và không chi trả, cũng như nhiều chuyến có cùng tổng số hợp đồng. Giữ cùng quy tắc bảo chứng 100% và so lại số dư, dự trữ và phải trả tại cùng mốc nghiệp vụ. [Benchmark pilot](../blockchain/test/experimental-b3.test.js) · [Chi phí truy cập thêm theo EIP-2929](https://eips.ethereum.org/EIPS/eip-2929#storage-read-changes)

## Kết quả chạy local

Đã thử hai tối ưu. Bộ đếm dùng một trường 16 bit cho Policy V1 hoặc ba phần 5 bit cho ngưỡng 60/120/180. Khoản vượt phần đếm được cộng vào số dư riêng theo ngưỡng. Bản kết hợp suy ra payout từ mức đã khóa trong hợp đồng và vẫn xác minh payout trong chữ ký. B2 cũng có bản đối chứng suy ra payout. Chưa đo transient storage, nhiều chuyến trong cùng lượt hoặc workload thực tế. [Mã các biến thể](../blockchain/contracts/experimental/ANTsFlightInsuranceGasVariants.sol) · [41 dòng gas](../results/raw/B3_optimization_gas.csv)

| Kịch bản, 30 policy | Đối chứng → bản thử | Gas toàn luồng | Tính cả triển khai và thiết lập | Gas mua và rút của khách |
| --- | --- | ---: | ---: | ---: |
| Một ngưỡng, trễ 120 | B3 → B3 chỉ gói bộ đếm | −0,81% | +0,52% | −0,79% |
| Một ngưỡng, trễ 120 | B3 → B3 gói bộ đếm và suy ra payout | −9,59% | −6,13% | −9,63% |
| Một ngưỡng, trễ 120 | B2 suy ra payout → B3 gói bộ đếm và suy ra payout | −2,50% | −0,08% | +3,80% |
| Một ngưỡng, trễ 119 | B2 suy ra payout → B3 gói bộ đếm và suy ra payout | −5,23% | −1,63% | +2,02% |
| Ba ngưỡng, trễ 130 | B3 → B3 gói bộ đếm và suy ra payout | −10,28% | −6,49% | −10,31% |

Gas toàn luồng là tổng mua, báo kết quả, xét nếu có và rút. Ca ba ngưỡng giảm gas giao dịch chốt từ 65.599 xuống 61.156. Ca một hợp đồng trễ 120 phút tốn thêm 5,46% khi tính cả triển khai so với B2 đã suy ra payout. Packing riêng tăng bytecode triển khai và chưa bù được phần tăng trong ca một chuyến, 30 policy trễ 120 phút.

Chạy 24 test thành công với Solidity 0.8.26, Cancun và optimizer 200 runs. Test biên mua 32 hợp đồng ở cả ngưỡng 60 và 180 để kiểm tra tiền vượt bộ đếm, với một hợp đồng ngưỡng 120 ở giữa. Kết quả trễ 130 trả đủ cho 33 hợp đồng và giải phóng đúng quỹ của 32 hợp đồng.

```powershell
cd blockchain
npx.cmd hardhat --config hardhat.b3-offline.config.cjs test
```

## Pilot điện toàn luồng B2 và B3

Bốn cặp, luân phiên thứ tự B2 trước và B3 trước. Mỗi lượt chạy 40 lần ca 30 policy cùng chuyến trễ 120 phút, tổng 1.200 policy. Cửa sổ hoạt động gồm mua, ghi kết quả, xét ở B2, rút và hoàn nguyên snapshot sau mỗi vòng. Deploy, cấp quỹ, đăng ký chuyến, ký báo giá và vòng làm nóng chạy trước cửa sổ đo. Mỗi lượt có cửa sổ chờ cùng thời lượng xấp xỉ với worker vẫn hoạt động. [Dữ liệu tám lượt](../results/raw/B3_lifecycle_energy_pilot.csv) · [Worker](../blockchain/scripts/benchmark_b3_lifecycle_energy.js)

| Trung bình mỗi lượt | B2 tối ưu payout | B3 gói bộ đếm và tối ưu payout | Chênh lệch B3 |
| --- | ---: | ---: | ---: |
| Giao dịch | 2.560 | 2.440 | −4,69% |
| Gas | 306.901.680 | 299.237.520 | −2,50% |
| Điện hoạt động theo CodeCarbon (Wh) | 0,17710 | 0,16714 | −5,62% |
| Điện CodeCarbon sau trừ nền (Wh) | 0,02291 | 0,02233 | −2,53% |
| CO₂ quy đổi sau trừ nền (mg) | 15,10 | 14,72 | −2,53% |
| Điện riêng CPU sau trừ nền (Wh) | 0,02480 | 0,02273 | −8,36% |

Điện hoạt động theo CodeCarbon thấp hơn ở 3/4 cặp. Sau trừ nền, điện theo CodeCarbon thấp hơn ở 2/4 cặp, còn điện riêng CPU thấp hơn ở 3/4 cặp. Kết quả thăm dò chưa xác lập mức giảm điện hoặc CO₂ ổn định. CodeCarbon 3.3.1 lấy mẫu mỗi giây. CPU đọc qua Windows EMI trên Intel Core i5-13420H, RAM dùng mô hình ước tính và log NVIDIA có cảnh báo đọc mức sử dụng GPU. Phân tích riêng CPU dùng số điện CPU của cả cửa sổ hoạt động và cửa sổ chờ. Tổng CodeCarbon bao phủ CPU, RAM và GPU theo công cụ. Phép quy đổi CO₂ giữ hệ số 0,6592 kg/kWh của benchmark trước. [Phương pháp](energy-reporting-references.md)

Chạy lại từ gốc LAB5-BlockChain với Python có CodeCarbon 3.3.1 và quyền đọc cảm biến. Dùng thư mục đầu ra mới. Chọn Solidity 0.8.26, Cancun và optimizer 200 runs như phép đo gas.

```powershell
cd blockchain
npx.cmd hardhat --config hardhat.b3-offline.config.cjs compile
cd ..
python -u scripts/measure_b3_lifecycle_energy.py --output outputs/b3-energy-repeat --pairs 4 --loops 40
```
