import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import yauzl from 'yauzl';
import { readSheet } from 'read-excel-file/universal';
import { parseContactRows } from '../public/contact-import.js';

export const excelLimit = 500000;
const expandedLimit = 4 * 1024 * 1024;

async function checkArchive(buffer) {
  const zip = await yauzl.fromBufferPromise(buffer);
  try {
    if (zip.entryCount > 100) throw Error('Arquivo Excel excede os limites de importação.');
    let total = 0;
    const names = new Set();
    for await (const entry of zip.eachEntry()) {
      total += entry.uncompressedSize;
      if (total > expandedLimit || names.has(entry.fileName)) throw Error('Arquivo Excel inválido ou muito grande.');
      names.add(entry.fileName);
      if (entry.fileName.endsWith('/')) continue;
      const stream = await zip.openReadStreamPromise(entry);
      for await (const chunk of stream) {
        if (chunk.length > expandedLimit) throw Error('Arquivo Excel excede os limites de importação.');
      }
    }
  } finally {
    zip.close();
  }
}

export function parseExcel(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length > excelLimit) throw Error('Selecione um Excel de até 500 KB.');
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: buffer,
      resourceLimits: { maxOldGenerationSizeMb: 48, maxYoungGenerationSizeMb: 8 },
    });
    const timer = setTimeout(() => {
      reject(Error('Arquivo Excel excede os limites de importação.'));
      void worker.terminate();
    }, 5000);
    worker.once('message', ({ result, error }) => error ? reject(Error(error)) : resolve(result));
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(Error('Não foi possível ler o arquivo Excel.'));
    });
  });
}

if (!isMainThread) {
  try {
    const buffer = Buffer.from(workerData);
    await checkArchive(buffer);
    const rows = await readSheet(buffer, 1, { trim: false });
    const result = parseContactRows(rows.map((row, index) => ({ row, line: index + 1 })));
    parentPort.postMessage({ result });
  } catch (error) {
    const message = error.message;
    parentPort.postMessage({ error: /^(Colunas obrigatórias|Limite de|Arquivo Excel)/.test(message)
      ? message : 'Arquivo Excel inválido. Selecione uma planilha .xlsx.' });
  }
}
