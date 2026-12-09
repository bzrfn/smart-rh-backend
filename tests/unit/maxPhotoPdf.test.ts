import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { buildMissingPhotoPdf } from '../../src/modules/chatbot/max.photo-pdf.js';
import type { MissingPhotoReport } from '../../src/modules/chatbot/max.photo-report.js';
function report(count: number): MissingPhotoReport {
  return { generado: '2026-12-09T03:00:00.000Z', filtro: { estado: 'inactivos', rol: 'todos' }, alcance: 'Cuentas registradas de Datos; estado: inactivos; todos los roles.',
    personas: Array.from({ length: count }, (_, i) => ({ id: i + 1, nombre: `María Álvarez ${i + 1}`, correo: `persona.${i + 1}@example.invalid`, estado: 'Inactiva', rol: 'Empleado' })) };
}
function readPdf(bytes: Buffer) {
  const moduleUrl = pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href;
  const code = `const {getDocument}=await import(${JSON.stringify(moduleUrl)}); const pdf=await getDocument({data:new Uint8Array(Buffer.from(${JSON.stringify(bytes.toString('base64'))},'base64')),useSystemFonts:true,isEvalSupported:false}).promise;let texts=[];for(let i=1;i<=pdf.numPages;i++)texts.push((await(await pdf.getPage(i)).getTextContent()).items.map(x=>x.str).join(' '));console.log('PDF_RESULT='+JSON.stringify(texts));await pdf.destroy();`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-'], { input: code, encoding: 'utf8', timeout: 20000 });
  if (child.status !== 0) throw new Error(child.stderr);
  const line = child.stdout.split('\n').find(x => x.startsWith('PDF_RESULT='));
  if (!line) throw new Error('PDF result missing');
  return JSON.parse(line.slice('PDF_RESULT='.length)) as string[];
}

describe('Max: PDF completo y paginado de personas sin foto', () => {
  it('incluye todas las personas, acentos, filtro y encabezados sin páginas huérfanas', async () => {
    const bytes = await buildMissingPhotoPdf(report(83)); expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const pages = readPdf(bytes), text = pages.join(' ');
    expect(pages.length).toBeGreaterThan(1); expect(pages.length).toBeLessThan(10);
    for (let i = 1; i <= 83; i++) expect(text).toContain(`persona.${i}@example.invalid`);
    expect(text).toContain('María Álvarez'); expect(text).toContain('Personas incluidas: 83'); expect(text).toContain('estado: inactivos');
    pages.forEach((p, i) => { expect(p).toContain('SMART RH'); expect(p).toContain(`${i + 1} / ${pages.length}`); });
  }, 30000);
  it('documenta cero resultados en una sola página sin inventar registros', async () => {
    const pages = readPdf(await buildMissingPhotoPdf(report(0)));
    expect(pages).toHaveLength(1); expect(pages[0]).toContain('Sin personas en esta selección.'); expect(pages[0]).toContain('Personas incluidas: 0');
  }, 30000);
});
