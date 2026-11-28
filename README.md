# Hướng dẫn dự án xác nhận chuyển khoản học phí

> Bản README dành cho GitHub đã bỏ các link Form, Sheet và Apps Script của tài khoản cá nhân. Chủ dự án chia sẻ các link này riêng.

Tài liệu này dành cho người mới chưa từng dùng Google Apps Script. Làm theo từng bước để mở bộ demo, tạo bản sao cho dự án khác, cấu hình mã, cài trigger và chạy thử.

> **Đây là bản demo.** Cấu hình ngân hàng hiện tại là dữ liệu mẫu. Không chuyển tiền thật, không nhập dữ liệu cá nhân thật và không tải biên lai thật.

## 1. Dự án làm gì?

Luồng hoạt động:

1. Học viên gửi **Form đăng ký**.
2. Nếu chọn hình thức **Bản mềm**, Apps Script tạo mã chuyển khoản, tính tiền, ghi kết quả vào Sheet và gửi email có QR mẫu.
3. Học viên gửi **Form minh chứng** với mã đã nhận và ảnh thử.
4. Apps Script tìm mã trong Sheet, so sánh các khóa học và ghi kết quả đối soát.
5. Thủ quỹ kiểm tra giao dịch thực tế rồi mới duyệt. Script **không kết nối ngân hàng để tự xác nhận tiền đã vào**.

Nếu chọn **Miễn phí**, script ghi trạng thái **Học miễn phí** và không gửi email thanh toán.

## 2. Tệp và link của bộ demo

### Tệp trong thư mục

- **Code.gs**: mã xử lý đăng ký, tạo QR/email, và đối chiếu minh chứng.
- **appsscript.json**: cấu hình runtime V8 và múi giờ Việt Nam.
- **README.md**: tài liệu này.

### Link demo hiện tại

- Form đăng ký (link được chia sẻ riêng)
- Form nộp minh chứng (link được chia sẻ riêng)
- Google Sheet quản lý (link được chia sẻ riêng)
- Apps Script (link được chia sẻ riêng)
- Trang Trình kích hoạt (link được chia sẻ riêng)

Các link trên dành cho bộ demo hiện tại. Form minh chứng dùng câu hỏi tải tệp nên người gửi cần đăng nhập Google; tệp tải lên được lưu trong Drive của chủ sở hữu Form.

**Quyền truy cập:** Sheet demo hiện được đặt quyền Editor cho người có link. Người có link có thể sửa hoặc xóa dữ liệu và sửa mã Apps Script gắn với Sheet. Chỉ dùng cấu hình này cho demo bằng dữ liệu giả. Trước khi dùng thật, hãy giới hạn quyền Sheet và dự án Apps Script cho người quản lý tin cậy; người điền Form không cần quyền sửa Sheet.

## 3. Những gì cần có trước khi chạy

- Một tài khoản Google có quyền chỉnh sửa Sheet, Forms và dự án Apps Script.
- Hai Form được liên kết phản hồi với **cùng một Google Sheet**.
- Hai tab phản hồi có tên chính xác là **Sheet_DangKy** và **Sheet_MinhChung**.
- Mã nguồn đã lưu trong Apps Script.
- Bốn Script Properties đã được tạo.
- Hai trigger đã xuất hiện trong trang **Trình kích hoạt**.
- Dữ liệu demo giả và một ảnh minh họa không chứa thông tin riêng tư.

Nếu chưa thấy hai trigger trong danh sách, hãy cài theo mục 7. Chỉ liên kết Form với Sheet thì Apps Script chưa tự chạy.

## 4. Cấu trúc dữ liệu bắt buộc

Mã nguồn đọc dữ liệu theo vị trí cột. Hàng 1 là tiêu đề, phản hồi đầu tiên bắt đầu ở hàng 2. Đừng chèn cột vào giữa các trường nếu chưa sửa **CONFIG** trong Code.gs.

### Tab Sheet_DangKy

| Cột | Nội dung |
|---|---|
| A | Timestamp |
| B | Họ và tên |
| C | Email |
| D | MSSV |
| E | SĐT |
| F | Hình thức học: Bản mềm hoặc Miễn phí |
| G | Khóa học đăng ký |
| H | Mã chuyển khoản — script ghi |
| I | Số khóa — script ghi |
| J | Tổng tiền — script ghi |
| K | Trạng thái thanh toán — script ghi |
| L | Link ảnh minh chứng — script ghi |

