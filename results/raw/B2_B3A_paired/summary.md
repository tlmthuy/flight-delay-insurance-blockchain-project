# B2, B3 và B3A · Gas và điện CPU

Cột B2 và B3A dùng đợt đo ghép cặp mới. Cột B3 lấy từ T19/T20. P-value B2/B3 dùng 30 cặp T19 ở Oracle + xét và bốn cặp pilot T20 ở các phạm vi còn lại. P-value B2/B3A dùng tám cặp của từng phạm vi trong đợt mới.

| Phạm vi | Chỉ số | B2 | B3 | B3A | p B2/B3 | p B2/B3A | p Holm B2/B3A |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mua | Gas | 2,574,720,546 | 2,647,622,808 | 2,361,530,046 | — | — | — |
| Mua | Điện CPU sau trừ nền (Wh) | 0.030369 | 0.055403 | 0.039993 | 0.625 | 0.289062 | 0.867188 |
| Rút | Gas | 384,658,548 | 425,702,748 | 409,212,708 | — | — | — |
| Rút | Điện CPU sau trừ nền (Wh) | 0.013987 | 0.019799 | 0.012899 | 1 | 1 | 1 |
| Cả luồng | Gas | 3,180,606,627 | 3,079,732,929 | 2,777,460,318 | — | — | — |
| Cả luồng | Điện CPU sau trừ nền (Wh) | 0.055841 | 0.074984 | 0.046226 | 1 | 0.726562 | 1 |
| Oracle + xét | Gas | 221,222,208 | 6,407,940 | 6,712,140 | — | — | — |
| Oracle + xét | Điện CPU sau trừ nền (Wh) | 0.005293 | 0.000386 | 0.000277 | 5.94761e-05 | 0.0078125 | 0.03125 |

## Chi tiết cặp B2/B3A

| Phạm vi | Gas B2 | Gas B3A | Wh CPU sau trừ nền B2 | Wh CPU sau trừ nền B3A | B3A thấp hơn | Trung vị B2 − B3A (Wh) | p thô | p Holm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Oracle + xét | 221,222,208 | 6,712,140 | 0.005293 | 0.000277 | 8/8 | 0.003993 | 0.0078125 | 0.03125 |
| Rút | 384,658,548 | 409,212,708 | 0.013987 | 0.012899 | 4/8 | 0.001093 | 1 | 1 |
| Mua | 2,574,720,546 | 2,361,530,046 | 0.030369 | 0.039993 | 2/8 | -0.025447 | 0.289062 | 0.867188 |
| Cả luồng | 3,180,606,627 | 2,777,460,318 | 0.055841 | 0.046226 | 5/8 | 0.018082 | 0.726562 | 1 |

Mỗi ô gas hoặc điện CPU là trung bình 8 lượt. CSV lưu thêm điện CPU gốc và thời gian của từng lượt.

- Oracle + xét · [B2Multi CSV](B2Multi/operator.csv) · [log](B2Multi/operator.log) · [B3A CSV](B3A/operator.csv) · [log](B3A/operator.log)
- Rút · [B2Multi CSV](B2Multi/withdraw.csv) · [log](B2Multi/withdraw.log) · [B3A CSV](B3A/withdraw.csv) · [log](B3A/withdraw.log)
- Mua · [B2Multi CSV](B2Multi/buy.csv) · [log](B2Multi/buy.log) · [B3A CSV](B3A/buy.csv) · [log](B3A/buy.log)
- Cả luồng · [B2Multi CSV](B2Multi/full.csv) · [log](B2Multi/full.log) · [B3A CSV](B3A/full.csv) · [log](B3A/full.log)

## Đối chiếu cùng cỡ mẫu (4 cặp đầu mỗi đợt)

Chọn theo số thứ tự cặp. Điện CPU sau trừ nền tính bằng Wh. Mỗi phiên bản được so với B2 trong chính đợt đo của nó.

| Phạm vi | B2 cũ | B3 | B2 mới | B3A | B3 thấp hơn / p | B3A thấp hơn / p |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mua | 0.048162 | 0.055403 | 0.035110 | 0.033254 | 1/4 · 0.625 | 1/4 · 0.625 |
| Rút | 0.022913 | 0.019799 | 0.013054 | 0.008448 | 2/4 · 1 | 3/4 · 0.625 |
| Cả luồng | 0.055249 | 0.074984 | 0.044857 | 0.034255 | 2/4 · 1 | 3/4 · 0.625 |
| Oracle + xét | 0.008843 | 0.000596 | 0.005936 | 0.000127 | 4/4 · 0.125 | 4/4 · 0.125 |

Với bốn cặp, p nhỏ nhất của kiểm định dấu hai phía là 0.125. Bảng đối chiếu dùng để mô tả theo cùng cỡ mẫu.

