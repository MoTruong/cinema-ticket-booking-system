import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { MAX_SELECTED_SEATS } from '@/contexts/booking-reducer';
import { cn } from '@/lib/utils';

// shortcut: draft modelled on major VN cinemas' terms and checked against the current booking rules;
// refund amount/timing, late arrival, combo pickup and the contact channel are PO/BA decisions to confirm
const EFFECTIVE_DATE = '25/12/2026';

interface PolicyDoc {
  id: string;
  title: string;
  intro: string;
  articles: { title: string; clauses: string[] }[];
}

const DOCS: PolicyDoc[] = [
  {
    id: 'dieu-khoan-dich-vu',
    title: 'Điều khoản dịch vụ',
    intro:
      'Điều khoản này điều chỉnh việc Khách hàng truy cập và sử dụng website đặt vé của Aura Cinema. Bằng việc tạo tài khoản hoặc đặt vé, Khách hàng xác nhận đã đọc, hiểu và đồng ý với Điều khoản này cùng các chính sách khác trên trang.',
    articles: [
      {
        title: 'Giải thích từ ngữ',
        clauses: [
          '“Aura Cinema”, “chúng tôi”: đơn vị vận hành hệ thống rạp chiếu phim và website đặt vé Aura Cinema.',
          '“Khách hàng”: cá nhân sử dụng website, gồm thành viên có tài khoản và khách đặt vé không đăng nhập.',
          '“Đơn đặt vé”: yêu cầu mua vé cho một suất chiếu, gồm các ghế đã chọn và sản phẩm bắp nước (nếu có), được định danh bằng mã đặt vé.',
          '“Vé điện tử”: mã QR cấp cho từng ghế của Đơn đặt vé đã thanh toán thành công, dùng để vào phòng chiếu.',
        ],
      },
      {
        title: 'Tài khoản thành viên',
        clauses: [
          'Khách hàng cung cấp thông tin đăng ký chính xác, đầy đủ và cập nhật khi có thay đổi. Email đăng ký cần được xác thực để nhận vé và các thông báo quan trọng.',
          'Mỗi tài khoản chỉ dành cho một cá nhân. Khách hàng tự bảo mật mật khẩu và chịu trách nhiệm với mọi giao dịch phát sinh từ tài khoản của mình.',
          'Khi phát hiện tài khoản bị truy cập trái phép, Khách hàng cần đổi mật khẩu ngay và thông báo cho Aura Cinema.',
          'Aura Cinema có quyền tạm khóa hoặc chấm dứt tài khoản cung cấp thông tin sai lệch, giữ ghế hàng loạt không nhằm mục đích mua vé hoặc có dấu hiệu gian lận.',
        ],
      },
      {
        title: 'Quy định sử dụng website',
        clauses: [
          'Không sử dụng công cụ tự động, can thiệp hệ thống hoặc khai thác lỗi để giữ ghế, đặt vé hay truy cập dữ liệu của người khác.',
          'Không mua vé nhằm mục đích bán lại với giá cao hơn giá niêm yết.',
          'Hình ảnh, poster, trailer và nhãn hiệu trên website thuộc quyền sở hữu của Aura Cinema hoặc đối tác. Không sao chép, sử dụng cho mục đích thương mại khi chưa được chấp thuận bằng văn bản.',
        ],
      },
      {
        title: 'Nội quy rạp chiếu',
        clauses: [
          'Phim được phân loại theo pháp luật về điện ảnh: P – phổ biến cho mọi lứa tuổi; K – khán giả dưới 13 tuổi xem cùng cha mẹ hoặc người giám hộ; T13, T16, T18 – dành cho khán giả từ đủ 13, 16, 18 tuổi trở lên.',
          'Với phim K, T13, T16, T18, nhân viên có quyền yêu cầu xuất trình giấy tờ tùy thân có ảnh và ngày sinh, và từ chối phục vụ nếu khán giả không đáp ứng độ tuổi. Trường hợp này không được hoàn tiền.',
          'Trẻ em dưới 13 tuổi không xem suất chiếu kết thúc sau 22:00; trẻ em dưới 16 tuổi không xem suất chiếu kết thúc sau 23:00.',
          'Nghiêm cấm quay phim, chụp ảnh, ghi âm nội dung phim dưới mọi hình thức. Người vi phạm sẽ được mời ra khỏi phòng chiếu và có thể bị xử lý theo pháp luật về sở hữu trí tuệ.',
          'Không mang đồ ăn, thức uống từ bên ngoài vào phòng chiếu; không hút thuốc (kể cả thuốc lá điện tử), không sử dụng đồ uống có cồn, chất kích thích và không mang theo vật nuôi.',
          'Khách hàng giữ trật tự, để điện thoại ở chế độ im lặng và ngồi đúng ghế ghi trên vé. Thời gian vào trễ sau giờ chiếu không được bù hay hoàn tiền.',
        ],
      },
      {
        title: 'Giới hạn trách nhiệm và bất khả kháng',
        clauses: [
          'Aura Cinema nỗ lực bảo đảm thông tin phim, suất chiếu và giá vé chính xác, nhưng có thể điều chỉnh khi nhà phát hành thay đổi hoặc phát sinh sự cố kỹ thuật.',
          'Aura Cinema không chịu trách nhiệm với thiệt hại phát sinh do Khách hàng cung cấp sai thông tin liên hệ hoặc tự để lộ mã vé, mật khẩu.',
          'Khi suất chiếu không thể diễn ra vì lỗi của Aura Cinema hoặc sự kiện bất khả kháng (thiên tai, dịch bệnh, sự cố điện diện rộng, quyết định của cơ quan nhà nước…), chúng tôi sẽ thông báo sớm nhất có thể và hoàn tiền hoặc đổi suất chiếu cho Khách hàng.',
        ],
      },
      {
        title: 'Luật áp dụng và sửa đổi',
        clauses: [
          'Điều khoản này được giải thích và điều chỉnh theo pháp luật Việt Nam.',
          'Tranh chấp phát sinh được ưu tiên giải quyết bằng thương lượng. Nếu không đạt được thỏa thuận trong 30 ngày, mỗi bên có quyền đưa tranh chấp ra Tòa án nhân dân có thẩm quyền.',
          'Aura Cinema có thể cập nhật Điều khoản này. Bản cập nhật có hiệu lực từ ngày được ghi ở đầu trang; thay đổi quan trọng sẽ được thông báo tới thành viên qua email.',
        ],
      },
    ],
  },
  {
    id: 'chinh-sach-bao-mat',
    title: 'Chính sách bảo mật',
    intro:
      'Aura Cinema tôn trọng quyền riêng tư của Khách hàng. Chính sách này cho biết chúng tôi thu thập dữ liệu cá nhân nào, sử dụng vào mục đích gì và Khách hàng có những quyền gì, phù hợp với quy định pháp luật Việt Nam về bảo vệ dữ liệu cá nhân.',
    articles: [
      {
        title: 'Dữ liệu được thu thập',
        clauses: [
          'Khi đăng ký tài khoản: họ tên, email, số điện thoại, giới tính, ngày sinh và mật khẩu.',
          'Khi đặt vé không đăng nhập: họ tên, email và số điện thoại để gửi vé và tra cứu đơn.',
          'Khi giao dịch: suất chiếu, ghế, sản phẩm đã mua, giá trị đơn, trạng thái thanh toán và thời điểm soát vé.',
          'Dữ liệu kỹ thuật: cookie duy trì phiên đăng nhập và nhật ký hệ thống phục vụ bảo mật, xử lý sự cố.',
          'Aura Cinema không lưu số thẻ thanh toán. Thông tin thẻ được nhập và xử lý trực tiếp tại cổng thanh toán của đối tác.',
        ],
      },
      {
        title: 'Mục đích sử dụng',
        clauses: [
          'Tạo và quản lý tài khoản, xác thực email, hỗ trợ đặt lại mật khẩu.',
          'Xử lý Đơn đặt vé, gửi vé điện tử và xác nhận giao dịch qua email.',
          'Soát vé tại rạp, giải quyết yêu cầu hỗ trợ và khiếu nại của Khách hàng.',
          'Phát hiện, ngăn chặn gian lận và bảo đảm an toàn hệ thống.',
          'Thực hiện nghĩa vụ theo yêu cầu của cơ quan nhà nước có thẩm quyền.',
          'Chúng tôi không sử dụng dữ liệu cá nhân cho mục đích quảng cáo khi chưa có sự đồng ý riêng của Khách hàng.',
        ],
      },
      {
        title: 'Chia sẻ dữ liệu',
        clauses: [
          'Aura Cinema không bán, cho thuê hay trao đổi dữ liệu cá nhân của Khách hàng.',
          'Dữ liệu chỉ được chia sẻ trong phạm vi cần thiết với: đối tác thanh toán để xử lý giao dịch; nhà cung cấp dịch vụ email và hạ tầng máy chủ để vận hành hệ thống; cơ quan nhà nước khi pháp luật yêu cầu. Các bên nhận dữ liệu có nghĩa vụ bảo mật theo thỏa thuận với Aura Cinema.',
          'Nhân viên rạp chỉ được xem thông tin cần thiết để soát vé và hỗ trợ Khách hàng.',
        ],
      },
      {
        title: 'Lưu trữ và bảo vệ dữ liệu',
        clauses: [
          'Mật khẩu được mã hóa một chiều; không ai, kể cả nhân viên Aura Cinema, có thể xem mật khẩu của Khách hàng.',
          'Dữ liệu truyền giữa trình duyệt và máy chủ được mã hóa. Phiên đăng nhập dùng cookie bảo mật mà mã script trên trang không đọc được.',
          'Dữ liệu tài khoản được lưu trong thời gian tài khoản còn hoạt động. Dữ liệu giao dịch được lưu theo thời hạn pháp luật về kế toán, thuế quy định.',
          'Khi xảy ra sự cố lộ lọt dữ liệu, Aura Cinema sẽ thông báo cho Khách hàng bị ảnh hưởng và cơ quan có thẩm quyền theo quy định.',
        ],
      },
      {
        title: 'Quyền của Khách hàng',
        clauses: [
          'Xem và chỉnh sửa thông tin cá nhân tại trang Tài khoản.',
          'Yêu cầu cung cấp bản sao, hạn chế xử lý hoặc xóa dữ liệu cá nhân, trừ dữ liệu phải lưu giữ theo quy định pháp luật.',
          'Rút lại sự đồng ý xử lý dữ liệu. Việc rút đồng ý không ảnh hưởng tới các xử lý đã thực hiện trước đó, nhưng có thể khiến chúng tôi không tiếp tục cung cấp được một số dịch vụ.',
          'Khiếu nại về việc xử lý dữ liệu cá nhân qua kênh liên hệ ở cuối trang.',
        ],
      },
      {
        title: 'Cookie',
        clauses: [
          'Website chỉ sử dụng cookie thiết yếu để duy trì phiên đăng nhập. Chúng tôi không sử dụng cookie quảng cáo hay cookie theo dõi của bên thứ ba.',
        ],
      },
    ],
  },
  {
    id: 'dieu-khoan-dat-ve',
    title: 'Điều khoản đặt vé',
    intro: 'Áp dụng cho mọi Đơn đặt vé trực tuyến trên website Aura Cinema.',
    articles: [
      {
        title: 'Chọn ghế và giữ ghế',
        clauses: [
          `Mỗi Đơn đặt vé được chọn tối đa ${MAX_SELECTED_SEATS} ghế trong cùng một suất chiếu. Ghế đôi được tính là 2 ghế và phải đặt nguyên cặp.`,
          'Hệ thống không cho phép để trống một ghế lẻ xen giữa các ghế đã chọn hoặc ghế đã bán, nhằm tránh lãng phí chỗ ngồi.',
          'Sau khi Khách hàng bấm “Xác nhận chỗ ngồi”, ghế được giữ riêng cho Khách hàng trong 10 phút.',
          'Hết 10 phút mà chưa thanh toán thành công, ghế tự động được trả lại cho khách khác và đơn hết hiệu lực. Khách hàng cần chọn lại ghế; ghế đã chọn trước đó có thể không còn trống.',
        ],
      },
      {
        title: 'Giá vé và thanh toán',
        clauses: [
          'Giá vé phụ thuộc loại ghế (thường, VIP, đôi) và suất chiếu. Số tiền hiển thị ở bước thanh toán là số tiền cuối cùng Khách hàng phải trả.',
          'Phương thức thanh toán: thẻ tín dụng/ghi nợ, thẻ ATM/tài khoản ngân hàng hoặc quét mã QR.',
          'Thanh toán phải hoàn tất trong thời gian giữ ghế. Đơn đặt vé chỉ được xác nhận khi thanh toán thành công.',
          'Nếu tài khoản đã bị trừ tiền nhưng không nhận được vé, Khách hàng liên hệ Aura Cinema kèm mã đặt vé. Giao dịch không thành công sẽ được hoàn lại theo thời gian xử lý của ngân hàng hoặc đối tác thanh toán.',
        ],
      },
      {
        title: 'Vé điện tử và soát vé',
        clauses: [
          'Sau khi thanh toán thành công, vé điện tử (mã QR cho từng ghế) được gửi tới email của Khách hàng. Thành viên xem lại vé trong mục Lịch sử đặt vé; khách không đăng nhập tra cứu bằng mã đặt vé tại trang Tra cứu vé.',
          'Không nhận được email sau 15 phút, Khách hàng vui lòng kiểm tra hộp thư rác hoặc tra cứu vé trên website.',
          'Khách hàng xuất trình mã QR tại cửa phòng chiếu. Vé chỉ có giá trị cho đúng suất chiếu, phòng chiếu và ghế ghi trên vé.',
          'Mỗi mã QR chỉ được soát một lần. Vé đã bị người khác sử dụng do Khách hàng để lộ mã sẽ không được cấp lại.',
          'Sản phẩm bắp nước mua kèm được nhận tại quầy của rạp trong ngày chiếu khi xuất trình mã đặt vé.',
        ],
      },
    ],
  },
  {
    id: 'chinh-sach-huy-ve',
    title: 'Chính sách hủy vé',
    intro: 'Quy định về điều kiện hủy Đơn đặt vé đã thanh toán và việc hoàn tiền.',
    articles: [
      {
        title: 'Điều kiện hủy vé',
        clauses: [
          'Đơn đặt vé đã thanh toán được hủy chậm nhất 2 giờ trước giờ chiếu.',
          'Không thể hủy khi suất chiếu đã bắt đầu, khi còn dưới 2 giờ trước giờ chiếu, hoặc khi có bất kỳ ghế nào trong đơn đã được soát vé.',
          'Việc hủy áp dụng cho toàn bộ đơn; không hủy riêng từng ghế.',
          'Đơn chưa thanh toán không cần hủy: đơn tự hết hiệu lực khi hết thời gian giữ ghế.',
        ],
      },
      {
        title: 'Cách hủy vé',
        clauses: [
          'Thành viên: vào Lịch sử đặt vé, mở chi tiết đơn và chọn “Hủy vé”.',
          'Khách không đăng nhập: vào trang Tra cứu vé, nhập mã đặt vé, chọn “Hủy vé” và nhập mã quản lý hủy vé được gửi kèm email xác nhận.',
          'Đơn đã hủy không thể khôi phục. Ghế được trả lại để khách khác đặt.',
        ],
      },
      {
        title: 'Hoàn tiền',
        clauses: [
          'Đơn hủy hợp lệ được hoàn toàn bộ tiền vé và bắp nước về phương thức thanh toán ban đầu.',
          'Thời gian tiền về tài khoản từ 5 đến 7 ngày làm việc, tùy ngân hàng hoặc đối tác thanh toán.',
          'Suất chiếu bị hủy do Aura Cinema hoặc do sự kiện bất khả kháng được hoàn tiền toàn bộ hoặc đổi sang suất chiếu khác theo lựa chọn của Khách hàng.',
          'Không hoàn tiền với vé không sử dụng, vé đã soát, hoặc trường hợp bị từ chối vào phòng chiếu do không đáp ứng quy định độ tuổi.',
          'Hiện Aura Cinema chưa hỗ trợ đổi suất chiếu hoặc đổi ghế cho đơn đã thanh toán. Khách hàng có thể hủy đơn (nếu đủ điều kiện) và đặt lại.',
        ],
      },
    ],
  },
];

