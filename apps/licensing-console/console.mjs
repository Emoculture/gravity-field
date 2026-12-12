const $=id=>document.getElementById(id);
const admin=document.body.dataset.console==='admin';
const status=$('status'),view=$('view'),rail=$('rail'),auth=$('auth'),workspace=$('workspace');
const roleNames={user:'Разработчик',support:'Поддержка',licensor:'Выдача лицензий',admin:'Администратор'};
const planNames={'pro-individual':'Pro Individual','pro-team':'Pro Team',free:'Free'};
const terms={active:'Активна',expired:'Истекла',revoked:'Отозвана',disabled:'Отключена',pending:'Ожидает',trial:'Пробный',approved:'Одобрен',fulfilled:'Исполнен',cancelled:'Отменён',inactive:'Неактивно',rejected:'Отклонён',declined:'Отклонён'};
const message={
  admin_2fa_required:'Откройте настройки безопасности в кабинете и включите 2FA для административного доступа.',
  login_required:'Войдите в свой кабинет.',
  'seat-limit':'Лимит мест исчерпан. Деактивируйте ненужное устройство.',
  'license-unavailable':'Лицензия истекла или была отозвана.',
  'activation-not-found':'Активация не найдена или уже деактивирована.',
  trial_already_used:'Пробный доступ уже использован.',
  order_already_pending:'Такой тестовый заказ уже ждёт решения.',
  subscription_already_active:'Тестовая подписка уже действует.',
  invalid_credentials:'Не удалось войти. Проверьте имя, пароль и код.',
  invalid_login:'Не удалось войти. Проверьте имя, пароль и код.',
  totp_required:'Введите одноразовый код.',
  invalid_totp:'Код не принят.',
  bad_request:'Проверьте значения полей.',
  rate_limited:'Слишком много попыток. Попробуйте позже.',
  forbidden:'У этой учётной записи нет доступа.',
  unauthorized:'Сессия истекла. Войдите заново.',
  not_found:'Запись не найдена или недоступна.',
  conflict:'Операция недоступна в текущем состоянии.',
  second_factor_required:'Введите одноразовый или резервный код.',
  second_factor_invalid:'Код не принят.',
  choose_one_second_factor:'Введите только один код.',
  signature_unavailable:'Этот браузер не может проверить подпись. Файл не сохранён.',
  signature_invalid:'Проверка целостности или подписи не прошла. Файл не сохранён.',
  package_unavailable:'Сборка ещё не добавлена в приватный реестр.'
};
let actor=null,model={},tab='',secretPanel=null,draft=null;
const privileged=()=>actor&&['support','licensor','admin'].includes(actor.role);
const list=v=>Array.isArray(v)?v:[];
const fmt=v=>{
  if(v===null||v===undefined||v==='')return '—';
  if(typeof v==='boolean')return v?'Да':'Нет';
  return typeof v==='string'||typeof v==='number'?String(v):'—';
};
const label=v=>terms[v]??planNames[v]??fmt(v);
const when=v=>{
  if(!v)return '—';
  const date=new Date(typeof v==='number'&&v<1e12?v*1000:v);
  return Number.isNaN(date.valueOf())?'—':new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short'}).format(date);
};
function ctxStatus(text='',error=false){
  status.textContent=text; status.toggleAttribute('data-error',error);
}
async function request(path,data,{binary=false}={}){
  const init={credentials:'same-origin',cache:'no-store'};
  if(data!==undefined)Object.assign(init,{method:'POST',headers:{'Content-Type':'application/json','X-Gravity-Request':'1'},body:JSON.stringify(data)});
  const res=await fetch('/api'+path,init).catch(()=>{throw Error('offline')});
  if(binary&&res.ok)return res;
  const content=await res.json().catch(()=>({}));
  if(!res.ok){const err=Error(typeof content.error==='string'?content.error:'request_failed');err.code=res.status;throw err;}
  return content;
}
function say(err){
  ctxStatus(message[err.message]??(err.code===403?message.forbidden:err.code===401?message.unauthorized:
      err.code===429?message.rate_limited:err.message==='offline'?'Локальный сервер недоступен.':'Операция не выполнена. Проверьте поля и журнал.'),true);
}
function el(tag,props={},...children){
  const node=document.createElement(tag);
  for(const [key,value] of Object.entries(props)){
    if(value===undefined||value===null)continue;
    if(key==='cls')node.className=value;
    else if(key==='on')node.addEventListener('click',value);
    else if(key==='data')for(const [k,v] of Object.entries(value))node.dataset[k]=v;
    else if(typeof value==='boolean')node.toggleAttribute(key,value);
    else node.setAttribute(key,String(value));
  }
  for(const child of children.flat(Infinity))if(child!=null)node.append(child instanceof Node?child:document.createTextNode(fmt(child)));
  return node;
}
function action(text,fn,{primary=false,disabled=false}={}){
  const b=el('button',{type:'button',cls:primary?'primary':null,disabled},text);
  b.addEventListener('click',async()=>{
    b.disabled=true;
    try{await fn();}catch(e){say(e);}finally{b.disabled=disabled;}
  });
  return b;
}
const field=(name,title,options={})=>[name,title,options];
function form(fields,submit,handler,{primary=true}={}){
  const f=el('form');
  for(const [name,title,opts] of fields){
    const {choices,placeholder,optional,value,type='text',autocomplete,pattern,min,max,maxlength,step,inputmode}=opts;
    const c=choices?el('select',{name,required:!optional},choices.map(([v,t])=>el('option',{value:v},t))):
      el('input',{name,type,required:!optional,placeholder,autocomplete,pattern,min,max,maxlength,step,inputmode});
    if(value!==undefined)c.value=value;
    f.append(el('label',{},title,c));
  }
  const b=el('button',{type:'submit',cls:primary?'primary':null},submit);
  f.append(el('div',{cls:'actions'},b));
  f.addEventListener('submit',async e=>{
    e.preventDefault();b.disabled=true;const values=Object.fromEntries(new FormData(f));
    try{await handler(values);}
    catch(err){say(err);}
    finally{for(const t of f.querySelectorAll('input[type=password],input[autocomplete=one-time-code]'))t.value='';b.disabled=false;}
  });
  return f;
}
const para=(text,quiet=true)=>el('p',{cls:quiet?'muted':null},text);
function panel(title,...children){
  return el('section',{cls:'panel',data:{gravityWindow:'view-'+(tab||'intro')+'-'+view.querySelectorAll('.panel').length}},el('h2',{},title),children);
}
function table(headers,items,empty='Записей пока нет.'){
  if(items.length===0)return para(empty);
  return el('table',{cls:'table'},
    el('thead',{},el('tr',{},headers.map(v=>el('th',{scope:'col'},v)))),
    el('tbody',{},items.map(row=>el('tr',{},row.map((v,i)=>el('td',{data:{label:headers[i]}},el('span',{},v)))))));
}
function describe(pairs){return el('dl',{},pairs.map(([k,v])=>[el('dt',{},k),el('dd',{},fmt(v))]));}
function choices(items,k='id',display='name'){
  return list(items).map(item=>[item[k],item[display]??item[k]]).filter(([id])=>typeof id==='string'&&id);
}
const secretCopy=(title,text)=>el('div',{cls:'secret',tabindex:'0','aria-label':title},text);
const licenseState=l=>l.status??(l.revokedAt?'revoked':l.expiresAt&&l.expiresAt*1000<=Date.now()?'expired':'active');
const days=n=>Math.floor(Date.now()/1000)+(Number(n)*86400);
const planOptions=Object.entries(planNames).filter(([k])=>k!=='free');

