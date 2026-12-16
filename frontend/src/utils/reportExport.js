import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const sanitizeSheetName = (name) =>
    String(name || 'Report')
        .replace(/[\\/*?:[\]]/g, '')
        .slice(0, 31) || 'Report';

/**
 * Export structured report data to a multi-sheet .xlsx Excel workbook
 */
export const exportReportToExcel = ({
    title = 'Report',
    subtitle = '',
    filename = 'report',
    companyName = 'New Gunasinghe Hardware',
    summary = [],
    sheets = [],
}) => {
    const wb = XLSX.utils.book_new();

    if (summary.length > 0) {
        const summarySheetData = [
            [companyName],
            [title],
            ...(subtitle ? [[subtitle]] : []),
            [`Generated: ${new Date().toLocaleString('en-LK')}`],
            [],
            ['Metric', 'Value'],
            ...summary.map((s) => [s.label, s.value]),
        ];
        const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetData);
        wsSummary['!cols'] = [{ wch: 32 }, { wch: 28 }];
        XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');
    }

    sheets.forEach((sheet, idx) => {
        const headers = sheet.headers || [];
        const rows = sheet.rows || [];
        const aoa = [
            ...(idx === 0 && summary.length === 0
                ? [[companyName], [title], ...(subtitle ? [[subtitle]] : []), []]
                : []),
            headers,
            ...rows,
        ];
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws['!cols'] = headers.map((h, cIdx) => {
            const maxDataLen = rows.reduce((m, r) => Math.max(m, String(r[cIdx] ?? '').length), 0);
            return { wch: Math.min(48, Math.max(12, String(h).length + 4, maxDataLen + 3)) };
        });
        XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheet.name || `Sheet${idx + 1}`));
    });

    XLSX.writeFile(wb, `${filename}_${new Date().toISOString().slice(0, 10)}.xlsx`);
};

/**
 * Export structured report data to a clean, professional PDF template
 */
export const exportReportToPdf = ({
    title = 'Business Report',
    subtitle = '',
    filename = 'report',
    company = {},
    summary = [],
    sections = [],
    orientation = 'portrait',
}) => {
    const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 14;

    // ── Header Banner ──
    doc.setFillColor(30, 41, 59); // Slate 800
    doc.rect(0, 0, pageWidth, 34, 'F');
    doc.setFillColor(79, 70, 229); // Indigo 600 accent line
    doc.rect(0, 34, pageWidth, 1.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text((company.name || 'New Gunasinghe Hardware').toUpperCase(), margin, 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    const contactLine = [company.address, company.phone ? `Tel: ${company.phone}` : '', company.email]
        .filter(Boolean)
        .join('  |  ');
    if (contactLine) {
        doc.text(contactLine, margin, 18);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text(title, margin, 27);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    const rightText = subtitle || `Generated: ${new Date().toLocaleDateString('en-LK')}`;
    doc.text(rightText, pageWidth - margin, 27, { align: 'right' });

    let cursorY = 42;

    // ── Executive KPI Summary Boxes ──
    if (summary.length > 0) {
        const cols = Math.min(4, summary.length);
        const gap = 3;
        const boxW = (pageWidth - margin * 2 - gap * (cols - 1)) / cols;
        const boxH = 16;

        summary.slice(0, 4).forEach((kpi, i) => {
            const x = margin + i * (boxW + gap);
            doc.setFillColor(248, 250, 252);
            doc.setDrawColor(226, 232, 240);
            doc.roundedRect(x, cursorY, boxW, boxH, 2, 2, 'FD');

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7);
            doc.setTextColor(100, 116, 139);
            doc.text(String(kpi.label || '').toUpperCase().slice(0, 28), x + 3, cursorY + 5.5);

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.setTextColor(15, 23, 42);
            doc.text(String(kpi.value ?? '—').slice(0, 24), x + 3, cursorY + 12.5);
        });
        cursorY += boxH + 7;
    }

    // ── Table Sections ──
    sections.forEach((sec) => {
        if (cursorY > pageHeight - 30) {
            doc.addPage();
            cursorY = 18;
        }
        if (sec.title) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.5);
            doc.setTextColor(30, 41, 59);
            doc.text(sec.title, margin, cursorY);
            cursorY += 3;
        }

        autoTable(doc, {
            startY: cursorY,
            head: [sec.headers || []],
            body: sec.rows || [],
            margin: { left: margin, right: margin },
            styles: {
                fontSize: 8,
                cellPadding: 2.5,
                textColor: [30, 41, 59],
                lineColor: [226, 232, 240],
                lineWidth: 0.1,
            },
            headStyles: {
                fillColor: [79, 70, 229],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                fontSize: 8,
            },
            alternateRowStyles: {
                fillColor: [248, 250, 252],
            },
            columnStyles: sec.columnStyles || {},
        });

        cursorY = doc.lastAutoTable.finalY + 8;
    });

    // ── Page Footer ──
    const totalPages = doc.internal.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(
            `${company.name || 'New Gunasinghe Hardware'}  •  Generated ${new Date().toLocaleString('en-LK')}`,
            margin,
            pageHeight - 7
        );
        doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
    }

    doc.save(`${filename}_${new Date().toISOString().slice(0, 10)}.pdf`);
};
