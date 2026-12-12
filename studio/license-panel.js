import {editionRows} from './editions.js';

const MAX_FILE_BYTES=256*1024;
const reasons=Object.freeze({
  'not-configured':'Выдача лицензий не настроена',
  'no-license':'Лицензия не установлена',
  'license-expired':'Срок лицензии истёк',
  'revoked':'Лицензия отозвана',
  'invalid-license':'Пакет лицензии отклонён',
  'invalid-revocation':'Список отзывов отклонён',
  'stale-revocation':'Список отзывов устарел',
  'clock-rollback':'Дата устройства не прошла проверку',
  'storage-error':'Хранилище активации недоступно',
  'revocation-expired':'Нужен свежий список отзывов'
});

// The integrator passes a verifier with real, pinned issuer keys. The private
// demo intentionally has none and does not persist, upload or request files.
export function mountLicensePanel(host,{verifier=null,onPreview=()=>{}}={}){
  const doc=host.ownerDocument, life=new AbortController();
  const el=(tag,text)=>{const node=doc.createElement(tag);if(text)node.textContent=text;return node;};
  const panel=el('section');panel.className='edition-panel';
  panel.setAttribute('aria-label','Сравнение версий и активация');
  const status=el('p');status.className='edition-status';status.setAttribute('role','status');
  const info=el('p','Это приватная лаборатория. Pro можно попробовать без ключа. Предпросмотр не выдаёт коммерческую лицензию.');
  const table=el('table');const caption=el('caption','Сравнение возможностей');table.append(caption);
  const thead=el('thead'), head=el('tr');
  for(const name of ['Возможности','Free','Pro']){const th=el('th',name);th.scope='col';head.append(th);}
  thead.append(head);table.append(thead);
  const tbody=el('tbody');
  for(const [name,free,pro] of editionRows.ru){
    const tr=el('tr'),th=el('th',name);th.scope='row';tr.append(th,el('td',free),el('td',pro));tbody.append(tr);
  }
  table.append(tbody);
  const actions=el('div');actions.className='pane-row';
  const action=(title,fn)=>{
    const b=el('button',title);b.type='button';b.addEventListener('click',fn,{signal:life.signal});actions.append(b);return b;
  };
  action('Попробовать Pro',onPreview);
  const link=el('a','Подробнее о версиях');link.href='../portal/#plans';actions.append(link);
  function show(state=verifier?.status?.()){
    if(life.signal.aborted)return;
    const label=state?.active?'Pro активирован':reasons[state?.reason??(verifier?'no-license':'not-configured')]??'Лицензия не активирована';
    status.textContent='Статус: '+label;
    if(state?.active&&Number.isFinite(state.expiresAt)){
      const until=new Date(state.expiresAt*1000);
      if(Number.isFinite(until.valueOf()))status.append(' · до '+until.toLocaleDateString('ru-RU'));
    }
  }
  if(verifier){
    const file=el('input');file.type='file';file.accept='application/json,.json';file.hidden=true;
    const buttons=[];
    const perform=async fn=>{
      for(const b of buttons)b.disabled=true;
      try{const result=await fn();show();if(result?.accepted===false&&!life.signal.aborted)status.append('. Операция не принята: '+(reasons[result.reason]??'проверка не пройдена'));}catch{if(!life.signal.aborted)status.textContent='Статус: не удалось проверить пакет лицензии';}
      finally{if(!life.signal.aborted)for(const b of buttons)b.disabled=false;}
    };
    buttons.push(action('Импортировать пакет лицензии',()=>file.click()));
    buttons.push(action('Удалить активацию',()=>void perform(()=>verifier.clear())));
    file.addEventListener('change',()=>{
      const selected=file.files?.[0];file.value='';
      if(!selected)return;
      void perform(async()=>{
        if(selected.size>MAX_FILE_BYTES)throw new Error('size');
        const bundle=JSON.parse(await selected.text());
        if(!bundle||typeof bundle.license!=='string'||typeof bundle.revocation!=='string')throw new Error('format');
        if(!life.signal.aborted)return verifier.activate({license:bundle.license,revocation:bundle.revocation});
      });
    },{signal:life.signal});
    panel.append(file);
    void perform(()=>verifier.restore());
  }else{
    actions.append(el('span','Активация пока недоступна: ключи издателя не подключены.'));
  }
  panel.append(status,info,table,actions);host.append(panel);show();
  return {destroy(){life.abort();panel.remove();}};
}
