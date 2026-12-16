# B4 · So sánh B2 và B3 với đợt đo B4

Mỗi ô là trung bình một lượt 120 chuyến. B2/B3 dùng dữ liệu T20 cho mua, rút và cả luồng, và T19 cho oracle + xét. B3 cũ là B3 cơ sở. B4 dùng B3PackedFixed với thứ tự trường Policy đã đổi. Chênh lệch điện giữa các đợt được trình bày ở mức mô tả.

| Phạm vi | Chỉ số | B2 cũ | B3 cũ | B4 mới |
| --- | --- | ---: | ---: | ---: |
| Mua | Gas | 2,574,725,571 | 2,647,622,808 | 2,104,317,714 |
| Mua | Wh CPU gốc | 0.184564 | 0.197400 | 0.160940 |
| Mua | Wh CPU sau trừ nền | 0.048162 | 0.055403 | 0.046841 |
| Mua | Thời gian (giây) | 56.274 | 57.051 | 56.915 |
| Rút | Gas | 384,658,548 | 425,702,748 | 393,036,228 |
| Rút | Wh CPU gốc | 0.067665 | 0.075239 | 0.041137 |
| Rút | Wh CPU sau trừ nền | 0.022913 | 0.019799 | 0.013806 |
| Rút | Thời gian (giây) | 19.056 | 21.613 | 17.356 |
| Cả luồng | Gas | 3,180,607,380 | 3,079,732,929 | 2,504,065,776 |
| Cả luồng | Wh CPU gốc | 0.247053 | 0.223541 | 0.165949 |
| Cả luồng | Wh CPU sau trừ nền | 0.055249 | 0.074984 | 0.043282 |
| Cả luồng | Thời gian (giây) | 84.182 | 76.920 | 68.088 |
| Oracle + xét | Gas | 221,222,208 | 6,407,940 | 6,712,140 |
| Oracle + xét | Wh CPU gốc | 0.035190 | 0.002537 | 0.001230 |
| Oracle + xét | Wh CPU sau trừ nền | 0.005495 | 0.000386 | 0.000126 |
| Oracle + xét | Thời gian (giây) | 12.400 | 0.917 | 0.600 |

## Dữ liệu B4

- Mua · [CSV bốn lượt](buy.csv) · [Log](buy.log)
- Rút · [CSV bốn lượt](withdraw.csv) · [Log](withdraw.log)
- Cả luồng · [CSV bốn lượt](full.csv) · [Log](full.log)
- Oracle + xét · [CSV bốn lượt](operator.csv) · [Log](operator.log)
