import { FileSpreadsheet, FileText } from 'lucide-react';
import Button from '../ui/Button';
import { useCompanySettings } from '../../features/settings/useSettings';
import { exportReportToExcel, exportReportToPdf } from '../../utils/reportExport';

export default function ReportExportButtons({
    title,
    subtitle,
    filename,
    summary = [],
    sections = [],
    orientation = 'portrait',
    disabled = false,
}) {
    const { data: settingsRes } = useCompanySettings();
    const s = settingsRes?.data || {};
    const company = {
        name: s.companyName || 'New Gunasinghe Hardware',
        address: s.address || '',
        phone: s.phone || '',
        email: s.email || 'gunasinghehardware@gmail.com',
    };

    const handleExcel = () => {
        exportReportToExcel({
            title,
            subtitle,
            filename,
            companyName: company.name,
            summary,
            sheets: sections.map((sec, i) => ({
                name: sec.title || `Data${i + 1}`,
                headers: sec.headers || [],
                rows: sec.rows || [],
            })),
        });
    };

    const handlePdf = () => {
        exportReportToPdf({
            title,
            subtitle,
            filename,
            company,
            summary,
            sections,
            orientation,
        });
    };

    return (
        <div className="flex items-center gap-2">
            <Button
                variant="outline"
                size="sm"
                onClick={handleExcel}
                disabled={disabled}
                className="border-emerald-200 text-emerald-700 hover:bg-emerald-50"
            >
                <FileSpreadsheet size={15} className="mr-1.5" /> Export Excel
            </Button>
            <Button
                variant="primary"
                size="sm"
                onClick={handlePdf}
                disabled={disabled}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
                <FileText size={15} className="mr-1.5" /> Export PDF
            </Button>
        </div>
    );
}
