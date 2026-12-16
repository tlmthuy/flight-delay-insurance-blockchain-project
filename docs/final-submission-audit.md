# Đối chiếu hồ sơ ANTs Q4H648 với Project Lab

Đọc trang Project Lab và trang hướng dẫn báo cáo qua video ngày 16/12/2026. Track A, mức Research. Đây là điểm ước lượng từ báo cáo, slide và chứng cứ kỹ thuật trong repo. Người chấm quyết định điểm cuối.

| Hạng mục Track A | Tối đa | Ước lượng | Bằng chứng và phần còn yếu |
| --- | ---: | ---: | --- |
| Phân tích bài toán | 10 | 9 | Ch. 1 và 3 có lý do dùng blockchain, vai trò, use case, luồng, điều kiện và yêu cầu F/N. Phạm vi vận hành là nguyên mẫu. |
| Lý thuyết và nghiên cứu | 10 | 8 | Ch. 2 đối chiếu bảo hiểm tham số, oracle, DeFi và mô hình. Kết quả chỉ áp dụng cho cấu hình và dữ liệu đã đo. |
| Smart contract và blockchain | 20 | 18 | Ch. 4–6 có state, dự trữ, phân quyền, chữ ký, event, giao dịch local và bằng chứng Sepolia exact match. Luồng mua đến rút có bằng chứng trên Hardhat. |
| Data, AI và graph | 15 | 13 | Ch. 5–6 có Flights 2015, tiền xử lý, split thời gian, baseline, M1, calibration, ablation graph, pool replay và quote M1. Tổng quát ngoài năm 2015 chưa được đo. |
| DApp và tương tác | 15 | 13 | Ch. 4 có sơ đồ DApp/Web3 riêng. Ch. 5–6 có kết nối ví, quote, mua, oracle, rút, ảnh dashboard, KPI theo event và bằng chứng khôi phục trạng thái. Bằng chứng browser dùng ví thử nghiệm inject. |
| Kiểm thử và bảo mật | 10 | 9 | Ch. 6 có input, expected, observed và ba rủi ro kèm tình huống và biện pháp. Repo giữ CSV T3/T4 và bằng chứng test frontend/ML. |
| Báo cáo | 10 | 9 | Đủ bảy chương, hệ thống/DApp/contract/data/AI, benchmark và hạn chế. Bảng chính giữ B0–B3, phụ lục có B3a. Link video cần bổ sung trước khi nộp. |
| Demo và thuyết trình | 10 | Chưa chấm | Deck tiếng Anh 12 slide. Chưa có video cuối và link Google Drive để kiểm tra nội dung, thời lượng và quyền xem. |
| **Tổng phần có bằng chứng** | **90** | **79** | Điểm tạm tính, chưa cộng phần demo. |

## Các mục bắt buộc và bàn giao

- Blockchain thực tế: Solidity, local EVM, receipt, event và Sepolia. Bằng chứng Sepolia xác nhận triển khai và kiểm chứng source. Demo cả luồng chạy trên Hardhat với kết quả mô phỏng.
- Contract: nghiệp vụ, quyền, validation và event đều có trong Ch. 4–6. PDF có luồng kiến trúc tổng thể và sơ đồ DApp/Web3. Python tạo quote ký EIP-712. Contract xác minh người ký và điều khoản. Oracle cung cấp kết quả qua giao dịch riêng.
- Dữ liệu và Research: có dự đoán, graph analytics, kiểm thử bảo mật và thực nghiệm. Điện CPU và CO₂ có mô tả biên đo và giới hạn. T22 có p thô và Holm cho tám phép so sánh đã chốt.
- Hồ sơ: source, README, PDF, LaTeX và slide đã chuẩn bị. Nộp PDF kèm LaTeX trên Moodle và chèn URL video xem được vào PDF. Mốc Bài cuối của cổng tiến độ có thể dùng để gửi thêm link.
- Trước khi nộp: quay video 5–10 phút theo luồng Problem → Solution → Smart Contract → DApp → AI → Demo. Tải lên Google Drive, cấp quyền xem cho giảng viên, chèn link vào PDF rồi kiểm tra bằng tài khoản có quyền xem. Đối chiếu các trường nộp sau đăng nhập.
- Trang Project Lab không nêu trần số trang báo cáo. Bản PDF hiện dài 15 trang, đạt mục tiêu nội bộ tính cả tài liệu tham khảo. Deck dùng giới hạn 12 slide đã chốt.

[Project Lab](https://itlearninghub.io.vn/courses/is355/project-lab.html) · [Hướng dẫn video](https://itlearninghub.io.vn/courses/is355/lich-bao-ve.html)
