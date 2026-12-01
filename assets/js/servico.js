/* Pedido de serviço (página inicial) e documento do pedido para as partes assinarem.
   Nesta fase não há painel do cliente nem preços: o cliente diz o que quer,
   a equipa vê o pedido no painel (Pedidos) e envia a cotação.
   O documento é gerado a partir dos dados do pedido e impresso/guardado em PDF pelo navegador. */

/* Serviços que a plataforma oferece hoje. [id, nome, o que inclui] — sem preços. */
const SERVICOS_MEMORIES=[
  ['convite','Convite electrónico','Convite com link próprio, contagem decrescente, local, programa e confirmação de presença.'],
  ['galeria','Galeria Memories','Página do evento com as fotografias organizadas por momento, para ver e descarregar.'],
  ['fotografo','Fotógrafo Memories','Fotógrafo da equipa Memories a cobrir o evento.'],
  ['qr','Fotos infinitas dos convidados','Os convidados enviam fotos e vídeos pelo telemóvel com um QR Code; a organização aprova antes de publicar.'],
  ['video','Vídeo e transmissão em directo','Vídeo oficial e transmissão em directo na página do evento.'],
  ['extras','Slideshow e mural de mensagens','Slideshow das fotografias com música e mural de mensagens dos convidados.']
];
/* identidades do convite: vêm do catálogo da montra (convites.js); "" = ainda não sabe */
function identidadesConvite(){
  const lista=typeof listaConvites==='function'?listaConvites().map(c=>[c.slug,c.nome+(typeof TIPOS_CONVITE!=='undefined'&&TIPOS_CONVITE[c.tipo]?' ('+TIPOS_CONVITE[c.tipo]+')':'')]):[['crimson-rose','Crimson Rose']];
  return [...lista,['','Ainda não sei — mostrem-me opções']];
}
const COBERTURA_FOTO=['Só a cerimónia','Cerimónia e festa','O dia inteiro','Ainda não sei'];
const FOTOS_OPCOES=[100,200,500];

let svUltimo=null;   // último pedido enviado nesta visita (para o cliente abrir o documento)


