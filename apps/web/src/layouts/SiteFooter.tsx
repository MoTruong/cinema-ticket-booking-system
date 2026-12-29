import { Search, Ticket } from 'lucide-react';
import { Link } from 'react-router';
import { useAuth } from '@/contexts/auth-context';
import { useCinemasQuery } from '@/hooks/use-catalog';

interface FooterLink {
  to: string;
  label: string;
}

// anchors are the section ids on PoliciesPage
const POLICY_LINKS: FooterLink[] = [
  { to: '/policies#dieu-khoan-dich-vu', label: 'Điều khoản dịch vụ' },
  { to: '/policies#dieu-khoan-dat-ve', label: 'Điều khoản đặt vé' },
  { to: '/policies#chinh-sach-huy-ve', label: 'Chính sách hủy vé' },
  { to: '/policies#chinh-sach-bao-mat', label: 'Chính sách bảo mật' },
  { to: '/policies#lien-he-title', label: 'Liên hệ' },
];

const MOVIE_LINKS: FooterLink[] = [
  { to: '/movies', label: 'Danh sách phim' },
  { to: '/showtimes', label: 'Lịch chiếu' },
  { to: '/tickets/lookup', label: 'Tra cứu vé' },
];

// white ring: the default browser focus outline is hard to see on the purple background
const FOCUS_CLASS = 'focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none';
const LINK_CLASS = `rounded-sm transition-colors hover:text-white hover:underline ${FOCUS_CLASS}`;

function FooterColumn({ title, links }: { title: string; links: FooterLink[] }) {
  return (
    <div>
      <h2 className="text-sm font-bold tracking-wider text-white uppercase">{title}</h2>
      <ul className="mt-4 space-y-2.5 text-sm">
        {links.map((link) => (
          <li key={link.to}>
            <Link to={link.to} className={LINK_CLASS}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Storefront footer: quick actions, site links, policies, the cinema list and copyright. */
export function SiteFooter() {
  const { isAuthenticated } = useAuth();
  const cinemas = useCinemasQuery().data ?? [];

  const accountLinks: FooterLink[] = [
    ...(isAuthenticated
      ? [{ to: '/account/profile', label: 'Thông tin tài khoản' }]
      : [
          { to: '?auth=login', label: 'Đăng nhập' },
          { to: '?auth=register', label: 'Đăng ký' },
        ]),
    { to: '/account/bookings', label: 'Lịch sử đặt vé' },
  ];

  return (
    <footer className="from-brand-dark to-brand bg-gradient-to-br text-purple-100">
      <div className="mx-auto w-full px-4 py-10 md:max-w-[90%] md:px-6 md:py-14">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
          <div>
            <Link to="/" className={`inline-block rounded-md ${FOCUS_CLASS}`}>
              {/* the logo is purple on transparent; render it white on the purple footer */}
              <img
                src="/logo.webp"
                alt="Aura Cinema — về trang chủ"
                width={112}
                height={56}
                loading="lazy"
                className="h-16 w-auto brightness-0 invert"
              />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed">
              Đặt vé xem phim trực tuyến, chọn chỗ ngồi yêu thích và nhận vé điện tử ngay qua email.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/showtimes"
                className={`text-brand-dark inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold transition-colors hover:bg-purple-100 focus-visible:ring-offset-2 focus-visible:ring-offset-brand-dark ${FOCUS_CLASS}`}
              >
                <Ticket className="h-4 w-4" aria-hidden />
                Đặt vé
              </Link>
              <Link
                to="/tickets/lookup"
                className={`inline-flex items-center gap-2 rounded-xl border border-white/60 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 ${FOCUS_CLASS}`}
              >
                <Search className="h-4 w-4" aria-hidden />
                Tra cứu vé
              </Link>
            </div>
          </div>

          <nav aria-label="Liên kết chân trang" className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            <FooterColumn title="Xem phim" links={MOVIE_LINKS} />
            <FooterColumn title="Tài khoản" links={accountLinks} />
            <FooterColumn title="Quy định & chính sách" links={POLICY_LINKS} />
            {cinemas.length > 0 && (
              <FooterColumn
                title="Hệ thống rạp"
                links={cinemas.map((c) => ({ to: `/showtimes?cinemaId=${c.id}`, label: c.name }))}
              />
            )}
          </nav>
        </div>

        <div className="mt-10 space-y-1.5 border-t border-white/20 pt-6 text-center text-xs leading-relaxed text-purple-200">
          <p>
            Phim được phân loại theo quy định pháp luật về điện ảnh: P, K, T13, T16, T18. Vui lòng
            chọn phim phù hợp với độ tuổi.
          </p>
          <p>Poster, hình ảnh và trailer phim thuộc bản quyền của các nhà phát hành.</p>
          <p>
            Cần hỗ trợ? Liên hệ quầy vé tại cụm rạp Aura Cinema gần nhất, kèm mã đặt vé (nếu có).
          </p>
          <p className="pt-2 text-sm text-purple-100">
            © {new Date().getFullYear()} Aura Cinema. Bảo lưu mọi quyền.
          </p>
        </div>
      </div>
    </footer>
  );
}
