import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function exportReportPdf(report) {
  const doc = new jsPDF({ orientation: 'landscape' });

  // Navy header band
  doc.setFillColor(19, 36, 70);
  doc.rect(0, 0, doc.internal.pageSize.width, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(`StockSense AI — ${report.title}`, 14, 13);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 21);

  // Summary strip
  const summaryText = Object.entries(report.summary || {})
    .map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').trim()}: ${v}`)
    .join('   |   ');
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.text(summaryText, 14, 37);

  autoTable(doc, {
    startY: 43,
    head: [report.columns.map((c) => c.label)],
    body: report.rows.map((row) =>
      report.columns.map((c) => {
        const val = row[c.key];
        return val === null || val === undefined ? '' : String(val);
      })
    ),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [19, 36, 70], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [241, 245, 249] },
  });

  doc.save(`stocksense-${report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
}
