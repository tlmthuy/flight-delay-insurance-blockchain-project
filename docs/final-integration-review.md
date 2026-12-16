# Review tích hợp ANTs từ dữ liệu đến kết quả nghiên cứu

Phạm vi bắt đầu từ nhánh bootstrap `7e701cc` đến bản triển khai B2 `c6e2038`. Đối chiếu với [Policy V1](insurance-policy-v1.md), [giao diện tích hợp](../shared/integration-v1.md), [kế hoạch dữ liệu và graph](data-ml-graph-plan.md) và [thiết kế B2](co2-optimization-research.md).

| Phần | Lỗi phát hiện và thay đổi | Bằng chứng còn thiếu |
| --- | --- | --- |
| Dữ liệu và M1 | Giá trị trễ vô hạn hoặc trạng thái chuyến không xác định có thể thành nhãn dương. Hàm nhãn và audit giờ loại các dòng đó. T7 được mô tả theo thứ tự dòng nguồn, đúng với cách runner gom 200 đơn. Bộ M1 đã huấn luyện từ commit `404599f` được tích hợp và kiểm tra SHA-256. | Cần dataset thô Flights 2015 để tái chạy T1/T2/T7 hoặc đối chiếu các bảng lịch sử sau chỉnh luật dữ liệu lỗi. |
| Báo giá và mua | Contract từng nhận quote ký với thời điểm phát hành trong tương lai. Giờ từ chối ở contract và kiểm tra trên DApp. Thêm nút thử lại khi tải danh mục lỗi. Giữ receipt đã nhận để thử lại bước kiểm chứng khi RPC lỗi hoặc giao dịch mua được thay thế. Playwright đã thử quote M1 ký bằng CLI và mua thành công trên Hardhat. | Playwright dùng provider ví mô phỏng. Còn lượt diễn tập với MetaMask extension. |
| Oracle, xét và rút | Thêm đối chiếu block giữa node của DApp và ví. Tách thao tác tua giờ local khỏi nút ghi kết quả để hủy yêu cầu MetaMask không tự tua mạng. Smoke test đã đi qua oracle 120 phút, xét, rút rồi reload thấy Paid. | DApp mua vẫn dùng trạng thái policy chung ở bước giữa ghi kết quả và xét. Luồng hiện có xem kết quả và yêu cầu xét trong bảng Oracle demo. Lý do cụ thể cho trạng thái Closed chưa có trong thẻ người mua. |
| Kết quả ML và graph | Bảng và biểu đồ đã lưu trong repo. Báo giá M1 dùng xác suất logistic gốc, còn Platt là phân tích thăm dò riêng. Ghi nhận khác biệt này khi đối chiếu kế hoạch dùng xác suất đã hiệu chỉnh. | Kế hoạch dữ liệu có đề xuất phần analytics trên DApp. Hiện bằng chứng mô hình và graph nằm trong bảng, hình và handoff, chưa có màn analytics tương ứng. |
| Benchmark | Bản cũ dừng worker trước khi đo nền và chỉ lưu chuỗi hash. Runner mới dùng cùng worker đang chờ lệnh cho lượt idle, ghi riêng cửa sổ restore snapshot sạch và lưu receipt chuẩn hóa. Phép đo gas quét dải 1–10 cùng ca 30 policy. | Số T9 vẫn là bằng chứng lịch sử. Dùng T10 khi trình bày kết quả theo giao thức mới. |

Kiểm thử hồi quy sau chỉnh sửa gồm **14 ca Solidity, 32 ca frontend, 9 ca Python**, frontend build và kiểm tra mua → oracle → xét → rút trên trình duyệt dùng node Hardhat riêng.

Lượt kiểm tra M1 dùng scikit-learn `1.9.1`. CLI báo giá cho chuyến demo AA 100 với `modelVersion` `m1-logreg-2015-cdc544beb422c413`, xác suất `0.0396024592790208` và phí `396024592790208` wei. Playwright thấy nhãn M1, mua policy, ghi đến trễ 120 phút, xác nhận `Claimable`, rút 0.01 ETH và reload vẫn thấy `Paid`. Mã giao dịch rút trên chain test riêng là `0x79ccccf3743a2f2f88a5789644fccfb52b9868280682582af86dc896f00aaa23`.
