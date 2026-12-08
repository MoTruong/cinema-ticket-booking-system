import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';

export function Component() {
  return (
    <section className="mx-auto max-w-md space-y-4 py-12 text-center">
      <h1 className="text-2xl font-bold">404 — Không tìm thấy trang</h1>
      <p className="text-muted-foreground text-sm">
        Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.
      </p>
      <Link to="/" className={buttonVariants()}>
        Về trang chủ
      </Link>
    </section>
  );
}