### Tab Sheet_MinhChung

| Cột | Nội dung |
|---|---|
| A | Timestamp |
| B | Mã chuyển khoản |
| C | MSSV / SĐT |
| D | Khóa học đã chuyển khoản |
| E | Link ảnh minh chứng do Form ghi |
| F | Ghi chú đối soát — script ghi |

### Câu hỏi và lựa chọn Form

**Form đăng ký** cần đổ về cột A:G theo thứ tự:

1. Họ và tên
2. Email
3. MSSV
4. SĐT
5. Hình thức học — lựa chọn **Bản mềm**, **Miễn phí**
6. Khóa học đăng ký — checkbox, ví dụ **Khóa Python**, **Khóa AI**, **Khóa Excel**

**Form minh chứng** cần đổ về cột A:E theo thứ tự:

1. Mã chuyển khoản
2. MSSV / SĐT
3. Khóa học đã chuyển khoản
4. Ảnh minh chứng — loại câu hỏi **Tải tệp lên**

Tên khóa học ở hai Form cần có cùng nội dung để được coi là khớp. Script bỏ dấu tiếng Việt, chuẩn hóa khoảng trắng và không phụ thuộc thứ tự chọn; nhưng các từ trong tên khóa vẫn cần tương ứng.

## 5. Mở bộ demo hiện tại

1. Mở link Form đăng ký (link được chia sẻ riêng) hoặc Form minh chứng (link được chia sẻ riêng).
2. Mở link Google Sheet (link được chia sẻ riêng) để xem hai tab phản hồi.
3. Mở Apps Script (link được chia sẻ riêng) để xem mã.
4. Trước khi gửi Form, vào trang **Trình kích hoạt** và kiểm tra có hai trigger hay chưa. Nếu chưa có, làm theo mục 7.

Không bấm **Chạy** trực tiếp trên hàm **xuLyDangKy** hoặc **xuLyMinhChung** trong Apps Script để thử. Hai hàm cần sự kiện gửi Form có dòng dữ liệu; hãy thử bằng cách gửi Form thật với dữ liệu giả.

## 6. Tạo một bộ Form và Sheet mới

Nếu muốn dùng tool cho một lớp học hoặc dự án khác:

1. Tạo Google Sheet mới.
2. Tạo hai tab và đặt tên lần lượt **Sheet_DangKy**, **Sheet_MinhChung**.
3. Tạo hai Form theo cấu trúc tại mục 4.
4. Trong từng Form, mở tab **Câu trả lời** → chọn biểu tượng liên kết Google Sheets → chọn **bảng tính hiện có** và trỏ cả hai Form về cùng Sheet mới.
5. Kiểm tra thứ tự cột sau khi gửi một phản hồi thử; nếu Google tạo tab phản hồi với tên khác, đổi tên tab chính xác.
6. Mở Sheet mới → **Tiện ích mở rộng → Apps Script**.
7. Trong danh sách **Tệp**, mở Code.gs hoặc Mã.gs, thay mã mặc định bằng toàn bộ nội dung Code.gs trong bộ này, rồi bấm **Lưu**.
8. Nếu thay đổi thứ tự cột, tên tab, giá khóa học hoặc quy tắc nghiệp vụ, chỉnh **CONFIG** và các hằng số tương ứng trong mã.
9. Tạo lại Script Properties và trigger cho dự án mới theo mục 7 và 8.

Script Properties thuộc từng dự án Apps Script nên không tự chuyển khi sao chép code. Trigger cũng cần được cài cho Sheet mới.

## 7. Cài hai trigger bằng giao diện tiếng Việt

Trigger làm cho hàm tự chạy khi có người gửi Form.

1. Mở Apps Script, chọn biểu tượng đồng hồ **Trình kích hoạt** ở thanh bên trái.
2. Bấm **Thêm lần kích hoạt**.
3. Cài trigger thứ nhất:
   - **Chọn hàm sẽ chạy:** **xuLyDangKy**
   - **Chọn hoạt động triển khai sẽ chạy:** **Phần đầu**
   - **Chọn nguồn sự kiện:** **Từ bảng tính**
   - **Chọn loại sự kiện:** **Đang gửi biểu mẫu**
   - **Chọn thời điểm bạn muốn nhận thông báo:** nên chọn **Thông báo cho tôi ngay lập tức** khi đang demo
   - Bấm **Lưu**
