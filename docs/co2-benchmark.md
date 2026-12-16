# Điện năng và CO₂ khi chạy workload bảo hiểm

## Thiết kế thực nghiệm

- Chạy cùng workload T5 trên hai bản build `ANTsFlightInsurance` bằng Solidity 0.8.28, EVM Cancun. B0 tắt optimizer, B1 bật optimizer với 200 runs. Mỗi batch bắt đầu với một EVM Hardhat in-process, có 60 policy và 300 receipt được lưu cho phép đo gas. Hai nhánh chi trả và không chi trả có cùng số policy giữa hai cấu hình.
- Biên dịch trước khi đo. Thời gian hoạt động gồm khởi động Hardhat, chạy workload, xác nhận giao dịch và ghi CSV. Mỗi lượt có cửa sổ máy rảnh liền sau với thời lượng tương đương. Luân phiên thứ tự B0/B1 giữa các cặp. Trình duyệt, mạng công cộng và huấn luyện ML nằm ngoài workload.
- CodeCarbon 3.3.1 dùng chế độ `machine` với chu kỳ lấy mẫu 1 giây. Xem log để biết hệ thống đo bằng bộ đếm phần cứng hay ước tính theo tải CPU. Các thành phần được theo dõi thuộc phạm vi công cụ hỗ trợ, khác với tổng điện đo tại ổ cắm. [Phương pháp CodeCarbon](https://docs.codecarbon.io/3.3/explanation/methodology/)
- Tính điện năng tăng thêm bằng `kWh hoạt động − (kWh máy rảnh / giây máy rảnh) × giây hoạt động`. Giữ chênh lệch âm nếu xuất hiện để phản ánh nhiễu hoặc nền thay đổi. Tính CO₂ từ điện năng bằng hệ số tham chiếu **0,6592 kg CO₂/kWh** của lưới điện Việt Nam năm 2023. Đây là hệ số quy đổi đã công bố cho năm 2023, áp dụng ở đây như một giả định tham chiếu cho máy benchmark. [Công văn 1726/BĐKH-PTCBT](https://thuvienphapluat.vn/cong-van/Tai-nguyen-Moi-truong/Cong-van-1726-BDKH-PTCBT-2024-cong-bo-ket-qua-tinh-toan-he-so-phat-thai-luoi-dien-2023-697510.aspx)

## Chạy lại

Chạy từ gốc repo sau khi đã cài các thư viện blockchain. Dùng một thư mục đầu ra mới cho mỗi lần đo.

Số T8-01 bên dưới dùng contract trước B2. Khi tái lập số lịch sử, dùng runner từ commit `6e367b9`, nơi contract còn cùng source với `ceeb4ed`. Chạy runner trên code mới sẽ tạo một phép đo riêng trên code mới.

```powershell
python -m pip install codecarbon==3.3.1
python scripts/measure_evm_carbon.py --output outputs/carbon-run --pairs 3 --batches 3
```

`energy.csv` lưu số liệu mỗi lượt. Thư mục mỗi lượt lưu CSV gốc của CodeCarbon, log benchmark và receipt gas theo batch. Log và file build ở `outputs/`. Bảng gas T5 từ Week 5 vẫn dùng để báo cáo gas theo từng hàm.

## Kết quả ngày 13/12/2026

Chạy `--pairs 2 --batches 2` trên Windows 11, Intel Core i5-13420H và NVIDIA RTX 3050 Laptop GPU, Node 24.12.0, Python 3.13.12. CodeCarbon dùng bộ đếm Windows EMI/RAPL cho CPU, NVML cho GPU và mô hình điện năng cho RAM. NVML có cảnh báo truy vấn mức sử dụng GPU trong một số mẫu, trong khi số liệu năng lượng vẫn được ghi. Đây là phép đo thăm dò trên một máy, phạm vi phần cứng do CodeCarbon theo dõi.

Mỗi lượt gồm **120 policy và 600 receipt gas được ghi**. Số dưới đây là theo từng lượt, CO₂ đã quy đổi sang milligram.

| Cặp | Build | Thời gian (s) | Điện hoạt động (Wh) | CO₂ cả lượt (mg) | CO₂ tăng thêm sau trừ nền (mg) |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | B0 | 25,86 | 0,12736 | 83,96 | 8,14 |
| 1 | B1 | 25,90 | 0,12749 | 84,04 | 7,40 |
| 2 | B1 | 22,08 | 0,11712 | 77,20 | 11,91 |
| 2 | B0 | 24,91 | 0,12059 | 79,49 | 6,08 |
| Trung bình | B0 | 25,39 | 0,12398 | 81,73 | 7,11 |
| Trung bình | B1 | 23,99 | 0,12230 | 80,62 | 9,66 |

B1 dùng ít gas hơn trên tập receipt đã ghi. Chênh lệch CO₂ sau trừ nền đổi chiều giữa hai cặp, nên số liệu hiện tại chưa đủ để kết luận optimizer giảm CO₂. Phạm vi kết luận là workload EVM trên máy thử nghiệm. Dùng bộ dữ liệu [T8-01 local energy CO₂](../results/raw/T8-01_local_energy_co2.csv) để đối chiếu con số và [bảng T5](../results/tables/Tab_T5-01_b0_vs_b1.csv) để trích gas theo từng thao tác.

**Câu dùng trong slide:** “Cùng 120 policy trên Hardhat, B0 dùng trung bình 0,124 Wh và B1 dùng 0,122 Wh trên các thành phần được theo dõi. CO₂ sau trừ nền dao động giữa hai cặp, nên chưa đủ bằng chứng để kết luận giảm phát thải.”
