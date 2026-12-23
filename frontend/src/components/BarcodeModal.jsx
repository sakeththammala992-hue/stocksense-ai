import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { Modal } from './Modal';

function renderBarcodeBars(code = '') {
  const str = String(code || '0000000000000');
  const bars = [];
  let x = 8;
  // Start guard
  [2, 1, 2].forEach((w, idx) => {
    bars.push(<rect key={`s-${idx}`} x={x} y={6} width={w} height={54} fill={idx % 2 === 0 ? '#0f172a' : '#fff'} />);
    x += w;
  });
  x += 2;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    for (let b = 0; b < 4; b += 1) {
      const w = ((ch >> b) & 1) ? 3 : 1.5;
      bars.push(<rect key={`${i}-${b}`} x={x} y={6} width={w} height={46} fill={b % 2 === 0 ? '#0f172a' : '#fff'} />);
      x += w;
    }
    x += 1;
  }
  // End guard
  [2, 1, 2].forEach((w, idx) => {
    bars.push(<rect key={`e-${idx}`} x={x} y={6} width={w} height={54} fill={idx % 2 === 0 ? '#0f172a' : '#fff'} />);
    x += w;
  });
  return { bars, width: x + 8 };
}

export function BarcodeModal({ open, onClose, product }) {
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    if (!open || !product) return;
    const payload = JSON.stringify({
      sku: product.sku,
      name: product.name,
      barcode: product.barcode,
      price: product.sellingPrice,
    });
    QRCode.toDataURL(payload, { width: 220, margin: 1, color: { dark: '#132446', light: '#ffffff' } })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [open, product]);

  if (!product) return null;
  const code = product.barcode || product.sku;
  const { bars, width } = renderBarcodeBars(code);

  return (
    <Modal open={open} onClose={onClose} title="Product Identification Label" subtitle={`${product.name} · ${product.sku}`} maxWidth="max-w-md">
      <div className="space-y-5">
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
          <p className="text-sm font-bold text-slate-900">{product.name}</p>
          <p className="text-xs font-mono text-slate-500 mt-0.5">SKU: {product.sku}</p>

          <div className="mt-4 flex justify-center">
            {qrUrl && <img src={qrUrl} alt={`QR for ${product.sku}`} className="h-40 w-40 rounded-xl border border-slate-200 bg-white p-2 shadow-sm" />}
          </div>

          <div className="mt-4 bg-white border border-slate-200 rounded-xl px-4 py-3 inline-block">
            <svg viewBox={`0 0 ${width} 64`} className="h-14 w-auto max-w-[240px]">
              {bars}
            </svg>
            <p className="font-mono text-xs font-semibold tracking-widest text-slate-800 mt-1">{code}</p>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print Label
          </button>
          <button className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
