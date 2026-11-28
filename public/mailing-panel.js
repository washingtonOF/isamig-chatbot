import { parseContacts } from './contact-import.js';
import { contactLimit, mailingLimit, planImport, segmentContacts } from './mailing.js';

export function renderMailing({ el, read, save, rerender, openCampaigns }) {
  const card = el('article'), status = el('p'), name = el('input'), picker = el('select');
  const members = el('div'), file = el('input'), preview = el('div'), tag = el('input');
  status.setAttribute('role', 'status');
  preview.setAttribute('role', 'status');
  name.maxLength = 120;
  name.placeholder = 'Nome do mailing';
  name.setAttribute('aria-label', 'Nome do mailing');
  picker.setAttribute('aria-label', 'Mailing para editar');
  tag.maxLength = 60;
  tag.placeholder = 'Etiqueta opcional para contatos novos';
  tag.setAttribute('aria-label', tag.placeholder);
  file.type = 'file';
  file.accept = '.csv,.xlsx';
  file.setAttribute('aria-label', 'Planilha CSV ou Excel');
  const initial = read();
  picker.append(new Option('Novo mailing', ''));
  for (const list of initial.mailings) picker.append(new Option(list.name, list.id));
  let validated = null;
  function button(text, action) {
    const element = el('button', text);
    element.className = 'action';
    element.onclick = action;
    return element;
  }
  function clearPreview() {
    validated = null;
    preview.replaceChildren();
  }
  function drawMembers() {
    const list = read().mailings.find(item => item.id === picker.value);
    const ids = new Set(list?.contactIds);
    name.value = list?.name ?? '';
    members.replaceChildren();
    for (const contact of read().contacts) {
      const label = el('label'), checkbox = el('input');
      checkbox.type = 'checkbox';
      checkbox.style.width = 'auto';
      checkbox.value = contact.id;
      checkbox.checked = ids.has(contact.id);
      label.append(checkbox, ' ' + contact.a + (contact.tag ? ' · ' + contact.tag : ''));
      members.append(label);
    }
    clearPreview();
  }
  picker.onchange = drawMembers;
  file.onchange = clearPreview;
  const sample = button('Baixar modelo CSV', () => {
    const url = URL.createObjectURL(new Blob(['nome;telefone;autorizacao;data_autorizacao\n'], { type: 'text/csv;charset=utf-8' }));
    const download = el('a');
    download.href = url;
    download.download = 'modelo-mailing.csv';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const validate = button('Validar planilha', async () => {
    clearPreview();
    const selected = file.files[0], mailingId = picker.value;
    if (!selected || selected.size > 500000 || !/\.(csv|xlsx)$/i.test(selected.name)) {
      preview.textContent = 'Selecione um CSV ou XLSX de até 500 KB.';
      return;
    }
    validate.disabled = true;
    try {
      let result;
      if (/\.csv$/i.test(selected.name)) {
        result = parseContacts(await selected.text());
      } else {
        const response = await fetch('/api/import/excel', {
          method: 'POST', headers: { 'Content-Type': 'application/octet-stream' },
          body: selected, signal: AbortSignal.timeout(15000),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw Error(payload.error || 'Falha ao validar a planilha.');
        result = payload;
      }
      if (file.files[0] !== selected || picker.value !== mailingId) return;
      validated = result.accepted;
      const plan = planImport(read().contacts, validated, '', () => '');
      const duplicates = result.rejected.filter(row => row.duplicate).length;
      preview.append(el('p', plan.added.length + ' novos · ' + plan.existing +
        ' já cadastrados · ' + duplicates + ' duplicados no arquivo · ' +
        (result.rejected.length - duplicates) + ' rejeitados.'));
      for (const row of result.rejected.slice(0, 15)) preview.append(el('p', 'Linha ' + row.line + ' · ' + row.reason));
    } catch (error) {
      preview.textContent = error.message;
    } finally {
      validate.disabled = false;
    }
  });
  const commit = button('Salvar mailing', () => {
    const { contacts, mailings } = read(), id = picker.value;
    const current = mailings.find(list => list.id === id), title = name.value.trim();
    if (!title || (id && !current) || mailings.some(list =>
      list.id !== id && list.name.toLocaleLowerCase('pt-BR') === title.toLocaleLowerCase('pt-BR'))) {
      status.textContent = 'Informe um nome de mailing único.';
      return;
    }
    if ((!id && mailings.length >= mailingLimit) || (file.files[0] && !validated)) {
      status.textContent = file.files[0] && !validated ? 'Valide a planilha primeiro.' : 'Limite de 30 mailings.';
      return;
    }
    const plan = planImport(contacts, validated ?? [], tag.value.trim(), () => crypto.randomUUID());
    if (contacts.length + plan.added.length > contactLimit) {
      status.textContent = 'A importação ultrapassa o limite de 100 contatos na carteira.';
      return;
    }
    const known = new Set(contacts.map(contact => contact.id));
    const checked = [...members.querySelectorAll('input:checked')].map(input => input.value).filter(value => known.has(value));
    const list = { id: id || crypto.randomUUID(), name: title, contactIds: [...new Set([...checked, ...plan.contactIds])] };
    const next = current ? mailings.map(item => item.id === id ? list : item) : [...mailings, list];
    if (save({ contacts: [...contacts, ...plan.added], mailings: next })) {
      rerender();
    } else {
      status.textContent = 'Não foi possível salvar neste navegador.';
    }
  });
  const remove = button('Excluir mailing', () => {
    if (!picker.value || !confirm('Excluir o mailing selecionado? Os contatos permanecem na carteira.')) return;
    const data = read();
    if (save({ ...data, mailings: data.mailings.filter(item => item.id !== picker.value) })) rerender();
    else status.textContent = 'Não foi possível salvar neste navegador.';
  });
  card.append(el('h2', 'Gerenciar mailings'), picker, name, el('h3', 'Contatos do mailing'), members,
    el('h3', 'Importar contatos fictícios autorizados'), el('p', 'CSV ou primeira aba do Excel (.xlsx). Use as colunas nome, telefone, autorizacao e data_autorizacao. Informe “sim” e uma data no formato AAAA-MM-DD ou como célula de data no Excel.'),
    file, tag, sample, ' ', validate, preview, commit, ' ', remove, ' ', button('Ver histórico de campanhas', openCampaigns), status);
  drawMembers();
  return card;
}

export function renderSegment({ el, read, threads, isOptedOut, saveCampaign }) {
  const card = el('article'), form = el('form'), name = el('input'), message = el('textarea');
  const mailing = el('select'), tag = el('select'), list = el('div'), preview = el('p'), status = el('p');
  const select = el('button', 'Selecionar público elegível'), submit = el('button', 'Registrar campanha simulada');
  const consent = el('input'), consentLabel = el('label');
  const chosen = new Set();
  let visible = [];
  const initial = read();
  mailing.setAttribute('aria-label', 'Filtrar por mailing');
  tag.setAttribute('aria-label', 'Filtrar por etiqueta');
  mailing.append(new Option('Todos os mailings e contatos avulsos', ''));
  for (const item of initial.mailings) mailing.append(new Option(item.name, item.id));
  tag.append(new Option('Todas as etiquetas', ''));
  for (const value of new Set(initial.contacts.map(contact => contact.tag).filter(Boolean))) tag.append(new Option(value, value));
  name.placeholder = 'Nome da campanha';
  name.setAttribute('aria-label', name.placeholder);
  name.required = message.required = consent.required = true;
  name.maxLength = 120;
  message.maxLength = 2000;
  message.placeholder = 'Olá, {nome}!';
  message.setAttribute('aria-label', 'Mensagem da campanha');
  preview.className = 'bubble sent';
  status.setAttribute('role', 'status');
  consent.type = 'checkbox';
  consent.style.width = 'auto';
  consentLabel.append(consent, ' Confirmo uso exclusivo de contatos fictícios autorizados.');
  select.type = 'button';
  select.className = submit.className = 'action';
  const renderMessage = (template, contact) => template.split('{nome}').join(contact);
  const eligible = () => {
    const { contacts, mailings } = read();
    const selected = mailings.find(item => item.id === mailing.value);
    return mailing.value && !selected ? [] : segmentContacts(contacts, selected, tag.value, threads, isOptedOut);
  };
  const refresh = () => {
    const first = visible.find(contact => chosen.has(contact.id));
    preview.textContent = renderMessage(message.value, first?.a || 'Cliente de teste');
    status.textContent = chosen.size + ' selecionados.';
  };
  function draw() {
    visible = eligible();
    list.replaceChildren();
    for (const contact of visible) {
      const label = el('label'), checkbox = el('input');
      checkbox.type = 'checkbox';
      checkbox.style.width = 'auto';
      checkbox.checked = chosen.has(contact.id);
      checkbox.onchange = () => {
        if (checkbox.checked) chosen.add(contact.id);
        else chosen.delete(contact.id);
        refresh();
      };
      label.append(checkbox, ' ' + contact.a + (contact.tag ? ' · ' + contact.tag : ''));
      list.append(label);
    }
    if (!visible.length) list.append(el('p', 'Nenhum contato elegível neste segmento.'));
    refresh();
  }
  mailing.onchange = tag.onchange = () => { chosen.clear(); draw(); };
  message.oninput = refresh;
  select.onclick = () => { for (const contact of eligible()) chosen.add(contact.id); draw(); };
  form.onsubmit = event => {
    event.preventDefault();
    const template = message.value.trim();
    const recipients = eligible().filter(contact => chosen.has(contact.id)).map(contact => ({
      id: contact.id, name: contact.a, message: renderMessage(template, contact.a), status: 'simulado',
    }));
    if (!recipients.length || !name.value.trim() || !template || !consent.checked) {
      status.textContent = 'Informe a campanha e selecione contatos elegíveis.';
      return;
    }
    if (recipients.some(recipient => recipient.message.length > 2000)) {
      status.textContent = 'A mensagem personalizada ultrapassa 2.000 caracteres.';
      return;
    }
    const mailingName = mailing.selectedOptions[0]?.textContent ?? '';
    const campaign = { name: name.value.trim(), message: template, count: recipients.length,
      date: new Date().toISOString(), recipients, segment: { mailing: mailing.value ? mailingName : '', tag: tag.value } };
    if (!saveCampaign(campaign)) {
      status.textContent = 'O histórico atingiu o limite de armazenamento ou o navegador recusou a gravação.';
      return;
    }
    form.reset();
    chosen.clear();
    draw();
    status.textContent = 'Campanha registrada na simulação.';
  };
  form.append(name, mailing, tag, select, list, message, preview, consentLabel, submit, status);
  card.append(el('h2', 'Campanha por mailing e etiqueta'), form);
  draw();
  return card;
}
