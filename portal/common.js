const doc=document.documentElement;
const query=new URLSearchParams(location.search);
export const en=query.get('lang')==='en';
export const tr=(ru,english)=>en?english:ru;
export const $=id=>document.getElementById(id);
export function link(path){
  const u=new URL(path,location.href);
  if(en)u.searchParams.set('lang','en');
  if(doc.dataset.theme==='light')u.searchParams.set('mode','light');else u.searchParams.delete('mode');
  return u.href;
}
export function localize(){
  doc.lang=tr('ru','en');
  if(en)for(const el of document.querySelectorAll('[data-en]'))el.textContent=el.dataset.en;
  for(const a of document.querySelectorAll('[data-local]'))a.href=link(a.getAttribute('href'));
}
export function chrome(page){
  doc.dataset.theme=query.get('mode')==='light'?'light':'dark';
  const swap=(id,name,next)=>{
    const u=new URL(location.href);
    if(next)u.searchParams.set(name,next);
    else u.searchParams.delete(name);
    $(id).href=u.href;
  };
  const nav=()=>{
    swap('language','lang',en?'':'en');
    swap('mode','mode',doc.dataset.theme==='dark'?'light':'');
    $('mode').setAttribute('aria-label',doc.dataset.theme==='dark'?tr('Светлая тема','Light mode'):tr('Тёмная тема','Dark mode'));
    $('mode').title=$('mode').getAttribute('aria-label');
  };
  $('mode').onclick=e=>{
    if(e.altKey||e.shiftKey||e.metaKey||e.ctrlKey||e.button!==0)return;
    e.preventDefault();doc.dataset.theme=doc.dataset.theme==='dark'?'light':'dark';
    history.replaceState(null,'',$('mode').href);
    nav();
    for(const a of document.querySelectorAll('[data-local]'))a.href=link(a.href);
    window.dispatchEvent(new Event('atlas-theme'));
  };
  $('language').textContent=tr('EN','RU');
  $('language').hreflang=tr('en','ru');
  $('language').setAttribute('aria-label',tr('English','Русский'));
  $(page+'-link').setAttribute('aria-current','page');
  localize();nav();window.addEventListener('hashchange',nav);
  return nav;
}
export async function copy(button,text){
  const caption=button.textContent;
  try{
    await navigator.clipboard.writeText(text);
    button.textContent=tr('Скопировано','Copied');
  }catch{
    const code=button.closest('.example').querySelector('code');
    const range=document.createRange();range.selectNodeContents(code);
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
    button.textContent=tr('Выделено','Selected');
  }
  button.disabled=true;setTimeout(()=>{button.textContent=caption;button.disabled=false},1600);
}
