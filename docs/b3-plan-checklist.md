# B3 · Checklist về tải blockchain, điện và CO₂

## Kết quả đã có

- [x] T13 so B2/B3 trên điều khoản thử nghiệm 60/120/180 phút.
- [x] T15 quét dải 10–30 policy một chuyến trễ 130 phút. Tính cả setup, B3 bắt đầu giảm gas tại 11 policy ở cặp cơ sở và 21 policy ở cặp tối ưu.
- [x] T14 đo điện toàn luồng trên 12 cặp. B3 thấp hơn 6/12, p = 1,00. Kết quả này giữ nguyên.
- [x] Chẩn đoán T14. Lượt thứ hai thấp hơn ở 10/12 cặp. Điện nền đổi hướng 4 cặp. Lượt B3 chậm ở cặp 5 chưa xác định được nguyên nhân. [Chi tiết](b3-energy-follow-up.md)

## T16 · Tải blockchain phía vận hành

- [x] So B2 Multi và B3 cơ sở, cùng quỹ và cùng quyền lợi. Đo gas gửi kết quả và xét, kèm tổng gas từ mua đến rút.
- [x] Chạy 24 kịch bản ghép cặp với 3, 12, 32 hoặc 60 policy trên một chuyến ở các ca trễ 59, 130, 180 phút, hủy và chuyển hướng. Thêm 60 policy chia đều thành 6 hoặc 12 chuyến ở ca trễ 130 phút và ca hủy.
- [x] Hardhat kiểm tra trạng thái, dự trữ và các khoản rút trong mọi kịch bản. B3 giảm gas vận hành ở **24/24** kịch bản, mức giảm **46,96%–96,00%**, trung vị **80,58%**. Gas toàn luồng từ mua đến rút giảm ở **17/24** kịch bản.
- [x] Lưu [log](../results/logs/T16_b3_operator_gas_hardhat.txt), [CSV 48 dòng](../results/raw/T16_b3_operator_gas.csv) và [tổng hợp](../results/raw/T16_b3_operator_gas_summary.json). T16 báo kết quả trên lưới kiểm thử cố định. Tính p-value để suy rộng tới một quần thể chuyến cần nguồn lấy mẫu và giả định độc lập riêng.

Chạy lại từ thư mục gốc repo trong PowerShell. Dùng đường dẫn log khác nếu cần giữ lượt đo cũ.

```powershell
cd blockchain
$env:HARDHAT_OPTIMIZER='true'
$env:HARDHAT_OPTIMIZER_RUNS='200'
$env:FORCE_COLOR='0'
npx.cmd hardhat --config hardhat.b3-offline.config.cjs test test/experimental-b3.test.js --grep 'benchmarks operator gas' 2>&1 |
    Tee-Object -FilePath ../results/logs/T16_b3_operator_gas_hardhat.txt
cd ..
python scripts/summarize_b3_gas.py --operator-gas
```

## Đo lại điện và CO₂

