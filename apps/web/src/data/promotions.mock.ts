// shortcut: hard-coded promotions with solid-colour banners; the API has no promotions endpoint yet.
// Swap for a catalogApi call + query hook once it exists.

export interface Promotion {
  id: string;
  title: string;
  publishedAt: string;
  /** Banner background until promotions carry real images. */
  color: string;
}

export const PROMOTIONS: Promotion[] = [
  {
    id: 'u22-ve-2d-55k',
    title: 'Ưu đãi U22: vé 2D chỉ 55K, giảm 20% bắp nước',
    publishedAt: '2026-10-02T02:00:00Z',
    color: '#16a34a',
  },
  {
    id: 'dong-gia-thu-2',
    title: 'Đồng giá thứ Hai: combo bắp nước chỉ 79K',
    publishedAt: '2026-07-20T02:00:00Z',
    color: '#d97706',
  },
  {
    id: 'bang-gia-bap-nuoc-2026',
    title: 'Bảng giá bắp nước mới nhất 2026',
    publishedAt: '2026-01-16T02:00:00Z',
    color: '#2563eb',
  },
  {
    id: 'voucher-30k-dat-ve-online',
    title: 'Tặng voucher 30.000đ khi đặt vé online',
    publishedAt: '2025-12-12T02:00:00Z',
    color: '#e11d48',
  },
  {
    id: 'thanh-vien-moi-tang-bap',
    title: 'Thành viên mới: tặng 1 bắp ngọt cho vé đầu tiên',
    publishedAt: '2025-08-08T02:00:00Z',
    color: '#7c3aed',
  },
  {
    id: 'ga-ran-combo-79k',
    title: 'Gà rán siêu mê: set gà kèm nước chỉ 79K',
    publishedAt: '2025-01-31T02:00:00Z',
    color: '#ea580c',
  },
];
