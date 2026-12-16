# Ma trận đo hiệu năng B2 và B4

**Trạng thái đề xuất.** Kế hoạch đo **gas, điện và thời gian ở cả bốn phạm vi**. Kết quả gas B4 đã có là pilot. Đợt đo theo ma trận dưới đây chưa chạy.

## Chạy thêm B4 theo pilot B2–B3 đã có

T20 có **4 cặp B2 Multi–B3 cơ sở ở mỗi phạm vi Mua, Rút và Cả luồng**. Mỗi lượt dùng 120 chuyến, 100 hợp đồng mỗi chuyến, ngưỡng 60/120/180, kết quả trễ 130 phút và 67 lượt rút mỗi chuyến. Hàng Oracle và xét của bảng cũ dùng **30 cặp T19**. Giữ lại fixture, biên đo, bộ đếm Windows EMI và cửa sổ nền 20 giây trước/sau để nối tiếp kết quả. [Pilot T20](../results/logs/T20_protocol.md) · [Xác nhận T19](../results/logs/T19_protocol.md)

| Mục tiêu | Cách chạy thêm | Số lượt mới |
| --- | --- | ---: |
| **Ít lượt nhất, kiểm tra B4 so với phiên bản ngay trước nó** | Ở mỗi phạm vi cần đo, chạy 4 cặp **B3 tối ưu–B4** trong cùng đợt. Hai bản có cùng bộ đếm gói và cơ chế suy ra payout, nên cặp này đo riêng phần đổi bố trí `Policy`. | **8 lượt/phạm vi**, hoặc **24 lượt** nếu đo Mua, Rút và Cả luồng. |
| **Một bảng ba bản so trực tiếp** | Chạy 4 nhóm mới cho mỗi phạm vi. Mỗi nhóm có **B2 tối ưu, B3 tối ưu, B4** trên cùng fixture và cùng phiên. Dùng B2 Multi tối ưu suy ra payout để cả ba bản dùng cùng quy tắc và cách lưu payout. | **12 lượt/phạm vi**, hoặc **36 lượt** cho ba phạm vi T20. Thêm 12 lượt nếu đo cả Oracle và xét. |

Nếu mục tiêu là nối trực tiếp với **đúng biến thể của T20**, chạy ba bản **B2 Multi, B3 cơ sở và B4** trong nhóm mới, rồi ghi rõ B4 bao gồm cả các tối ưu đã có ở B3 tối ưu. Để truy riêng tác động của việc xếp lại trường, dùng cặp **B3 tối ưu–B4**.

**Cách dùng lại cặp cũ.** Gas có thể đưa vào cùng bảng khi kiểm tra được fixture, compiler, biến thể, số giao dịch và đầu ra nghiệp vụ trùng khớp. Ưu tiên chạy lại gas cùng đợt vì chi phí thời gian thấp. Với điện, các cặp B2–B3 cũ vẫn là kết quả của T20. Nếu chỉ chạy thêm B4 hôm nay, trình bày Wh của B4 như số đo ở đợt mới. Muốn tính hiệu điện ghép cặp B2–B4 hoặc B3–B4, đo hai bản liền nhau trong từng nhóm mới để cùng chịu điều kiện nền và nhiệt độ của phiên đó.

Với 4 cặp mới, dùng số đo để xem mức chênh và độ nhiễu. Ngay khi một bản thấp hơn cả 4/4 cặp, kiểm định dấu hai phía vẫn cho **p = 0,125**. Nếu pilot cho tín hiệu ổn định, chốt số cặp xác nhận riêng cho phạm vi cần kết luận, ưu tiên Cả luồng. Phần dưới là phương án đo đầy đủ theo Policy V1, với fixture khác T20.

## 1. Ma trận phạm vi

Dùng **B2 tối ưu `B2Fixed`** và **B4 biên dịch từ `B3PackedFixed`**. Workload chính theo Policy V1. Mỗi chuyến có 30 hợp đồng, oracle báo trễ đúng 120 phút và cả 30 hợp đồng đủ điều kiện rút. Số giao dịch trong bảng tính trên **một chuyến**.

