# 05 — Bàn giao báo cáo và slide IS355 · ANTs

## Việc nhờ teammate làm

Bản này nằm trên nhánh review của repo nhóm. Bắt đầu từ [hướng dẫn demo local](../../../local-policy-demo.md) để dựng lại giao dịch và chụp hình cho báo cáo/slide.

> Nhờ bạn dùng báo cáo Overleaf và deck Week 5 của nhóm để làm bản final. Gửi lại PDF tối đa 15 trang theo bản LaTeX Week 5 của nhóm, ZIP source LaTeX và PPTX có thể sửa. Dùng sườn, bảng số liệu và nguồn bên dưới. Phần đánh dấu **CHỜ** cần đầu ra từ người phụ trách trước khi chốt. Nếu một thử nghiệm vẫn chưa chạy lúc xuất PDF, ghi rõ trạng thái vào cả báo cáo lẫn slide.

**Nhóm ANTs · Q4H648 · IS355 · Mức 4 Research.** Đề tài đăng ký là *Blockchain-Based Parametric Flight Delay Insurance Supported by Historical Aviation Data Analysis*. Thành viên gồm Phạm Quốc Anh (20521077, trưởng nhóm), Trương Mạnh Nguyên (23521065) và Trần Lê Minh Thùy (23521560).

Workflow Pha 1 ghi **nộp bản final trước 14/12/2026**, **phản biện 18/12/2026**. Trưởng nhóm xác nhận giờ đóng cổng. Khi nhóm đóng gói, dùng release mới và giữ tag `v1.0-report` để đối chiếu bản Week 5. Nguồn LaTeX của Nguyên đã được ghép từ `68cba3d`. Bản slide mới có **11 trang tính cả bìa**, trong giới hạn **12 slide**. [Nguồn LaTeX](../../../../report/main.tex) · [Bản slide](../../../../report/Q4H648_ANTs_IS355_Final_Slides.pptx)

## Ba mục cần chốt trước khi đóng gói

**Phân công đợt final.** Thùy kiêm phần frontend/Web3 và demo của Quốc Anh. Thùy phụ trách DApp, diễn tập MetaMask với báo giá M1, ghi lại hash mua và rút, chuẩn bị video 5–10 phút và phần slide tương ứng. Nguyên cung cấp bộ M1, hình graph và bảng kết quả ML. Quốc Anh vẫn là trưởng nhóm và hỗ trợ xác nhận cổng nộp khi cần.