function abrirServico(){
  if(typeof lpMenu==='function') lpMenu(false);
  let m=document.getElementById('pedido'); if(!m){ m=document.createElement('div'); m.id='pedido'; document.body.appendChild(m); }
  m.className='lp-folha on';
  const tipos=Object.keys(TIPOS).map(k=>`<option>${esc(TIPOS[k].n)}</option>`).join('');
  m.innerHTML=`<div class="lp-folha-fundo" onclick="fecharPedido()"></div>
  <form class="lp-folha-caixa sv-form" onsubmit="event.preventDefault();enviarServico()" novalidate>
    <button type="button" class="lp-menu-btn" onclick="fecharPedido()" aria-label="Fechar">${ico('fechar')}</button>
    <div class="lp-eyebrow">Pedido de serviço</div>
    <h2>Peça os serviços Memories</h2>
    <p class="lp-p">Diga-nos o que precisa. A equipa analisa o pedido e envia-lhe a cotação. Não paga nada nesta fase.</p>
    <div class="lp-armadilha" aria-hidden="true"><label>Não preencher <input id="pdSiteWeb" tabindex="-1" autocomplete="off"></label></div>

    <fieldset class="sv-bloco"><legend>1. Os seus dados</legend>
      <label class="field"><span>Nome completo</span><input id="pdNome" required maxlength="120" autocomplete="name" aria-describedby="svNomeNota"></label>
      <p class="sv-contrato-nota" id="svNomeNota"><b>Este nome fica no contrato de serviços.</b> Escreva o nome completo da pessoa (ou da empresa) que vai assinar o contrato.</p>
      <div class="grid-f">
        <label class="field"><span>Número de WhatsApp</span><input id="pdContacto" required maxlength="160" autocomplete="tel" inputmode="tel" placeholder="84 000 0000" aria-describedby="svWaNota"></label>
        <label class="field"><span>Email <small>(opcional)</small></span><input id="svEmail" type="email" maxlength="160" autocomplete="email"></label>
      </div>
      <small class="sv-nota" id="svWaNota" style="margin:-6px 0 4px">É por este WhatsApp que lhe enviamos a cotação e o contrato para assinar.</small>
    </fieldset>

    <fieldset class="sv-bloco"><legend>2. O evento</legend>
      <div class="grid-f">
        <label class="field"><span>Tipo de evento</span><select id="pdTipo">${tipos}<option>Outro</option></select></label>
        <label class="field"><span>Data prevista</span><input id="pdData" type="date"></label>
      </div>
      <label class="field"><span>Nomes <small>(noivos, aniversariante, empresa…)</small></span><input id="svAnfitrioes" maxlength="160"></label>
      <div class="grid-f">
        <label class="field"><span>Local ou cidade</span><input id="svLocal" maxlength="160"></label>
        <label class="field"><span>Convidados (aprox.)</span><input id="svConvidados" type="number" min="1" max="100000" inputmode="numeric"></label>
      </div>
    </fieldset>

    <fieldset class="sv-bloco"><legend>3. Serviços</legend>
      <label class="sv-tudo"><input type="checkbox" id="svTudo" onchange="svMarcarTudo(this.checked)">
        <span><b>Quero todos os serviços Memories</b><small>Convite, fotógrafo, galeria com todas as fotos do evento, fotos dos convidados, vídeo e extras.</small></span></label>
      ${SERVICOS_MEMORIES.map(([id,n,d])=>`<div class="sv-serv" id="svBox-${id}">
        <label class="sv-check"><input type="checkbox" name="sv" value="${id}" onchange="svMostrar()"><span><b>${esc(n)}</b><small>${esc(d)}</small></span></label>
        ${svOpcoes(id)}
      </div>`).join('')}
    </fieldset>

    <div class="sv-aviso" id="svAviso" hidden>
      <b>Sem preço fechado nesta fase</b>
      <p>Pediu <span id="svAvisoTxt">todas as fotos do evento</span>. Como o volume só se conhece no dia, a cotação indica os preços da tabela Memories
        e o valor final é calculado sobre o que for realmente produzido.</p>
      <label class="sv-check"><input type="checkbox" id="svAceito"><span>Compreendo e aceito que o valor final siga a tabela de preços Memories em vigor, aplicada ao volume final.</span></label>
    </div>

    <label class="field"><span>Mais alguma coisa? <small>(opcional)</small></span><textarea id="pdMsg" maxlength="2000"></textarea></label>
    <p class="tiny" style="margin:0 0 12px;color:#6F6259">Usamos estes dados só para responder ao pedido e preparar o documento do serviço. <button type="button" class="lp-link-txt" onclick="abrirPrivacidade()">Privacidade</button></p>
    <button class="lp-btn largo" type="submit">Enviar pedido ${ico('seta')}</button>
  </form>`;
  document.body.classList.add('sem-scroll');
  svMostrar();
  setTimeout(()=>{const i=document.getElementById('pdNome'); if(i) i.focus()},50);
}

function svOpcoes(id){
  if(id==='convite') return `<div class="sv-opc"><div class="grid-f">
      <label class="field"><span>Identidade visual</span><select id="svConvIdent">${identidadesConvite().map(([v,n])=>`<option value="${v}">${esc(n)}</option>`).join('')}</select></label>
      <label class="field"><span>Convites a enviar</span><input id="svConvQtd" type="number" min="1" max="100000" inputmode="numeric"></label></div></div>`;
  if(id==='galeria') return `<div class="sv-opc"><span class="sv-rot">Quantas fotografias guardar no Memories?</span>
      <div class="sv-pilulas">${FOTOS_OPCOES.map(n=>`<label><input type="radio" name="svFotos" value="${n}" ${n===100?'checked':''} onchange="svMostrar()"><span>${n} fotos</span></label>`).join('')}
        <label><input type="radio" name="svFotos" value="outra" onchange="svMostrar()"><span>Outra quantidade</span></label>
        <label><input type="radio" name="svFotos" value="todas" onchange="svMostrar()"><span>Todas as fotos do evento</span></label></div>
      <label class="field" id="svFotosOutra" hidden><span>Número de fotografias</span><input id="svFotosN" type="number" min="1" max="100000" inputmode="numeric"></label>
      <small class="sv-nota">Só são publicadas no Memories as fotografias contratadas. Fotografias a mais só entram com o seu acordo.</small></div>`;
  if(id==='fotografo') return `<div class="sv-opc"><label class="field"><span>Cobertura</span><select id="svCobertura">${COBERTURA_FOTO.map(c=>`<option>${esc(c)}</option>`).join('')}</select></label></div>`;
  return '';
}

