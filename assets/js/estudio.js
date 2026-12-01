/* Estúdio do evento (painel): depois de o cliente aceitar a cotação, a equipa abre o evento a partir do pedido.
   Separadores:
     Convite     — o convite que o cliente escolheu, com tudo editável (textos, datas, local, programa, cores, letra,
                   presentes, bilhete com QR) e pré-visualização ao vivo (convites/convite.html?estudio).
     Convidados  — lista colada pela equipa ou convidados que escrevem o nome no convite; link pessoal e WhatsApp.
     Entrada     — no dia do evento, ler o QR do bilhete (câmara) ou escrever o código, e marcar a presença.
     Galeria     — criar o evento da galeria Memories com os dados do pedido.
   Dados: tabelas convites/convidados (Supabase) ou, na demonstração, localStorage (memoria.convites / memoria.convidados). */

const CHAVE_CVS='memoria.convites', CHAVE_GS='memoria.convidados';
let CVS=[], GS=[], estCv=null, estPedido=null, estAba='convite', estTimer=null, estPrevTimer=null, estCam=null;
const ESTADO_CONVITE={rascunho:'Rascunho', publicado:'Publicado', encerrado:'Encerrado'};
const LETRAS_NOMES=['Cormorant Garamond','Playfair Display','Bodoni Moda','Fraunces','DM Serif Display','Cinzel','Tenor Sans','Pinyon Script','Great Vibes','Parisienne'];

/* ---------- dados ---------- */
async function estCarregar(){
  if(NUVEM){
    const a=await NUVEM.from('convites').select('*'), b=await NUVEM.from('convidados').select('*').order('criado_em');
    if(a.error) throw a.error; CVS=a.data||[]; GS=b.error?[]:(b.data||[]);
  }else{
    try{ CVS=JSON.parse(localStorage.getItem(CHAVE_CVS)||'[]'); GS=JSON.parse(localStorage.getItem(CHAVE_GS)||'[]'); }catch(e){ CVS=[]; GS=[]; }
  }
}
function estGravarLocal(){ try{ localStorage.setItem(CHAVE_CVS,JSON.stringify(CVS)); localStorage.setItem(CHAVE_GS,JSON.stringify(GS)); }catch(e){} }
async function estGuardarConvite(c){
  c.actualizado_em=new Date().toISOString();
  if(NUVEM){ const {id,pedido_id,slug,tema,conteudo,opcoes,estado}=c; const r=await NUVEM.from('convites').upsert({id,pedido_id,slug,tema,conteudo,opcoes,estado}); if(r.error) throw r.error; }
  else{ if(!CVS.includes(c)) CVS.push(c); estGravarLocal(); }
}
async function estInserirConvidados(lista){
  if(!lista.length) return;
  if(NUVEM){ const r=await NUVEM.from('convidados').insert(lista.map(({id,convite_id,nome,telefone,grupo,acompanhantes,codigo,origem})=>({id,convite_id,nome,telefone,grupo,acompanhantes,codigo,origem}))); if(r.error) throw r.error; }
  GS.push(...lista); if(!NUVEM) estGravarLocal();
}
async function estApagarConvidado(id){
  if(NUVEM){ const r=await NUVEM.from('convidados').delete().eq('id',id); if(r.error) throw r.error; }
  GS=GS.filter(g=>g.id!==id); if(!NUVEM) estGravarLocal();
}
function estCodigo(){const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';const r=new Uint32Array(8);crypto.getRandomValues(r);r.forEach(v=>s+=a[v%a.length]);
  return GS.some(g=>g.codigo===s)?estCodigo():s}
const slugify=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40);

/* ---------- do pedido para o convite ---------- */
function pedeConvite(p){const d=p.detalhes||{};return !!(d.tudo||(d.servicos&&d.servicos.convite))}
function temaDoPedido(p){
  const d=p.detalhes||{}, id=d.servicos&&d.servicos.convite&&d.servicos.convite.identidade, temas=typeof TEMAS_CONVITE!=='undefined'?TEMAS_CONVITE:[];
  if(id&&temas.some(t=>t.slug===id)) return id;
  const tipo=String(p.tipo_evento||'').toLowerCase();
  const porTipo=/lobolo/.test(tipo)?'capulana':/baptiz|batiz/.test(tipo)?'ceu-sereno':/anivers/.test(tipo)?'confettis':/gala|homenag|confer|corpor/.test(tipo)?'gala-deco':'burgundy-editorial';
  return temas.some(t=>t.slug===porTipo)?porTipo:(temas[0]||{}).slug;
}
function conteudoInicial(tema,p){
  const t=TEMAS_CONVITE.find(x=>x.slug===tema)||TEMAS_CONVITE[0], c=JSON.parse(JSON.stringify(t.exemplo)), d=(p&&p.detalhes)||{};
  if(p){
    const nomes=String(d.anfitrioes||p.nome||'').split(/\s*(?:&|\se\s)\s*/i).map(s=>s.trim()).filter(Boolean).slice(0,2);
    if(nomes.length) c.nomes=nomes;
    if(p.data_evento) c.data=p.data_evento+'T'+(String(c.data).split('T')[1]||'15:00');
    if(d.local) c.local={nome:d.local,morada:d.local,chegada:''};
    if(c.eventos&&p.data_evento) c.eventos[0].data=c.data;
  }
  c.estilo={}; c.presentesOpcoes={lista:'',banco:'',mpesa:''};
  return c;
}
function novoConvite(p,tema){
  tema=tema||temaDoPedido(p);
  const conteudo=conteudoInicial(tema,p);
  return {id:novoIdPedido(), pedido_id:p?p.id:null, slug:(slugify(conteudo.nomes.join('-'))||'convite')+'-'+estCodigo().slice(0,4).toLowerCase(),
    tema, conteudo, opcoes:{qr:true, autoRegisto:false}, estado:'rascunho', criado_em:new Date().toISOString()};
}
function urlConvite(c,g){
  const local=/^(localhost|127.0.0.1)$/.test(location.hostname), base=NUVEM&&!local&&typeof SITE_URL!=='undefined'?SITE_URL:location.origin+location.pathname.replace(/[^/]*$/,'');
  return base+'convites/convite.html?'+(NUVEM?'':'demo&')+'c='+encodeURIComponent(c.slug)+(g?'&g='+g.codigo:'');
}