/** Terms and policies in one page; register/checkout link to each document by #id. */
export function Component() {
  const { hash } = useLocation();

  // the page is a lazy chunk, so the browser's own jump to #id runs before the section exists
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div className="mx-auto max-w-6xl md:py-4">
      <header className="bg-brand-dark mb-8 rounded-3xl px-6 py-10 text-white md:px-10">
        <p className="text-sm font-semibold tracking-widest text-purple-200 uppercase">
          Aura Cinema
        </p>
        <h1 className="mt-2 text-3xl font-bold md:text-4xl">Điều khoản & chính sách</h1>
        <p className="mt-3 max-w-2xl text-purple-100">
          Vui lòng đọc kỹ các điều khoản dưới đây trước khi tạo tài khoản hoặc đặt vé.
        </p>
        <p className="mt-4 text-sm text-purple-200">Có hiệu lực từ ngày {EFFECTIVE_DATE}</p>
      </header>

      <div className="lg:grid lg:grid-cols-[220px_1fr] lg:gap-8">
        <nav aria-label="Mục lục" className="mb-6 lg:mb-0">
          <ul className="flex gap-2 overflow-x-auto pb-1 lg:sticky lg:top-24 lg:flex-col lg:overflow-visible">
            {DOCS.map((doc, i) => (
              <li key={doc.id} className="shrink-0">
                <Link
                  to={`#${doc.id}`}
                  aria-current={hash === `#${doc.id}` ? 'location' : undefined}
                  className={cn(
                    'block rounded-xl px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
                    hash === `#${doc.id}`
                      ? 'bg-purple-600 text-white'
                      : 'bg-white text-gray-700 shadow-sm hover:bg-purple-50 hover:text-purple-700',
                  )}
                >
                  {i + 1}. {doc.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-8">
          {DOCS.map((doc, i) => (
            <section
              key={doc.id}
              id={doc.id}
              aria-labelledby={`${doc.id}-title`}
              className="scroll-mt-24 rounded-2xl bg-white p-6 text-gray-800 shadow-sm md:p-8"
            >
              <p className="text-sm font-semibold text-purple-600">Văn bản {i + 1}</p>
              <h2 id={`${doc.id}-title`} className="mt-1 text-2xl font-bold text-gray-900">
                {doc.title}
              </h2>
              <p className="mt-3 leading-relaxed text-gray-600">{doc.intro}</p>

              <div className="mt-6 space-y-6">
                {doc.articles.map((article, ai) => (
                  <div key={article.title}>
                    <h3 className="text-base font-bold text-gray-900 md:text-lg">
                      Điều {ai + 1}. {article.title}
                    </h3>
                    <ol className="mt-3 space-y-2.5 text-sm leading-relaxed md:text-base">
                      {article.clauses.map((clause, ci) => (
                        <li key={clause} className="flex gap-3">
                          <span className="w-8 shrink-0 font-semibold text-purple-700 tabular-nums">
                            {ai + 1}.{ci + 1}
                          </span>
                          <span>{clause}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </section>
          ))}

          <section
            aria-labelledby="lien-he-title"
            className="rounded-2xl border border-purple-200 bg-purple-50 p-6 text-purple-900 md:p-8"
          >
            <h2 id="lien-he-title" className="text-lg font-bold">
              Liên hệ
            </h2>
            <p className="mt-2 text-sm leading-relaxed md:text-base">
              Mọi câu hỏi về các điều khoản trên, yêu cầu liên quan đến dữ liệu cá nhân hoặc khiếu
              nại, Khách hàng vui lòng liên hệ quầy vé tại cụm rạp Aura Cinema gần nhất, kèm mã đặt
              vé (nếu có). Chúng tôi phản hồi trong thời gian sớm nhất.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
