import QRCode from 'qrcode';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';

export interface TicketQrCodeProps {
  value: string;
  className?: string;
}

/**
 * Renders a scannable SVG QR code matrix for a ticket payload.
 */
export function TicketQrCode({ value, className }: TicketQrCodeProps) {
  const { size, cells } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const n = qr.modules.size;
    const data = qr.modules.data;
    const rects: { x: number; y: number }[] = [];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (data[y * n + x]) {
          rects.push({ x, y });
        }
      }
    }
    return { size: n, cells: rects };
  }, [value]);

  const quietZone = 2;
  const viewBoxSize = size + quietZone * 2;

  return (
    <svg
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      className={cn('bg-white', className)}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Mã QR vé ${value}`}
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill="white" />
      {cells.map(({ x, y }) => (
        <rect
          key={`${x}-${y}`}
          x={x + quietZone}
          y={y + quietZone}
          width={1}
          height={1}
          fill="black"
        />
      ))}
    </svg>
  );
}