4. Nếu Google hỏi quyền, chọn tài khoản quản lý dự án, xem các quyền được yêu cầu rồi chấp thuận để script truy cập Sheet và gửi email.
5. Bấm **Thêm lần kích hoạt** lần nữa và cài trigger thứ hai giống trên, chỉ đổi hàm thành **xuLyMinhChung**.
6. Quay lại trang **Trình kích hoạt**. Cần thấy một dòng cho mỗi hàm.

Cả hai trigger là trigger của **bảng tính**. Khi một Form gửi phản hồi vào workbook, trigger có thể được gọi; code tự kiểm tra tên tab và bỏ qua tab không thuộc hàm đó. Trigger chạy bằng tài khoản đã tạo nó, nên tài khoản này cần quyền phù hợp và phải còn hoạt động.

## 8. Cấu hình Script Properties

Script Properties chứa cấu hình mà code đọc lúc chạy. Không nhập số tài khoản thật vào Code.gs, README hoặc ảnh chụp báo cáo.

1. Trong Apps Script, bấm biểu tượng bánh răng **Cài đặt dự án**.
2. Tìm mục **Thuộc tính tập lệnh**.
3. Bấm **Thêm thuộc tính tập lệnh** và thêm đủ các khóa:

| Tên thuộc tính | Giá trị cần nhập |
|---|---|
| BANK_ID | Mã ngân hàng được VietQR hỗ trợ |
| ACCOUNT_NO | Số tài khoản được phép dùng để nhận tiền |
| ACCOUNT_NAME | Tên chủ tài khoản |
| LINK_FORM_MINH_CHUNG | Link trả lời Form minh chứng mới, bắt đầu bằng HTTPS |

4. Bấm **Lưu thuộc tính tập lệnh**.

Tài khoản ngân hàng cần được người hoặc đơn vị có quyền sử dụng xác nhận. Không gửi số tài khoản hay ảnh QR thật trong chat công khai. URL tạo ảnh QR của code dùng dịch vụ VietQR và chứa mã ngân hàng, số tài khoản, số tiền, nội dung chuyển khoản và tên tài khoản.

Trong bộ demo hiện tại, cấu hình ngân hàng là **giá trị mẫu**; QR không dùng để thanh toán. Khi tạo một dự án Apps Script mới, hãy nhập lại các thuộc tính trong dự án mới.

Nếu học phí mỗi khóa thay đổi, sửa **PRICE_PER_COURSE** trong Code.gs. Giá hiện tại trong code là 69.000 đồng mỗi khóa.

## 9. Chạy kịch bản demo

Dùng tên, MSSV và SĐT giả. Để kiểm tra email, dùng một địa chỉ email bạn được phép sử dụng và có thể mở. Với Form minh chứng, chỉ tải ảnh thử không chứa thông tin cá nhân. Không thực hiện chuyển khoản thật.

### A. Thử đăng ký trả phí

1. Gửi Form đăng ký.
2. Nhập dữ liệu giả, chọn **Bản mềm**, chọn **Khóa Python** và **Khóa AI**.
3. Gửi Form.
4. Trong Sheet_DangKy, kiểm tra cùng dòng:
   - Cột H có mã dạng **SDT26-MSSV-XXX**
   - Cột I bằng **2**
   - Cột J bằng **138000**
   - Cột K thành **Chờ thanh toán** nếu email được gửi thành công
5. Kiểm tra email đã nhập trong Form. QR trong email là QR mẫu, không chuyển tiền.

Nếu chọn một khóa, tổng tiền dự kiến là 69.000 đồng.

### B. Thử đăng ký miễn phí

1. Gửi một phản hồi khác ở Form đăng ký với dữ liệu giả.
2. Chọn **Miễn phí**.
3. Kiểm tra cột K ghi **Học miễn phí**; không có email yêu cầu thanh toán.

### C. Thử mã không tồn tại

1. Gửi Form minh chứng với mã giả không có ở cột H, ví dụ **SDT26-99999999-Z9Q**.
2. Tải lên ảnh thử để Form nhận đủ phản hồi.
3. Kiểm tra dòng mới ở Sheet_MinhChung: cột F ghi **Lỗi: Không tìm thấy mã chuyển khoản** và dòng tô đỏ nhạt.