/* ---------- abrir ---------- */
async function abrirEventoPedido(id){
  const p=PEDIDOS.find(x=>String(x.id)===String(id)); if(!p) return;
  try{ await estCarregar(); }catch(e){ toast('Não foi possível abrir o evento. Confirme que correu o SQL dos convites no Supabase.'); return; }
  estPedido=p; estCv=CVS.find(c=>c.pedido_id===p.id)||null;
  if(!estCv&&pedeConvite(p)){
    estCv=novoConvite(p);
    try{ await estGuardarConvite(estCv); }catch(e){ toast('Não foi possível criar o convite. Confirme que correu o SQL dos convites no Supabase.'); estCv=null; }
  }
  estAba=estCv?'convite':'galeria';
  abrirEstudio();
}
function abrirEstudio(){
  let m=document.getElementById('estudio'); if(!m){ m=document.createElement('div'); m.id='estudio'; document.body.appendChild(m); }
  m.className='est on'; m.setAttribute('role','dialog'); m.setAttribute('aria-modal','true'); m.setAttribute('aria-label','Estúdio do evento');
  document.body.classList.add('sem-scroll');
  estPintar();
}
function fecharEstudio(){
  estPararCamara(); clearTimeout(estTimer);
  const m=document.getElementById('estudio'); if(m){ m.className='est'; m.innerHTML=''; }
  document.body.classList.remove('sem-scroll'); estCv=null; estPedido=null;
  if(typeof renderAdmin==='function'&&vistaActual==='admin') renderAdmin();
}
function estIr(aba){ estPararCamara(); estAba=aba; estPintar(); }
function estPintar(){
  const m=document.getElementById('estudio'); if(!m) return;
  const titulo=estCv?estCv.conteudo.nomes.join(' & '):(estPedido?estPedido.nome:'Evento');
  const abas=[['convite','Convite'],['convidados','Convidados'],['entrada','Entrada'],['galeria','Galeria']];
  m.innerHTML=`<div class="est-barra"><button type="button" class="dc-btn" onclick="fecharEstudio()">${ico('fechar')} Fechar</button>
      <div class="est-tit"><b>${esc(titulo)}</b>${estCv?`<span class="estado ${estCv.estado==='publicado'?'ct-est-validado':''}">${esc(ESTADO_CONVITE[estCv.estado])}</span>`:''}</div>
      <nav class="est-abas" aria-label="Secções do evento">${abas.map(([k,n])=>`<button type="button" class="${k===estAba?'on':''}" aria-current="${k===estAba?'page':'false'}" onclick="estIr('${k}')">${n}${k==='convidados'&&estCv?` <small>${GS.filter(g=>g.convite_id===estCv.id).length}</small>`:''}</button>`).join('')}</nav></div>
    <div class="est-corpo" id="estCorpo">${({convite:estHtmlConvite,convidados:estHtmlConvidados,entrada:estHtmlEntrada,galeria:estHtmlGaleria}[estAba])()}</div>`;
  if(estAba==='convite'&&estCv) estPrevia(true);
}

/* ===================== CONVITE ===================== */
const linhasProg=a=>(a||[]).map(([h,t,s])=>[h,t,s].filter((x,i)=>i<2||x).join(' | ')).join('\n');
function iconeDe(t){t=String(t).toLowerCase();return /igreja|missa|religios|baptis|batis/.test(t)?'igreja':/foto/.test(t)?'camara':/cocktail|recep|aperitiv|boas-vindas|brinde/.test(t)?'tacas':
  /jantar|almo|refei/.test(t)?'prato':/festa|dan|m[uú]sica|baile|pista/.test(t)?'musica':/bolo|parab/.test(t)?'bolo':/pr[eé]mio|trof/.test(t)?'trofeu':/negocia|lobolo/.test(t)?'maos':/fam[ií]lias/.test(t)?'porta':'aneis'}
