const models = ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'];
const tones = ['acolhedor', 'objetivo', 'formal'];

export function describeSimulation(result) {
  return 'Intenção: ' + result.intent + ' · Etapa: ' + result.stage +
    ' · ' + (result.handoff ? 'Revisão humana · ' : '') + 'IA: ' + result.aiStatus +
    ' · ' + result.qualification.status;
}

export function renderAgent({ view, el, model, persist, drafts }) {
  const profile = el('article'), form = el('form'), status = el('p');
  profile.className = 'agent-profile'; form.className = 'agent-config';
  const provider = el('h3', 'Provedor de IA · Gemini'); provider.className = 'agent-wide';
  status.setAttribute('role', 'status');
  const controls = {};
  function field(name, label, type, options = []) {
    const caption = el('label', label), input = el(['textarea', 'select'].includes(type) ? type : 'input');
    if (input.tagName === 'INPUT') input.type = type;
    input.name = name;
    if (type === 'checkbox') {
      caption.className = 'agent-check'; input.style.width = 'auto';
      caption.prepend(input);
    } else if (type === 'textarea') caption.className = 'agent-wide';
    for (const option of options) input.append(new Option(option, option));
    controls[name] = input;
    if (type !== 'checkbox') caption.append(input);
    form.append(caption);
    return input;
  }
  field('name', 'Nome', 'text').maxLength = 120;
  controls.name.required = true;
  field('personality', 'Personalidade', 'textarea').maxLength = 400;
  field('tone', 'Tom de voz', 'select', tones);
  field('instructions', 'Instruções de atendimento', 'textarea').maxLength = 4000;
  field('enabled', 'Ativar agente no laboratório', 'checkbox');
  form.append(provider);
  field('aiEnabled', 'Usar IA na simulação', 'checkbox');
  field('model', 'Modelo', 'select', models);
  for (const [name, label, max] of [
    ['dailyTokens', 'Limite diário de tokens', 100000], ['monthlyTokens', 'Limite mensal de tokens', 1000000],
  ]) {
    const input = field(name, label, 'number');
    input.min = 0; input.max = max; input.step = 1; input.required = true;
  }
  const save = el('button', 'Salvar configuração');
  save.className = 'action';
  const actions = el('div'), probe = el('button', 'Testar conexão com o Gemini'), probeStatus = el('p');
  actions.className = 'agent-wide agent-actions'; status.className = probeStatus.className = 'agent-wide';
  probe.className = 'action'; probe.type = 'button'; probeStatus.setAttribute('role', 'status');
  actions.append(save, probe); form.append(actions, status, probeStatus);
  probe.onclick = async () => {
    probe.disabled = true;
    probeStatus.textContent = 'Testando com o modelo salvo e a cota disponível…';
    try {
      const response = await fetch('/api/ai/test', { method: 'POST' });
      if (!response.ok) throw Error();
      const test = await response.json();
      probeStatus.textContent = test.ok ? 'Conexão confirmada com ' + test.model + '.' : test.diagnostic.message;
      void refresh();
    } catch { probeStatus.textContent = 'Falha ao solicitar o teste ao IsaMig.'; }
    finally { probe.disabled = false; }
  };
  profile.append(el('h2', 'Perfil do agente'), form);
  const metrics = el('article'), usage = el('div'), reload = el('button', 'Atualizar consumo');
  reload.className = 'action';
  usage.setAttribute('role', 'status');
  metrics.append(el('h2', 'Consumo e custo estimado'), usage, reload);

  async function refresh() {
    reload.disabled = true;
    try {
      const response = await fetch('/api/ai/usage');
      if (!response.ok) throw Error();
      const data = await response.json();
      usage.replaceChildren(el('p', data.available
        ? 'Gemini configurado no servidor. Estimativa no plano gratuito: US$ 0,00.'
        : 'Gemini indisponível ou plano gratuito ainda não confirmado no servidor.'));
      if (data.usage) {
        for (const [label, counter] of [['Hoje (UTC)', data.usage.daily], ['Mês (UTC)', data.usage.monthly]]) {
          usage.append(el('p', label + ' · ' + counter.input + ' tokens de entrada · ' + counter.output +
            ' de saída · ' + counter.reservedTokens + ' reservados · ' + counter.requests +
            ' solicitações · ' + counter.unmeasuredRequests + ' sem medição confirmada'));
        }
      }
    } catch {
      usage.textContent = 'Indicadores do Firebase indisponíveis.';
    } finally { reload.disabled = false; }
  }
  reload.onclick = refresh;
  function fill(agent) {
    const defaults = { personality: '', tone: tones[0], aiEnabled: false, model: models[0],
      dailyTokens: 10000, monthlyTokens: 100000, ...agent };
    for (const [key, input] of Object.entries(controls)) {
      if (input.type === 'checkbox') input.checked = defaults[key];
      else input.value = defaults[key];
    }
  }
  fill(model.agent);
  save.disabled = true;
  status.textContent = 'Carregando configuração do Firebase...';
  void fetch('/api/storage/agent').then(async response => {
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.agent) {
      model.agent = data.agent; fill(data.agent); persist();
    }
    status.textContent = 'Configuração pronta para edição.';
    save.disabled = false;
  }).catch(() => { status.textContent = 'Firebase indisponível. A simulação local continua disponível.'; });
  form.onsubmit = async event => {
    event.preventDefault();
    const agent = Object.fromEntries(Object.entries(controls).map(([key, input]) =>
      [key, input.type === 'checkbox' ? input.checked : input.type === 'number' ? input.valueAsNumber : input.value]));
    if (agent.monthlyTokens < agent.dailyTokens) {
      status.textContent = 'O limite mensal precisa ser igual ou maior que o diário.';
      return;
    }
    save.disabled = true;
    try {
      const response = await fetch('/api/storage/agent', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(agent) });
      if (!response.ok) throw Error();
      model.agent = agent; persist();
      status.textContent = 'Configuração salva no Firebase.';
    } catch { status.textContent = 'Não foi possível salvar a configuração.'; }
    finally { save.disabled = false; }
  };

  const lab = el('article'), testForm = el('form'), label = el('label', 'Mensagem fictícia'), message = el('textarea');
  message.required = true; message.maxLength = 2000; label.append(message);
  const run = el('button', 'Simular resposta'), reset = el('button', 'Reiniciar simulação');
  run.className = reset.className = 'action'; reset.type = 'button';
  const mode = el('select'), modeLabel = el('label', 'Modo de atendimento'), chat = el('div'), resultText = el('p');
  for (const [value, name] of [['hybrid', 'Automático (híbrido)'], ['gemini', 'Gemini prioritário'], ['local', 'Somente automações locais']]) {
    mode.append(new Option(name, value));
  }
  modeLabel.append(mode);
  resultText.setAttribute('role', 'status');
  resultText.className = 'agent-result';
  lab.className = 'agent-lab';
  const header = el('div'), title = el('div'), avatar = el('span', 'I');
  header.className = 'agent-chat-header'; avatar.className = 'agent-avatar'; avatar.setAttribute('aria-hidden', 'true');
  title.append(el('h2', 'Laboratório do agente'), el('small', 'Conversa fictícia'));
  header.append(avatar, title, reset);
  chat.className = 'agent-chat'; chat.setAttribute('role', 'log'); chat.setAttribute('aria-label', 'Histórico da simulação');
  testForm.className = 'agent-composer'; label.className = 'agent-message-input'; message.rows = 2;
  let history = [], conversationState, stage = 'Atendimento inicial', stopped = false;
  reset.onclick = () => {
    history = []; conversationState = undefined; stage = 'Atendimento inicial'; stopped = false;
    chat.replaceChildren(); resultText.textContent = ''; message.value = ''; run.disabled = false; message.focus();
  };
  function bubble(text, className, source, detail) {
    const item = el('div');
    item.className = 'agent-bubble ' + className;
    item.append(el('small', source), el('p', text));
    if (detail) item.append(el('small', detail));
    chat.append(item);
  }
  testForm.onsubmit = async event => {
    event.preventDefault();
    const text = message.value.trim();
    if (!text || stopped || run.disabled) return;
    run.disabled = reset.disabled = true;
    resultText.textContent = 'Processando mensagem…';
    try {
      const response = await fetch('/api/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history, conversationState, stage, mode: mode.value, draft: drafts(text) }) });
      if (!response.ok) throw Error();
      const result = await response.json();
      stage = result.stage;
      conversationState = result.conversationState;
      const displayed = result.privacyBlocked ? '[Entrada omitida por segurança]' : text;
      bubble(displayed, 'agent-customer', 'Cliente');
      const gemini = result.replyOrigin === 'gemini';
      bubble(result.reply, gemini ? 'agent-gemini' : 'agent-local', gemini ? 'Resposta gerada pelo Gemini' : result.aiClassification ? 'Resposta local · classificação Gemini' : 'Resposta local',
        result.aiDiagnostic.message);
      while (chat.children.length > 16) chat.firstChild.remove();
      chat.scrollTop = chat.scrollHeight;
      history = [...history, { role: 'cliente', text: displayed.slice(0, 500) },
        { role: 'agente', text: result.reply.slice(0, 500) }].slice(-8);
      stopped = result.handoff;
      resultText.textContent = describeSimulation(result);
      message.value = '';
      if (!stopped) message.focus();
      void refresh();
    } catch { resultText.textContent = 'Não foi possível completar a simulação.'; }
    finally { run.disabled = stopped; reset.disabled = false; }
  };
  testForm.append(label, run);
  lab.append(header, modeLabel, chat, testForm, resultText);
  view.replaceChildren(profile, metrics, lab);
  void refresh();
}
