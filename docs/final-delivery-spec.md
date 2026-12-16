# IS355 · Spec và ticket bàn giao final

## F01 · Gói source và thực nghiệm

Đầu vào là nhánh tích hợp hiện tại. Gói ZIP chứa source, lockfile, README, bộ ba artifact M1 chính thức, CSV gốc, bảng, hình, manifest và log kiểm thử đã kiểm tra. Loại dữ liệu thô, khóa, cấu hình riêng, node_modules, cache và log dev. Người nhận phải tìm được lệnh, commit và phạm vi của từng kết quả từ mục lục thực nghiệm. Kiểm tra ZIP mở được, thành phần dự kiến có đủ và không có file bị loại. Bằng chứng đo lịch sử giữ nguyên ngày và commit nguồn.

## F02 · Sepolia

Triển khai nguyên contract Policy V1 lên chain 11155111 để có địa chỉ và giao dịch deploy cho cổng nộp. Người triển khai cung cấp RPC, ví Sepolia có test ETH, địa chỉ signer và oracle thử nghiệm riêng. Xác nhận chain trước khi gửi giao dịch. Lưu địa chỉ, chain ID, constructor arguments, block và hash deploy để verify source. Bằng chứng nghiệm thu gồm receipt thành công, code trên chain và trạng thái verify trên explorer. Demo mua, oracle và rút hiện dùng Hardhat local.

- **F02.1** Thêm cấu hình Sepolia riêng và lệnh deploy nhận role qua biến môi trường. Thử deploy và đối chiếu role trên Hardhat in-process.
- **F02.2** Deploy bằng ví nhóm, verify source và lưu link explorer vào bằng chứng nộp. Số giao dịch cần nộp đối chiếu với mốc final của nhóm.

## F03 · Dashboard giao dịch

Màn tổng quan đọc event từ đúng mạng và địa chỉ contract trong cấu hình DApp. Đếm event mua, xét và rút trong tối đa 1.000 block gần nhất, hiển thị phạm vi block và 10 event mới nhất. Một giao dịch batch có thể sinh nhiều event xét. Biểu đồ dùng ba số đếm cùng phạm vi với lịch sử. Có trạng thái đang tải, lỗi đọc RPC và chưa có giao dịch. Giao diện mua, oracle và rút tiếp tục hoạt động.

- **F03.1** Đọc event ở cùng block chốt, kiểm tra chain ID và code contract. Trả số đếm, hash, ID policy và phạm vi block.
- **F03.2** Hiển thị dải block, biểu đồ và bảng giao dịch khi mở dashboard. Chạy test với batch nhiều event cùng hash và trường hợp chưa có event.

## Đối chiếu cổng

Trang nộp ghi kiểm tra deploy, verify source và số giao dịch. Trạng thái cụ thể của mốc final cần đối chiếu sau đăng nhập. [Cổng Nộp tiến độ](https://itlearninghub.io.vn/courses/is355/tien-do.html) · [Hardhat 2 Verify](https://v2.hardhat.org/hardhat-runner/plugins/nomicfoundation-hardhat-verify)

## Bằng chứng hiện tại

- **F01** Gói nộp kèm mục lục kết quả, bảng gốc, manifest, biểu đồ và log kiểm thử. Bản chạy xác nhận **16 ca Solidity**, **34 ca frontend**, **9 ca Python** và build frontend thành công.
- **F02.1** Đã có lệnh deploy, kiểm tra chain và test gán role trên Hardhat. Bộ kiểm thử dùng artifact Solidity 0.8.28 đã đối chiếu với source.
- **F02.2** Đã deploy lên Sepolia và xác minh exact match trên Sourcify và Etherscan. [Biên nhận và địa chỉ](../results/sepolia-deployment.json)
- **F03.1–F03.2** Playwright đọc đúng 3 event trên Hardhat riêng: một lần mua, một lần xét và một lần rút. Unit test bao phủ một giao dịch batch sinh hai event xét và khoảng block trống.
