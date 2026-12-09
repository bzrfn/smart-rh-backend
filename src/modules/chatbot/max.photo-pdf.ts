import PDFDocument from 'pdfkit';
import type { MissingPhotoReport } from './max.photo-report.js';

export async function buildMissingPhotoPdf(report: MissingPhotoReport): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', layout: 'landscape', margin: 44, bufferPages: true,
      info: { Title: 'SMART RH - Personas sin foto', Author: 'SMART RH', Subject: report.alcance, Creator: 'SMART RH - Max' } });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(Buffer.from(chunk)));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    try {
      const width = doc.page.width, height = doc.page.height, margin = 44;
      const columns = [44, 200, 252, 80, 128];
      const labels = ['ID', 'Nombre completo', 'Correo', 'Estado', 'Rol'];
      const when = new Date(report.generado).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', hour12: false });
      let y = 156;
      function heading() {
        doc.fillColor('#0A57A4').rect(0, 0, width, 62).fill();
        doc.fillColor('#0F9F96').rect(0, 62, width, 3).fill();
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(22).text('SMART RH', margin, 17, { lineBreak: false });
        doc.font('Helvetica').fontSize(9).text('Gestión de recursos humanos', margin, 43, { lineBreak: false });
        doc.text('REPORTE ADMINISTRATIVO', width - margin - 160, 30, { width: 160, align: 'right', lineBreak: false });
        doc.fillColor('#0A57A4').font('Helvetica-Bold').fontSize(15).text('Personas sin foto', margin, 82);
        doc.fillColor('#334155').font('Helvetica').fontSize(9).text(`Consulta: ${when} (Ciudad de México) · Personas incluidas: ${report.personas.length}`, margin, 109);
        doc.text(`Alcance: ${report.alcance}`, margin, 125, { width: width - 2 * margin });
        y = 156;
        doc.fillColor('#0A57A4').rect(margin, y, width - margin * 2, 25).fill();
        let x = margin;
        labels.forEach((label, i) => { doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9).text(label, x + 7, y + 8, { width: columns[i] - 14, lineBreak: false }); x += columns[i]; });
        y += 25;
      }
      heading();
      report.personas.forEach((p, index) => {
        const cells = [String(p.id), p.nombre, p.correo || 'No registrado', p.estado, p.rol];
        doc.font('Helvetica').fontSize(9);
        const rowHeight = Math.max(30, ...cells.map((v, i) => doc.heightOfString(v, { width: columns[i] - 14 }) + 16));
        if (rowHeight > height - 230) throw new Error('REPORT_ROW_TOO_TALL');
        if (y + rowHeight > height - 42) { doc.addPage(); heading(); }
        doc.fillColor(index % 2 ? '#FFFFFF' : '#F2F7FB').rect(margin, y, width - margin * 2, rowHeight).fill();
        let x = margin;
        cells.forEach((v, i) => { doc.fillColor('#1E293B').font('Helvetica').fontSize(9).text(v, x + 7, y + 8, { width: columns[i] - 14 }); x += columns[i]; });
        doc.strokeColor('#D9E1EC').lineWidth(0.5).moveTo(margin, y + rowHeight).lineTo(width - margin, y + rowHeight).stroke();
        y += rowHeight;
      });
      if (!report.personas.length) doc.fillColor('#475569').font('Helvetica').fontSize(11).text('Sin personas en esta selección.', margin + 7, y + 16);
      const pages = doc.bufferedPageRange().count;
      for (let page = 0; page < pages; page++) {
        doc.switchToPage(page);
        const previousBottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.strokeColor('#D9E1EC').moveTo(margin, height - 31).lineTo(width - margin, height - 31).stroke();
        doc.font('Helvetica').fontSize(8).fillColor('#475569').text('Uso interno. Información de personal; compartir sólo con acceso autorizado.', margin, height - 23, { lineBreak: false });
        doc.text(`${page + 1} / ${pages}`, width - margin - 60, height - 23, { width: 60, align: 'right', lineBreak: false });
        doc.page.margins.bottom = previousBottom;
      }
      doc.end();
    } catch (error) { doc.destroy(error as Error); }
  });
}