const lerProg=s=>String(s||'').split('\n').map(l=>l.split('|').map(x=>x.trim())).filter(l=>l[0]||l[1]).map(([h,t,n])=>[h||'',t||'',n||'',iconeDe(t||'')]);
function estHtmlConvite(){
  if(!estCv) return `<div class="est-vazio"><p>Este pedido não incluía convite electrónico.</p><button class="btn" type="button" onclick="estCriarConvite()">Criar convite para este evento</button></div>`;
  const c=estCv.conteudo, t=TEMAS_CONVITE.find(x=>x.slug===estCv.tema)||TEMAS_CONVITE[0], e=c.estilo||{}, p=t.paleta, o=estCv.opcoes||{};
  const campo=(k,rot,v,extra)=>`<label class="field"><span>${rot}</span><input data-k="${k}" value="${esc(v||'')}" ${extra||''}></label>`;
  const area=(k,rot,v,ajuda,linhas)=>`<label class="field"><span>${rot}${ajuda?` <small>${ajuda}</small>`:''}</span><textarea data-k="${k}" rows="${linhas||3}">${esc(v||'')}</textarea></label>`;
  const blocoEv=(ev,i)=>`<fieldset class="est-grupo"><legend>${esc(ev.rotulo||'Evento '+(i+1))}</legend>
      ${campo(`eventos.${i}.nome`,'Nome do evento',ev.nome)}${campo(`eventos.${i}.data`,'Data e hora',String(ev.data).slice(0,16),'type="datetime-local"')}
      ${campo(`eventos.${i}.local.nome`,'Local',ev.local&&ev.local.nome)}${campo(`eventos.${i}.local.morada`,'Morada',ev.local&&ev.local.morada)}
      ${campo(`eventos.${i}.local.chegada`,'Hora de chegada',ev.local&&ev.local.chegada)}${campo(`eventos.${i}.dress`,'Traje',ev.dress)}
      ${area(`eventos.${i}.programa`,'Programa',linhasProg(ev.programa),'uma linha por momento: 10:00 | Título | nota',4)}</fieldset>`;
  return `<div class="est-conv">
    <form class="est-form" oninput="estMudou()" onchange="estMudou()" onsubmit="event.preventDefault()">
      <div class="est-acoes">
        <button type="button" class="btn sm" onclick="estPublicar()">${estCv.estado==='publicado'?'Voltar a rascunho':'Publicar convite'}</button>
        <a class="btn ghost sm" href="${esc(urlConvite(estCv))}" target="_blank" rel="noopener">Abrir convite</a>
        <span class="est-guardado" id="estGuardado">Guardado</span></div>
      <fieldset class="est-grupo"><legend>Modelo e aparência</legend>
        <label class="field"><span>Modelo</span><select id="estTema" onchange="estTrocarTema(this.value)">${TEMAS_CONVITE.map(x=>`<option value="${x.slug}" ${x.slug===estCv.tema?'selected':''}>${esc(x.nome)} — ${esc((typeof TIPOS_CONVITE!=='undefined'&&TIPOS_CONVITE[x.tipo])||x.tipo)}</option>`).join('')}</select></label>
        <div class="est-cores">
          <label><span>Cor principal</span><input type="color" data-k="estilo.primaria" value="${e.primaria||p.primaria}"></label>
          <label><span>Acento</span><input type="color" data-k="estilo.acento" value="${e.acento||p.acento}"></label>
          <label><span>Fundo</span><input type="color" data-k="estilo.fundo" value="${e.fundo||p.fundo}"></label>
          <button type="button" class="lp-link-txt" onclick="estReporCores()">Repor cores do modelo</button></div>
        <label class="field"><span>Letra dos nomes</span><select data-k="estilo.nomes"><option value="">A do modelo (${esc(t.letras.nomes)})</option>${LETRAS_NOMES.map(f=>`<option ${e.nomes===f?'selected':''}>${f}</option>`).join('')}</select></label>
      </fieldset>
      <fieldset class="est-grupo"><legend>Capa</legend>
        ${campo('etiqueta','Etiqueta (por cima dos nomes)',c.etiqueta)}
        <div class="grid-f">${campo('nomes.0','Nome',c.nomes[0])}${campo('nomes.1','Segundo nome (opcional)',c.nomes[1])}</div>
        ${campo('subtitulo','Subtítulo (opcional)',c.subtitulo)}
        ${c.eventos?'':campo('data','Data e hora',String(c.data).slice(0,16),'type="datetime-local"')}
      </fieldset>
      <fieldset class="est-grupo"><legend>Convite</legend>
        ${campo('titulo','Título',c.titulo)}${area('convite','Texto do convite',c.convite,'',4)}
        ${area('familias','Famílias / anfitriões',(c.familias||[]).map(([a,b])=>a+': '+b).join('\n'),'uma linha por grupo: Pais da noiva: Nomes',3)}
      </fieldset>
      ${c.eventos?c.eventos.map(blocoEv).join(''):`<fieldset class="est-grupo"><legend>Local e programa</legend>
        ${campo('local.nome','Local',c.local&&c.local.nome)}${campo('local.morada','Morada',c.local&&c.local.morada)}${campo('local.chegada','Hora de chegada',c.local&&c.local.chegada)}
        ${campo('dress','Dress code',c.dress)}
        ${area('programa','Programa',linhasProg(c.programa),'uma linha por momento: 15:00 | Cerimónia | nota',5)}</fieldset>`}
      <fieldset class="est-grupo"><legend>Presentes e fecho</legend>
        ${area('presentes','Texto dos presentes',c.presentes,'vazio = sem presentes',2)}
        ${campo('presentesOpcoes.lista','Link da lista de presentes',c.presentesOpcoes&&c.presentesOpcoes.lista)}
        ${area('presentesOpcoes.banco','Transferência bancária',c.presentesOpcoes&&c.presentesOpcoes.banco,'banco, titular, NIB',2)}
        ${campo('presentesOpcoes.mpesa','M-Pesa / e-Mola',c.presentesOpcoes&&c.presentesOpcoes.mpesa)}
        ${campo('despedida','Despedida',c.despedida)}
      </fieldset>
      <fieldset class="est-grupo"><legend>Bilhete e entrada</legend>
        <label class="est-chk"><input type="checkbox" data-o="qr" ${o.qr?'checked':''}><span><b>Bilhete com QR Code no fim do convite</b><small>Cada convidado recebe um código pessoal para validar a entrada no dia.</small></span></label>
        <label class="est-chk"><input type="checkbox" data-o="autoRegisto" ${o.autoRegisto?'checked':''}><span><b>O convidado pode escrever o nome</b><small>Com o link geral, quem abre o convite escreve o nome e recebe o seu bilhete.</small></span></label>
        <label class="field"><span>Pessoas por convite <small>(padrão para novos convidados e para o link geral)</small></span><input type="number" min="1" max="21" data-on="pessoas" value="${Math.max(1,+o.pessoas||1)}"></label>
        <label class="field"><span>WhatsApp dos anfitriões <small>(opcional: o convidado pode avisar também por lá)</small></span><input data-k="whatsapp" inputmode="tel" maxlength="40" value="${esc(c.whatsapp||'')}"></label>
      </fieldset>
      <p class="tiny muted">As fotografias do convite são, por agora, as do modelo.</p>
    </form>
    <div class="est-previa"><div class="cv-tel"><div class="cv-tel-ecra"><iframe id="estIframe" src="convites/convite.html?estudio" title="Pré-visualização do convite"></iframe></div></div>
      <small class="tiny muted">Pré-visualização ao vivo</small></div>
  </div>`;
}
function estDefinir(obj,caminho,v){const ps=caminho.split('.');let o=obj;ps.slice(0,-1).forEach((k,i)=>{if(o[k]==null)o[k]=/^\d+$/.test(ps[i+1])?[]:{};o=o[k]});o[ps[ps.length-1]]=v}
function estLer(){
  const c=estCv.conteudo;
  document.querySelectorAll('#estudio [data-k]').forEach(el=>{
    const k=el.dataset.k; let v=el.value;
    if(k==='familias') v=v.split('\n').map(l=>l.split(':')).filter(l=>l[0].trim()).map(([a,...b])=>[a.trim(),b.join(':').trim()]);
    else if(/(^|\.)programa$/.test(k)) v=lerProg(v);
    else if(el.type==='datetime-local') v=v?v.slice(0,16):'';
    estDefinir(c,k,v);
  });
  c.nomes=(c.nomes||[]).map(n=>String(n||'').trim()).filter(Boolean); if(!c.nomes.length) c.nomes=['Nome'];
  if(c.eventos&&c.eventos[0]){ c.data=c.eventos[0].data; c.local=c.eventos[0].local; }
  const t=TEMAS_CONVITE.find(x=>x.slug===estCv.tema)||TEMAS_CONVITE[0], e=c.estilo||{};
  ['primaria','acento','fundo'].forEach(k=>{ if(e[k]&&e[k].toLowerCase()===String(t.paleta[k]).toLowerCase()) delete e[k]; });
  if(!e.nomes) delete e.nomes;
  document.querySelectorAll('#estudio [data-o]').forEach(el=>{ estCv.opcoes[el.dataset.o]=el.checked; });
  document.querySelectorAll('#estudio [data-on]').forEach(el=>{ estCv.opcoes[el.dataset.on]=Math.max(1,Math.min(21,parseInt(el.value,10)||1)); });
}
function estMudou(){
  if(!estCv) return; estLer();
  const g=document.getElementById('estGuardado'); if(g){ g.textContent='Por guardar…'; g.classList.add('pend'); }
  clearTimeout(estPrevTimer); estPrevTimer=setTimeout(()=>estPrevia(),150);
  clearTimeout(estTimer); estTimer=setTimeout(estAutoGuardar,1000);
}
async function estAutoGuardar(){
  if(!estCv) return;
  try{ await estGuardarConvite(estCv); const g=document.getElementById('estGuardado'); if(g){ g.textContent='Guardado'; g.classList.remove('pend'); } }
  catch(e){ const g=document.getElementById('estGuardado'); if(g) g.textContent='Não foi possível guardar'; }
}
function estPrevia(espera){
  const f=document.getElementById('estIframe'); if(!f||!estCv) return;
  const enviar=()=>{ try{ f.contentWindow.postMessage({tipo:'convite',dados:{slug:estCv.slug,tema:estCv.tema,conteudo:estCv.conteudo,opcoes:estCv.opcoes,convidado:null}},location.origin); }catch(e){} };
  if(espera){ f.addEventListener('load',()=>setTimeout(enviar,80),{once:true}); } else enviar();
}
window.addEventListener('message',e=>{ if(e.origin===location.origin&&e.data&&e.data.tipo==='convite-pronto') estPrevia(); });
async function estTrocarTema(slug){
  const novo=TEMAS_CONVITE.find(x=>x.slug===slug); if(!novo||!estCv) return;
  estLer(); estCv.tema=slug; estCv.conteudo.estilo={};
  if(novo.exemplo.eventos&&!estCv.conteudo.eventos){ estCv.conteudo.eventos=JSON.parse(JSON.stringify(novo.exemplo.eventos)); estCv.conteudo.eventos[0].data=estCv.conteudo.data; }
  if(!novo.exemplo.eventos) delete estCv.conteudo.eventos;
  await estAutoGuardar(); estPintar();
}
function estReporCores(){ if(!estCv) return; estCv.conteudo.estilo=Object.assign({},estCv.conteudo.estilo,{primaria:'',acento:'',fundo:''}); Object.keys(estCv.conteudo.estilo).forEach(k=>{if(!estCv.conteudo.estilo[k]) delete estCv.conteudo.estilo[k]}); estAutoGuardar(); estPintar(); }
async function estPublicar(){
  if(!estCv) return; estLer();
  estCv.estado=estCv.estado==='publicado'?'rascunho':'publicado';
  try{ await estGuardarConvite(estCv); toast(estCv.estado==='publicado'?'Convite publicado. Já pode enviá-lo aos convidados.':'O convite voltou a rascunho.'); }
  catch(e){ toast('Não foi possível guardar.'); }
  estPintar();
}
async function estCriarConvite(){
  estCv=novoConvite(estPedido||null);
  try{ await estGuardarConvite(estCv); }catch(e){ toast('Não foi possível criar o convite.'); estCv=null; return; }
  estAba='convite'; estPintar();
}