- [x] T17 chạy đủ **4 cặp B2/B2**. Dùng nền sau, lượt thứ hai thấp hơn **3/4** cặp. Dùng trung bình công suất nền trước và sau, lượt thứ hai thấp hơn **2/4** và cặp 2 đổi chiều. Chênh lệch điện tuyệt đối trung vị giảm từ **0,03188 xuống 0,01766 Wh**. Cùng workload vẫn có nhiễu đáng kể. [Protocol](../results/logs/T17_protocol.md) · [CSV](../results/raw/T17_b2_control_energy.csv) · [Tổng hợp](../results/raw/T17_b2_control_summary.json) · [Log](../results/logs/T17_codecarbon.txt)
- [x] T18 chạy đủ **4 cặp pilot B2/B3 ở bước vận hành**, mỗi lượt 120 chuyến có 100 policy, trễ 130 phút. Đo nền trước/sau và đọc trực tiếp bộ đếm CPU Windows EMI để đo được cửa sổ B3 ngắn. B3 thấp hơn **4/4 cặp**. Trung bình sau trừ nền **0,009676 Wh → 0,000251 Wh**. Trung vị chênh lệch ghép cặp **0,008850 Wh**. [Protocol](../results/logs/T18_protocol.md) · [CSV](../results/raw/T18_b3_operator_energy.csv) · [Tổng hợp](../results/raw/T18_b3_operator_energy_summary.json) · [Log](../results/logs/T18_b3_operator_run.txt)
- [x] Đề xuất **30 cặp mới** cho đợt kiểm định. Kiểm định dấu hai phía với alpha 0,05 có công suất khoảng 80% nếu xác suất B3 thấp hơn ở một cặp độc lập là 75%. Giả định 75% là mốc lập kế hoạch vì pilot bốn cặp chưa ước lượng đáng tin tỷ lệ này. Với 30 cặp không hòa, cần ít nhất **21/30** theo hướng B3 thấp hơn để đạt ngưỡng.
- [x] Đã chạy 30 cặp mới cùng cấu hình T18. Chia ba phiên, mỗi phiên 10 cặp với 5 cặp mỗi thứ tự và phân bổ ngẫu nhiên thứ tự trong phiên. Chỉ số chính là Wh CPU sau trừ nền trước/sau cho một lượt 120 chuyến. Mốc thực tế đề xuất là **0,001 Wh/lượt** (xấp xỉ 10% trung bình B2 pilot), báo riêng với kiểm định dấu về khác 0. Chỉ đánh dấu lỗi nếu cảm biến mất kênh, bộ đếm không tăng, tiến trình lỗi hoặc số giao dịch sai. Giữ log lỗi và chạy lại cả cặp theo cùng thứ tự. Giữ mọi lượt hợp lệ kể cả số điện sau trừ nền âm. Báo mức chênh, khoảng tin cậy, p-value và kết quả theo phiên. Dữ liệu pilot nằm riêng.
- [x] T19 ghi nhận **26/30 cặp** B3 thấp hơn, p = **5.95e-05**. Trung bình **0.005495 → 0.000386 Wh**. Trung vị chênh **0.005344 Wh**, khoảng 95.72% [0.004067; 0.007459] Wh. Mốc 0,001 Wh đạt ở **26/30** cặp. Theo phiên 8/10, 9/10, 9/10. Kết quả ủng hộ B3 dùng ít điện CPU hơn ở bước vận hành. [Protocol](../results/logs/T19_protocol.md) · [CSV](../results/raw/T19_b3_operator_confirmation.csv) · [Tổng hợp](../results/raw/T19_b3_operator_confirmation_summary.json)
- [x] Đã quy đổi phần điện CPU thành **3.622 → 0.254 mg CO₂** mỗi lượt 120 chuyến theo 0,6592 kg/kWh. T19 áp dụng cho bước oracle và xét. Kết quả T14 cho toàn luồng vẫn p = 1,00.

## T20 · Pilot mua, rút và toàn luồng

- [x] Bốn cặp riêng cho mỗi phạm vi mua, rút và toàn luồng. Đo gas, điện CPU và nền trước/sau.
- [x] Đối chiếu với gas và điện CPU của bước oracle và xét từ T19.
- [ ] Chốt cỡ mẫu kiểm định sau khi xem chênh lệch theo cặp. Ưu tiên toàn luồng.

| Phạm vi | Cặp B3 dùng ít điện hơn | Gas trung bình B2 → B3 | Wh CPU sau trừ nền B2 → B3 | Phép đo |
| --- | ---: | ---: | ---: | --- |
| Mua | 1/4 | 2,574,725,571 → 2,647,622,808 | 0.048162 → 0.055403 | Pilot T20 |
| Oracle báo kết quả + xét | 26/30 | 221,222,208 → 6,407,940 | 0.005495 → 0.000386 | p ≈ 0,0000595 (T19) |
| Rút | 2/4 | 384,658,548 → 425,702,748 | 0.022913 → 0.019799 | Pilot T20 |
| Toàn luồng | 2/4 | 3,180,607,380 → 3,079,732,929 | 0.055249 → 0.074984 | Pilot T20 |

Mỗi lượt xử lý 120 chuyến. Điện CPU đo sau trừ nền trước/sau. Trung vị chênh lệch toàn luồng B2 trừ B3 là −0,021780 Wh. T20 chưa cho cơ sở để chọn cỡ mẫu với kỳ vọng B3 tiết kiệm điện toàn luồng. Nếu đăng ký một đợt 30 cặp để kiểm tra từ cả hai hướng, công suất khoảng 80% phụ thuộc giả định rằng một bản thấp hơn ở 75% cặp độc lập. Pilot 2/4 theo mỗi hướng chưa ủng hộ giả định đó. Giữ pilot riêng với đợt kiểm định. Gas toàn luồng giảm 3,17% theo trung bình bốn cặp.

[Protocol](../results/logs/T20_protocol.md) · [CSV 24 lượt](../results/raw/T20_b3_energy_matrix.csv) · [Tổng hợp](../results/raw/T20_b3_energy_matrix_summary.json) · [Log](../results/logs/T20_b3_matrix_run.txt)