/* mostra as opções dos serviços escolhidos e o aviso de "volume aberto" */
function svMostrar(){
  const marcados=svMarcados();
  SERVICOS_MEMORIES.forEach(([id])=>{const b=document.getElementById('svBox-'+id); if(b) b.classList.toggle('on',marcados.includes(id));});
  const fotos=svRadio('svFotos'), outra=document.getElementById('svFotosOutra');
  if(outra) outra.hidden=fotos!=='outra';
  const tudo=!!(document.getElementById('svTudo')||{}).checked, todas=marcados.includes('galeria')&&fotos==='todas';
  const av=document.getElementById('svAviso'); if(!av) return;
  av.hidden=!(tudo||todas);
  document.getElementById('svAvisoTxt').textContent=tudo?'todos os serviços Memories':'todas as fotos do evento';
}
function svMarcarTudo(on){
  document.querySelectorAll('input[name="sv"]').forEach(c=>c.checked=on||c.checked);
  if(on){ const t=document.querySelector('input[name="svFotos"][value="todas"]'); if(t) t.checked=true; }
  svMostrar();
}
function svMarcados(){return [...document.querySelectorAll('input[name="sv"]:checked')].map(c=>c.value)}
function svRadio(n){const r=document.querySelector(`input[name="${n}"]:checked`); return r?r.value:''}
function svNum(id){const v=parseInt(val(id),10); return v>0?v:null}

/* lê o formulário → {tipo, nome, contacto, tipo_evento, data_evento, mensagem, detalhes} */
function lerServico(){
  const servicos={};
  svMarcados().forEach(id=>{
    const s={};
    if(id==='convite'){ s.identidade=val('svConvIdent'); s.quantidade=svNum('svConvQtd'); }
    if(id==='galeria'){ const f=svRadio('svFotos'); s.fotos=f==='todas'?'todas':(f==='outra'?svNum('svFotosN'):parseInt(f,10)||null); }
    if(id==='fotografo') s.cobertura=val('svCobertura');
    servicos[id]=s;
  });
  const tudo=!!(document.getElementById('svTudo')||{}).checked;
  return {tipo:'servico', nome:val('pdNome'), contacto:val('pdContacto'), tipo_evento:val('pdTipo')||null,
    data_evento:val('pdData')||null, mensagem:val('pdMsg')||null,
    detalhes:{email:val('svEmail')||null, anfitrioes:val('svAnfitrioes')||null, local:val('svLocal')||null,
      convidados:svNum('svConvidados'), servicos, tudo, aceita_tabela:!!(document.getElementById('svAceito')||{}).checked}};
}
function volumeAberto(d){return !!(d&&(d.tudo||(d.servicos&&d.servicos.galeria&&d.servicos.galeria.fotos==='todas')))}
function novoIdPedido(){
  if(window.crypto&&crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0; return (c==='x'?r:(r&3|8)).toString(16)});
}
function refPedido(p){return String(p.id||'').replace(/^p/,'').slice(0,8).toUpperCase()}