/* ===================== CONVIDADOS ===================== */
const telWa=t=>typeof numeroWhatsApp==='function'?numeroWhatsApp(t):String(t||'').replace(/\D/g,'');
/* mensagem do WhatsApp: curta, organizada, com o link destacado */
function dataConvite(c){
  const d=new Date(String(c.data||'')+'+02:00'); if(isNaN(d)) return '';
  const dia=d.toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  return dia.charAt(0).toUpperCase()+dia.slice(1)+' · '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
}
function mensagemConvite(g){
  const c=estCv.conteudo, quem=c.nomes.join(' & '), pes=g?1+(+g.acompanhantes||0):Math.max(1,+estCv.opcoes.pessoas||1);
  const linhas=[`💌 *${c.etiqueta}* — ${quem}`,'',
    g?`Olá, *${String(g.nome).split(' ')[0]}*!`:'Olá!',
    `Temos a alegria de o(a) convidar. Preparámos um convite especial para si.`,'',
    dataConvite(c)?`📅 ${dataConvite(c)}`:'',
    c.local&&c.local.nome?`📍 ${c.local.nome}`:'',
    `👥 Convite para ${pes} pessoa${pes>1?'s':''}`,'',
    `👉 *Abra aqui o seu convite:*`, urlConvite(estCv,g),'',
    g?`No convite, confirme a presença${pes>1?' e escreva o nome de quem vem consigo':''}.`:`No convite, escreva o seu nome e confirme a presença.`];
  if(estCv.opcoes.qr) linhas.push(`🎟️ No fim está o seu bilhete com QR Code: mostre-o à entrada.`);
  return linhas.filter((l,i,a)=>l!==''||a[i-1]!=='').join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function estHtmlConvidados(){
  if(!estCv) return `<div class="est-vazio"><p>Crie primeiro o convite deste evento.</p><button class="btn" type="button" onclick="estCriarConvite()">Criar convite</button></div>`;
  const lista=GS.filter(g=>g.convite_id===estCv.id), abertos=lista.filter(g=>g.aberto_em).length, pres=lista.filter(g=>g.presente_em);
  const pessoas=lista.reduce((s,g)=>s+1+(+g.acompanhantes||0),0);
  return `<div class="est-pag">
    ${estCv.estado!=='publicado'?`<p class="ct-aviso">O convite ainda está em rascunho. <button type="button" class="lp-link-txt" onclick="estPublicar()">Publicar agora</button> antes de o enviar.</p>`:''}
    <div class="est-stats"><div><b>${lista.length}</b><span>convidados</span></div><div><b>${pessoas}</b><span>pessoas com acompanhantes</span></div>
      <div><b>${abertos}</b><span>abriram o convite</span></div><div><b>${pres.length}</b><span>já entraram</span></div></div>
    <div class="est-dois">
      <form class="est-caixa" onsubmit="event.preventDefault();estAdicionar(this)"><h3>Acrescentar convidado</h3>
        <label class="field"><span>Nome</span><input name="nome" required maxlength="120"></label>
        <div class="grid-f"><label class="field"><span>WhatsApp <small>(opcional)</small></span><input name="tel" maxlength="40" inputmode="tel"></label>
          <label class="field"><span>Pessoas no convite</span><input name="pessoas" type="number" min="1" max="21" value="${Math.max(1,+estCv.opcoes.pessoas||1)}"></label></div>
        <label class="field"><span>Grupo / mesa <small>(opcional)</small></span><input name="grupo" maxlength="60"></label>
        <button class="btn sm">Acrescentar</button></form>
      <form class="est-caixa" onsubmit="event.preventDefault();estImportar(this)"><h3>Colar uma lista</h3>
        <label class="field"><span>Um convidado por linha <small>Nome; WhatsApp; pessoas no convite; grupo</small></span>
          <textarea name="lista" rows="6" placeholder="Helena Matsinhe; 84 000 0000; 1; Família da noiva&#10;Paulo Cossa; 85 000 0000"></textarea></label>
        <button class="btn sm">Importar lista</button></form>
    </div>
    ${estCv.opcoes.autoRegisto?`<div class="est-caixa est-geral"><h3>Link geral</h3><p class="tiny muted">Quem abre este link escreve o nome no convite e recebe o seu bilhete (aparece aqui na lista).</p>
      <div class="est-link"><code>${esc(urlConvite(estCv))}</code><button type="button" class="btn ghost sm" onclick="estCopiar('${esc(urlConvite(estCv))}')">Copiar</button>
      <a class="btn ghost sm" href="https://wa.me/?text=${encodeURIComponent(mensagemConvite(null))}" target="_blank" rel="noopener">Partilhar no WhatsApp</a></div></div>`:''}
    <div class="est-tabela-w"><table class="est-tabela"><thead><tr><th>Convidado</th><th>Pessoas</th><th>WhatsApp</th><th>Código</th><th>Estado</th><th></th></tr></thead><tbody>
      ${lista.length?lista.map(g=>{const pes=1+(+g.acompanhantes||0), nomes=g.nomes||[];return `<tr><td><b>${esc(g.nome)}</b>${g.grupo?`<small class="est-sub">${esc(g.grupo)}</small>`:''}${g.origem==='auto'?'<small class="est-sub">registou-se no convite</small>':''}
          ${nomes.length?`<small class="est-sub">Vêm: ${nomes.map(esc).join(', ')}</small>`:''}${g.restricoes?`<small class="est-sub">Restrições: ${esc(g.restricoes)}</small>`:''}${g.mensagem?`<small class="est-sub">“${esc(g.mensagem)}”</small>`:''}</td>
        <td>${pes}</td><td>${esc(g.telefone||'—')}</td><td><code>${esc(g.codigo)}</code></td>
        <td>${g.presente_em?`<span class="estado ct-est-validado">Entrou ${esc(new Date(g.presente_em).toLocaleTimeString('pt-PT',{hour:'2-digit',minute:'2-digit'}))}</span>`
          :g.resposta==='sim'?'<span class="estado ct-est-validado">Confirmou</span>':g.resposta==='nao'?'<span class="estado ct-est-enviado">Não vem</span>'
          :g.aberto_em?'<span class="estado ct-est-assinado">Abriu o convite</span>':'<span class="estado">Por abrir</span>'}</td>
        <td class="est-accoes"><button type="button" class="btn sm" onclick="estEnviar('${esc(g.id)}')">WhatsApp</button>
          <button type="button" class="btn ghost sm" onclick="estCopiar('${esc(urlConvite(estCv,g))}')">Copiar link</button>
          <button type="button" class="btn ghost sm" onclick="estTirar('${esc(g.id)}')" aria-label="Tirar ${esc(g.nome)} da lista">Tirar</button></td></tr>`}).join('')
      :'<tr><td colspan="6" class="muted">Ainda não há convidados. Acrescente-os acima ou cole uma lista.</td></tr>'}
    </tbody></table></div></div>`;
}
function estNovoConvidado(nome,tel,pessoas,grupo){
  const p=parseInt(pessoas,10)||Math.max(1,+estCv.opcoes.pessoas||1);
  return {id:novoIdPedido(), convite_id:estCv.id, nome:String(nome).trim().slice(0,120), telefone:String(tel||'').trim().slice(0,40)||null,
    grupo:String(grupo||'').trim().slice(0,60)||null, acompanhantes:Math.max(0,Math.min(20,p-1)), codigo:estCodigo(), origem:'lista', criado_em:new Date().toISOString()};
}
async function estAdicionar(f){
  const v=n=>(f.querySelector('[name="'+n+'"]')||{}).value||'', nome=v('nome').trim(); if(!nome){toast('Escreva o nome.');return}
  try{ await estInserirConvidados([estNovoConvidado(nome,v('tel'),v('pessoas'),v('grupo'))]); toast('Convidado acrescentado.'); }
  catch(e){ toast('Não foi possível acrescentar.'); return; }
  estPintar();
}
async function estImportar(f){
  const linhas=(f.querySelector('[name="lista"]')||{value:''}).value.split('\n').map(l=>l.split(/[;\t]/).map(x=>x.trim())).filter(l=>l[0]);
  if(!linhas.length){toast('Cole pelo menos um nome.');return}
  const novos=linhas.map(([n,t,a,g])=>estNovoConvidado(n,t,a,g));
  try{ await estInserirConvidados(novos); toast(novos.length+(novos.length>1?' convidados importados.':' convidado importado.')); }
  catch(e){ toast('Não foi possível importar a lista.'); return; }
  estPintar();
}
async function estTirar(id){ try{ await estApagarConvidado(id); }catch(e){ toast('Não foi possível tirar.'); return; } estPintar(); }
/* ---------- envio: imagem da capa com o nome do convidado + mensagem ----------
   No telemóvel, a partilha do sistema leva a imagem e a mensagem juntas para o WhatsApp.
   No computador, a imagem é descarregada (para anexar) e o WhatsApp abre com a mensagem pronta. */
function estTemaEfectivo(){
  const t=JSON.parse(JSON.stringify(TEMAS_CONVITE.find(x=>x.slug===estCv.tema)||TEMAS_CONVITE[0])), e=estCv.conteudo.estilo||{};
  ['primaria','acento','fundo'].forEach(k=>{ if(e[k]) t.paleta[k]=e[k]; }); if(e.nomes) t.letras.nomes=e.nomes; return t;
}
async function estCarregarLetras(fams){
  const id='estLetras-'+fams.join('-').replace(/\W/g,''); if(!document.getElementById(id)){
    const l=document.createElement('link'); l.id=id; l.rel='stylesheet'; l.href='https://fonts.googleapis.com/css2?'+fams.map(f=>'family='+f.replace(/ /g,'+')).join('&')+'&display=swap'; document.head.appendChild(l);
    await new Promise(r=>{l.onload=r; l.onerror=r; setTimeout(r,2500);}); }
  if(document.fonts) await Promise.all(fams.map(f=>document.fonts.load(`48px "${f}"`).catch(()=>{})));
}
function textoQueCabe(ctx,texto,fonte,max,larg){let t=max;do{ctx.font=fonte.replace('%',t);if(ctx.measureText(texto).width<=larg)break;t-=2}while(t>18);return t}
async function estCartao(g){
  const t=estTemaEfectivo(), p=t.paleta, c=estCv.conteudo, L=t.letras, W=1080, H=1350;
  await estCarregarLetras([...new Set([L.nomes,L.titulo,L.corpo])]);
  const cv=document.createElement('canvas'); cv.width=W; cv.height=H; const x=cv.getContext('2d'); if(!x) return null;
  const escuro=lum2(p.fundo)<.35, tinta=escuro?p.tinta:p.tinta;
  x.fillStyle=p.fundo; x.fillRect(0,0,W,H);
  x.strokeStyle=p.primaria; x.lineWidth=3; x.strokeRect(46,46,W-92,H-92); x.lineWidth=1.2; x.globalAlpha=.6; x.strokeRect(62,62,W-124,H-124); x.globalAlpha=1;
  x.textAlign='center'; x.textBaseline='alphabetic';
  x.fillStyle=p.primaria; x.font=`500 28px "${L.corpo}", sans-serif`; if('letterSpacing' in x) x.letterSpacing='9px';
  x.fillText(String(c.etiqueta||'').toUpperCase(),W/2,190); if('letterSpacing' in x) x.letterSpacing='0px';
  const nomes=c.nomes||[''], fN=`400 %px "${L.nomes}", Georgia, serif`;
  if(nomes.length>1){
    let s=Math.min(textoQueCabe(x,nomes[0],fN,150,W-260),textoQueCabe(x,nomes[1],fN,150,W-260));
    x.font=fN.replace('%',s); x.fillText(nomes[0],W/2,360+s*.2);
    x.font=`italic 400 ${Math.round(s*.42)}px "${L.titulo}", Georgia, serif`; x.fillStyle=tinta; x.globalAlpha=.7; x.fillText('&',W/2,360+s*.2+s*.62); x.globalAlpha=1;
    x.fillStyle=p.primaria; x.font=fN.replace('%',s); x.fillText(nomes[1],W/2,360+s*.2+s*1.3);
  }else{ const s=textoQueCabe(x,nomes[0],fN,150,W-260); x.font=fN.replace('%',s); x.fillStyle=p.primaria; x.fillText(nomes[0],W/2,470); }
  x.fillStyle=tinta; x.font=`400 34px "${L.corpo}", sans-serif`; x.fillText(dataConvite(c),W/2,690);
  if(c.local&&c.local.nome){ x.globalAlpha=.8; x.font=`300 30px "${L.corpo}", sans-serif`; x.fillText(c.local.nome,W/2,740); x.globalAlpha=1; }
  /* talão com o nome do convidado */
  const ty=820, th=380; x.fillStyle='#ffffff'; x.shadowColor='rgba(0,0,0,.14)'; x.shadowBlur=30; x.shadowOffsetY=10;
  x.beginPath(); (x.roundRect?x.roundRect(150,ty,W-300,th,26):x.rect(150,ty,W-300,th)); x.fill(); x.shadowColor='transparent';
  x.fillStyle=p.fundo; [150,W-150].forEach(cx=>{x.beginPath();x.arc(cx,ty+92,20,0,Math.PI*2);x.fill()});
  x.strokeStyle='#D8D2C8'; x.setLineDash([10,10]); x.lineWidth=2; x.beginPath(); x.moveTo(190,ty+92); x.lineTo(W-190,ty+92); x.stroke(); x.setLineDash([]);
  x.fillStyle='#6B6258'; x.font=`500 26px "${L.corpo}", sans-serif`; x.fillText('CONVITE PESSOAL PARA',W/2,ty+60);
  x.fillStyle='#1F1B17'; const fG=`italic 400 %px "${L.titulo}", Georgia, serif`, sg=textoQueCabe(x,g.nome,fG,76,W-380); x.font=fG.replace('%',sg); x.fillText(g.nome,W/2,ty+190);
  const pes=1+(+g.acompanhantes||0); x.fillStyle='#6B6258'; x.font=`400 30px "${L.corpo}", sans-serif`; x.fillText(`Convite para ${pes} pessoa${pes>1?'s':''}`,W/2,ty+250);
  const escurecer=(h,t)=>{const n=parseInt(h.slice(1),16);return '#'+[16,8,0].map(s=>Math.round((n>>s&255)*(1-t)).toString(16).padStart(2,'0')).join('')};
  x.fillStyle=lum2(p.primaria)>.5?escurecer(p.primaria,.45):p.primaria; x.font=`600 30px "${L.corpo}", sans-serif`; x.fillText('Toque no link para abrir o seu convite',W/2,ty+320);
  x.fillStyle=tinta; x.globalAlpha=.55; x.font=`500 22px "${L.corpo}", sans-serif`; x.fillText('Convite criado com Memories',W/2,H-90); x.globalAlpha=1;
  return await new Promise(r=>cv.toBlob(r,'image/png'));
}
function lum2(h){const n=parseInt(String(h).slice(1),16);return ((n>>16)*.299+(n>>8&255)*.587+(n&255)*.114)/255}
async function estEnviar(id){
  const g=GS.find(x=>x.id===id); if(!g||!estCv) return;
  if(estCv.estado!=='publicado') toast('Atenção: o convite ainda está em rascunho e o convidado não o consegue abrir.');
  const msg=mensagemConvite(g), wa=telWa(g.telefone);
  let blob=null; try{ blob=await estCartao(g); }catch(e){ blob=null; }
  const nomeF='convite-'+(slugify(g.nome)||'convidado')+'.png', file=blob&&typeof File!=='undefined'?new File([blob],nomeF,{type:'image/png'}):null;
  if(file&&navigator.canShare&&navigator.canShare({files:[file]})){
    try{ await navigator.share({files:[file],text:msg}); return; }catch(e){ if(e&&e.name==='AbortError') return; }
  }
  if(blob){ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=nomeF; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),5000); }
  window.open(wa?`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`:`https://wa.me/?text=${encodeURIComponent(msg)}`,'_blank','noopener');
  toast(blob?'Imagem do convite descarregada. Anexe-a na conversa do WhatsApp que abriu.':'O WhatsApp abriu com a mensagem pronta.');
}
function estCopiar(t){ if(typeof copiarTexto==='function') copiarTexto(t); else if(navigator.clipboard) navigator.clipboard.writeText(t).then(()=>toast('Link copiado.')); }