| Ưu tiên | Mục | Trạng thái đã kiểm tra ngày 13/12/2026 | Việc cần làm và dấu hiệu hoàn tất |
| --- | --- | --- | --- |
| Gấp | **Sepolia** | Đã deploy Policy V1 lên Sepolia, block 12.328.563. Etherscan và Sourcify xác minh exact match. Trạng thái bắt buộc của ô Sepolia ở mốc final chưa được xác nhận sau đăng nhập. | Nếu cổng yêu cầu, dùng địa chỉ contract và hash deploy từ [trang Etherscan](https://sepolia.etherscan.io/address/0xe86fe1126d39991fb1212e180C189B03D04A7D89#code). Luồng mua và chi trả dùng Hardhat local. [Cổng Nộp tiến độ](https://itlearninghub.io.vn/courses/is355/tien-do.html) |
| Gấp | **Source code GitHub** | Nhánh tích hợp local `codex/ants-policy-v1-demo` có bản `c6ca763` gồm M1, batch B2 và số liệu T10. Nhánh bàn giao trong repo `tlmthuy/flight-delay-insurance-blockchain-project` đang ở `ceeb4ed`. Workflow Pha 1 ghi repo `AdeptCodee/LAB5-BlockChain`. | **Thùy phối hợp với Nguyên** xác nhận URL repo nộp, rồi đồng bộ bản tích hợp lên repo đã chốt. Xong khi người khác mở đúng link, thấy bộ ba artifact M1, code B2, CSV T10 và chạy được theo README. Ghi URL và commit dùng để nộp vào PDF/slide. [Nhánh bàn giao](https://github.com/tlmthuy/flight-delay-insurance-blockchain-project/tree/codex/ants-policy-v1-demo) · [Repo trong workflow](https://github.com/AdeptCodee/LAB5-BlockChain) |
| Bổ sung điểm | **Dashboard Analytics** | DApp có bảng Hoạt động blockchain đọc ba nhóm event mua, xét và rút trong tối đa 1.000 block. Playwright đã đối chiếu được ba event trên Hardhat local. Kết quả graph và benchmark nằm trong bộ kết quả. | **Thùy** phụ trách phần analytics trên DApp và demo. **Nguyên** cung cấp hình graph và bảng kết quả ML để đưa vào báo cáo, slide và demo. Khi demo, chọn Tải hoạt động và đối chiếu hash trong bảng với receipt trên đúng mạng. [Mục DApp và Dashboard](https://itlearninghub.io.vn/courses/is355/project-lab.html#thanh-phan-bat-buoc) |

## Yêu cầu cần đối chiếu

| Nguồn | Chuyển thành việc cần làm |
| --- | --- |
| Project Lab | Nhóm giao đủ **source code, báo cáo PDF, slide, video demo 5–10 phút và README**. Báo cáo có bảy phần theo sườn dưới. README phải có cài đặt, cấu hình, deploy, chạy DApp, chạy AI và kịch bản demo. |
| Track A và mức Research | Có blockchain, smart contract, DApp, dữ liệu/ML, graph, security và thực nghiệm. Rubric Track A lần lượt là phân tích 10, lý thuyết/nghiên cứu 10, contract/blockchain 20, Data/AI 15, DApp 15, test/bảo mật 10, báo cáo 10, demo/thuyết trình 10. |
| Góp ý giảng viên lưu trong repo | Thêm bảng input/output, sơ đồ phân ranh on-chain/off-chain, mô hình tin cậy oracle và tối thiểu ba bài bình duyệt về bảo hiểm tham số blockchain, oracle và dự đoán trễ chuyến. Phần bảo mật trình bày rủi ro, tình huống phát sinh và biện pháp cho ít nhất ba rủi ro. |
| Workflow Pha 1 | Dùng Solidity/Hardhat local hiện có, hoàn chỉnh số liệu Week 5, diễn tập ba kịch bản và đồng bộ PDF với PPTX. Source LaTeX ZIP và file nộp đóng gói theo workflow nhóm. Các hướng mở rộng như Sepolia, dữ liệu mới và nhiều oracle đưa vào thảo luận nếu cần. |

Đối chiếu trực tiếp với Project Lab ngày **13/12/2026**. Giới hạn 15 trang và ZIP LaTeX lấy từ workflow nhóm. Project Lab không nêu mẫu trình bày cố định cho PDF hoặc slide. Project Lab mục 11 yêu cầu báo cáo PDF và slide bảo vệ. [Project Lab §11](https://itlearninghub.io.vn/courses/is355/project-lab.html#san-pham-nop) · [Phân công và giao phẩm](../../../team-allocation.md) · [Góp ý giảng viên](../../../lecturer-feedback.md)

### Checklist theo Project Lab

| Mục | Bằng chứng cần có trong gói nộp | Trạng thái đối chiếu |
| --- | --- | --- |
| 04 · Blockchain, Smart Contract | Deployment và receipt/event thật trên EVM. Lập bảng hàm nghiệp vụ, quyền gọi, event, validation đầu vào, số dư và trạng thái. | Có contract và bằng chứng local. Bổ sung ảnh/receipt từ lượt demo bằng MetaMask. [§04](https://itlearninghub.io.vn/courses/is355/project-lab.html#thanh-phan-bat-buoc) |
| 04–05 · Data, AI/ML, DApp | Ít nhất một phân tích dữ liệu có kết quả. Data card ghi nguồn, số mẫu, thuộc tính, tiền xử lý, mô hình và metric. Giao diện có thao tác tương tác. Khi trình bày, chỉ rõ màn hình nào có KPI, biểu đồ, giao dịch và dự đoán rủi ro theo chức năng đã triển khai. Ghi cách tạo lịch bay local, quote mẫu và kết quả mock oracle. | Có DApp, phân tích gas/giao dịch và số liệu T1/T2/T7 trên Flights 2015. **CHỜ** bằng chứng quay luồng mua và rút bằng báo giá M1 qua MetaMask. [§04](https://itlearninghub.io.vn/courses/is355/project-lab.html#thanh-phan-bat-buoc) · [§05](https://itlearninghub.io.vn/courses/is355/project-lab.html#yeu-cau-du-lieu) |
| 06–07 · Kiến trúc và quy trình | Sơ đồ nối người dùng → DApp → Web3/signer → contract/chain và nhánh AI. Thể hiện use case, user flow, schema, compile/test/deploy, pipeline train/evaluate và kiểm thử tích hợp. Khi dùng dự đoán để định phí, mô tả đường đi từ đầu ra mô hình qua signer EIP-712 đến phần contract xác minh, kèm bằng chứng của lần chạy. | CLI đã ký quote từ bộ M1 huấn luyện trên Flights 2015. Playwright đã mua, xử lý và rút thành công trên Hardhat riêng. **CHỜ** diễn tập bằng MetaMask extension. [Bằng chứng tích hợp](../../../final-integration-review.md) · [§06](https://itlearninghub.io.vn/courses/is355/project-lab.html#kien-truc) · [§07](https://itlearninghub.io.vn/courses/is355/project-lab.html#quy-trinh) |
| 08–10 · Kiểm thử, hiệu năng, bảo mật | Ca test có input/expected/actual; bao phủ mua đúng/sai, quyền gọi và chi trả đủ/thiếu điều kiện. Chọn metric phù hợp cho contract, DApp và AI theo số đã đo. Có ít nhất ba rủi ro với tình huống và biện pháp. | Có T3/T4, T5 gas, T6 latency local, kiểm tra DApp và bảng metric AI. [§08](https://itlearninghub.io.vn/courses/is355/project-lab.html#kiem-thu) · [§09](https://itlearninghub.io.vn/courses/is355/project-lab.html#hieu-nang) · [§10](https://itlearninghub.io.vn/courses/is355/project-lab.html#bao-mat) |
| 11–12 · Gói nộp và báo cáo | Có đủ repo source (contract, frontend, thành phần backend/signer, AI/ML, scripts), PDF 7 chương, slide, video 5–10 phút và README đủ lệnh tái lập. Phần tham chiếu mã nguồn ghi tác giả, license và phần nhóm tự làm. Quy định môn cấm nộp bài làm của sinh viên khác. | Sườn và nguồn đã có. Demo, PDF, PPTX, video và README phải được kiểm tra trên bản thực tế trước khi đánh dấu hoàn tất. [§11](https://itlearninghub.io.vn/courses/is355/project-lab.html#san-pham-nop) · [§12](https://itlearninghub.io.vn/courses/is355/project-lab.html#cau-truc-bao-cao) |
| 13–14 · Bảo vệ | Chạy trực tiếp theo trình tự bên dưới, kiểm tra transaction trên chain, cho xem AI và kết quả. Chuẩn bị trả lời theo năm nhóm câu hỏi. | **CHỜ** diễn tập trực tiếp trên máy bảo vệ. [§13](https://itlearninghub.io.vn/courses/is355/project-lab.html#demo) · [§14](https://itlearninghub.io.vn/courses/is355/project-lab.html#cau-hoi-bao-ve) |
| 15–17 · Track A, mức 4 và mức tối thiểu | Nối bài toán thực tế, blockchain, contract, thử nghiệm triển khai, giao diện, dữ liệu và đánh giá. Mức 4 còn cần AI, graph, bảo mật và đánh giá thực nghiệm. | Giữ Track A theo mức đăng ký. Đã có kết quả ML và thí nghiệm graph; demo tích hợp M1 còn chờ diễn tập. [§15](https://itlearninghub.io.vn/courses/is355/project-lab.html#tieu-chi) · [§16](https://itlearninghub.io.vn/courses/is355/project-lab.html#muc-do) · [§17](https://itlearninghub.io.vn/courses/is355/project-lab.html#toi-thieu) |

Cổng final cũng yêu cầu tỉ lệ đóng góp từng thành viên và cam kết bài làm. [Cổng Nộp tiến độ IS355](https://itlearninghub.io.vn/courses/is355/tien-do.html)

## Context để viết đúng hệ thống

- **Bài toán.** Hành khách chọn chuyến, xem phí và mua bằng ví. Nếu chuyến bị hủy hoặc đến trễ từ **120 phút**, policy đủ điều kiện nhận **0,01 ETH thử nghiệm**. Chuyến chuyển hướng mà không bị hủy đóng không chi trả. Khi chưa có kết quả hợp lệ, policy giữ `Active` và quỹ tiếp tục dự trữ. Hạn mua là **trước** giờ khởi hành dự kiến 24 giờ. [Policy V1](../../../insurance-policy-v1.md)
- **Luồng tích hợp.** Pipeline Python xử lý Flights 2015. Thành phần signer ký báo giá EIP-712 off-chain. DApp React/TypeScript và ethers dùng MetaMask gọi `buyPolicy` trên Hardhat local, chain ID 31337. Oracle mô phỏng được cấp quyền gọi `recordResult`. Sau `settlePolicy`, ví mua gọi `withdrawPayout` nếu đủ điều kiện. Dùng sơ đồ có mũi tên riêng cho dữ liệu lịch sử, báo giá và kết quả bay. [Kiến trúc hệ thống](../../../architecture.md) · [Hướng dẫn demo](../../../local-policy-demo.md) · [Giao diện tích hợp](../../../../shared/integration-v1.md)
- **Giải thích chữ ký.** Contract kiểm tra signer, domain gồm chain và địa chỉ contract, người mua, chuyến, phí, payout, nonce và hạn hiệu lực. Dùng `--m1` khi ký để lấy xác suất và phí từ mô hình đã huấn luyện. Chế độ quote mẫu dùng xác suất minh họa và phí cố định **0,0005 ETH**. [Đặc tả tích hợp](../../../../shared/integration-v1.md) · [Hướng dẫn tái hiện](../../../local-policy-demo.md)
- **Phương pháp dữ liệu.** Dùng US DOT/BTS Flights 2015. Nhãn là hủy hoặc đến trễ từ 120 phút theo Policy V1. Trình bày M0 là baseline xác suất có smoothing, M1 là Logistic Regression, và ablation M1 so với M1 + graph trên cùng split theo thời gian (train tháng 1–8, validation tháng 9, test tháng 10–12). Graph có nút là sân bay, cạnh có hướng theo tuyến, trọng số là số chuyến; tính PageRank/weighted degree trên train. Chỉ dùng đặc trưng có sẵn tại lúc báo giá. Trình bày phí và giả định mô phỏng quỹ riêng với chỉ số mô hình. [Risk README](../../../../risk/README.md) · [Dataset đã đăng ký](https://www.kaggle.com/datasets/usdot/flight-delays)
- **Nguồn kế thừa.** FlySure là tham chiếu thiết kế contract theo MIT. Prashant-4527 là tham chiếu pipeline, có nhãn và cách xử lý hủy/chuyển hướng khác Policy V1. Dùng bảng kế thừa để xác định phần ANTs xây dựng và ghi nguồn tương ứng. [FlySure](https://github.com/y4hyya/FlySure/tree/d0b9b1d7a9d52f66ad12fba1cf5492a5e3ff8f1e) · [Pipeline tham chiếu](https://github.com/Prashant-4527/flight-delay-prediction) · [Ghi chú phương pháp](../../../risk-methods-review.md)

## Sườn báo cáo PDF · mục tiêu 15 trang cả tài liệu tham khảo

| Phần | Trang dự kiến | Viết gì và chèn gì |
| --- | ---: | --- |
| 1. Giới thiệu | 1 | Tên đề tài, abstract, bối cảnh trễ/hủy và lý do chọn đề tài. Nêu mục tiêu, phạm vi nguyên mẫu, đối tượng và câu hỏi nghiên cứu. Giải thích blockchain giúp kiểm tra điều khoản, trạng thái và giao dịch chi trả, còn kết quả chuyến bay đến từ oracle. |
| 2. Cơ sở lý thuyết và nghiên cứu liên quan | 2 | Giải thích bảo hiểm tham số và quỹ trong DeFi, Ethereum, smart contract, Web3, oracle, xác suất và calibration. Bảng related work theo điều kiện chi trả, nguồn kết quả, định phí, quản lý quỹ và giới hạn. Dẫn ba bài bình duyệt và ghi Etherisc/AXA là ví dụ thực tế. |
| 3. Phân tích bài toán | 2 | Viết problem statement, quy trình nghiệp vụ và vai trò hành khách, signer, oracle, quản lý quỹ. Có use case và luồng chuẩn/ngoại lệ. Bảng input/output có flight ID, ngày/giờ bay, địa chỉ người mua, báo giá/chi trả → policy ID, phí, payout, trạng thái và tx hash. Liệt kê yêu cầu chức năng theo Policy V1 và yêu cầu phi chức năng về bảo mật, hiệu năng, tái lập. |
| 4. Thiết kế hệ thống | 2 | Sơ đồ tổng thể, kiến trúc DApp/Web3, contract, dữ liệu và AI. Chèn lifecycle policy và sơ đồ đường đi từ dữ liệu gốc đến feature, model, báo giá và contract. Giải thích schema, dự trữ, khoản đã ghi có, bước rút tiền và ranh giới tin cậy. |
| 5. Xây dựng hệ thống | 2 | Stack/version, contract và hàm chính, các bước compile/deploy local, vai trò signer và Web3 khi xử lý quote và giao dịch. Mô tả thu thập, làm sạch, nhãn, feature, temporal split, huấn luyện M0/M1, graph ablation và backtest. Chèn ảnh DApp ghi rõ loại bằng chứng. |
| 6. Thực nghiệm, đánh giá và bảo mật | 4 | Bảng test input/kỳ vọng/thực tế, receipt và event của giao dịch, gas B0/B1 có môi trường và số lần chạy, đánh giá thời gian tích hợp T6. Chèn ML/graph/quỹ theo đầu ra, ghi trạng thái các phép đo còn thiếu. Phân tích ba rủi ro ở bảng dưới. Tách gas units khỏi chi phí tính theo gas price giả định. |
| 7. Kết luận và hướng phát triển | 1 | Nêu kết luận theo số đo, giới hạn của dữ liệu cũ và oracle đơn, bằng chứng trên local, hướng xác thực nguồn bay và mở rộng thực nghiệm. |
| Tài liệu tham khảo | 1 | `references.bib`, license và trích nguồn hình/bảng/mã dùng lại. Ưu tiên bảng gốc và hình PDF vector từ bộ kết quả. |

### Bằng chứng đưa vào chương 6

| Hạng mục | Có thể điền ngay | Nguồn |
| --- | --- | --- |
| T3/T4 · chức năng và bảo mật | **29/29 vector kiểm thử**, trong đó T4 ghi **16/16 vector**. Lấy vài dòng input/kỳ vọng/thực tế từ raw CSV, gồm mua hợp lệ, mua quá hạn, oracle sai quyền và rút trùng. | [Raw T3/T4](../../../../results/raw/T3_T4_tests.csv) · [Bảng T4](../../../../results/tables/Tab_T4_security_vectors.csv) |
| T5 · gas | Cùng source Solidity 0.8.28, EVM Cancun, Hardhat, **30 lần/hàm/build**. Deploy **3.888.147 → 2.411.320 gas (−37,98%)**. `buyPolicy` B1 trung bình **214.619 gas**, SD **3.121 gas**, giảm **2,90%** so với B0. | [Bảng B0/B1](../../../../results/tables/Tab_T5-01_b0_vs_b1.csv) · [Hình gas](../../../../results/figures/Fig_T5-01_gas_b0_vs_b1.pdf) |
| Điện năng và CO₂ | Thực nghiệm bổ sung dùng cùng workload Hardhat B0/B1, so với điện nền máy rảnh. Trích bảng điện năng và CO₂ từ tài liệu thực nghiệm. Ghi nguồn hệ số điện lưới, phạm vi máy thử và giới hạn so sánh. | [Phương pháp và kết quả CO₂](../../../co2-benchmark.md) |
| B2 · Xử lý theo lô | Có lợi về gas settlement từ 2 policy cùng chuyến. Ca 30 policy trễ 120 phút giảm từ 30 còn 3 giao dịch và giảm 61,86% gas ở bước này. Bốn cặp đo trên Hardhat local sau review cho CO₂ quy đổi sau trừ nền trung bình 28,18 → 5,34 mg trên mỗi 30.000 lần xét policy, giảm 81,06%. Dùng bảng T10 và ghi phạm vi máy thử. | [Kết quả B1/B2](../../../batch-settlement-benchmark.md) |
| T6 · tích hợp Week 5 | **6/6 lượt chạy lại**, 3 kịch bản, **7/7 trường khớp** trên Hardhat local. Thời gian trong T6 là thời gian replay local. | [Bảng T6](../../../../results/tables/Tab_T6-01_e2e.csv) · [Manifest kết quả](../../../../results/RESULTS_MANIFEST.csv) |
| DApp sau Week 5 | Playwright qua provider thử nghiệm gửi giao dịch lên Hardhat local, đạt `Paid`, tải lại vẫn hiện policy đúng ví. Có kiểm tra JSON sai, sai ví và từ chối xác nhận. Ảnh giao diện có thể dùng ngay. **CHỜ** ảnh hộp xác nhận MetaMask extension và receipt của buổi quay. | [Hướng dẫn chạy DApp và thu lại ảnh/receipt](../../../local-policy-demo.md) |
| T1/T2/T7 · ML, graph, quỹ | Đã có kết quả Final. M0 có Brier thấp hơn M1; graph giảm nhẹ Brier của M1. T7 có bảng phí, chi, loss ratio và giả định quỹ. | [Handoff của Nguyên](../../../final-risk.md) · [Data card](../../../../risk/data/audit.md) · [Manifest](../../../../results/RESULTS_MANIFEST.csv) |

### Bảng bảo mật để đưa vào báo cáo

| Rủi ro | Tình huống và tác động | Biện pháp và giới hạn |
| --- | --- | --- |
| Oracle sai quyền hoặc báo sai | Kết quả sai có thể làm policy đóng sai hoặc ghi có sai. | Contract giới hạn tài khoản ghi kết quả và chặn kết quả lặp. Đưa test `NotOracle`. Oracle được cấp quyền vẫn có thể nhập dữ liệu sai. Bản demo tin cậy một operator, owner có thể thu hồi quyền. |
| Phát lại hoặc sửa báo giá | Báo giá cũ hoặc báo giá của ví/chuyến khác có thể dẫn tới mua ngoài điều khoản nếu được chấp nhận. | EIP-712 ràng buộc domain và điều khoản, contract kiểm tra deadline/nonce/người mua. Dẫn test từ bảng T4. Hạn mua và giới hạn một policy theo ví/chuyến giúp giảm lựa chọn bất lợi. |
| Chi trả lặp | Rút lặp hoặc gọi lồng trong lúc chuyển ETH có thể làm quỹ mất tiền. | Tách ghi có và rút, cập nhật trạng thái trước khi chuyển ETH và bảo vệ reentrancy. Dẫn test rút lặp và kiểm tra quỹ, ghi rõ kết quả thực sự được test. |

### Ba nguồn học thuật để đưa vào bibliography

- Với cơ chế bảo hiểm tham số và quỹ ký quỹ trên Ethereum, dùng Goffard và Loisel, *Collaborative and Parametric Insurance on the Ethereum Blockchain*. Cambridge ghi công bố online ngày 07/11/2025. Lấy metadata từ trang nhà xuất bản. [Cambridge University Press](https://www.cambridge.org/core/journals/astin-bulletin-journal-of-the-iaa/article/abs/collaborative-and-parametric-insurance-on-the-ethereum-blockchain/3370B52F68FB52707D9B0F8F838B4A4C)
- Với mô hình tin cậy và dữ liệu ngoài chuỗi, dùng Eskandari và cộng sự, *SoK: Oracles from the Ground Truth to Market Manipulation*, ACM AFT 2021. [DOI ACM](https://doi.org/10.1145/3479722.3480994)
- Với dự đoán trễ theo hiệu ứng sân bay và mạng bay, dùng *Generation and prediction of flight delays in air transport*. Giải thích khác biệt về dữ liệu, mục tiêu dự đoán và nhãn của ANTs. [IET Intelligent Transport Systems](https://doi.org/10.1049/itr2.12057)

## Sườn tham khảo · tối đa 12 slide tính cả bìa

| # | Slide | Nội dung trên màn hình | Người trình bày đề xuất |
| --- | --- | --- | --- |
| 1 | ANTs · Bảo hiểm tham số cho chuyến bay | Tên đề tài, mã nhóm, tên ba thành viên. | Thùy |
| 2 | Bài toán và điều khoản Policy V1 | Một chuyến minh họa, hạn mua 24 giờ, hủy hoặc trễ đến từ 120 phút, quyền lợi 0,01 ETH thử nghiệm. | Thùy |
| 3 | Từ báo giá đến nhận bồi thường | Sơ đồ gồm DApp/MetaMask, ML/signer, contract, mock oracle. Chỉ rõ bên nào tạo quote, ai ký giao dịch mua, ai báo kết quả. | Thùy |
| 4 | Smart contract và quỹ dự trữ | Sơ đồ trạng thái. Mua và dự trữ, oracle báo, settle và rút. Ghi nhánh chờ dữ liệu và nhánh không chi. | Thùy |
| 5 | Flights 2015 và mô hình | Timeline tách tập; nhãn Policy V1; M0, M1, M1 + graph và chỉ số so sánh. | Nguyên |
| 6 | Kết quả ML, graph và quỹ | Dùng bảng/hình T1/T2/T7 từ Nguyên. Ghi rõ các giả định và giới hạn của backtest. | Nguyên |
| 7 | Gas, điện năng và kiểm thử | Biểu đồ gas B0/B1, bảng CO₂ từ điện năng trên Hardhat local, 29/29 vector T3/T4 và 6/6 replay T6. | Thùy |
| 8 | Rủi ro và kiểm soát | Oracle sai quyền, quote replay, chi trả lặp; một dòng giới hạn oracle. | Thùy |
| 9 | Demo MetaMask | Ảnh quote và giao dịch trên local, nút Mua và receipt, sau đó settlement và rút. Dùng ảnh giao dịch từ buổi quay. | Thùy |
| 10 | Kết quả, giới hạn và tái lập | Kết luận theo evidence, giới hạn dữ liệu/oracle/mạng local và link repo, README, release khi có. | Cả nhóm |

### Kịch bản để slide 9 khớp video

1. **Luồng thành công.** Chọn chuyến, nạp quote hợp lệ, bấm **Mua bảo hiểm**, xác nhận trong MetaMask, lưu tx hash mua và policy ID. Mock oracle báo trễ từ 120 phút, chạy settle, dùng ví mua rút và ghi receipt hoặc trạng thái `Paid`.
2. **Chặn mua quá hạn.** Dùng fixture hoặc điều chỉnh thời gian local để vượt hạn mua. Chụp kết quả contract trả `PurchaseClosed`. Ảnh nút bị vô hiệu hóa chỉ minh họa hành vi UI.
3. **Chặn thao tác trái quyền.** Trình diễn ví ngoài oracle bị `NotOracle` hoặc giao dịch rút lần hai bị chặn. Chèn log/ảnh có lỗi tương ứng.

**Video 5–10 phút** đi theo **Problem → Solution → Smart Contract → DApp → AI → Demo**. Dành phần lớn thời gian cho giao dịch và một đoạn cho Data/AI. Trình bày trạng thái thực nghiệm thực tế.

**Khi bảo vệ**, diễn tập riêng theo trình tự **bài toán → kiến trúc → Smart Contract → DApp → giao dịch MetaMask → kiểm tra receipt/event/trạng thái trên chain → demo AI → hiển thị kết quả**. Cài đúng phiên bản scikit-learn và chạy lệnh ký quote với `--m1` trên máy demo trước buổi bảo vệ. Nếu cần dùng quote mẫu dự phòng, ghi rõ phí và xác suất minh họa. [Project Lab §13](https://itlearninghub.io.vn/courses/is355/project-lab.html#demo)

Mỗi người chuẩn bị câu trả lời theo năm nhóm. **Blockchain:** vì sao cần chain và dữ liệu nào nằm on-chain. **Contract:** ai được gọi từng hàm, kiểm soát quyền ra sao. **AI:** dữ liệu nào, vì sao chọn thuật toán và metric, cách kiểm tra overfitting. **Hệ thống:** AI chạy ở đâu, DApp làm gì khi RPC hoặc giao dịch lỗi. **Nghiên cứu:** phần nhóm đóng góp, đã so sánh được gì và giới hạn lớn nhất. [Project Lab §14](https://itlearninghub.io.vn/courses/is355/project-lab.html#cau-hoi-bao-ve)

## Bàn giao đầu vào và kiểm tra bản xuất

| Người | Gửi cho teammate | Tiêu chí có thể dùng |
| --- | --- | --- |
| Thùy / DApp và demo | Ảnh quote, xác nhận MetaMask, tx mua, trạng thái sau rút; nội dung Web3 và kết luận | Có chú thích mạng local, tài khoản demo, bước thực hiện và mức bằng chứng. Chỉ đưa địa chỉ công khai và tx hash lên hình. |
| Nguyên | Data card, output T1/T2/T7, biểu đồ, lệnh và cấu hình | Số liệu khớp raw CSV, có split, đơn vị, giả định, định nghĩa metric và nguồn. Nếu chưa xong, ghi trạng thái theo từng thử nghiệm. |
| Thùy / người làm contract | ABI và lifecycle, bảng security, bảng gas, kết quả 3 demo, mô tả mô hình tin cậy | Tên hàm/event đúng code, số liệu khớp manifest, giải thích giới hạn oracle và phân biệt nguồn kế thừa. |
| Teammate tổng hợp | PDF, ZIP LaTeX và PPTX sửa được | PDF compile đủ hình/citation và ≤15 trang. PPTX mở được, caption/cỡ chữ rõ khi trình chiếu. Giá trị và kết luận thống nhất giữa hai file. |

- Tên file đề xuất là `Q4H648_ANTs_IS355_Final_Report.pdf`, `Q4H648_ANTs_IS355_Final_LaTeX.zip` và `Q4H648_ANTs_IS355_Final_Slides.pptx`.
- Các link tương đối trỏ vào repo. Ảnh DApp, log Playwright và ảnh MetaMask của buổi quay gửi kèm riêng cho người tổng hợp khi có.
- Trước khi đóng gói, đối chiếu CODE/README theo đúng bản demo và thêm video 5–10 phút. Phần công bố release và nộp cổng do nhóm thực hiện.