async function enviarServico(){
  const p=lerServico();
  if(!p.nome||p.contacto.length<3){toast('Preencha o nome e um contacto.');return}
  if(p.detalhes.servicos.galeria&&!p.detalhes.servicos.galeria.fotos){toast('Indique quantas fotografias quer guardar.');return}
  if(volumeAberto(p.detalhes)&&!p.detalhes.aceita_tabela){toast('Confirme que aceita a tabela de preços para o volume final.');document.getElementById('svAceito').focus();return}
  if(val('pdSiteWeb')){ fecharPedido(); toast('Pedido enviado. Obrigado — entraremos em contacto.'); return; }   // só robôs preenchem
  p.id=novoIdPedido(); p.criado_em=new Date().toISOString();
  if(NUVEM){
    toast('A enviar…');
    const {criado_em,...linha}=p;
    let r=await NUVEM.from('pedidos').insert(linha);
    if(r.error&&r.error.code!=='P0001'){
      /* base de dados ainda sem a migração do pedido de serviço: guarda como pedido de galeria, com os detalhes em texto */
      const {detalhes,...resto}=linha;
      r=await NUVEM.from('pedidos').insert(Object.assign(resto,{tipo:'galeria', mensagem:textoServico(p).slice(0,2000)}));
    }
    if(r.error){
      console.warn('pedido:', r.error.code);
      toast(r.error.code==='P0001'?r.error.message:'Não foi possível enviar o pedido. Tente de novo dentro de alguns minutos.');
      return;
    }
  }else{
    PEDIDOS.unshift(Object.assign({estado:'novo'},p));
    try{ localStorage.setItem(CHAVE_PEDIDOS,JSON.stringify(PEDIDOS)); }catch(e){}
  }
  svUltimo=p;
  svObrigado(p);
}
function svObrigado(p){
  const m=document.getElementById('pedido'); if(!m) return;
  m.querySelector('.lp-folha-caixa').outerHTML=`<div class="lp-folha-caixa sv-ok">
    <button type="button" class="lp-menu-btn" onclick="fecharPedido()" aria-label="Fechar">${ico('fechar')}</button>
    <div class="lp-eyebrow">Pedido enviado · Ref. ${esc(refPedido(p))}</div>
    <h2>Obrigado, ${esc(p.nome.split(' ')[0])}!</h2>
    <p class="lp-p">Recebemos o seu pedido. A equipa Memories vai analisá-lo e preparar a cotação.</p>
    <ol class="sv-passos">
      <li>Enviamos-lhe <b>pelo WhatsApp</b> (${esc(p.contacto)}) a cotação e o link do contrato de serviços, em nome de <b>${esc(p.nome)}</b>.</li>
      <li>No link, lê o contrato e assina <b>digitalmente</b>, ou escolhe assinar em papel e a equipa vai ter consigo.</li>
      <li>Depois da assinatura, a equipa valida o contrato e o trabalho começa.</li>
    </ol>
    ${NUVEM?'':'<p class="tiny muted">Demonstração: o pedido fica só neste navegador.</p>'}
    <button class="lp-btn largo" type="button" onclick="fecharPedido()">Concluir</button>
  </div>`;
}

/* resumo em texto (para a base de dados sem a coluna detalhes) */
function textoServico(p){
  const d=p.detalhes||{}, s=d.servicos||{};
  return ['Pedido de serviço Ref. '+refPedido(p), d.email?'Email: '+d.email:'', d.anfitrioes?'Nomes: '+d.anfitrioes:'',
    d.local?'Local: '+d.local:'', d.convidados?'Convidados: '+d.convidados:'', d.tudo?'Quer todos os serviços Memories.':'',
    ...linhasServicos(d).map(l=>'• '+l[0]+(l[2]?' — '+l[2]:'')),
    volumeAberto(d)?'Aceita a tabela de preços para o volume final: '+(d.aceita_tabela?'sim':'não'):'', p.mensagem||''].filter(Boolean).join('\n');
}
/* [[nome, o que inclui, opção escolhida], …] */
function linhasServicos(d){
  const s=(d&&d.servicos)||{};
  return SERVICOS_MEMORIES.filter(([id])=>s[id]).map(([id,n,desc])=>{
    const o=s[id]; let opc='';
    if(id==='convite') opc=[(identidadesConvite().find(x=>x[0]===o.identidade)||[,'Identidade a escolher'])[1].replace(/ — .*/,''), o.quantidade?o.quantidade+' convites':''].filter(Boolean).join(' · ');
    if(id==='galeria') opc=o.fotos==='todas'?'Todas as fotos do evento':(o.fotos?o.fotos+' fotografias':'');
    if(id==='fotografo') opc=o.cobertura||'';
    return [n,desc,opc];
  });
}

