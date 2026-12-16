# Ma trận B2, B3 và B3A

Mỗi ô B3A là trung bình bốn lượt 120 chuyến. B2 và B3 cơ sở lấy từ T20 cho mua, rút, cả luồng và T19 cho oracle + xét. So sánh điện giữa các đợt ở mức mô tả.

| Phạm vi | Chỉ số | B2 cũ | B3 cũ | B3A |
| --- | --- | ---: | ---: | ---: |
| Mua | Gas | 2,574,725,571 | 2,647,622,808 | 2,361,535,296 |
| Mua | Wh CPU gốc | 0.184564 | 0.197400 | 0.182612 |
| Mua | Wh CPU sau trừ nền | 0.048162 | 0.055403 | 0.046640 |
| Mua | Thời gian (giây) | 56.274 | 57.051 | 74.742 |
| Rút | Gas | 384,658,548 | 425,702,748 | 409,212,708 |
| Rút | Wh CPU gốc | 0.067665 | 0.075239 | 0.053271 |
| Rút | Wh CPU sau trừ nền | 0.022913 | 0.019799 | 0.015034 |
| Rút | Thời gian (giây) | 19.056 | 21.613 | 22.825 |
| Cả luồng | Gas | 3,180,607,380 | 3,079,732,929 | 2,777,424,588 |
| Cả luồng | Wh CPU gốc | 0.247053 | 0.223541 | 0.239946 |
| Cả luồng | Wh CPU sau trừ nền | 0.055249 | 0.074984 | 0.056018 |
| Cả luồng | Thời gian (giây) | 84.182 | 76.920 | 107.911 |
| Oracle + xét | Gas | 221,222,208 | 6,407,940 | 6,712,140 |
| Oracle + xét | Wh CPU gốc | 0.035190 | 0.002537 | 0.001019 |
| Oracle + xét | Wh CPU sau trừ nền | 0.005495 | 0.000386 | 0.000163 |
| Oracle + xét | Thời gian (giây) | 12.400 | 0.917 | 0.528 |

## P-value cho điện CPU sau trừ nền

Kiểm định dấu chính xác hai phía trên chênh lệch từng cặp B2/B3. T20 là pilot với bốn cặp mỗi phạm vi. B3A được đo riêng nên các ô p-value cho B3A để trống bằng dấu gạch ngang.

| Phạm vi | B3 thấp hơn B2 | p-value B2/B3 | p-value B2/B3A | p-value B3/B3A |
| --- | ---: | ---: | ---: | ---: |
| Mua | 1/4 | 0.625 | — | — |
| Rút | 2/4 | 1 | — | — |
| Cả luồng | 2/4 | 1 | — | — |
| Oracle + xét | 26/30 | 5.9476122e-05 | — | — |

Gas được trình bày theo tổng gasUsed của các receipt trên fixture đã chạy. Kết quả p-value trong bảng này áp dụng cho điện CPU.

## Điện CPU B3A qua bốn lượt

| Phạm vi | Thấp nhất (Wh) | Cao nhất (Wh) | Dữ liệu |
| --- | ---: | ---: | --- |
| Mua | 0.030389 | 0.078702 | [CSV](buy.csv) |
| Rút | 0.007411 | 0.025439 | [CSV](withdraw.csv) |
| Cả luồng | 0.037021 | 0.085741 | [CSV](full.csv) |
| Oracle + xét | 0.000068 | 0.000220 | [CSV](operator.csv) |

Trong pilot cùng 800 lượt mua, B3A giảm 399,788 gas so với B3 tối ưu, tương đương 499.74 gas trên mỗi hợp đồng. [Pilot gas](../B3A_pilot/gas.csv) · [Phương pháp](../B3A_pilot/protocol.md)