| Phạm vi | Trạng thái trước khi bắt đầu đo | Thao tác nằm trong cửa sổ đo | Số giao dịch B2 | Số giao dịch B4 | Kết quả cần xuất |
| --- | --- | --- | ---: | ---: | --- |
| **Mua** | Contract đã deploy, quỹ đã cấp vốn, chuyến đã đăng ký, 30 báo giá đã ký và ví đã có tiền thử nghiệm. | Gửi các giao dịch mua và chờ receipt cuối. | 30 | 30 | Gas mua tổng và mỗi lần mua, Wh CPU sau trừ nền, thời gian, p-value theo cặp. |
| **Báo kết quả và xét** | Cả 30 hợp đồng đã mua. Oracle chưa ghi kết quả. | B2 gửi 1 giao dịch báo kết quả và 3 giao dịch xét, mỗi giao dịch xét 10 hợp đồng. B4 báo kết quả và cập nhật tổng phải trả trong cùng một giao dịch. | 4 | 1 | Gas ghi kết quả và gas xét của từng bản, tổng gas của phạm vi, Wh CPU sau trừ nền, thời gian, p-value theo cặp. |
| **Rút** | Đã ghi kết quả và hoàn tất xét ở cả hai bản. 30 hợp đồng có quyền rút và chưa rút. | 30 người mua gửi giao dịch rút và chờ receipt cuối. | 30 | 30 | Gas rút tổng và mỗi lần rút, Wh CPU sau trừ nền, thời gian, p-value theo cặp. |
| **Cả luồng** | Contract, quỹ, chuyến, ví và báo giá đã chuẩn bị như hàng Mua. | Chạy từ giao dịch mua đầu tiên đến hết giao dịch rút cuối. Đo trong một cửa sổ liên tục. | 64 | 61 | Tổng gas cả luồng, Wh CPU sau trừ nền, thời gian, p-value theo cặp. Ghi thêm gas triển khai, cấp vốn và đăng ký. |

Trong báo cáo, **“xét” gồm luôn giao dịch oracle** để hai bản được đo từ cùng trạng thái đầu đến cùng trạng thái cuối. Cửa sổ cả luồng có số đo riêng. Điện đo ở ba cửa sổ riêng không dùng để suy ra điện cả luồng.

## 2. Lịch chạy ma trận

- **Pilot điện.** Chạy 4 cặp B2–B4 cho mỗi hàng để kiểm tra cảm biến Windows EMI và độ ổn định của điện nền. Bắt đầu với fixture 120 chuyến, 30 hợp đồng mỗi chuyến. Điều chỉnh quy mô bằng pilot nếu cửa sổ quá ngắn cho cảm biến. Chốt số chuyến và thời gian nghỉ trước đợt chính, dùng cùng quy mô cho hai bản.
- **Đo điện chính thức.** Đề xuất **20 cặp mới cho mỗi phạm vi**, tức **80 cặp và 160 lượt đo hoạt động** cho cả ma trận. Mỗi cặp gồm một lượt B2 và một lượt B4 của cùng hàng. Chia mỗi hàng thành hai phiên, mỗi phiên 10 cặp. Trong mỗi phiên, xáo 5 cặp chạy B2 trước và 5 cặp chạy B4 trước. Lưu seed và lịch chạy. Các chuyến và giao dịch bên trong một lượt cùng góp vào một số đo, nên cỡ mẫu của mỗi hàng là 20 cặp.
- **Gas trên workload chính.** Cùng lúc đo điện, ghi `gasUsed` từ receipt và tổng gas cho cả bốn phạm vi. Chạy cùng fixture nhiều lần giúp kiểm tra độ tái lập của gas.
- **Gas trên kịch bản khác nhau.** Để tính p-value cho gas theo từng hàng, tạo trước **40 fixture ghép cặp** bằng seed cố định. Rút số hợp đồng từ **3, 10, 30, 100** và mức tập trung từ **một chuyến hoặc chia đều tối đa 10 chuyến**. Giữ kết quả trễ 120 phút để mỗi fixture đều có bước rút. Chạy hai bản trên cùng fixture và ghi gas mua, xét, rút và cả luồng. Một fixture cho bốn hiệu số gas tương ứng. Có thể bổ sung ca trễ 119 phút vào bảng mô tả với số lượt rút bằng 0.

## 3. Biên đo và kiểm tra dữ liệu

