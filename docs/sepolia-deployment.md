# Triển khai contract ANTs lên Sepolia

Đã triển khai ngày 13/12/2026. Receipt thành công ở block `12328563`. Sourcify xác minh exact match cho cả mã tạo contract và runtime. Etherscan hiển thị mã nguồn với dấu Exact Match. [Contract trên Etherscan](https://sepolia.etherscan.io/address/0xe86fe1126d39991fb1212e180C189B03D04A7D89#code) · [Receipt](https://sepolia.etherscan.io/tx/0x60ea62ad8f0afe803c0728e6182c757a9332574166f53768845602912afaeda2) · [Sourcify](https://repo.sourcify.dev/11155111/0xe86fe1126d39991fb1212e180C189B03D04A7D89) · [Bằng chứng JSON](../results/sepolia-deployment.json)

Deployment này chứng minh triển khai và xác minh mã nguồn trên testnet. Buổi demo mua bảo hiểm và chi trả vẫn dùng Hardhat local.

Chuẩn bị RPC Sepolia, ví thử nghiệm riêng có test ETH, hai địa chỉ thử nghiệm độc lập cho quote signer và oracle, cùng Etherscan API key. Đặt các giá trị trong môi trường của terminal hoặc kho bí mật của nhóm. Không nhập khóa vào tài liệu, chat hoặc Vite.

| Biến | Nội dung |
| --- | --- |
| `SEPOLIA_RPC_URL` | URL RPC Sepolia |
| `SEPOLIA_DEPLOYER_KEY` | Khóa ví triển khai thử nghiệm |
| `SEPOLIA_QUOTE_SIGNER` | Địa chỉ công khai của dịch vụ ký quote |
| `SEPOLIA_ORACLE` | Địa chỉ công khai của oracle |
| `ETHERSCAN_API_KEY` | API key cho bước verify |

Từ gốc repo, chạy trong PowerShell. Nếu đã nhận hash deploy nhưng lệnh dừng khi chờ xác nhận, tra hash trước khi gửi lần nữa.

```powershell
npm.cmd --prefix blockchain ci
Push-Location blockchain
npx.cmd hardhat run scripts/deploy_sepolia.js --network sepolia
# Thay CONTRACT_ADDRESS bằng address trong output.
npx.cmd hardhat verify --network sepolia CONTRACT_ADDRESS $env:SEPOLIA_QUOTE_SIGNER $env:SEPOLIA_ORACLE
Pop-Location
```

Lưu output công khai gồm chain ID, địa chỉ, block, hash deploy và link Etherscan. Mở link kiểm tra receipt thành công và mục Contract hiển thị mã nguồn đã xác minh. Ghi thêm hash giao dịch nếu mốc nộp yêu cầu. Script triển khai contract và gán role. Luồng mua và chi trả của bản demo chạy riêng trên Hardhat local. [Cổng nộp](https://itlearninghub.io.vn/courses/is355/tien-do.html) · [Hardhat Verify](https://v2.hardhat.org/hardhat-runner/plugins/nomicfoundation-hardhat-verify)
