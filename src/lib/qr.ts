/**
 * Download a generated QR strip PNG data URL as a file.
 */
export function downloadQrStrip(dataUrl: string, caseNumber: string) {
  const safeName = (caseNumber || 'case').replace(/[^a-zA-Z0-9_-]/g, '_');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `${safeName}-qr-strip.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Open a dedicated print view for a 28cm x 2cm QR strip and trigger print.
 */
export function printQrStrip(dataUrl: string, caseNumber: string) {
  const printWindow = window.open('', '_blank', 'width=1000,height=400');
  if (!printWindow) {
    window.print();
    return;
  }
  const safeCase = String(caseNumber || '').replace(/[<>&"]/g, '');
  printWindow.document.write(`<!DOCTYPE html>
<html>
  <head>
    <title>QR Strip - ${safeCase}</title>
    <style>
      @page { margin: 10mm; }
      body { font-family: sans-serif; margin: 0; padding: 16px; }
      .label { font-size: 12px; font-weight: 700; margin-bottom: 8px; color: #1e293b; }
      img { width: 28cm; height: 2cm; max-width: 100%; object-fit: contain; display: block; border: 1px dashed #cbd5e1; }
    </style>
  </head>
  <body>
    <div class="label">${safeCase}</div>
    <img src="${dataUrl}" alt="QR strip for ${safeCase}" onload="window.focus(); window.print();" />
  </body>
</html>`);
  printWindow.document.close();
}