- **Điện chính** là Wh CPU package từ Windows EMI sau trừ nền. Đo nền 20 giây trước và 20 giây sau mỗi lượt với worker đang chờ. Lấy công suất nền trung bình nhân thời gian chạy để trừ khỏi Wh hoạt động. Giữ Wh gốc và Wh sau trừ nền, kể cả số âm. Nếu có đồng hồ tại ổ cắm, lưu Wh toàn máy thành cột riêng.
- **Gas và thời gian.** Tổng gas lấy từ receipt đã xác nhận. Đo thời gian cửa sổ bằng đồng hồ đơn điệu. Chuẩn bị fixture, ký báo giá, deploy, cấp vốn, đăng ký chuyến và làm nóng trước cửa sổ tương ứng. Nếu dùng nhiều vòng và phục hồi snapshot bên trong cửa sổ, ghi thời gian phục hồi và áp dụng cùng thiết kế cho hai bản.
- **Cùng máy và cấu hình.** Giữ cùng bản Node/Hardhat/solc, Cancun, optimizer 200 runs, nguồn điện và chế độ hiệu năng. Mỗi thời điểm chỉ có một worker chạy giao dịch. Dùng cùng lịch giao dịch, giá trị và dữ liệu đầu vào tương ứng với từng bản.
- **Kiểm tra từng cặp.** Kiểm tra số giao dịch, số hợp đồng, số tiền dự trữ, số phải trả hoặc số dư cuối phù hợp với hàng đang đo. Nếu lỗi cảm biến, thiếu receipt hoặc lệch trạng thái, ghi lỗi và chạy lại cả cặp theo thứ tự đã bốc. [Giao thức đo theo phiên T19](../results/logs/T19_protocol.md)

## 4. P-value theo từng ô của ma trận

Dùng hiệu ghép cặp **B2 − B4**, nên hiệu dương nghĩa là B4 dùng ít tài nguyên hơn. Với mỗi hàng, báo chênh lệch tuyệt đối, phần trăm, số cặp giảm/tăng/hòa, khoảng tin cậy 95% của trung vị chênh lệch, p-value gốc và p-value hiệu chỉnh. Giữ Wh là thước đo chính khi mẫu số nền gần 0.

| Chỉ số | Đơn vị ghép cặp | Cách phân tích |
| --- | --- | --- |
| **Gas** | Một fixture giống nhau chạy qua hai bản. Tối đa 40 cặp mỗi hàng. | Kiểm định dấu hai phía trên các fixture đã sinh theo phân phối chốt trước. Hiệu chỉnh Holm cho **4 phép thử gas**. Nhận định áp dụng cho tập kịch bản mô phỏng đó. |
| **Điện CPU** | Một lượt B2 và một lượt B4 trong cùng cặp đo. Đề xuất 20 cặp mỗi hàng. | Kiểm định dấu hai phía. Hiệu chỉnh Holm cho **4 phép thử điện**. Báo theo phiên và theo thứ tự chạy để xem kết quả có bị ảnh hưởng bởi nhiệt hoặc tải nền. |
| **Thời gian** | Cùng các cặp đo điện của từng hàng. | Báo trung vị chênh lệch và khoảng tin cậy. Nếu tính p-value thời gian, ghi là phân tích thăm dò và hiệu chỉnh 4 hàng trong nhóm này. |

Kiểm định dấu bỏ đúng các cặp hòa khỏi phép thử và vẫn báo số hòa. Chốt mức ý nghĩa 0,05 theo từng nhóm chỉ số trước đợt chính. Với điện, kiểm tra giả định các cặp độc lập và chốt ngưỡng tiết kiệm Wh có ý nghĩa thực tế sau pilot. Kết luận cho mỗi hàng dựa trên cả độ lớn chênh lệch và mức bất định.

## 5. Cách triển khai trong repo

1. Tận dụng benchmark B4 hiện có để đọc receipt từng bước. Worker điện hiện đã có chế độ đo theo phạm vi cho B2–B3. Thay factory bằng đúng B2 tối ưu và B4, rồi cho phép chọn đủ bốn phạm vi trong bảng. Chạy thử mỗi phạm vi một lượt để kiểm tra artifact, số giao dịch và điều kiện mốc trước/sau. [Worker ma trận hiện có](../scripts/measure_b3_operator_energy.py) · [Helper biên dịch B4](../blockchain/test/helpers/compile-b4.js)
2. Xuất một CSV cấp giao dịch và một CSV cấp lượt đo. Mỗi dòng lượt đo cần `scope`, `build`, `fixture_id`, `pair_id`, `session`, `order`, số hợp đồng, số giao dịch, gas, Wh gốc, Wh nền, Wh sau trừ nền, thời lượng và đường dẫn log. [Pilot gas B4](../results/logs/B4_policy_packing_protocol.md)
3. Bàn giao bảng cuối theo đúng **4 hàng phạm vi × các cột gas, điện và thời gian**, kèm chênh lệch B4 so với B2 và p-value tương ứng. Lưu lịch chạy, cấu hình, log lỗi, dữ liệu gốc và lệnh để tái lập bảng.
