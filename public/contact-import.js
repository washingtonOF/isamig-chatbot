export function normalizePhone(value) {
  if (!/^[+() .\-\d]+$/.test(String(value))) return '';
  const digits = String(value).replace(/\D/g, '');
  const phone = digits.length === 10 || digits.length === 11 ? '55' + digits : digits;
  return /^55[1-9][0-9][0-9]{8,9}$/.test(phone) ? phone : '';
}

export function validConsentDate(date, today = new Date().toISOString().slice(0, 10)) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date && date <= today;
}

function* csvRows(csv, separator) {
  let row = [], cell = '', line = 1, start = 1, quoted = false, closed = false, invalid = false;
  for (let i = 0; i <= csv.length; i++) {
    const char = csv[i];
    if (char === '"' && quoted && csv[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (char === '"' && quoted) {
      quoted = false;
      closed = true;
    } else if (char === '"' && !cell && !closed) {
      quoted = true;
    } else if (char === undefined || (!quoted && (char === '\r' || char === '\n' || char === separator))) {
      row.push(cell);
      invalid ||= quoted;
      cell = '';
      closed = false;
      if (char !== separator) {
        yield { row, line: start, invalid };
        if (char === '\r' && csv[i + 1] === '\n') i++;
        start = ++line;
        row = [];
        invalid = false;
      }
    } else {
      if (char === '\n' || (char === '\r' && csv[i + 1] !== '\n')) line++;
      invalid ||= (!quoted && char === '"') || (closed && char.trim() !== '');
      cell += char;
    }
  }
}

export function parseContactRows(records) {
  const rows = records[Symbol.iterator]();
  const header = rows.next().value;
  const keys = ['nome', 'telefone', 'autorizacao', 'data_autorizacao'];
  const columns = header?.row.map(value => String(value ?? '').trim().toLowerCase()) ?? [];
  const indexes = keys.map(key => columns.indexOf(key));
  if (header?.invalid || indexes.includes(-1) || new Set(columns.filter(Boolean)).size !== columns.filter(Boolean).length) {
    throw Error('Colunas obrigatórias: ' + keys.join(', '));
  }
  const accepted = [], rejected = [], seen = new Map();
  const today = new Date().toISOString().slice(0, 10);
  for (const { row, line, invalid } of rows) {
    if (line > 5001) throw Error('Limite de 5.000 linhas por arquivo.');
    if (!invalid && row.every(value => !String(value ?? '').trim())) continue;
    const [rawName, rawPhone, consent, rawDate] = indexes.map(index => row[index]);
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    const phone = normalizePhone(rawPhone ?? '');
    const date = rawDate instanceof Date && Number.isFinite(rawDate.valueOf())
      ? rawDate.toISOString().slice(0, 10) : String(rawDate ?? '').trim();
    if (invalid || !name || name.length > 120 || !phone ||
        String(consent ?? '').trim().toLowerCase() !== 'sim' || !validConsentDate(date, today)) {
      rejected.push({ line, reason: 'Dados inválidos ou sem autorização declarada' });
    } else if (seen.has(phone)) {
      rejected.push({ line, reason: 'Telefone duplicado (linha ' + seen.get(phone) + ')', duplicate: true });
    } else {
      seen.set(phone, line);
      accepted.push({ name, phone, date });
    }
  }
  return { accepted, rejected };
}

export function parseContacts(csv) {
  if (typeof csv !== 'string' || csv.length > 500000) throw Error('Arquivo inválido ou muito grande');
  csv = csv.replace(/^\uFEFF/, '');
  const separator = csvRows(csv, ';').next().value.row.length > 1 ? ';' : ',';
  return parseContactRows(csvRows(csv, separator));
}