/* ===================== ENTRADA (dia do evento) ===================== */
function estHtmlEntrada(){
  const lista=estCv?GS.filter(g=>g.convite_id===estCv.id):[], pres=lista.filter(g=>g.presente_em).sort((a,b)=>String(b.presente_em).localeCompare(a.presente_em));
  const temCamara=typeof window.BarcodeDetector!=='undefined'&&navigator.mediaDevices&&navigator.mediaDevices.getUserMedia;
  return `<div class="est-pag est-entrada">
    ${estCv&&!estCv.opcoes.qr?'<p class="ct-aviso">Este convite está sem bilhete com QR Code. Active-o no separador Convite, se quiser validar entradas.</p>':''}
    <div class="est-dois">
      <div class="est-caixa"><h3>Ler o QR Code</h3>
        ${temCamara?`<div class="est-video"><video id="estVideo" playsinline muted></video><div class="est-mira" aria-hidden="true"></div></div>
          <button type="button" class="btn sm" id="estCamBtn" onclick="estCamara()">Ligar a câmara</button>`
          :'<p class="tiny muted">Este navegador não lê QR Codes com a câmara. Use o Chrome no telemóvel, ou escreva o código do bilhete aqui ao lado.</p>'}
      </div>
      <form class="est-caixa" onsubmit="event.preventDefault();const i=this.querySelector('[name=codigo]');estValidar(i.value);i.value=''"><h3>Escrever o código</h3>
        <label class="field"><span>Código do bilhete</span><input name="codigo" autocomplete="off" autocapitalize="characters" maxlength="60" placeholder="Ex.: K7M2Q9XA"></label>
        <button class="btn sm">Validar entrada</button></form>
    </div>
    <div id="estResultado" class="est-resultado" role="status" aria-live="polite"></div>
    ${estCv?`<div class="est-stats"><div><b>${pres.length}</b><span>entraram</span></div><div><b>${lista.length-pres.length}</b><span>por entrar</span></div>
      <div><b>${pres.reduce((s,g)=>s+1+(+g.acompanhantes||0),0)}</b><span>pessoas dentro</span></div></div>
    <h3 class="est-h3">Últimas entradas</h3><ul class="est-ultimas">${pres.slice(0,12).map(g=>`<li><b>${esc(g.nome)}</b>${g.acompanhantes?` +${g.acompanhantes}`:''}<span>${esc(new Date(g.presente_em).toLocaleTimeString('pt-PT',{hour:'2-digit',minute:'2-digit'}))}</span></li>`).join('')||'<li class="muted">Ainda ninguém entrou.</li>'}</ul>`:''}
  </div>`;
}
async function estCamara(){
  if(estCam){ estPararCamara(); return; }
  const v=document.getElementById('estVideo'), b=document.getElementById('estCamBtn'); if(!v) return;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
    v.srcObject=stream; await v.play();
    const det=new BarcodeDetector({formats:['qr_code']}); let ultimo='', quando=0;
    estCam={stream, timer:setInterval(async()=>{
      try{ const r=await det.detect(v); if(r[0]){ const t=r[0].rawValue; if(t!==ultimo||Date.now()-quando>4000){ ultimo=t; quando=Date.now(); estValidar(t); } } }catch(e){}
    },350)};
    if(b) b.textContent='Desligar a câmara';
  }catch(e){ toast('Não foi possível ligar a câmara. Autorize o acesso à câmara neste site.'); }
}
function estPararCamara(){ if(!estCam) return; clearInterval(estCam.timer); estCam.stream.getTracks().forEach(t=>t.stop()); estCam=null; const b=document.getElementById('estCamBtn'); if(b) b.textContent='Ligar a câmara'; }
function codigoDe(texto){const m=String(texto||'').trim().toUpperCase().match(/([A-Z0-9]{6,12})\s*$/);return m?m[1]:''}
async function estValidar(texto){
  const cod=codigoDe(texto), out=document.getElementById('estResultado');
  const mostra=(cls,h)=>{ if(out){ out.className='est-resultado '+cls; out.innerHTML=h; } try{ navigator.vibrate&&navigator.vibrate(cls==='ok'?40:[60,60,60]); }catch(e){} };
  if(!cod){ mostra('erro','<b>Código inválido</b><span>Confirme o código do bilhete.</span>'); return null; }
  let r=null;
  try{
    if(NUVEM){ const x=await NUVEM.rpc('convite_entrada',{p_codigo:cod}); if(x.error) throw x.error; r=x.data; }
    else{
      const g=GS.find(x=>x.codigo===cod);
      if(!g) r={ok:false};
      else{ const ja=!!g.presente_em; if(!ja) g.presente_em=new Date().toISOString(); estGravarLocal();
        const c=CVS.find(x=>x.id===g.convite_id); r={ok:true,nome:g.nome,acompanhantes:g.acompanhantes,nomes:g.nomes||[],resposta:g.resposta||null,convite:c&&c.slug,jaEntrou:ja,presente_em:g.presente_em}; }
    }
  }catch(e){ mostra('erro',`<b>Não foi possível validar</b><span>${esc(e&&e.message||'Tente de novo.')}</span>`); return null; }
  if(!r||!r.ok){ mostra('erro',`<b>Bilhete não encontrado</b><span>Código ${esc(cod)}</span>`); return r; }
  const hora=new Date(r.presente_em).toLocaleTimeString('pt-PT',{hour:'2-digit',minute:'2-digit'}), outro=estCv&&r.convite&&r.convite!==estCv.slug;
  if(r.jaEntrou) mostra('aviso',`<b>${esc(r.nome)} já entrou</b><span>às ${esc(hora)}${outro?' · bilhete de outro evento':''}</span>`);
  else{
    const nomes=(r.nomes||[]).filter(Boolean), pes=1+(+r.acompanhantes||0);
    mostra('ok',`<b>Bem-vindo(a), ${esc(r.nome)}</b><span>Convite para ${pes} pessoa${pes>1?'s':''} · entrada às ${esc(hora)}${outro?' · bilhete de outro evento':''}</span>
      ${nomes.length?`<span class="est-nomes">Confirmados: ${nomes.map(esc).join(', ')}</span>`:''}${r.resposta==='nao'?'<span class="est-nomes">Atenção: tinha respondido que não vinha.</span>':''}`);
  }
  if(NUVEM){ const g=GS.find(x=>x.codigo===cod); if(g) g.presente_em=r.presente_em; }
  const lista=document.querySelector('.est-ultimas'); if(lista&&estAba==='entrada'){ const res=out.outerHTML; estPintar(); const o2=document.getElementById('estResultado'); if(o2) o2.outerHTML=res; }
  return r;
}
/* link do QR lido por um telemóvel qualquer: #entrada/<código> abre aqui, para a equipa (com sessão iniciada) */
async function abrirEntradaCodigo(cod){
  if(!souAdmin){ toast('Este é um bilhete de entrada. Inicie sessão no painel para o validar.'); if(typeof ir==='function') ir('admin'); return; }
  try{ await estCarregar(); }catch(e){}
  const g=GS.find(x=>x.codigo===String(cod||'').toUpperCase());
  estCv=g?CVS.find(c=>c.id===g.convite_id)||null:null; estPedido=estCv&&PEDIDOS.find(p=>p.id===estCv.pedido_id)||null;
  estAba='entrada'; abrirEstudio(); estValidar(cod);
}

