/* Admin panel for the Olga Romes website.
   Everything that talks to the hosting is inside STORE. To move to another host later, rewrite only STORE. */
(function(){
'use strict';
if(window.top!==window.self){document.body.textContent='';return}
var CFG={repo:'mot333333/mot333333.github.io',branch:'main'};
var IMG='../assets/img/',PREFIX='window.OLGA_SITE = ';
var $=function(i){return document.getElementById(i)},app=$('app'),dlg=$('dlg');

/* ---------- small helpers ---------- */
function h(tag,attrs){
  var e=document.createElement(tag),i;attrs=attrs||{};
  Object.keys(attrs).forEach(function(k){var v=attrs[k];if(v==null||v===false)return;
    if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),v);else if(k==='text')e.textContent=v;else if(k==='value'||k==='disabled'||k==='hidden')e[k]=v;else e.setAttribute(k,v===true?'':v)});
  for(i=2;i<arguments.length;i++)add(e,arguments[i]);return e}
function add(e,c){if(c==null||c===false)return;if(Array.isArray(c))c.forEach(function(x){add(e,x)});else e.appendChild(typeof c==='object'?c:document.createTextNode(c))}
function put(e){e.textContent='';for(var i=1;i<arguments.length;i++)add(e,arguments[i])}
function clone(x){return JSON.parse(JSON.stringify(x))}
function bi(){return {ru:'',en:''}}
var tt;function toast(m){var t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){t.classList.remove('on')},3200)}
function ask(title,text,buttons){return new Promise(function(res){
  function end(v){dlg.oncancel=null;dlg.close();res(v)}
  put(dlg,h('div',{class:'stack'},h('h2',{text:title}),text&&h('p',{text:text}),h('div',{class:'row'},buttons.map(function(b){return h('button',{class:'btn '+(b.c||''),type:'button',onclick:function(){end(b.v)},text:b.t})}))));
  dlg.oncancel=function(e){e.preventDefault();end(null)};dlg.showModal()})}
function b64(bytes){var s='',i;for(i=0;i<bytes.length;i+=32768)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));return btoa(s)}
function unb64(s){s=atob(s.replace(/\s/g,''));var u=new Uint8Array(s.length),i;for(i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u}
var enc=new TextEncoder(),dec=new TextDecoder();

/* ---------- passwords: the hosting key is stored only encrypted (AES-GCM, PBKDF2) ---------- */
var ITER=600000;
function norm(p){return p.toLowerCase().replace(/[^a-z0-9]/g,'')}
function derive(p,salt,iter){return crypto.subtle.importKey('raw',enc.encode(norm(p)),'PBKDF2',false,['deriveKey']).then(function(k){return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:salt,iterations:iter},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])})}
function newPass(){var A='abcdefghjkmnpqrstuvwxyz23456789',o='',b=new Uint8Array(1);while(o.length<20){crypto.getRandomValues(b);if(b[0]<248)o+=A[b[0]%31]}return o.match(/.{5}/g).join('-')}
function lock(token,pass){var salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  return derive(pass,salt,ITER).then(function(k){return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},k,enc.encode(token))}).then(function(c){return {salt:b64(salt),iv:b64(iv),iter:ITER,data:b64(new Uint8Array(c))}})}
function unlock(list,pass){var i=0;function next(){if(i>=list.length)return Promise.resolve(null);var r=list[i++];
  return derive(pass,unb64(r.salt),r.iter).then(function(k){return crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(r.iv)},k,unb64(r.data))}).then(function(d){return dec.decode(d)},next)}return next()}

/* ---------- STORE: GitHub ---------- */
var token=null;
function Err(code,msg){var e=new Error(msg);e.code=code;return e}
function api(method,path,body){
  return fetch('https://api.github.com/repos/'+CFG.repo+path,{method:method,cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},body:body?JSON.stringify(body):undefined})
  .then(function(r){if(r.ok)return r.status===204?null:r.json();
    if(r.status===401)throw Err('auth','Ключ доступа к сайту истёк или отозван. Попросите Амира обновить его.');
    if(r.status===403||r.status===404)throw Err('perm','GitHub не разрешил это действие (код '+r.status+'). Попросите Амира проверить ключ доступа.');
    if(r.status===409||r.status===422)throw Err('conflict','Сайт изменился во время публикации. Попробуйте ещё раз.');
    throw Err('http','GitHub сейчас не отвечает (код '+r.status+'). Попробуйте через несколько минут.')},
    function(){throw Err('net','Нет связи с GitHub. Проверьте интернет и попробуйте ещё раз.')})}
