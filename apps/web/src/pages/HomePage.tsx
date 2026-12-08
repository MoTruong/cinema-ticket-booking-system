import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function Component() {
  return (
    <div className="space-y-6">
      <section className="bg-card rounded-2xl border p-6 sm:p-8">
        <Badge className="mb-3">2D · 3D · IMAX</Badge>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Đặt vé xem phim trực tuyến — CineStar Vietnam
        </h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm sm:text-base">
          Khám phá lịch chiếu mới nhất, chọn ghế trực quan và thanh toán nhanh chóng không cần tài
          khoản.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {/* Temporary entry to try the SeatMap until showtime selection is built */}
          <Link to="/booking/demo/seats" className={buttonVariants()}>
            Đặt vé
          </Link>
          <Link to="/movies" className={buttonVariants()}>
            Khám phá phim
          </Link>
          <Link to="/showtimes" className={buttonVariants({ variant: 'secondary' })}>
            Xem lịch chiếu
          </Link>
          <Link to="/tickets/lookup" className={buttonVariants({ variant: 'outline' })}>
            Tra cứu vé
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Phim đang chiếu</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">
              Danh sách phim sẽ được đồng bộ từ dịch vụ lõi qua TanStack Query 5.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Chọn ghế trực quan</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">
              Hỗ trợ ghế thường, VIP, ghế đôi và giữ ghế tạm thời theo thời gian thực.
            </p>
          </CardContent>
        </Card>
        <Card className="sm:col-span-2 lg:col-span-1">
          <CardHeader>
            <CardTitle>Vé điện tử QR</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">
              Nhận vé điện tử có mã QR qua email và tra cứu dễ dàng bằng mã đặt chỗ.
            </p>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