/* ===================== GALERIA ===================== */
function estHtmlGaleria(){
  const p=estPedido, d=(p&&p.detalhes)||{}, gal=d.servicos&&d.servicos.galeria;
  return `<div class="est-pag"><div class="est-caixa">
    <h3>Galeria Memories</h3>
    ${p?`<p>${gal?`O cliente pediu a galeria${gal.fotos==='todas'?' com todas as fotografias do evento':gal.fotos?` com ${esc(String(gal.fotos))} fotografias`:''}.`:'Este pedido não incluía galeria, mas pode criar o evento na mesma.'}</p>
      <p class="tiny muted">Cria o evento no painel com o nome, a data e o local do pedido. Depois termine-o como qualquer outro evento: partes, QR Codes de envio e publicação.</p>
      <button type="button" class="btn" onclick="estCriarGaleria()">Criar o evento da galeria</button>`
    :'<p class="tiny muted">Abra o estúdio a partir de um pedido para criar a galeria com os dados dele.</p>'}
  </div></div>`;
}
function estCriarGaleria(){
  const p=estPedido; if(!p||typeof novoRascunho!=='function') return;
  const d=p.detalhes||{}, nomeTipo=String(p.tipo_evento||'').toLowerCase();
  const tipo=Object.keys(TIPOS).find(k=>TIPOS[k].n.toLowerCase()===nomeTipo)||'casamento';
  rascunho=novoRascunho(tipo);
  rascunho.titulo=(estCv?estCv.conteudo.nomes.join(' & '):'')||d.anfitrioes||p.nome;
  rascunho.local=d.local||'';
  if(p.data_evento) rascunho.partes[0].data=p.data_evento;
  fecharEstudio();
  if(typeof setAdmAba==='function') setAdmAba('novo');
  toast('Evento preparado com os dados do pedido. Reveja e crie-o.');
}