function parse(txt){var i=txt.indexOf('{'),j=txt.lastIndexOf('}');return JSON.parse(txt.slice(i,j+1))}
function commit(files,msg){ /* files: [{path, text}|{path, base64}] → one commit */
  var head;
  return api('GET','/git/ref/heads/'+CFG.branch).then(function(r){head=r.object.sha;return api('GET','/git/commits/'+head)}).then(function(c){
    var base=c.tree.sha,tree=[],p=Promise.resolve();
    files.forEach(function(f){p=p.then(function(){if(f.base64==null){tree.push({path:f.path,mode:'100644',type:'blob',content:f.text});return}
      return api('POST','/git/blobs',{content:f.base64,encoding:'base64'}).then(function(b){tree.push({path:f.path,mode:'100644',type:'blob',sha:b.sha});if(f.done)f.done()})})});
    return p.then(function(){return api('POST','/git/trees',{base_tree:base,tree:tree})})})
  .then(function(t){return api('POST','/git/commits',{message:msg,tree:t.sha,parents:[head]})})
  .then(function(c){return api('PATCH','/git/refs/heads/'+CFG.branch,{sha:c.sha,force:false})})}
var STORE={
  load:function(ref){return api('GET','/contents/content.js?ref='+(ref||CFG.branch)).then(function(f){return {site:parse(dec.decode(unb64(f.content))),sha:f.sha}})},
  version:function(){return api('GET','/contents/content.js?ref='+CFG.branch).then(function(f){return f.sha})},
  publish:function(site,images,msg){
    var files=images.map(function(im){return {path:'assets/img/'+im.src,base64:im.base64,done:im.done}});
    files.push({path:'content.js',text:PREFIX+JSON.stringify(site,null,1)+';\n'});return commit(files,msg)},
  history:function(){return api('GET','/commits?path=content.js&per_page=20&sha='+CFG.branch).then(function(l){return l.map(function(c){return {id:c.sha,date:c.commit.committer.date,msg:c.commit.message}})})},
  live:function(){return fetch('../content.js?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.text()}).then(function(t){return parse(t).updated})}
};

/* ---------- state ---------- */
var S=null,base='',baseSha='',news={},tab='projects',openId=null,liveState='';
/* news: photos added now and not yet published: src → {blob,url} */
function url(src){return news[src]?news[src].url:IMG+src}
function dirty(){return S&&JSON.stringify(S)!==base}
window.addEventListener('beforeunload',function(e){if(dirty()){e.preventDefault();e.returnValue=''}});
function changed(){if(liveState!=='busy')liveState='';bar()}

/* ---------- photos ---------- */
function canvasOf(file,max){return new Promise(function(res,rej){var u=URL.createObjectURL(file),im=new Image();
  im.onload=function(){var k=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));
    var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality='high';x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c)};
  im.onerror=function(){URL.revokeObjectURL(u);rej(Err('img','Не удалось открыть «'+file.name+'». Сохраните фото в формате JPG или PNG.'))};im.src=u})}
function addPhoto(file,dir){return canvasOf(file,2560).then(function(c){return new Promise(function(r){c.toBlob(r,'image/jpeg',.87)})}).then(function(b){
  var src='up/'+dir+'/'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)+'.jpg';news[src]={blob:b,url:URL.createObjectURL(b)};return src})}
function addMany(files,dir,each){var p=Promise.resolve(),bad=[],n=0;files=[].slice.call(files);if(!files.length)return p;toast('Подготавливаю фото: '+files.length);
  files.forEach(function(f){p=p.then(function(){return addPhoto(f,dir)}).then(function(s){n++;each(s)},function(e){bad.push(e.message)})});
  return p.then(function(){changed();if(bad.length)ask('Не все фото добавлены',bad.join('\n'),[{t:'Понятно',v:1,c:'pri'}]);else toast('Добавлено фото: '+n)})}
function pickBtn(label,cls,multi,cb){var i=h('input',{type:'file',accept:'image/*',multiple:multi,hidden:true,onchange:function(){var f=[].slice.call(i.files);i.value='';if(f.length)cb(f)}});
  return h('span',{},i,h('button',{class:'btn '+cls,type:'button',onclick:function(){i.click()},text:label}))}
