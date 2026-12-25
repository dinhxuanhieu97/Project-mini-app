/**
 * Điều khoản dịch vụ (cho chủ shop) và Chính sách dữ liệu (cho khách của shop). T6, S36.
 * Một nguồn cho cả Portal (trang công khai) và Mini App (trang trong app, vì Zalo cấm mở website ngoài).
 *
 * BẢN NHÁP: chưa có giá trị pháp lý cho tới khi chủ dự án hoặc luật sư duyệt.
 * Chỉ mô tả đúng điều hệ thống đang làm (đối chiếu saas-docs/03-data-model.md); đổi mã thì sửa văn bản này.
 * Thông tin người vận hành, nơi đặt máy chủ, thời hạn lưu và trả lời do chủ dự án cung cấp 25/12/2026.
 */

export interface LegalSection {
  heading: string;
  /** Mỗi phần tử là một đoạn; đoạn bắt đầu bằng "- " hiển thị thành gạch đầu dòng. */
  body: string[];
}

export interface LegalDoc {
  title: string;
  version: string;
  /** Ngày cập nhật, dạng dd/mm/yyyy. */
  updated: string;
  draft: boolean;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL_DRAFT_NOTICE = 'Bản nháp — chưa có giá trị pháp lý. Nội dung có thể thay đổi trước khi chính thức áp dụng.';

const OPERATOR = 'Đinh Xuân Hiếu';
const SUPPORT = 'xuanhieu.global@gmail.com';
const ADDRESS = '82 Thành Thái, Hòa Hưng, Hồ Chí Minh';

export const TERMS: LegalDoc = {
  title: 'Điều khoản dịch vụ',
  version: '0.2',
  updated: '25/12/2026',
  draft: true,
  intro: `Điều khoản này áp dụng giữa ${OPERATOR} ("Nền tảng") và người đăng ký tài khoản để tạo, quản lý Zalo Mini App cho cửa hàng của mình ("Chủ shop"). Đăng ký tài khoản nghĩa là bạn đồng ý với Điều khoản này và Chính sách dữ liệu.`,
  sections: [
    {
      heading: '1. Dịch vụ',
      body: [
        'Nền tảng cung cấp công cụ để Chủ shop dựng giao diện Mini App, quản lý sản phẩm, dịch vụ, tin tức, nhận đơn hàng và lịch hẹn của khách, rồi xuất bản lên Zalo.',
        'Hiện dịch vụ đang ở giai đoạn thử nghiệm với số ít cửa hàng. Nền tảng chưa cam kết thời gian hoạt động liên tục và có thể thay đổi, tạm dừng tính năng để sửa lỗi.',
        'Mini App của các cửa hàng chạy chung một ứng dụng trên Zalo. Nội dung và giao diện của Chủ shop chỉ được chọn trong các khối Nền tảng đã hỗ trợ.',
      ],
    },
    {
      heading: '2. Tài khoản và bảo mật',
      body: [
        'Bạn chịu trách nhiệm với thông tin đăng ký và mọi thao tác thực hiện bằng tài khoản của mình.',
        '- Email phải là của bạn và được xác minh; chưa xác minh thì không xuất bản được Mini App.',
        '- Bạn có thể bật xác thực 2 lớp ở trang Cài đặt. Không bắt buộc, nhưng chủ cửa hàng nên bật để tránh mất tài khoản.',
        '- Bạn tự quyết việc mời người khác vào cửa hàng và vai trò của họ (Chủ cửa hàng, Quản lý, Nhân viên), và chịu trách nhiệm với thao tác của họ.',
        '- Số cửa hàng một tài khoản được làm chủ phụ thuộc gói dịch vụ của tài khoản.',
        `Phát hiện tài khoản bị dùng trái phép thì đổi mật khẩu ngay và báo cho Nền tảng qua ${SUPPORT}.`,
      ],
    },
    {
      heading: '3. Nội dung và hàng hóa của Chủ shop',
      body: [
        'Chủ shop là người bán. Chủ shop tự chịu trách nhiệm với sản phẩm, dịch vụ, giá, khuyến mãi, hình ảnh, việc giao hàng, thực hiện lịch hẹn và chăm sóc khách.',
        'Không được đăng hàng hóa, dịch vụ cấm hoặc hạn chế kinh doanh theo pháp luật Việt Nam và quy định của Zalo; không đăng nội dung vi phạm bản quyền, lừa đảo hay gây hiểu nhầm.',
        'Nền tảng được ẩn nội dung hoặc tạm ngưng cửa hàng vi phạm. Khi cửa hàng bị tạm ngưng, Chủ shop không thao tác được và khách không mở được Mini App của cửa hàng.',
      ],
    },
    {
      heading: '4. Thanh toán của khách',
      body: [
        'Tiền khách trả (tiền mặt khi nhận hàng hoặc chuyển khoản) đi thẳng tới Chủ shop. Nền tảng không thu hộ, không giữ tiền của khách.',
        'Khi Chủ shop cài tài khoản nhận tiền, Nền tảng hiển thị mã QR chuyển khoản và đối chiếu thông báo giao dịch để đánh dấu đơn đã thanh toán. Chủ shop vẫn phải tự kiểm tra tiền đã về tài khoản.',
      ],
    },
    {
      heading: '5. Gói, Credit và tiện ích',
      body: [
        'Mỗi cửa hàng dùng một gói với các giới hạn (số sản phẩm, chi nhánh, dung lượng ảnh…). Gói hết hạn thì cửa hàng bị khóa sửa giao diện và nội dung; Mini App và việc xử lý đơn vẫn chạy.',
        'Credit là đơn vị trả tiền trong Nền tảng, 1 Credit = 1.000 đồng, dùng để mua tiện ích. Tiện ích có hiệu lực 12 tháng kể từ lúc nhận.',
        'Trong giai đoạn thử nghiệm chưa nhận nạp Credit bằng tiền thật. Chính sách hoàn tiền, hóa đơn và thuế cho Credit sẽ được công bố trước khi nhận tiền thật.',
      ],
    },
    {
      heading: '6. Dữ liệu',
      body: [
        'Dữ liệu khách của cửa hàng (họ tên, số điện thoại, địa chỉ, nội dung đơn và lịch hẹn) thuộc về Chủ shop. Chủ shop là bên quyết định mục đích sử dụng dữ liệu đó; Nền tảng lưu trữ và xử lý thay cho Chủ shop.',
        'Chủ shop chỉ dùng dữ liệu khách để xử lý đơn hàng, lịch hẹn và chăm sóc khách, không bán hay chia sẻ cho bên khác khi khách chưa đồng ý.',
        'Nền tảng không dùng dữ liệu khách của cửa hàng này cho cửa hàng khác. Chi tiết xem Chính sách dữ liệu.',
      ],
    },
    {
      heading: '7. Chấm dứt',
      body: [
        'Chủ shop có thể ngừng dùng bất cứ lúc nào và tự xóa cửa hàng trong Portal. Xóa thường thì khôi phục được trong 30 ngày, sau đó dữ liệu tự bị xóa hẳn; Chủ shop cũng có thể chọn xóa hẳn ngay. Hóa đơn và lịch sử nạp Credit được giữ theo quy định kế toán; bản sao lưu cũ (nếu có) tự hết hạn sau 14 ngày.',
        'Nền tảng có thể chấm dứt tài khoản vi phạm Điều khoản này sau khi đã báo cho Chủ shop, trừ trường hợp phải xử lý ngay theo yêu cầu của cơ quan nhà nước hoặc Zalo.',
      ],
    },
    {
      heading: '8. Giới hạn trách nhiệm',
      body: [
        'Trong giai đoạn thử nghiệm, dịch vụ được cung cấp "như hiện có". Nền tảng không chịu trách nhiệm với thiệt hại gián tiếp do gián đoạn dịch vụ, do thông tin Chủ shop nhập sai, hoặc do sự cố của Zalo, ngân hàng và nhà cung cấp email.',
      ],
    },
    {
      heading: '9. Liên hệ và thay đổi',
      body: [
        `${OPERATOR}, địa chỉ: ${ADDRESS}, email: ${SUPPORT}.`,
        'Khi thay đổi Điều khoản, Nền tảng báo trước trên Portal hoặc qua email. Tiếp tục sử dụng sau ngày áp dụng nghĩa là bạn đồng ý với nội dung mới.',
      ],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  title: 'Chính sách dữ liệu cá nhân',
  version: '0.6',
  updated: '25/12/2026',
  draft: true,
  intro:
    'Chính sách này giải thích dữ liệu cá nhân nào được thu khi bạn mua hàng, đặt lịch, gửi phản ánh hoặc tra cứu hồ sơ trong Mini App của một cửa hàng hay cơ quan, dữ liệu đó được dùng và lưu thế nào, và quyền của bạn theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP. Chính sách cũng áp dụng cho dữ liệu tài khoản của chủ cửa hàng và nhân viên trên Portal.',
  sections: [
    {
      heading: '1. Ai chịu trách nhiệm',
      body: [
        '- Cửa hàng bạn mua hàng hoặc đặt lịch là bên kiểm soát dữ liệu: quyết định dùng dữ liệu của bạn vào việc gì. Thông tin liên hệ của cửa hàng nằm ở mục "Giới thiệu cửa hàng".',
        `- ${OPERATOR} vận hành nền tảng tạo Mini App, là bên xử lý dữ liệu: lưu trữ và xử lý dữ liệu thay cho cửa hàng. Liên hệ: ${SUPPORT}.`,
      ],
    },
    {
      heading: '2. Dữ liệu được thu',
      body: [
        '- Khi đặt hàng: họ tên, số điện thoại, địa chỉ nhận hàng, ghi chú, sản phẩm, số lượng, giá và cách thanh toán.',
        '- Khi đặt lịch: họ tên, số điện thoại, dịch vụ, nhân viên, thời gian và ghi chú.',
        '- Khi gửi phản ánh, kiến nghị: họ tên, số điện thoại, chủ đề, nội dung và ảnh bạn đính kèm (tối đa 3 ảnh).',
        '- Hồ sơ hành chính (khi cơ quan dùng Tra cứu hồ sơ): cơ quan nhập mã biên nhận, tên thủ tục, ngày nhận, ngày hẹn trả, trạng thái, lời nhắn, 4 số cuối số điện thoại và có thể có tên người nộp. Nền tảng không lưu số điện thoại đầy đủ của hồ sơ.',
        '- Khi chuyển khoản: thông báo giao dịch từ ngân hàng của cửa hàng (số tiền, nội dung chuyển khoản, thời gian) để đối chiếu đơn.',
        '- Trên điện thoại của bạn: giỏ hàng và mã các đơn, lịch đã đặt, phản ánh đã gửi, tối đa 5 hồ sơ đã tra (mã, tên thủ tục và 4 số cuối) được lưu trong bộ nhớ của Mini App để bạn xem lại. Xóa dữ liệu Mini App trong Zalo là mất phần này.',
        '- Với chủ cửa hàng và nhân viên dùng Portal: email, tên, mật khẩu (chỉ lưu dạng đã mã hóa một chiều), thông tin xác thực 2 lớp, trình duyệt dùng để đăng nhập, địa chỉ IP trong nhật ký bảo mật.',
        '- Khi chủ cửa hàng hoặc nhân viên chọn đăng nhập bằng Google hoặc Facebook: tên, email và mã tài khoản do Google hoặc Facebook cung cấp, chỉ dùng để đăng nhập. Nền tảng không nhận mật khẩu Google, Facebook và không đăng bài thay bạn. Gỡ kết nối ở trang Cài đặt của Portal thì mã này bị xóa.',
        'Mini App hiện không lấy số điện thoại, tên hay ảnh từ tài khoản Zalo của bạn. Bạn tự nhập thông tin khi đặt hàng, đặt lịch hoặc gửi phản ánh.',
      ],
    },
    {
      heading: '3. Mục đích sử dụng',
      body: [
        '- Để cửa hàng xác nhận, giao hàng, thực hiện lịch hẹn và liên hệ lại với bạn về đơn hoặc lịch đó.',
        '- Để cơ quan hoặc cửa hàng xem, xử lý, trả lời phản ánh của bạn và liên hệ lại khi cần làm rõ.',
        '- Để người nộp hồ sơ tự tra trạng thái và ngày hẹn trả bằng mã biên nhận và 4 số cuối điện thoại.',
        '- Để đối chiếu tiền chuyển khoản hoặc tiền trả qua ZaloPay, MoMo với đơn.',
        '- Để chống đặt đơn, đặt lịch, gửi phản ánh rác và chống dò mã hồ sơ (giới hạn số lần gửi, số lần tra theo số điện thoại, theo mã và theo địa chỉ IP).',
        'Dữ liệu của bạn không được dùng để quảng cáo, không bán cho bên khác, và không được chia sẻ giữa các cửa hàng trên nền tảng.',
      ],
    },
    {
      heading: '4. Ai xem được dữ liệu',
      body: [
        '- Chủ cửa hàng và nhân viên của chính cửa hàng đó.',
        '- Phản ánh: thành viên của cơ quan hoặc cửa hàng nhận phản ánh xem được họ tên, số điện thoại, nội dung và ảnh; chỉ chủ và quản lý được trả lời. Trạng thái và câu trả lời hiện lại trong Mini App trên máy đã gửi, không kèm họ tên và số điện thoại. Ảnh phản ánh không có đường dẫn công khai.',
        '- Hồ sơ: thành viên của cơ quan xem được; chỉ chủ và quản lý thêm, sửa, xóa. Người tra phải nhập đúng mã biên nhận và 4 số cuối điện thoại, và chỉ thấy tên thủ tục, trạng thái, ngày nhận, ngày hẹn trả và lời nhắn; không thấy tên người nộp. Sai nhiều lần thì mã đó bị khóa tra 1 giờ.',
        '- Cửa hàng có thể bật thư báo đơn mới, lịch mới, phản ánh mới qua email của cửa hàng; thư có họ tên, sản phẩm và số điện thoại đã che bớt (thư báo phản ánh chỉ có mã phản ánh và số điện thoại đã che bớt).',
        '- Mã QR chuyển khoản được tạo bởi dịch vụ SePay (qr.sepay.vn) từ số tài khoản của cửa hàng, số tiền và mã đơn; không gửi họ tên hay số điện thoại của bạn.',
        '- Nếu bạn chọn trả qua ZaloPay hoặc MoMo: nền tảng gửi cho đúng cổng bạn chọn mã đơn và số tiền, bằng tài khoản của cửa hàng tại cổng đó; không gửi họ tên, số điện thoại, địa chỉ hay món bạn mua. Cổng xử lý khoản tiền theo chính sách của cổng.',
        '- Kỹ thuật viên của nền tảng chỉ truy cập khi cần sửa lỗi hoặc theo yêu cầu của bạn, của cửa hàng, hay của cơ quan nhà nước có thẩm quyền.',
      ],
    },
    {
      heading: '5. Lưu ở đâu và bao lâu',
      body: [
        'Dữ liệu được lưu trên máy chủ của AZDIGI tại Thành phố Hồ Chí Minh, Việt Nam. Hiện nền tảng chưa bật sao lưu tự động; khi bật, mỗi bản sao lưu được giữ 14 ngày rồi tự xóa.',
        'Đơn hàng và lịch hẹn được giữ trong thời gian cửa hàng còn dùng nền tảng, để cửa hàng tra lại khi cần. Cửa hàng bị xóa thì các dữ liệu này bị xóa hẳn sau 30 ngày, hoặc ngay nếu Chủ shop chọn. Cửa hàng còn hoạt động thì đơn và lịch cũ không tự xóa; bạn có thể yêu cầu xóa theo mục 6.',
        'Phản ánh và ảnh đính kèm được giữ như đơn hàng: trong thời gian cơ quan hoặc cửa hàng còn dùng nền tảng, bị xóa cùng cửa hàng. Bạn có thể yêu cầu xóa sớm hơn theo mục 6.',
        'Hồ sơ được giữ đến khi cơ quan xóa, hoặc bị xóa cùng cửa hàng. Cơ quan nên xóa hồ sơ đã trả kết quả khi không còn cần cho người dân tra.',
      ],
    },
    {
      heading: '6. Quyền của bạn',
      body: [
        'Bạn có quyền được biết, xem, sửa, yêu cầu xóa dữ liệu của mình, rút lại đồng ý, phản đối hoặc hạn chế việc xử lý, và khiếu nại theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP.',
        `Gửi yêu cầu cho cửa hàng (mục "Giới thiệu cửa hàng") hoặc cho nền tảng qua ${SUPPORT}, kèm số điện thoại đã dùng khi đặt hoặc gửi và mã đơn, mã lịch hoặc mã phản ánh. Yêu cầu được trả lời trong 2 ngày làm việc. Hiện việc xóa được làm thủ công.`,
        'Xóa dữ liệu của một đơn đang xử lý có thể làm cửa hàng không giao được hàng hoặc không giữ được lịch cho bạn.',
      ],
    },
    {
      heading: '7. Bảo vệ dữ liệu',
      body: [
        '- Dữ liệu của mỗi cửa hàng được tách riêng ngay trong cơ sở dữ liệu; tài khoản cửa hàng này không đọc được dữ liệu cửa hàng khác.',
        '- Kết nối được mã hóa (HTTPS). Mật khẩu chỉ lưu dạng đã mã hóa một chiều; khóa xác thực 2 lớp được mã hóa.',
        '- Chủ cửa hàng và nhân viên có thể bật xác thực 2 lớp cho tài khoản của mình.',
        'Nếu xảy ra sự cố lộ dữ liệu, nền tảng sẽ báo cho cửa hàng bị ảnh hưởng và cơ quan có thẩm quyền theo quy định.',
      ],
    },
    {
      heading: '8. Thay đổi chính sách',
      body: ['Khi thay đổi, ngày cập nhật ở đầu trang sẽ đổi theo. Thay đổi lớn về mục đích sử dụng dữ liệu sẽ được báo trước trong Mini App.'],
    },
  ],
};
