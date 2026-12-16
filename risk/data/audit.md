# Data Card • ANTs IS355 • 13/12/2026

## Nguồn và kiểm tra

Nguyên dùng [US DOT Flight Delays and Cancellations 2015 trên Kaggle](https://www.kaggle.com/datasets/usdot/flight-delays) và [BTS On-Time Reporting Carrier 10/2015](https://transtats.bts.gov/PREZIP/On_Time_Reporting_Carrier_On_Time_Performance_1987_present_2015_10.zip), tải ngày 13/12/2026. Bản gốc và mô hình nằm ngoài Git. Lệnh tái lập trong [README §4.4](../../README.md).

| File | SHA-256 |
|---|---|
| kaggle.zip | `112a41f4e1a5300f570fb0eec5ba5fd11965bcdf67be9431179bb011f3493c14` |
| flights.csv | `afa4e42188b113dd69427a3fbd00a4b6979c6235c866f963c2899d18a3403a83` |
| bts_oct.zip | `4f689e7b9e6410bcfd5ab91235e57523087e53ef4952d7261d1f164f244f08f7` |
| L_AIRPORT_ID.csv | `d9ea0fa6ee17bf0f9acbb697e664e4d78a9933c0c9876f837b407f30bd6c47ea` |

Kaggle có 5.819.079 dòng, 31 cột, 592.406.591 byte. Trước khi chia tập, ghép cả hai cặp OriginAirportID/Origin và DestAirportID/Dest của BTS để tạo 307 ánh xạ duy nhất. Tháng 10 có 486.165 dòng dùng mã số ở cả hai đầu. Toàn bộ đã đổi sang IATA, không loại dòng nào. Bảng tra chỉ dùng thông tin định danh sân bay.

## Nhãn và chia tập

Policy V1 chi trả khi hủy hoặc đến trễ ít nhất 120 phút trên chuyến không chuyển hướng. Có 89.884 chuyến hủy, 15.187 chuyến chuyển hướng không hủy được gán 0, không thiếu ARRIVAL_DELAY trong phần còn lại. Tổng cộng 206.140 nhãn dương.

| Tập | Tháng | Chuyến | Dương | Tỷ lệ |
|---|---|---:|---:|---:|
| Train | 1–8 | 3.920.766 | 158.341 | 4,039% |
| Validation | 9 | 464.946 | 7.510 | 1,615% |
| Test | 10–12 | 1.433.367 | 40.289 | 2,811% |

M1 dùng tháng, ngày, thứ, hãng, sân bay đi và đến, giờ khởi hành theo lịch, thời lượng dự kiến và khoảng cách. Danh sách cấm gồm 18 trường hậu nghiệm trong `risk/src/policy_v1.py`. Không dùng cờ mã số làm đặc trưng. Mã hóa, điền thiếu, chuẩn hóa và đồ thị chỉ học trên tập train tương ứng. Các tháng validation và test chưa xuất hiện khi fit nên OneHotEncoder bỏ qua tín hiệu tháng mới. Dữ liệu một năm tại Mỹ không đủ để khẳng định phí phù hợp với chuyến bay năm 2026.

Môi trường chạy thực tế gồm Python 3.11.9, pandas 3.1.2, numpy 2.4.6, scikit-learn 1.9.1, scipy 1.17.1 và networkx 3.6.1. Xem [audit](../../results/raw/AuditReport.json) và [split manifest](../../results/raw/split_manifest.json).