function hex(a){return '#'+a.map(function(v){return ('0'+Math.max(0,Math.min(255,Math.round(v))).toString(16)).slice(-2)}).join('').toUpperCase()}
function palette(src){return fetch(url(src)).then(function(r){return r.blob()}).then(function(b){return canvasOf(b,72)}).then(function(c){
  var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,px=[],i,avg=[0,0,0];for(i=0;i<d.length;i+=4){px.push([d[i],d[i+1],d[i+2]]);avg[0]+=d[i];avg[1]+=d[i+1];avg[2]+=d[i+2]}
  avg=avg.map(function(v){return v/px.length});
  function dist(a,b){return (a[0]-b[0])*(a[0]-b[0])+(a[1]-b[1])*(a[1]-b[1])+(a[2]-b[2])*(a[2]-b[2])}
  var cs=[avg],k,n;while(cs.length<5){var far=null,fd=-1;for(i=0;i<px.length;i+=7){var m=Math.min.apply(0,cs.map(function(q){return dist(px[i],q)}));if(m>fd){fd=m;far=px[i]}}cs.push(far.slice())}
  for(n=0;n<9;n++){var s=cs.map(function(){return [0,0,0,0]});px.forEach(function(p){var b=0,bd=1e9;cs.forEach(function(q,j){var x=dist(p,q);if(x<bd){bd=x;b=j}});s[b][0]+=p[0];s[b][1]+=p[1];s[b][2]+=p[2];s[b][3]++});
    cs=cs.map(function(q,j){return s[j][3]?[s[j][0]/s[j][3],s[j][1]/s[j][3],s[j][2]/s[j][3]]:q})}
  var out=cs.map(function(q,j){return {c:q,n:s[j][3]}}).sort(function(a,b){return b.n-a.n}).slice(0,4).map(function(q){return hex(q.c)});
  var bone=[238,234,227];return {colors:out,tint:hex(avg.map(function(v,j){return bone[j]*.86+v*.14}))}})}

/* ---------- form fields ---------- */
function fld(label,o,k,opt){opt=opt||{};var e=h(opt.area?'textarea':'input',{type:opt.area?null:'text',value:o[k]||'',rows:opt.area,placeholder:opt.ph,inputmode:opt.mode,oninput:function(){o[k]=e.value;if(opt.on)opt.on();changed()}});
  return h('label',{class:'f'},h('span',{text:label}),opt.hint&&h('small',{text:opt.hint}),e)}
function two(label,o,k,opt){opt=opt||{};if(!o[k])o[k]=bi();var v=o[k];function one(L,name){var e=h(opt.area?'textarea':'input',{type:opt.area?null:'text',rows:opt.area,value:v[L]||'','aria-label':label+' — '+name,lang:L,oninput:function(){v[L]=e.value;if(opt.on)opt.on();changed()}});return h('div',{class:'bi'},h('i',{text:L==='ru'?'РУС':'ENG'}),e)}
  return h('div',{class:'f',role:'group','aria-label':label},h('span',{text:label}),opt.hint&&h('small',{text:opt.hint}),h('div',{class:'two',style:'margin-top:6px'},one('ru','по-русски'),one('en','по-английски')))}
function move(a,i,d){var x=a.splice(i,1)[0];a.splice(i+d,0,x);changed();draw()}
function arrows(a,i,u,d,name){return [h('button',{class:'ic',type:'button',disabled:i===0,'aria-label':name+': '+u,title:u,onclick:function(){move(a,i,-1)},text:u==='Левее'?'←':'↑'}),h('button',{class:'ic',type:'button',disabled:i===a.length-1,'aria-label':name+': '+d,title:d,onclick:function(){move(a,i,1)},text:d==='Правее'?'→':'↓'})]}

/* ---------- screens ---------- */
function vProjects(){
  return [h('div',{class:'ttl'},h('h1',{text:'Проекты'}),h('button',{class:'btn pri',type:'button',onclick:newProject,text:'+ Новый проект'})),
   h('p',{class:'hint',text:'Порядок здесь такой же, как на сайте. Первый проект виден на главной странице сразу.'}),
   h('ul',{class:'plist'},S.projects.map(function(p,i){var nm=p.name.ru||p.name.en||'Без названия';return h('li',{class:p.hidden?'off':''},
     p.cover?h('img',{src:url(p.cover),alt:'',loading:'lazy'}):h('span',{class:'noimg'}),
     h('div',{},h('button',{class:'nm',type:'button',onclick:function(){go('projects',p.id)},text:nm}),h('small',{text:[p.hidden?'Скрыт с сайта':'',p.type.ru,p.year,'фото: '+p.photos.length].filter(Boolean).join(' · ')})),
     h('div',{class:'acts'},arrows(S.projects,i,'Выше','Ниже',nm),
       h('button',{class:'btn soft',type:'button',onclick:function(){p.hidden=!p.hidden;changed();draw()},text:p.hidden?'Показать':'Скрыть'}),
       h('button',{class:'btn',type:'button',onclick:function(){go('projects',p.id)},text:'Изменить'})))}))]}