async function loadModel(){
  const current=actor;
  if(!current||(admin&&!privileged()))return;
  const next=await request(admin?'/admin':'/account');
  if(actor!==current)return;
  model=next;render();
}
async function save(path,data,msg='Сохранено.'){
  await request(path,data);ctxStatus(msg);await loadModel();
}
function toWorkspace(){
  workspace.hidden=!actor||(admin&&!privileged());auth.hidden=!workspace.hidden;
  $('identity').textContent=actor?`${fmt(actor.username??actor.id)} / ${roleNames[actor.role]??'Учётная запись'}`:'';
  $('switch-view').hidden=!admin&&!privileged();
  if(workspace.hidden)drawAuth();
  else loadModel().catch(say);
  refreshMaterials();
}
const loginFields=register=>[
  field('username','Имя пользователя',{autocomplete:'username',maxlength:'40'}),
  field('password','Пароль',{type:'password',autocomplete:register?'new-password':'current-password',maxlength:'256'}),
  ...(register?[]:[field('code','Двухфакторный или резервный код',{optional:true,autocomplete:'one-time-code',maxlength:'64'})])
];
function drawAuth(register=false){
  const box=$('auth-card');box.replaceChildren();
  if(actor&&admin&&!privileged()){
    box.append(el('h2',{},'Нет доступа'),para('Для просмотра административного раздела требуется отдельная роль.'),
      el('a',{cls:'button',href:'/account/'},'Перейти в кабинет'));return;
  }
  if(admin)register=false;
  box.append(el('h2',{},register?'Регистрация':'Вход'));
  if(register)box.append(para('Создайте тестовую учётную запись. Электронная почта не нужна.'));
  box.append(form(loginFields(register),register?'Создать учётную запись':'Войти',async data=>{
    const clean={username:data.username,password:data.password};
    if(data.code)clean[/^\d{6}$/.test(data.code)?'otp':'recoveryCode']=data.code;
    const reply=await request('/auth/'+(register?'register':'login'),clean);
    if(!reply.actor)throw Error('request_failed');
    actor=reply.actor;draft=null;tab='';ctxStatus('');toWorkspace();
  }));
  if(!admin)box.append(el('div',{cls:'actions'},action(register?'У меня есть учётная запись':'Создать учётную запись',()=>drawAuth(!register))));
}
$('logout').addEventListener('click',async()=>{
  try{await request('/auth/logout',{});actor=null;model={};draft=null;secretPanel=null;tab='';view.replaceChildren();ctxStatus('Вы вышли из системы.');toWorkspace();}
  catch(e){say(e);}
});
function downloadAs(name,blob){
  const url=URL.createObjectURL(blob), a=el('a',{href:url,download:name});
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
const downloadJson=(name,data)=>downloadAs(name,new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
function licenseChoices(){
  return list(model.licenses).map(l=>[l.id,`${l.kind==='team'?'Командная':'Индивидуальная'} / ${fmt(l.id)}`]);
}
const opLabel=op=>op==='activate'?'Активировать':'Деактивировать';
async function activation(data,operation){
  const payload={licenseId:data.licenseId,installationId:data.installationId};
  const reply=await request('/license/challenge',{...payload,operation});
  const result=await request('/license/'+operation,{...payload,nonce:reply.nonce??reply.challenge});
  if(operation==='activate'&&typeof result.license==='string'&&typeof result.revocation==='string'){
    draft={license:result.license,revocation:result.revocation};
    ctxStatus('Активировано. Скачайте подписанный пакет для офлайн-проверки.');
  }else if(operation==='deactivate'){draft=null;ctxStatus('Устройство деактивировано.');}
  else {ctxStatus('Активация записана.');}
  await loadModel();
}
function licenses(){
  const rows=list(model.licenses);
  view.append(panel('Лицензии',table(['Идентификатор','Тип','Состояние','Истекает','Места'], rows.map(x=>[
    x.id,x.kind==='team'?'Командная':'Индивидуальная',label(licenseState(x)),when(x.expiresAt),x.seats
  ]),'У этой учётной записи нет лицензий.')));
  if(rows.length)view.append(panel('Новая активация',para('Назовите установку условным идентификатором. Не вводите серийный номер, почту или другие личные данные.'),
    form([field('licenseId','Лицензия',{choices:licenseChoices()}),field('installationId','Идентификатор установки',{pattern:'[A-Za-z0-9._:@-]{1,96}',maxlength:'96'})],
      'Активировать',(d)=>activation(d,'activate'))));
  if(rows.length)view.append(panel('Проверка отзывов',para('Скачайте свежий подписанный снимок для приложения, которое проверяет уже установленную лицензию.'),action('Скачать список отзывов',async()=>{const r=await request('/license/revocation');if(typeof r.revocation!=='string')throw Error('request_failed');downloadJson('gravity-revocations.json',r);})));
  if(draft)view.append(panel('Офлайн-пакет',para('Пакет привязан к установке и содержит подписанное состояние отзывов. Не отправляйте его другим людям.'),
      action('Скачать подписанный пакет',()=>downloadJson('gravity-offline-activation.json',draft),{primary:true})));
}
function devices(){
  const rows=list(model.activations);
  view.append(panel('Устройства и история',table(['Установка','Лицензия','Активация','Состояние',''],rows.map(x=>[
    x.installationId,x.licenseId,when(x.activatedAt??x.createdAt??x.at),label(x.status??(x.endedAt||x.deactivatedAt||x.revokedAt?'inactive':'active')),
    (x.active===false||x.endedAt||x.deactivatedAt||x.revokedAt||['revoked','inactive','expired'].includes(x.status)||!x.installationId||!x.licenseId)?'—':
      action('Деактивировать',async()=>{if(confirm('Деактивировать эту установку?'))await activation(x,'deactivate');})
  ]),'Активаций пока нет.')));
}
function teams(){
  view.append(panel('Команды',para('Членство действует только на локальном стенде. Добавление по имени не отправляет приглашения.'),
    form([field('name','Название команды',{maxlength:'64'})],'Создать команду',d=>save('/team',d,'Команда создана.'))));
  for(const team of list(model.teams)){
    const editable=(team.ownerId===actor.id||team.role==='owner'||team.role==='manager'||team.canManage===true);
    const group=panel(fmt(team.name),para('ID команды: '+fmt(team.id)),table(['Пользователь','Роль',''],list(team.members).map(x=>[
      x.username??x.userId??x.id,({owner:'Владелец',manager:'Управляющий',member:'Участник'})[x.role]??x.role,
      x.role!=='owner'&&((x.userId??x.id)===actor.id||team.role==='owner'||(team.role==='manager'&&x.role==='member'))?
      action((x.userId??x.id)===actor.id?'Выйти из команды':'Удалить',()=>{
        if(confirm((x.userId??x.id)===actor.id?'Покинуть команду?':'Удалить участника команды?'))return save('/team/remove',{teamId:team.id,userId:x.userId??x.id});
      }):'—'
    ])));
    if(editable)group.append(form([field('username','Имя участника',{maxlength:'40'}),field('role','Роль',{choices:team.role==='owner'?[['member','Участник'],['manager','Управляющий']]:[['member','Участник']]})],
      'Добавить участника',d=>save('/team/member',{teamId:team.id,...d})));
    const members=list(team.members).filter(x=>x.role!=='owner');
    if(team.role==='owner'&&members.length){
      group.append(form([field('userId','Участник',{choices:choices(members,'id','username')}),field('role','Новая роль',{choices:[['member','Участник'],['manager','Управляющий']]})],
        'Сменить роль',d=>save('/team/role',{teamId:team.id,...d})));
      group.append(form([field('userId','Новый владелец',{choices:choices(members,'id','username')})],
        'Передать команду',d=>{if(confirm('Передать владение этой командой?'))return save('/team/transfer',{teamId:team.id,...d});},{primary:false}));
    }
    view.append(group);
  }
}
function safeFileName(header){
  const match=/(?:^|;)[ ]*filename="?([A-Za-z0-9._-]{1,120})"?(?:;|$)/i.exec(header??'');
  return match?.[1]??'gravity-field-package.zip';
}
async function registryDownload(packageId){
  const {token}=await request('/registry/token',{packageId});
  if(typeof token!=='string')throw Error('request_failed');
  const res=await request('/registry/download',{token},{binary:true});
  if(!(res instanceof Response))throw Error('request_failed');
  const name=safeFileName(res.headers.get('Content-Disposition'));
  const kid=res.headers.get('X-Gravity-Key-Id');
  const digest=res.headers.get('X-Gravity-Digest');
  const signature=res.headers.get('X-Gravity-Signature');
  const bytes=await res.arrayBuffer();
  if(!kid||!/^[-A-Za-z0-9._:]{1,96}$/.test(kid)||!digest||!/^[a-f0-9]{64}$/.test(digest)||!signature||
      !/^[-_A-Za-z0-9]{86}$/.test(signature)||name==='gravity-field-package.zip'||!/^[-A-Za-z0-9._:]{1,96}$/.test(packageId))throw Error('signature_invalid');
  if(!crypto.subtle)throw Error('signature_unavailable');
  const actual=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(actual!==digest)throw Error('signature_invalid');
  const pins=await request('/registry/pins');
  const pin=list(pins.keys).find(x=>x.id===kid);
  if(!pin?.jwk)throw Error('signature_invalid');
  const sig=Uint8Array.from(atob(signature.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
  const msg=new TextEncoder().encode(['gravity-registry-artifact:v1',kid,packageId,name,digest,bytes.byteLength,''].join('\n'));
  let valid;
  try{
    const key=await crypto.subtle.importKey('jwk',pin.jwk,{name:'Ed25519'},false,['verify']);
    valid=await crypto.subtle.verify('Ed25519',key,sig,msg);
  }catch{throw Error('signature_unavailable');}
  if(!valid)throw Error('signature_invalid');
  downloadAs(name,new Blob([bytes],{type:'application/octet-stream'}));
  ctxStatus('Целостность и подпись подтверждены. Сборка скачана.');
}
function packages(){
  view.append(panel('Сборки',table(['Пакет','Версия','Доступ','SHA-256',''],list(model.packages).map(x=>[
    x.name??x.id,x.version,label(x.tier??x.product??x.plan??x.status),x.digest??x.sha256,
    (x.available===false||x.entitled===false||x.allowed===false)?'Недоступно': action('Скачать',()=>registryDownload(x.packageId??x.id))
  ]),'В приватном реестре ещё нет сборок.')));
}
function orders(){
  view.append(panel('Подписки и пробный доступ',para('Все действия на этом стенде имитируют коммерческий процесс. Деньги не списываются.'),
    table(['Тариф','Состояние','Истекает',''],list(model.subscriptions).map(x=>[
      label(x.plan),label(x.status??(x.cancelledAt?'cancelled':x.expiresAt*1000>Date.now()?'active':'expired')),when(x.expiresAt??x.endsAt),
      !x.cancelledAt&&x.expiresAt*1000>Date.now()?action('Отменить',()=>{if(confirm('Отменить тестовую подписку?'))return save('/commerce/cancel',{subscriptionId:x.id});}):'—'
    ])),model.trial?describe([['Пробный тариф',label(model.trial.plan)],['До',when(model.trial.expiresAt)],['Доступ к Pro не выдаётся','Тестовый режим']]):form([field('plan','Тариф пробного доступа',{choices:planOptions})],'Запросить пробный доступ',d=>save('/commerce/trial',d))));
  view.append(panel('Тестовые заказы',table(['Заказ','Тариф','Состояние','Создан'],list(model.orders).map(x=>[
    x.id,label(x.plan),label(x.status),when(x.createdAt??x.at)
  ])),form([field('plan','Тариф заказа',{choices:planOptions})],'Создать тестовый заказ',d=>save('/commerce/order',d))));
}
const twoFactorCode=field('otp','Одноразовый код',{autocomplete:'one-time-code',inputmode:'numeric',pattern:'[0-9]{6}',maxlength:'6'});
function security(){
  const account=model.account??{};
  const enabled=account.twoFactorEnabled??account.totpEnabled??account.mfaEnabled??Boolean(account.twoFactor===true);
  const items=panel('Двухфакторная аутентификация',para(enabled?'Включена. Храните резервные коды отдельно.':'Не включена. Добавьте приложение с одноразовыми кодами.'));
  if(secretPanel?.secret&&!enabled){
    items.append(para('Добавьте аккаунт в приложении-аутентификаторе вручную. Этот секрет больше никому не показывайте.'),
      secretCopy('Секрет настройки 2FA',secretPanel.secret),form([twoFactorCode],'Подтвердить настройку',async data=>{
        const reply=await request('/auth/2fa/confirm',data);secretPanel={recoveryCodes:list(reply.recoveryCodes)};
        ctxStatus('Двухфакторная аутентификация включена.');await loadModel();
      }));
  }else if(!enabled){
    items.append(action('Начать настройку 2FA',async()=>{
      secretPanel=await request('/auth/2fa/start',{});render();
    },{primary:true}));
  }else{
    items.append(form([twoFactorCode,field('password','Текущий пароль',{type:'password',autocomplete:'current-password'})],
      'Отключить 2FA',async data=>{if(!confirm('Отключить двухфакторную аутентификацию?'))return;await save('/auth/2fa/disable',data);secretPanel=null;render();},{primary:false}));
  }
  if(secretPanel?.recoveryCodes?.length){
    items.append(para('Сохраните резервные коды сейчас: повторно они не показываются.'),
      secretCopy('Резервные коды',secretPanel.recoveryCodes.join('\n')),
      action('Скрыть резервные коды',()=>{secretPanel=null;render();}));
  }
  view.append(items);
}
function users(){
  const rows=list(model.users);
  view.append(panel('Пользователи',table(['Имя','Роль','2FA','Состояние',''],rows.map(u=>[
    el('span',{},u.username??u.id,el('small',{cls:'identifier'},u.id)),roleNames[u.role]??u.role,u.twoFactor??u.twoFactorEnabled??u.totpEnabled??u.mfaEnabled, u.disabled?'Отключён':'Доступен',
    actor.role==='admin'&&u.id!==actor.id?
      action(u.disabled?'Включить':'Отключить',()=>{if(confirm(u.disabled?'Вернуть доступ пользователю?':'Отключить доступ и завершить сессии пользователя?'))return save('/admin/user-disabled',{id:u.id,disabled:!u.disabled});}):'—'
  ]))));
  if(actor.role==='admin'&&rows.some(u=>u.id!==actor.id))view.append(panel('Права администратора',para('Назначайте минимальный набор прав. Изменение роли завершает текущие сессии пользователя.'),
    form([field('id','Пользователь',{choices:choices(rows.filter(u=>u.id!==actor.id),'id','username')}),field('role','Роль',{choices:Object.entries(roleNames)})],
      'Изменить роль',d=>save('/admin/user-role',d))));
}
function adminLicenses(){
  view.append(panel('Лицензии',table(['Идентификатор','Владелец','Тип','Действительна до','Состояние',''],list(model.licenses).map(x=>[
    x.id,x.subjectId,x.kind==='team'?'Командная':'Индивидуальная',when(x.expiresAt),label(licenseState(x)),
    (['revoked','expired'].includes(licenseState(x)))?'—':el('span',{cls:'actions'},
      action('Отозвать',()=>{if(confirm('Отозвать лицензию и связанные активации?'))return save('/admin/revoke',{licenseId:x.id});}),
      action('Перевыпустить',()=>{if(confirm('Отозвать старую лицензию и выпустить новую?'))return save('/admin/reissue',{licenseId:x.id});}))
  ]))));
  if(['admin','licensor'].includes(actor.role)){
    const subjects=list(model.subjects).filter(v=>v.id&&['individual','team'].includes(v.kind));
    if(subjects.length){
      view.append(panel('Выпустить лицензию',para('Выберите зарегистрированного пользователя или существующую команду.'),
        form([field('subject','Получатель',{choices:subjects.map(x=>[x.kind+'|'+x.id,(x.kind==='team'?'Команда: ':'Пользователь: ')+(x.name??x.id)])}),
          field('duration','Срок, дней',{type:'number',min:'1',max:'365',value:'30'}),
          field('seats','Места',{type:'number',min:'1',max:'32',value:'1'})],'Выпустить',d=>{
          const [kind,subjectId]=d.subject.split('|');
          return save('/admin/issue',{kind,subjectId,expiresAt:days(d.duration),seats:Number(d.seats)},'Лицензия выпущена.');
        })));
    } else view.append(panel('Выпустить лицензию',para('Нет доступных получателей. Сначала зарегистрируйте пользователя или создайте команду.')));
    if(actor.role==='admin')view.append(panel('Ротация подписи',para('Новые пакеты получат новую подпись. Старый открытый ключ действует для ранее подписанных пакетов до окончания переходного срока.'),
      form([field('purpose','Назначение ключа',{choices:[['license','Лицензии'],['revocation','Снимки отзывов']]})],
        'Запустить ротацию',d=>{if(confirm('Выполнить ротацию выбранного ключа?'))return save('/admin/rotate',d);},{primary:false}),
      form([field('keyId','ID выведенного ключа',{maxlength:'96'})],'Запретить старый ключ',d=>{
        if(confirm('Удалить выведенный ключ из списка доверия?'))return save('/admin/retired-pin',d);
      },{primary:false})));

  }
}
function products(){
  const products=list(model.products);
  view.append(panel('Продукты',table(['Пакет','Версия','Доступ','Контрольная сумма'],products.map(x=>[
    typeof x==='string'?x:x.name??x.id,x.version,label(x.tier??x.product??x.plan??x.status),x.digest??x.sha256
  ]))));
  if(actor.role==='admin')view.append(panel('Исключение для пользователя',para('Разрешение здесь снимает индивидуальную блокировку. Оно не выдаёт права Pro без действующей лицензии.'),
    form([field('id','Пользователь',{choices:choices(model.users,'id','username')}),
      field('packageId','Пакет',{choices:[['pro-sdk','Pro SDK']]}),
      field('allowed','Доступ',{choices:[['false','Блокировать'],['true','Вернуть обычную проверку']]} )],
      'Сохранить',d=>save('/admin/product',{...d,allowed:d.allowed==='true'}))));
}
const eventNames={
  'auth.login':'Вход', 'auth.logout':'Выход', 'license.issue':'Лицензия выпущена',
  'license.revoke':'Лицензия отозвана', 'license.activate':'Активация', 'license.deactivate':'Деактивация'
};
function events(){
  view.append(panel('События безопасности',table(['Дата','Действие','Кто','Объект'],list(model.events).map(x=>[
    when(x.at??x.ts??x.time??x.createdAt),eventNames[x.action]??x.action,
    typeof x.actor==='string'?x.actor:(x.actor?.username??x.actor?.id??x.actorId),
    typeof x.subject==='string'?x.subject:(x.subject?.id??x.subjectId)
  ]))));
}
function stats(){
  const s=model.stats??{};
  view.append(panel('Статистика активаций',describe([
    ['Всего активаций',s.totalActivations??s.activations],
    ['Активных устройств',s.liveActivations??s.activeActivations??s.activeDevices??s.active],
    ['Всего лицензий',s.totalLicenses??s.licenses],
    ['Действующих лицензий',s.liveLicenses],
    ['Версия списка отзывов',s.revocationSerial]
  ])));
}
function adminOrders(){
  view.append(panel('Тестовые заказы',para('Одобрение меняет только состояние стенда и не запускает оплату.'),
    table(['Заказ','Тариф','Пользователь','Состояние',''],list(model.orders).map(x=>[
      x.id,label(x.plan),x.actorId??x.userId??x.subjectId,label(x.status),
      x.status==='pending'?el('span',{cls:'actions'},
        action('Одобрить',()=>save('/admin/order',{orderId:x.id,status:'approved'})),
        action('Отклонить',()=>save('/admin/order',{orderId:x.id,status:'declined'}))):'—'
    ]))));
}
const userSections={
  licenses:['Лицензии',licenses],devices:['Устройства',devices],team:['Команды',teams],
  builds:['Сборки',packages],orders:['Заказы',orders],security:['Безопасность',security]
};
const adminSections={
  stats:['Статистика',stats],users:['Пользователи',users],licenses:['Лицензии',adminLicenses],
  products:['Продукты',products],events:['События',events],orders:['Заказы',adminOrders]
};
function entries(){
  if(!admin)return Object.entries(userSections);
  const allow=actor.role==='support'?['users','events']:actor.role==='licensor'?['stats','licenses','events']:Object.keys(adminSections);
  return Object.entries(adminSections).filter(([id])=>allow.includes(id));
}
function render(){
  const items=entries();if(!items.length)return;
  if(!items.some(([id])=>tab===id))tab=items[0][0];
  rail.replaceChildren(...items.map(([id,[title]])=>{
    const button=action(title,()=>{tab=id;secretPanel=null;ctxStatus('');render();view.focus({preventScroll:true});});
    if(id===tab)button.setAttribute('aria-current','page');
    return button;
  }));
  view.replaceChildren();items.find(([k])=>k===tab)[1][1]();
  refreshMaterials();
}
const shell=document.querySelector('.shell'),root=document.documentElement;
const media=matchMedia('(prefers-reduced-motion: reduce)');
let engine=null,idle=null,glassSurfaces=new Map(),paintFrame=0,resizer=null,resizeKey='';
const plate=document.createElement('canvas'),painter=plate.getContext('2d',{alpha:false});
function refreshMaterials(){
  if(!engine)return;
  const surfaces=new Set([...shell.querySelectorAll('.panel:not([hidden])')].filter(node=>!node.closest('[hidden]')));
  for(const [node,dispose] of glassSurfaces)if(!surfaces.has(node)){dispose();glassSurfaces.delete(node);}
  for(const node of surfaces)if(!glassSurfaces.has(node))glassSurfaces.set(node,engine.attach(node,{id:node.dataset.gravityWindow,group:-1,radius:16,direct:true}));
  idle?.refresh();paint();
}
function paint(){
  if(!engine||!painter||paintFrame)return;
  paintFrame=requestAnimationFrame(()=>{
    paintFrame=0;
    const w=shell.clientWidth,h=shell.clientHeight,theme=root.dataset.theme;
    const key=[w,h,theme].join(':');
    if(!w||!h||resizeKey===key)return;
    resizeKey=key;
    const color=getComputedStyle(root);
    const scale=Math.min(1,Math.sqrt(1000000/(w*h)));
    plate.width=Math.max(1,Math.floor(w*scale));plate.height=Math.max(1,Math.floor(h*scale));
    painter.setTransform(plate.width/w,0,0,plate.height/h,0,0);
    painter.fillStyle=color.getPropertyValue('--base');painter.fillRect(0,0,w,h);
    const trace=(x,y,r,v)=>{
      const g=painter.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color.getPropertyValue(v).trim());g.addColorStop(1,color.getPropertyValue('--base').trim());
      painter.fillStyle=g;painter.fillRect(0,0,w,h);
    };
    trace(w*.44,Math.min(390,h*.38),Math.max(w,h)*.82,'--wash');
    painter.globalAlpha=.25;
    trace(w*.97,Math.min(360,h*.31),Math.max(w,h)*.6,'--amber');
    painter.globalAlpha=.25;
    painter.lineWidth=1;painter.strokeStyle=color.getPropertyValue('--line');painter.beginPath();
    for(let i=0;i<Math.min(38,Math.ceil(w/28));i++){painter.moveTo(w-i*28,0);painter.lineTo(w-i*28-h*.29,h);}
    painter.stroke();painter.globalAlpha=1;
    engine.setBackdrop(plate);
  });
}
function applyTheme(mode){
  root.dataset.theme=mode;
  $('theme').textContent=mode==='light'?'Тёмная тема':'Светлая тема';
  engine?.setTheme(mode);paint();
}
const pick=()=>media.matches?'static':'eco';
try{applyTheme(localStorage.getItem('gravity-console-theme')==='light'?'light':'dark');}catch{applyTheme('dark');}
$('theme').addEventListener('click',()=>{
  const mode=root.dataset.theme==='light'?'dark':'light';
  applyTheme(mode);try{localStorage.setItem('gravity-console-theme',mode);}catch{/* theme choice is optional */}
});
async function mount(){
  try{
    const [{MaterialEngine},{createGravityIdle}]=await Promise.all([import('/lib/engine.js'),import('/lib/gravity-idle.js')]);
    engine=new MaterialEngine({root:shell,theme:root.dataset.theme,backdrop:plate,quality:pick()});
    engine.canvas.className='plate';engine.substrate.className='underlay';
    idle=createGravityIdle(shell,{engine,idleMs:30000,intensity:.4});
    if(typeof ResizeObserver==='function'){resizer=new ResizeObserver(()=>paint());resizer.observe(shell);}
    media.addEventListener('change',()=>engine?.setQuality(pick()));
    shell.addEventListener('pointerdown',e=>{
      if(!engine||media.matches||!e.target.closest('button,input,select'))return;
      const b=shell.getBoundingClientRect();engine.pulse(e.clientX-b.left,e.clientY-b.top,.55);
    });
    refreshMaterials();
  }catch{ /* The document's colors and semantic controls remain usable. */ }
}
window.addEventListener('pagehide',event=>{
  if(event.persisted)return;
  if(paintFrame)cancelAnimationFrame(paintFrame);
  resizer?.disconnect();idle?.destroy();engine?.destroy();engine=null;glassSurfaces.clear();
});
void mount();
request('/session').then(r=>{actor=r.actor??null;toWorkspace();}).catch(error=>{drawAuth();say(error);});
