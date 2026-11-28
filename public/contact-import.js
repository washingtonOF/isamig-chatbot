// CSV laboratory: no network requests or external delivery.
export function parseContacts(csv){
 if(typeof csv!=='string'||csv.length>500000)throw Error('Arquivo inválido ou muito grande');
 const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
 const sep=lines[0]?.includes(';')?';':',';
 function split(line){const out=[];let v='',quoted=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){v+='"';i++}else quoted=!quoted}else if(c===sep&&!quoted){out.push(v.trim());v=''}else v+=c}if(quoted)throw Error('Aspas inválidas');out.push(v.trim());return out}
 const header=split(lines.shift()||'').map(x=>x.toLowerCase());
 const keys=['nome','telefone','autorizacao','data_autorizacao'];if(!keys.every(k=>header.includes(k)))throw Error('Colunas obrigatórias: '+keys.join(', '));
 const accepted=[],rejected=[],seen=new Set();
 for(const [i,line] of lines.entries()){if(!line.trim())continue;try{const row=split(line);const get=k=>row[header.indexOf(k)]||'';let phone=get('telefone').replace(/\D/g,'');if(phone.length===10||phone.length===11)phone='55'+phone;const date=get('data_autorizacao');if(!get('nome')||!/^55[1-9][0-9][0-9]{8,9}$/.test(phone)||get('autorizacao').toLowerCase()!=='sim'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>new Date().toISOString().slice(0,10)||seen.has(phone))throw Error('Dados inválidos, duplicados ou sem autorização declarada');seen.add(phone);accepted.push({name:get('nome'),phone,date})}catch(e){rejected.push({line:i+2,reason:e.message})}}
 return {accepted,rejected};
}