function newProject(){
  var p={id:'p'+Date.now().toString(36),hidden:false,name:bi(),title:bi(),type:{ru:'Квартира',en:'Apartment'},year:String(new Date().getFullYear()),style:bi(),team:{ru:'Дизайнер: Ольга Ромес',en:'Design: Olga Romes'},materials:bi(),colors:[],tint:'#E9E4DA',cover:'',coverPos:'50% 50%',hero:'',lede:bi(),textTitle:bi(),text:bi(),photos:[]};
  S.projects.unshift(p);changed();go('projects',p.id)}
function autoColors(p){return palette(p.cover).then(function(r){p.colors=r.colors;p.tint=r.tint;changed();draw()},function(){toast('Не получилось подобрать цвета')})}
function vProject(p){
  var title=h('h1',{text:p.name.ru||'Новый проект'});
  function dirOf(){return p.id}
  function addGallery(files){var first=!p.cover;addMany(files,dirOf(),function(s){p.photos.push({src:s,w:'full'});if(!p.cover)p.cover=s;if(!p.hero)p.hero=s}).then(function(){if(first&&p.cover)return autoColors(p);draw()})}
  function slot(key,name,hint){var im=p[key],pos=(p.coverPos||'50% 50%').split(' ').map(parseFloat),isC=key==='cover';
    var box=h(isC&&im?'button':'div',{class:'focal'+(isC&&im?' pick':''),type:isC&&im?'button':null,'aria-label':isC&&im?'Выбрать главное место на фото':null,onclick:isC&&im?function(e){var r=box.getBoundingClientRect();if(!e.clientX&&!e.clientY)return;p.coverPos=Math.round((e.clientX-r.left)/r.width*100)+'% '+Math.round((e.clientY-r.top)/r.height*100)+'%';changed();var q=p.coverPos.split(' ');dot.style.left=q[0];dot.style.top=q[1]}:null},im&&h('img',{src:url(im),alt:''}));
    var dot=h('b',{style:'left:'+pos[0]+'%;top:'+pos[1]+'%'});if(isC&&im)box.appendChild(dot);
    return h('div',{class:'slot'},h('span',{class:'lab',text:name}),box,h('p',{class:'hint',text:hint}),h('div',{class:'row'},pickBtn(im?'Заменить':'Выбрать фото','soft',false,function(f){addMany(f,dirOf(),function(s){p[key]=s}).then(draw)}),
      isC&&im&&h('button',{class:'btn soft',type:'button',onclick:function(){autoColors(p).then(function(){toast('Цвета подобраны')})},text:'Подобрать цвета по фото'})))}
  var hintP=h('p',{class:'hint',text:'Широкое: во всю ширину страницы. Пара: два таких фото подряд встанут рядом.'}),drop=h('div',{class:'drop',ondragover:function(e){e.preventDefault();drop.classList.add('over')},ondragleave:function(){drop.classList.remove('over')},ondrop:function(e){e.preventDefault();drop.classList.remove('over');addGallery([].filter.call(e.dataTransfer.files,function(f){return /^image\//.test(f.type)||/\.(jpe?g|png|webp|heic)$/i.test(f.name)}))}},
    pickBtn('+ Добавить фото','pri',true,addGallery),h('p',{class:'hint',text:'Можно выбрать сразу несколько. Большие фото уменьшатся сами.'}));
  return [h('div',{},h('button',{class:'lnk',style:'padding-left:0',type:'button',onclick:function(){go('projects')},text:'← Все проекты'})),
   h('div',{class:'ttl'},title,h('div',{class:'row'},h('button',{class:'btn soft',type:'button',onclick:function(){p.hidden=!p.hidden;changed();draw()},text:p.hidden?'Показать на сайте':'Скрыть с сайта'}),
     h('button',{class:'btn bad',type:'button',onclick:function(){ask('Удалить проект?','«'+(p.name.ru||'Новый проект')+'» исчезнет с сайта после публикации. Если он нужен позже, лучше скрыть его.',[{t:'Отмена',v:0},{t:'Удалить',v:1,c:'pri'}]).then(function(y){if(y){S.projects.splice(S.projects.indexOf(p),1);changed();go('projects')}})},text:'Удалить'}))),
   p.hidden&&h('p',{class:'hint',text:'Сейчас проект скрыт: посетители его не видят.'}),
   h('section',{class:'panel'},h('h2',{text:'О проекте'}),
     two('Название',p,'name',{on:function(){title.textContent=p.name.ru||'Новый проект'},hint:'Если английское поле пустое, на сайте будет русский текст.'}),
     two('Подпись под фото',p,'title',{hint:'Например: «Загородный дом в Белоострове».'}),
     h('div',{class:'two'},fld('Год',p,'year',{mode:'numeric',hint:'Можно оставить пустым.'}),h('div')),
     two('Тип',p,'type'),two('Стиль',p,'style',{hint:'Необязательно. Например: «Неоклассика». Виден на телефоне.'}),two('Материалы',p,'materials',{area:2}),two('Команда',p,'team',{area:2})),
   h('section',{class:'panel'},h('h2',{text:'Главные фото'}),h('div',{class:'big2'},
     slot('cover','Обложка','Фото на главной странице. Нажмите на самое важное место: оно останется видно на любом экране.'),
     slot('hero','Первое фото проекта','Большое фото вверху страницы проекта.'))),
   h('section',{class:'panel'},h('h2',{text:'Фото проекта'}),p.photos.length?hintP:null,p.photos.length?h('div',{class:'photos'},p.photos.map(function(f,i){
     var sel=h('select',{'aria-label':'Размер фото '+(i+1),onchange:function(){f.w=sel.value;changed()}},[['full','Широкое'],['left','Слева'],['right','Справа'],['half','Пара']].map(function(o){return h('option',{value:o[0],text:o[1]})}));sel.value=f.w;
     return h('div',{class:'ph'},h('img',{src:url(f.src),alt:'Фото '+(i+1),loading:'lazy'}),h('div',{class:'row'},sel,arrows(p.photos,i,'Левее','Правее','Фото '+(i+1))),
       h('div',{class:'more'},h('button',{type:'button',onclick:function(){p.cover=f.src;p.coverPos='50% 50%';changed();draw();toast('Обложка изменена')},text:'Сделать обложкой'}),h('button',{class:'del',type:'button',onclick:function(){p.photos.splice(i,1);changed();draw();toast('Фото убрано')},text:'Убрать'})))})):null,drop),
   h('section',{class:'panel'},h('h2',{text:'Текст'}),two('Короткое описание',p,'lede',{area:3,hint:'Показывается, если нет большого текста.'}),two('Заголовок большого текста',p,'textTitle'),two('Большой текст',p,'text',{area:8,hint:'Новый абзац: оставьте пустую строку.'})),
   h('section',{class:'panel'},h('h2',{text:'Цвета'}),h('p',{class:'hint',text:'Кружки рядом с материалами и оттенок фона на главной странице.'}),
     h('div',{class:'cols'},[0,1,2,3].map(function(k){var c=h('input',{type:'color',value:p.colors[k]||'#D8D0C5','aria-label':'Цвет '+(k+1),oninput:function(){while(p.colors.length<k)p.colors.push('#D8D0C5');p.colors[k]=c.value.toUpperCase();changed()}});return c})),
     h('label',{class:'row'},(function(){var c=h('input',{type:'color',value:p.tint||'#E9E4DA',oninput:function(){p.tint=c.value.toUpperCase();changed()}});return c})(),'Фон главной страницы'))]}
function vAbout(){var a=S.about;
  return [h('h1',{text:'О студии'}),h('section',{class:'panel'},two('Главная фраза',a,'statement',{area:2}),two('О вас',a,'intro',{area:5}),
     h('div',{class:'slot',style:'max-width:460px'},h('span',{class:'lab',text:'Широкое фото'}),h('div',{class:'focal'},h('img',{src:url(a.photo),alt:''})),h('div',{},pickBtn('Заменить','soft',false,function(f){addMany(f,'about',function(s){a.photo=s}).then(draw)})))),
   h('section',{class:'panel'},h('h2',{text:'Взгляд, стиль, вдохновение'}),h('div',{},a.views.map(function(v){return h('div',{class:'item'},two('Заголовок',v,'title'),two('Текст',v,'text',{area:3}))}))),
   h('section',{class:'panel'},h('h2',{text:'Цифры'}),h('div',{},a.numbers.map(function(v){return h('div',{class:'item'},h('div',{class:'two'},fld('Цифра',v,'value'),h('div')),two('Подпись',v,'label'))}))),
   h('section',{class:'panel'},h('h2',{text:'Подход'}),two('Главная фраза',a,'approach',{area:2}),h('div',{},a.steps.map(function(v){return h('div',{class:'item'},two('Этап',v,'title'),two('Описание',v,'text',{area:4}),two('Что входит',v,'list',{area:4,hint:'Каждый пункт с новой строки.'}))})))]}
function vPress(){return [h('div',{class:'ttl'},h('h1',{text:'Публикации'}),h('button',{class:'btn pri',type:'button',onclick:function(){S.press.unshift({year:String(new Date().getFullYear()),text:bi(),link:''});changed();draw()},text:'+ Добавить'})),
   h('p',{class:'hint',text:'Интервью, журналы, фестивали, курсы. Если года нет, на сайте будет тире.'}),
   h('section',{class:'panel'},S.press.length?h('div',{},S.press.map(function(r,i){return h('div',{class:'item'},two('Что это',r,'text',{area:2}),h('div',{class:'two'},fld('Год',r,'year',{mode:'numeric'}),fld('Ссылка (если есть)',r,'link',{ph:'https://',mode:'url'})),
     h('div',{class:'row'},arrows(S.press,i,'Выше','Ниже','Публикация '+(i+1)),h('button',{class:'btn bad',type:'button',onclick:function(){S.press.splice(i,1);changed();draw();toast('Строка убрана')},text:'Убрать'})))})):h('p',{class:'hint',text:'Пока пусто.'}))]}
function vContacts(){var c=S.contacts;while(c.emails.length<2)c.emails.push('');
  return [h('h1',{text:'Контакты'}),h('p',{class:'hint',text:'Пустые поля на сайте не показываются. Всё, что здесь написано, видно всем.'}),h('section',{class:'panel'},fld('Телефон',c,'phone',{mode:'tel'}),h('div',{class:'two'},fld('Почта',c.emails,0,{mode:'email'}),fld('Вторая почта',c.emails,1,{mode:'email'})),h('div',{class:'two'},fld('Instagram',c,'instagram',{hint:'Только имя, например: olgaromes'}),fld('Telegram',c,'telegram',{hint:'Только имя, без @'})),two('Город',c,'city'))]}
function vHistory(){var box=h('ul',{class:'plist'},h('li',{},'Загрузка…'));
  STORE.history().then(function(l){put(box,l.map(function(v,i){return h('li',{style:'grid-template-columns:minmax(0,1fr) auto'},h('div',{},new Date(v.date).toLocaleString('ru-RU',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}),h('small',{text:i===0?'Сейчас на сайте':v.msg})),
     i>0&&h('button',{class:'btn soft',type:'button',onclick:function(){(dirty()?ask('Открыть старую версию?','Неопубликованные изменения пропадут.',[{t:'Отмена',v:0},{t:'Открыть',v:1,c:'pri'}]):Promise.resolve(1)).then(function(y){if(!y)return;STORE.load(v.id).then(function(r){S=r.site;changed();go('projects');toast('Старая версия открыта. Чтобы вернуть её на сайт, нажмите «Опубликовать».')},fail)})},text:'Вернуть'}))}))},function(e){put(box,h('li',{class:'err',text:e.message}))});
  return [h('h1',{text:'История'}),h('p',{class:'hint',text:'Каждая публикация сохраняется. Если что-то пошло не так, верните прошлую версию.'}),box]}

/* ---------- shell ---------- */
var TABS=[['projects','Проекты',vProjects],['about','О студии',vAbout],['press','Публикации',vPress],['contacts','Контакты',vContacts],['history','История',vHistory]],mainEl,tabsEl,barEl;
function go(t,id){tab=t;openId=id||null;draw();window.scrollTo(0,0)}
function draw(){
  var p=openId&&S.projects.filter(function(x){return x.id===openId})[0],y=window.scrollY;
  [].forEach.call(tabsEl.children,function(b,i){if(TABS[i][0]===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  put(mainEl,p&&tab==='projects'?vProject(p):TABS.filter(function(x){return x[0]===tab})[0][2]());window.scrollTo(0,y);bar()}
function bar(){if(!barEl)return;var d=dirty(),busy=liveState==='busy',t=busy?barEl.msg:d?'Есть неопубликованные изменения':liveState==='wait'?'Опубликовано. Сайт обновится через 1–2 минуты…':liveState==='ok'?'Готово: изменения уже на сайте':'Всё опубликовано';
  put(barEl,h('div',{class:'st'+(d||busy?' on':'')+(liveState==='ok'&&!d?' ok':''),role:'status',text:t}),h('div',{class:'row'},h('button',{class:'btn',type:'button',disabled:busy,onclick:preview,text:'Посмотреть'}),h('button',{class:'btn pri',type:'button',disabled:busy||!d,onclick:publish,text:'Опубликовать'})))}
function fail(e){ask('Не получилось',(e&&e.message)||'Неизвестная ошибка',[{t:'Понятно',v:1,c:'pri'}])}
function used(){var u={};(function w(v){if(typeof v==='string'){if(news[v])u[v]=1}else if(v&&typeof v==='object')Object.keys(v).forEach(function(k){w(v[k])})})(S);return Object.keys(u)}
function check(){var v=S.projects.filter(function(p){return !p.hidden}),bad=v.filter(function(p){return !(p.name.ru||p.name.en).trim()||!p.cover})[0];
  if(!v.length)return 'На сайте должен остаться хотя бы один видимый проект.';
  if(bad)return 'У проекта «'+(bad.name.ru||bad.name.en||'Без названия')+'» нет '+(bad.cover?'названия':'обложки')+'. Добавьте или скройте проект.';return ''}
function preview(){var m=check();if(m)return ask('Почти готово',m,[{t:'Понятно',v:1,c:'pri'}]);
  var im={};Object.keys(news).forEach(function(k){im[k]=news[k].url});window.OLGA_DRAFT={site:clone(S),images:im};
  var o=h('div',{class:'pv',role:'dialog','aria-label':'Предпросмотр'},h('div',{},h('div',{class:'row'},h('button',{class:'btn soft',type:'button',onclick:function(){var on=o.classList.toggle('m');this.textContent=on?'Как на компьютере':'Как на телефоне';var f=o.querySelector('iframe');f.contentWindow.location.reload()},text:'Как на телефоне'})),h('button',{class:'btn pri',type:'button',onclick:function(){o.remove();document.body.style.overflow=''},text:'Закрыть'})),h('div',{class:'fr'},h('iframe',{src:'../index.html?draft='+Date.now()+'#preview',title:'Предпросмотр сайта'})));
  document.body.style.overflow='hidden';document.body.appendChild(o)}
function publish(){
  var m=check();if(m)return ask('Почти готово',m,[{t:'Понятно',v:1,c:'pri'}]);
  function say(t){barEl.msg=t;bar()}
  liveState='busy';say('Публикую…');
  STORE.version().then(function(v){if(v===baseSha)return 1;return ask('Сайт уже изменён','Кто-то опубликовал изменения с другого устройства. Если продолжить, они заменятся вашими. Прошлая версия останется в «Истории».',[{t:'Отмена',v:0},{t:'Заменить моими',v:1,c:'pri'}])}).then(function(y){
    if(!y){liveState='';bar();return}
    var list=used(),site=clone(S),n=0;site.updated=new Date().toISOString();
    return Promise.all(list.map(function(s){return news[s].blob.arrayBuffer().then(function(a){return {src:s,base64:b64(new Uint8Array(a)),done:function(){n++;say('Загружаю фото: '+n+' из '+list.length)}}})}))
    .then(function(im){return STORE.publish(site,im,'Изменения через панель управления')}).then(function(){S.updated=site.updated;base=JSON.stringify(S);liveState='wait';bar();waitLive(site.updated,0);return STORE.version().then(function(v){baseSha=v},function(){})})
  }).catch(function(e){liveState='';bar();fail(e)})}
function waitLive(u,n){setTimeout(function(){STORE.live().then(function(x){return x===u},function(){return false}).then(function(ok){if(liveState!=='wait')return;if(ok){liveState='ok';bar()}else if(n<40)waitLive(u,n+1)})},n?8000:15000)}
function start(){
  put(app,h('p',{class:'loading',text:'Загружаю сайт…'}));
  return STORE.load().then(function(r){S=r.site;S.contacts.emails=S.contacts.emails||[];while(S.contacts.emails.length<2)S.contacts.emails.push('');base=JSON.stringify(S);baseSha=r.sha;
    tabsEl=h('nav',{class:'tabs','aria-label':'Разделы'},TABS.map(function(t){return h('button',{type:'button',onclick:function(){go(t[0])},text:t[1]})}));mainEl=h('main');barEl=h('div',{class:'bar'});
    put(app,h('header',{class:'head'},h('img',{src:'../assets/img/logo-or.png',alt:'OR'}),h('div',{},h('a',{class:'lnk',href:'../',target:'_blank',rel:'noopener',text:'Открыть сайт'}),h('button',{class:'lnk',type:'button',onclick:function(){(dirty()?ask('Выйти?','Неопубликованные изменения пропадут.',[{t:'Отмена',v:0},{t:'Выйти',v:1,c:'pri'}]):Promise.resolve(1)).then(function(y){if(y){sessionStorage.removeItem('or-key');base=JSON.stringify(S);location.reload()}})},text:'Выйти'}))),tabsEl,mainEl,barEl);draw()})}
function login(keys,msg){
  var p=h('input',{type:'password',name:'password',autocomplete:'current-password',required:true,id:'pass'}),er=h('p',{class:'err',role:'alert',text:msg||''}),b=h('button',{class:'btn pri',text:'Войти'});
  put(app,h('div',{class:'gate'},h('img',{src:'../assets/img/logo-or.png',alt:'OR'}),h('h1',{text:'Управление сайтом'}),h('form',{onsubmit:function(e){e.preventDefault();er.textContent='';b.disabled=true;b.textContent='Проверяю…';
    unlock(keys,p.value).then(function(t){if(!t){er.textContent='Пароль не подошёл. Проверьте и попробуйте ещё раз.';b.disabled=false;b.textContent='Войти';p.select();return}
      token=t;sessionStorage.setItem('or-key',t);return start().catch(function(x){sessionStorage.removeItem('or-key');login(keys,x.message)})})}},
    h('input',{type:'text',name:'username',value:'olgaromes.com',autocomplete:'username',hidden:true}),h('label',{class:'f'},h('span',{text:'Пароль'}),p),er,b)));p.focus()}

/* ---------- one-time setup, for Amir (in English) ---------- */
function setup(){
  var tk=h('input',{type:'password',autocomplete:'off',required:true,spellcheck:'false'}),er=h('p',{class:'err',role:'alert'}),b=h('button',{class:'btn pri',text:'Create the passwords'});
  put(app,h('div',{class:'gate wide',lang:'en'},h('img',{src:'../assets/img/logo-or.png',alt:'OR'}),h('h1',{text:'Admin setup'}),h('p',{text:'For Amir only. Do this one time, and again when the key expires.'}),
   h('ol',{},h('li',{},'Open ',h('a',{href:'https://github.com/settings/personal-access-tokens/new',target:'_blank',rel:'noopener',text:'this GitHub page'}),' and sign in as '+CFG.repo.split('/')[0]+'.'),h('li',{text:'Token name: olga-admin. Expiration: choose a date one year from now.'}),h('li',{text:'Repository access: Only select repositories → '+CFG.repo.split('/')[1]+'.'}),h('li',{text:'Permissions: add Contents, then set it to Read and write. Nothing else.'}),h('li',{text:'Press Generate token, copy it, and paste it here. Do not send it to anyone.'})),
   h('form',{onsubmit:function(e){e.preventDefault();er.textContent='';b.disabled=true;b.textContent='Working…';token=tk.value.trim();var o=newPass(),a=newPass();
     Promise.all([lock(token,o),lock(token,a)]).then(function(k){return commit([{path:'admin/keys.json',text:JSON.stringify({keys:k},null,1)+'\n'}],'Admin access updated')}).then(function(){tk.value='';token=null;
       function row(n,v){return h('div',{class:'stack',style:'gap:6px'},h('span',{class:'lab',text:n}),h('div',{class:'pw'},h('code',{text:v}),h('button',{class:'btn soft',type:'button',onclick:function(){navigator.clipboard.writeText(v).then(function(){toast('Copied')})},text:'Copy'})))}
       put(app,h('div',{class:'gate wide',lang:'en'},h('h1',{text:'Done. Save these passwords now'}),h('p',{text:'They are shown only once. If one is lost, run this setup again with a new key.'}),row('Password for Olga',o),row('Password for you',a),h('p',{class:'hint',text:'Wait about 2 minutes, then open the admin page and sign in. Old passwords stop working. If you made a key before, delete the old one on GitHub.'}),h('div',{},h('a',{class:'btn pri',style:'text-decoration:none;color:var(--paper)',href:'./',text:'Open the admin page'}))))},
      function(x){token=null;b.disabled=false;b.textContent='Create the passwords';er.textContent=x.code==='auth'?'GitHub did not accept this key. Copy it again.':x.code==='perm'?'This key cannot change the site. Check steps 3 and 4: the right repository, and Contents set to Read and write.':x.code==='net'?'No connection to GitHub. Try again.':x.message})}},h('label',{class:'f'},h('span',{text:'GitHub key'}),tk),er,b)))}

window.addEventListener('hashchange',function(){if(location.hash==='#setup')location.reload()});
if(location.hash==='#setup'){history.replaceState(null,'',location.pathname);setup();return}
fetch('keys.json?t='+Date.now(),{cache:'no-store'}).then(function(r){if(r.status===404)return null;if(!r.ok)throw 0;return r.json()}).then(function(k){
  if(!k){setup();return}
  token=sessionStorage.getItem('or-key');
  if(token)return start().catch(function(x){if(x.code==='auth')sessionStorage.removeItem('or-key');login(k.keys,x.message)});
  login(k.keys)
}).catch(function(){put(app,h('p',{class:'loading',text:'Не получилось открыть панель. Проверьте интернет и обновите страницу.'}))});
})();