/* ===================== DOCUMENTO DO PEDIDO ===================== */
function dataExtenso(iso){
  if(!iso) return '';
  const d=new Date(String(iso).length===10?iso+'T12:00:00':iso);
  return isNaN(d)?'':d.toLocaleDateString('pt-PT',{day:'numeric',month:'long',year:'numeric'});
}
function htmlDocumento(p){
  const d=p.detalhes||{}, linhas=linhasServicos(d), g=(d.servicos||{}).galeria, aberto=volumeAberto(d);
  const campo=(r,v)=>`<div class="dc-campo"><span>${r}</span><b>${v?esc(v):'<i class="dc-vazio">—</i>'}</b></div>`;
  const url=String((typeof SITE_URL!=='undefined'&&SITE_URL)||'').replace(/^https?:\/\//,'').replace(/\/$/,'');
  return `<article class="dc-folha" aria-label="Documento do pedido de serviço">
    <header class="dc-topo">
      <img src="assets/marca/memories-horizontal.svg" alt="Memories" class="dc-logo" width="240" height="42">
      <div class="dc-ref"><b>Pedido de serviço</b><span>Ref. ${esc(refPedido(p))}</span><span>${esc(dataExtenso(p.criado_em))}</span></div>
    </header>

    <h1 class="dc-tit">Contrato de prestação de serviços</h1>
    <p class="dc-intro">Este contrato regista os serviços que ${esc(p.nome)} pediu à Memories e os valores acordados.
      Só é válido depois de assinado pelo cliente e validado pela Memories.</p>

    <section class="dc-sec"><h2>1. Cliente</h2>
      <div class="dc-grelha">${campo('Nome',p.nome)}${campo('Telefone / WhatsApp',p.contacto)}${campo('Email',d.email)}</div></section>

    <section class="dc-sec"><h2>2. Evento</h2>
      <div class="dc-grelha">${campo('Tipo de evento',p.tipo_evento)}${campo('Data prevista',dataExtenso(p.data_evento))}
        ${campo('Nomes',d.anfitrioes)}${campo('Local ou cidade',d.local)}${campo('Convidados (aprox.)',d.convidados?String(d.convidados):'')}</div></section>

    <section class="dc-sec"><h2>3. Serviços pedidos</h2>
      ${d.tudo?'<p class="dc-destaque">Pacote completo: o cliente pediu todos os serviços Memories.</p>':''}
      ${linhas.length?`<table class="dc-tab"><thead><tr><th>Serviço</th><th>O que inclui</th><th>Escolha do cliente</th></tr></thead>
        <tbody>${linhas.map(([n,desc,o])=>`<tr><td><b>${esc(n)}</b></td><td>${esc(desc)}</td><td>${o?esc(o):'—'}</td></tr>`).join('')}</tbody></table>`
        :'<p class="dc-vazio">O cliente não marcou serviços; ver a mensagem abaixo.</p>'}
      ${p.mensagem?`<div class="dc-msg"><span>Mensagem do cliente</span><p>${esc(p.mensagem)}</p></div>`:''}
    </section>

    <section class="dc-sec"><h2>4. Valores</h2>
      ${typeof htmlValores==='function'&&p.cotacao&&(p.cotacao.linhas||[]).length?htmlValores(p.cotacao)
        :`<p>Os valores de cada serviço são indicados pela Memories na cotação deste pedido (Ref. ${esc(refPedido(p))}).</p>`}
      ${aberto?`<p class="dc-destaque"><b>Volume aberto.</b> O cliente pediu ${d.tudo?'todos os serviços Memories':'todas as fotografias do evento'} e
        ${d.aceita_tabela?'aceitou':'deve aceitar'} que o valor final seja calculado com a tabela de preços Memories em vigor, aplicada ao volume realmente produzido.</p>`:''}
    </section>

    <section class="dc-sec"><h2>5. Condições</h2>
      <ol class="dc-cond">
        ${g&&g.fotos&&g.fotos!=='todas'?`<li><b>Fotografias contratadas: ${esc(String(g.fotos))}.</b> Só este número de fotografias é publicado no Memories.
          Se o evento produzir mais, as fotografias a mais só são publicadas depois de o cliente as aceitar por escrito, ao preço indicado pela Memories.</li>`:''}
        ${g&&g.fotos==='todas'?'<li><b>Todas as fotografias do evento</b> são publicadas no Memories, segundo a tabela de preços em vigor.</li>':''}
        <li>Qualquer serviço ou quantidade acima do que está neste documento é orçamentado à parte e só avança com o acordo escrito do cliente.</li>
        ${(d.servicos||{}).qr?'<li>As fotografias e vídeos enviados pelos convidados entram na galeria depois de aprovados pela organização.</li>':''}
        <li>Alterações a este pedido ficam registadas por escrito e aceites pelas duas partes.</li>
        <li>Os dados pessoais deste documento são usados só para prestar os serviços pedidos.</li>
      </ol>
    </section>

    ${typeof htmlAssinaturas==='function'?htmlAssinaturas(p):`<section class="dc-sec dc-assin"><h2>6. Assinaturas</h2>
      <p class="dc-local">Local: ______________________ &nbsp; Data: ____ / ____ / ________</p>
      <div class="dc-assin-g">
        <div><div class="dc-linha"></div><b>O cliente</b><span>${esc(p.nome)}</span></div>
        <div><div class="dc-linha"></div><b>Pela Memories</b><span>Nome: ______________________</span></div>
      </div>
    </section>`}

    <footer class="dc-rodape"><img src="assets/marca/memories-simbolo.svg" alt="" width="28" height="16">
      <span>Memories${url?' · '+esc(url):''} · Documento gerado pela plataforma em ${esc(dataExtenso(new Date().toISOString()))}</span></footer>
  </article>`;
}
function abrirDocumento(p){
  if(!p) return;
  let m=document.getElementById('docPedido'); if(!m){ m=document.createElement('div'); m.id='docPedido'; document.body.appendChild(m); }
  m.className='dc on'; m.setAttribute('role','dialog'); m.setAttribute('aria-modal','true'); m.setAttribute('aria-label','Documento do pedido');
  m.innerHTML=`<div class="dc-barra"><button type="button" class="dc-btn" onclick="fecharDocumento()">${ico('fechar')} Fechar</button>
      <span>Ref. ${esc(refPedido(p))}</span>
      <button type="button" class="dc-btn cheio" onclick="imprimirDocumento()">Imprimir / guardar PDF</button></div>
    <div class="dc-papel">${htmlDocumento(p)}</div>`;
  document.body.classList.add('sem-scroll','com-documento');
  m.querySelector('.dc-btn').focus();
}
function abrirDocumentoId(id){ const p=PEDIDOS.find(x=>String(x.id)===String(id)); if(p) abrirDocumento(p); }
function fecharDocumento(){
  const m=document.getElementById('docPedido'); if(m){ m.className='dc'; m.innerHTML=''; }
  document.body.classList.remove('com-documento');
  if(!document.querySelector('#pedido.on, #cotacao.on')) document.body.classList.remove('sem-scroll');
  if(document.querySelector('#contrato.on')) document.body.classList.add('com-documento');
}
function imprimirDocumento(){ window.print(); }
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&document.querySelector('#docPedido.on')) fecharDocumento(); });
