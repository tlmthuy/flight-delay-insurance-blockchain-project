# T22 · Mở rộng B3a, 36 nhóm đo riêng mỗi phạm vi

Đủ 144 nhóm và 432 lượt đo trên 12 chuyến × 100 policy mỗi lượt. Mỗi phạm vi có 36 nhóm B1/B2/B3a. Đọc gas từ receipt. Điện CPU Windows EMI dùng hai cửa sổ nền 20 giây riêng cho từng lượt. CO₂ của CPU quy đổi từ điện ròng với hệ số 0,6592 kg/kWh.

| Phạm vi | Gas B1 → B2 | Gas B2 → B3a | Holm p B1–B2 | Holm p B2–B3a |
| --- | ---: | ---: | ---: | ---: |
| Mua | +0,11% | −7,67% | 1,000 | 1,000 |
| Oracle + xét | −61,94% | −97,17% | 0,0001033079 | 0,008352701 |
| Rút | +0,05% | +6,05% | 1,000 | 1,000 |
| Cả luồng | −9,59% | −11,21% | 0,794989 | 0,794989 |

Oracle + xét đạt ngưỡng 0,05 sau hiệu chỉnh Holm cho tám phép kiểm. Chỉ số kiểm định là điện CPU ròng. CO₂ dùng cùng p-value. Bảng tổng hợp có giá trị gas, Wh, mg CO₂, thời gian, p thô và p Holm. Các nhóm dang dở do hết dung lượng hoặc gián đoạn phiên được chạy lại theo lịch gốc. T21 vẫn là bảng chính B0–B3.

[Bảng đầy đủ](../raw/B1_B2_B3A_scoped_36/summary.md) · [CSV 432 lượt](../raw/B1_B2_B3A_scoped_36/measurements.csv) · [CSV ghép cặp](../raw/B1_B2_B3A_scoped_36/paired_differences.csv) · [Quy trình](../raw/B1_B2_B3A_scoped_36/protocol.md) · [Log thực thi](../raw/B1_B2_B3A_scoped_36/run.log)