### D. Thử mã đúng nhưng khóa học sai

1. Dùng một mã có thật trong cột H của Sheet_DangKy.
2. Trong Form minh chứng, chọn một khóa học khác với đăng ký; tải ảnh thử.
3. Kỳ vọng: cột F ghi **Cảnh báo: Khóa học nộp bill khác với đăng ký ban đầu**, dòng tô vàng; Sheet_DangKy chuyển sang **Cần kiểm tra lại khóa học**.

### E. Thử khớp hoàn toàn

1. Tạo một đăng ký trả phí mới và sao chép mã từ cột H.
2. Gửi Form minh chứng với đúng mã và đúng toàn bộ khóa học đã đăng ký; tải ảnh thử.
3. Kỳ vọng: cột F ghi **Đã khớp mã - Chờ Thủ quỹ duyệt**, dòng tô xanh; Sheet_DangKy ghi **Chờ Thủ quỹ duyệt** và có link ảnh ở cột L.

Dùng mã đăng ký riêng cho mỗi ca kiểm thử để kết quả ca trước không làm thay đổi trạng thái của ca sau.

## 10. Lỗi thường gặp

### Cột F báo không tìm thấy mã chuyển khoản

- So mã ở cột B của Sheet_MinhChung với cột H của Sheet_DangKy.
- Nếu cột H còn trống, kiểm tra trigger **xuLyDangKy**, hình thức học ở cột F, Script Properties và mục **Lượt thực thi** trong Apps Script.
- Nếu mã chỉ được tạo sau khi Form minh chứng đã gửi, gửi lại Form minh chứng sau khi mã xuất hiện. Trigger chỉ chạy khi có phản hồi mới.
- Nếu cột H có mã nhưng vẫn lỗi, kiểm tra hai tab có cùng nằm trong workbook mà trigger đang nghe hay không.

### Không có email

- Chọn **Bản mềm**; lựa chọn **Miễn phí** không gửi email.
- Kiểm tra địa chỉ email, thư rác, trạng thái cột K và **Lượt thực thi**.
- Lần đầu chạy cần cấp quyền gửi email cho tài khoản cài trigger.
- Đăng ký thiếu email, MSSV hoặc khóa học sẽ được ghi lỗi thay vì gửi.

### Cột F cảnh báo sai khóa học

Mã đã tìm thấy nhưng danh sách khóa học ở Form minh chứng khác với đăng ký. Chọn lại đúng danh sách khóa học; mỗi danh sách phải giống nội dung đăng ký ban đầu.

### Không tải được ảnh minh chứng

Câu hỏi tải tệp của Google Forms yêu cầu người gửi đăng nhập Google. Dùng ảnh thử hợp lệ và xem cột E của Sheet_MinhChung có link tệp hay không.

### Trigger báo lỗi

Mở Apps Script → **Lượt thực thi** để đọc lỗi. Kiểm tra tên tab, thứ tự cột, Script Properties và quyền của tài khoản tạo trigger.

## 11. Trước khi dùng thật

- Đổi Sheet từ quyền Editor công khai sang quyền chỉ dành cho người quản lý.
- Chỉ cấp quyền chỉnh sửa Apps Script cho người tin cậy.
- Nhờ người phụ trách tài khoản nhập và xác nhận thông tin nhận tiền trong Script Properties.
- Kiểm tra lại học phí, tên khóa, email, QR, Form minh chứng và quyền Drive.
- Chạy trước bằng dữ liệu giả; chỉ đưa Form cho học viên sau khi người phụ trách duyệt toàn bộ luồng.

Tool chỉ tạo hướng dẫn chuyển khoản và đối chiếu mã/khóa học với link minh chứng. Thủ quỹ vẫn phải kiểm tra giao dịch ngân hàng trước khi xác nhận đã thanh toán.

## 12. Tài liệu tham khảo

- [Google Apps Script: Installable triggers](https://developers.google.com/apps-script/guides/triggers/installable)
- [Google Apps Script: Event objects](https://developers.google.com/apps-script/guides/triggers/events)
- [Google Apps Script: Properties Service](https://developers.google.com/apps-script/guides/properties?hl=vi)
- [VietQR: QR động](https://www.vietqr.io/qr-dong)


