// The saved revision and snapshot identify the last cloud state this browser saw.
export function createRevisionSync({ path, key, read, apply, empty, validate, decode = value => value, status, refresh, canLoad = () => true }) {
  const storageKey = 'isamig-sync-' + key;
  let base;
  try { base = JSON.parse(localStorage.getItem(storageKey)); } catch {}
  let timer, busy = false, pending = false, conflict = false, delay = 1000, blocked = false;
  const fingerprint = value => JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
  });
  const remember = (revision, data) => {
    base = { revision, data: fingerprint(data) };
    try { localStorage.setItem(storageKey, JSON.stringify(base)); } catch {}
  };

  function schedule(ms = 350) {
    clearTimeout(timer);
    timer = setTimeout(() => void sync(), ms);
  }

  async function sync(resolution) {
    if (!document.body.classList.contains('authenticated')) return;
    if (busy) {
      if (!resolution) pending = true;
      return;
    }
    if ((blocked || conflict) && !resolution) return;
    clearTimeout(timer);
    busy = true;
    pending = false;
    let retry = false;
    try {
      const local = read(), snapshot = fingerprint(local);
      const response = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error('Firebase indisponível. Dados locais preservados.');
      const { revision, ...payload } = await response.json();
      if (!Number.isSafeInteger(revision) || revision < 0 || !validate(payload)) throw Error('Resposta inválida do Firebase.');
      const cloud = decode(payload);
      if (snapshot !== fingerprint(read())) {
        pending = true;
        return;
      }
      const current = fingerprint(cloud);
      const cloudChanged = base?.revision !== revision || base.data !== current;
      const localChanged = base ? base.data !== snapshot : !empty(local);
      if (current === snapshot) {
        remember(revision, local);
      } else if (resolution === 'load' || (!localChanged && resolution !== 'publish' && revision !== 0)) {
        if (!canLoad(local, cloud)) {
          conflict = true;
          status('A versão da nuvem deixaria de preservar um descadastro local.');
          return;
        }
        apply(cloud);
        remember(revision, cloud);
        refresh();
      } else if (resolution === 'publish' || !cloudChanged || (revision === 0 && !base?.revision) || current === base?.data) {
        const write = await fetch(path, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...local, revision }), signal: AbortSignal.timeout(15000),
        });
        if (write.status === 409) {
          conflict = true;
          status('Conflito de revisão ou descadastro protegido. Dados locais preservados.');
          return;
        }
        if ([400, 413, 415].includes(write.status)) {
          blocked = true;
          status('O Firebase recusou os dados ou o tamanho dos registros. Revise os dados locais.');
          return;
        }
        if (!write.ok) throw Error('Falha ao sincronizar. Dados locais preservados.');
        const saved = await write.json();
        if (saved.revision !== revision + 1) throw Error('Resposta inválida ao salvar.');
        remember(saved.revision, local);
      } else {
        conflict = true;
        status('As versões local e da nuvem divergem. Escolha qual versão usar.');
        return;
      }
      conflict = blocked = false;
      delay = 1000;
      status('Sincronização automática ativa.');
    } catch (error) {
      status(error.message === 'Failed to fetch' ? 'Firebase indisponível. Dados locais preservados.' : error.message);
      retry = true;
      schedule(delay);
      delay = Math.min(delay * 2, 60000);
    } finally {
      busy = false;
      if (!retry && pending && !blocked && !conflict) schedule();
    }
  }

  return {
    sync,
    changed() {
      blocked = false;
      if (!conflict) {
        status('Alterações locais pendentes de sincronização.');
        schedule();
      }
    },
  };
}
