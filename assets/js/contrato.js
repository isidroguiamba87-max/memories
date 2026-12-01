/* Cotação e contrato do pedido de serviço.
   Fluxo: o cliente faz o pedido (servico.js) → a equipa põe os preços no painel (abrirCotacao)
   → envia o link do contrato pelo WhatsApp (enviarContrato) → o cliente abre #contrato/<token>,
   lê e assina digitalmente, ou escolhe assinar em papel → a equipa valida (validarContrato).
   No servidor: colunas cotacao/contrato_* em pedidos e as funções contrato_ver / contrato_assinar. */

const ESTADO_CONTRATO={rascunho:'Por cotar', enviado:'Enviado ao cliente', assinado:'Assinado digitalmente', papel:'Assinar em papel', validado:'Validado'};
function estadoContrato(p){return p.contrato_estado||'rascunho'}
function fmtMT(v){return (Number(v)||0).toLocaleString('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2})+' MT'}
function totalCotacao(c){return Math.max(0,(c&&c.linhas||[]).reduce((s,l)=>s+(Number(l.preco)||0),0)-(Number(c&&c.desconto)||0))}
function dataHora(iso){const d=new Date(iso); return isNaN(d)?'':d.toLocaleString('pt-PT',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})}

/* ---------- partes do documento (usadas por htmlDocumento em servico.js) ---------- */
function htmlValores(c){
  const sub=(c.linhas||[]).reduce((s,l)=>s+(Number(l.preco)||0),0);
  return `<table class="dc-tab dc-valores"><thead><tr><th>Serviço</th><th>Quantidade / opção</th><th class="dc-num">Valor</th></tr></thead>
    <tbody>${(c.linhas||[]).map(l=>`<tr><td><b>${esc(l.desc)}</b></td><td>${esc(l.qtd||'—')}</td><td class="dc-num">${fmtMT(l.preco)}</td></tr>`).join('')}</tbody>
    <tfoot>${Number(c.desconto)>0?`<tr><td colspan="2">Subtotal</td><td class="dc-num">${fmtMT(sub)}</td></tr><tr><td colspan="2">Desconto</td><td class="dc-num">− ${fmtMT(c.desconto)}</td></tr>`:''}
      <tr class="dc-total"><td colspan="2">Total</td><td class="dc-num">${fmtMT(totalCotacao(c))}</td></tr></tfoot></table>
    ${c.notas?`<div class="dc-msg"><span>Pagamento e observações</span><p>${esc(c.notas)}</p></div>`:''}
    ${c.validade?`<p class="dc-nota-p">Esta cotação é válida durante ${esc(String(c.validade))} dias a contar do envio.</p>`:''}`;
}
function htmlAssinaturas(p){
  const a=p.assinatura||null, est=estadoContrato(p), resp=(p.cotacao&&p.cotacao.responsavel)||'';
  const cliente=a&&a.modo==='digital'
    ? `<div class="dc-assin-img"><img src="${esc(a.imagem)}" alt="Assinatura de ${esc(a.nome)}"></div><b>O cliente</b><span>${esc(a.nome)}</span>
       <small class="dc-assin-info">Assinado digitalmente em ${esc(dataHora(a.em))}<br>Código de verificação: <b>${esc(a.codigo||p.codigo||'')}</b></small>`
    : `<div class="dc-linha"></div><b>O cliente</b><span>${esc(p.nome)}</span>${a&&a.modo==='papel'?`<small class="dc-assin-info">O cliente escolheu assinar em papel (${esc(dataHora(a.em))}).</small>`:''}`;
  const memories=est==='validado'
    ? `<div class="dc-validado">Validado</div><b>Pela Memories</b><span>${esc(resp||'Equipa Memories')}</span><small class="dc-assin-info">Validado em ${esc(dataHora(p.validado_em))}</small>`
    : `<div class="dc-linha"></div><b>Pela Memories</b><span>${resp?esc(resp):'Nome: ______________________'}</span>`;
  return `<section class="dc-sec dc-assin"><h2>6. Assinaturas</h2>
    ${a&&a.modo==='digital'?'':'<p class="dc-local">Local: ______________________ &nbsp; Data: ____ / ____ / ________</p>'}
    <div class="dc-assin-g"><div>${cliente}</div><div>${memories}</div></div></section>`;
}

/* ---------- gravar (servidor ou demonstração) ---------- */
async function gravarPedido(p,campos){
  if(NUVEM) await nv.upd('pedidos',p.id,campos);
  Object.assign(p,campos);
  if(!NUVEM){ try{ localStorage.setItem(CHAVE_PEDIDOS,JSON.stringify(PEDIDOS)); }catch(e){} }
}
function novoToken(){return (novoIdPedido()+novoIdPedido()).replace(/-/g,'').slice(0,40)}
function linkContrato(p){
  if(!NUVEM) return location.origin+location.pathname+'?demo#contrato/'+p.contrato_token;
  if(/^(localhost|127.0.0.1)$/.test(location.hostname)) return location.origin+location.pathname+'#contrato/'+p.contrato_token;
  return typeof urlRota==='function'?urlRota('contrato/'+p.contrato_token):location.origin+location.pathname+'#contrato/'+p.contrato_token;
}
/* número para o wa.me: só dígitos; números moçambicanos de 9 dígitos ganham o 258 */
function numeroWhatsApp(c){
  let d=String(c||'').replace(/[^\d+]/g,''); if(/@/.test(c||'')) return '';
  d=d.replace(/^\+/,'').replace(/^00/,'');
  if(/^8\d{8}$/.test(d)) d='258'+d;
  return d.length>=9?d:'';
}

/* ===================== PAINEL: COTAÇÃO E ENVIO ===================== */
let ctPedido=null, ctRasc=null;
function abrirCotacao(id){
  const p=PEDIDOS.find(x=>String(x.id)===String(id)); if(!p) return;
  ctPedido=p;
  ctRasc=JSON.parse(JSON.stringify(p.cotacao||{linhas:linhasServicos(p.detalhes||{}).map(([n,,o])=>({desc:n,qtd:o||'',preco:''})),desconto:'',notas:'',validade:15,responsavel:''}));
  if(!ctRasc.linhas.length) ctRasc.linhas.push({desc:'',qtd:'',preco:''});
  let m=document.getElementById('cotacao'); if(!m){ m=document.createElement('div'); m.id='cotacao'; document.body.appendChild(m); }
  m.className='ct on'; m.setAttribute('role','dialog'); m.setAttribute('aria-modal','true'); m.setAttribute('aria-label','Cotação e contrato');
  document.body.classList.add('sem-scroll');
  ctPintar();
}
function ctBloqueado(){return ['assinado','papel','validado'].includes(estadoContrato(ctPedido))}
function ctPintar(){
  const p=ctPedido, est=estadoContrato(p), bloq=ctBloqueado(), wa=numeroWhatsApp(p.contacto), c=ctRasc;
  document.getElementById('cotacao').innerHTML=`<div class="dc-barra"><button type="button" class="dc-btn" onclick="fecharCotacao()">${ico('fechar')} Fechar</button>
      <span>${esc(p.nome)} · Ref. ${esc(refPedido(p))} · <b>${esc(ESTADO_CONTRATO[est])}</b></span>
      <button type="button" class="dc-btn" onclick="abrirDocumento(ctPrevia())">Ver contrato</button></div>
    <div class="ct-corpo">
      <form class="ct-form" onsubmit="event.preventDefault()" oninput="ctLer()">
        <h3>Cotação</h3>
        ${bloq?`<p class="ct-aviso">O cliente já respondeu (${esc(ESTADO_CONTRATO[est])}). Os valores ficam fechados.</p>`:'<p class="ct-ajuda">Ponha o valor de cada serviço. O contrato ao lado actualiza-se enquanto escreve.</p>'}
        <div class="ct-linhas">${c.linhas.map((l,i)=>`<div class="ct-linha">
          <input data-l="${i}" data-c="desc" value="${esc(l.desc)}" placeholder="Serviço" aria-label="Serviço" ${bloq?'disabled':''}>
          <input data-l="${i}" data-c="qtd" value="${esc(l.qtd)}" placeholder="Quantidade / opção" aria-label="Quantidade ou opção" ${bloq?'disabled':''}>
          <input data-l="${i}" data-c="preco" value="${esc(l.preco)}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Valor (MT)" aria-label="Valor em meticais" ${bloq?'disabled':''}>
          ${bloq?'':`<button type="button" class="ct-x" onclick="ctTirar(${i})" aria-label="Tirar linha">×</button>`}</div>`).join('')}</div>
        ${bloq?'':'<button type="button" class="btn ghost sm" onclick="ctMais()">+ Acrescentar linha</button>'}
        <div class="ct-grid">
          <label class="field"><span>Desconto (MT)</span><input data-c="desconto" type="number" min="0" step="0.01" value="${esc(c.desconto)}" ${bloq?'disabled':''}></label>
          <label class="field"><span>Validade (dias)</span><input data-c="validade" type="number" min="1" max="365" value="${esc(c.validade)}" ${bloq?'disabled':''}></label>
        </div>
        <label class="field"><span>Pagamento e observações</span><textarea data-c="notas" maxlength="1500" placeholder="Ex.: 50% na assinatura e 50% no dia do evento." ${bloq?'disabled':''}>${esc(c.notas)}</textarea></label>
        <label class="field"><span>Responsável pela Memories (assina o contrato)</span><input data-c="responsavel" maxlength="120" value="${esc(c.responsavel)}" ${bloq?'disabled':''}></label>
        <p class="ct-total">Total: <b id="ctTotal">${fmtMT(totalCotacao(c))}</b></p>
        <div class="ct-acoes">
          ${bloq?'':`<button type="button" class="btn ghost" onclick="guardarCotacao()">Guardar</button>
            <button type="button" class="btn" onclick="enviarContrato()" ${wa?'':'disabled'}>${est==='enviado'?'Reenviar':'Enviar'} pelo WhatsApp</button>`}
          ${['assinado','papel'].includes(est)?`<button type="button" class="btn" onclick="validarContrato()">Validar contrato</button>`:''}
        </div>
        ${wa?`<p class="ct-ajuda">O contrato vai para o WhatsApp +${esc(wa)}, em nome de <b>${esc(p.nome)}</b>.</p>`
            :`<p class="ct-aviso">O contacto deste pedido (${esc(p.contacto)}) não parece um número de WhatsApp. Contacte o cliente para o confirmar.</p>`}
        ${p.contrato_token&&est!=='rascunho'?`<p class="ct-ajuda">Link do contrato: <button type="button" class="lp-link-txt" onclick="copiarLinkContrato()">copiar</button></p>`:''}
        ${est==='papel'?'<p class="ct-ajuda">O cliente escolheu assinar em papel. Depois da assinatura presencial, carregue em "Validar contrato".</p>':''}
      </form>
      <div class="ct-previa"><div class="dc-papel" id="ctPrevia">${htmlDocumento(ctPrevia())}</div></div>
    </div>`;
}
function ctPrevia(){return Object.assign({},ctPedido,{cotacao:ctRasc})}
function ctLer(){
  if(ctBloqueado()) return;
  document.querySelectorAll('#cotacao [data-c]').forEach(el=>{
    const v=el.value;
    if(el.dataset.l!==undefined) ctRasc.linhas[+el.dataset.l][el.dataset.c]=el.dataset.c==='preco'?(v===''?'':Number(v)):v;
    else ctRasc[el.dataset.c]=['desconto','validade'].includes(el.dataset.c)?(v===''?'':Number(v)):v;
  });
  document.getElementById('ctTotal').textContent=fmtMT(totalCotacao(ctRasc));
  document.getElementById('ctPrevia').innerHTML=htmlDocumento(ctPrevia());
}
function ctMais(){ctLer(); ctRasc.linhas.push({desc:'',qtd:'',preco:''}); ctPintar();}
function ctTirar(i){ctLer(); ctRasc.linhas.splice(i,1); if(!ctRasc.linhas.length) ctRasc.linhas.push({desc:'',qtd:'',preco:''}); ctPintar();}
function ctLimpa(){
  const c=JSON.parse(JSON.stringify(ctRasc));
  c.linhas=c.linhas.filter(l=>String(l.desc).trim()||Number(l.preco)>0).map(l=>({desc:String(l.desc).trim(),qtd:String(l.qtd||'').trim(),preco:Number(l.preco)||0}));
  c.desconto=Number(c.desconto)||0; c.validade=Number(c.validade)||null; c.moeda='MZN'; c.total=totalCotacao(c);
  return c;
}
async function guardarCotacao(silencio){
  ctLer();
  try{ await gravarPedido(ctPedido,{cotacao:ctLimpa()}); if(!silencio){ toast('Cotação guardada.'); ctPintar(); } return true; }
  catch(e){ console.warn('cotacao:',e&&e.code); toast('Não foi possível guardar. Confirme que correu o SQL do contrato no Supabase.'); return false; }
}
async function enviarContrato(){
  ctLer();
  const c=ctLimpa(), wa=numeroWhatsApp(ctPedido.contacto);
  if(!c.linhas.length||c.linhas.some(l=>!l.desc)){toast('Cada linha precisa do nome do serviço.');return}
  if(c.linhas.some(l=>!(l.preco>0))){toast('Ponha o valor de todos os serviços antes de enviar.');return}
  if(!c.responsavel){toast('Indique o responsável pela Memories.');return}
  if(!wa){toast('Este pedido não tem um número de WhatsApp válido.');return}
  const janela=window.open('','_blank');               // abre já, para o navegador não bloquear a janela
  const campos={cotacao:c, contrato_token:ctPedido.contrato_token||novoToken(), contrato_estado:'enviado', enviado_em:new Date().toISOString(), estado:'respondido'};
  try{ await gravarPedido(ctPedido,campos); }
  catch(e){ if(janela) janela.close(); console.warn('contrato:',e&&e.code); toast('Não foi possível guardar o contrato. Confirme que correu o SQL do contrato no Supabase.'); return; }
  const url='https://wa.me/'+wa+'?text='+encodeURIComponent(mensagemContrato(ctPedido));
  if(janela){ try{ janela.opener=null; }catch(e){} janela.location.href=url; } else location.href=url;
  toast('Contrato pronto. Envie a mensagem no WhatsApp.');
  ctPintar(); if(typeof renderAdmin==='function') renderAdmin();
}
function mensagemContrato(p){
  return `Olá ${String(p.nome).split(' ')[0]}! Aqui é a equipa Memories.\n\n`+
    `Segue a cotação e o contrato de serviços do seu pedido (Ref. ${refPedido(p)}), em nome de ${p.nome}. Total: ${fmtMT(totalCotacao(p.cotacao))}.\n\n`+
    `Abra o link para ler e assinar:\n${linkContrato(p)}\n\n`+
    `Pode assinar digitalmente no próprio link, ou escolher assinar em papel e nós vamos ter consigo. Qualquer dúvida, responda a esta mensagem.`;
}
function copiarLinkContrato(){const l=linkContrato(ctPedido); if(typeof copiarTexto==='function') copiarTexto(l); else if(navigator.clipboard) navigator.clipboard.writeText(l).then(()=>toast('Link copiado.'));}
async function validarContrato(id){
  const p=id?PEDIDOS.find(x=>String(x.id)===String(id)):ctPedido; if(!p) return;
  if(!['assinado','papel'].includes(estadoContrato(p))){toast('O contrato ainda não foi assinado.');return}
  try{ await gravarPedido(p,{contrato_estado:'validado', validado_em:new Date().toISOString()}); toast('Contrato validado.'); }
  catch(e){ toast('Não foi possível validar. Tente de novo.'); return; }
  if(document.querySelector('#cotacao.on')) ctPintar();
  if(typeof renderAdmin==='function') renderAdmin();
}
function fecharCotacao(){const m=document.getElementById('cotacao'); if(m){ m.className='ct'; m.innerHTML=''; } document.body.classList.remove('sem-scroll'); ctPedido=null; if(typeof renderAdmin==='function'&&vistaActual==='admin') renderAdmin();}

/* ===================== CLIENTE: LER E ASSINAR (#contrato/<token>) ===================== */
let ctCliente=null, ctToken='', ctTraco=0;
async function abrirContrato(token){
  ctToken=String(token||'');
  let m=document.getElementById('contrato'); if(!m){ m=document.createElement('div'); m.id='contrato'; document.body.appendChild(m); }
  m.className='dc on ct-cli'; m.setAttribute('role','dialog'); m.setAttribute('aria-modal','true'); m.setAttribute('aria-label','Contrato de serviços');
  document.body.classList.add('sem-scroll','com-documento');
  m.innerHTML=`<div class="dc-barra"><span>A abrir o contrato…</span></div>`;
  let p=null;
  try{
    if(NUVEM){ const r=await NUVEM.rpc('contrato_ver',{p_token:ctToken}); if(r.error) throw r.error; p=r.data; }
    else p=PEDIDOS.find(x=>x.contrato_token===ctToken&&estadoContrato(x)!=='rascunho')||null;
  }catch(e){ console.warn('contrato:',e&&e.code); }
  ctCliente=p; ctPintarCliente();
}
function ctPintarCliente(){
  const m=document.getElementById('contrato'), p=ctCliente; if(!m) return;
  const barra=`<div class="dc-barra"><button type="button" class="dc-btn" onclick="fecharContrato()">Ir para o site</button>
    <span>${p?'Contrato · Ref. '+esc(refPedido(p)):'Contrato'}</span>${p?'<button type="button" class="dc-btn cheio" onclick="imprimirDocumento()">Imprimir / guardar PDF</button>':'<i></i>'}</div>`;
  if(!p){ m.innerHTML=barra+`<div class="dc-papel"><div class="dc-folha ct-vazio"><img src="assets/marca/memories-horizontal.svg" alt="Memories" class="dc-logo" width="240" height="42">
      <h1 class="dc-tit">Contrato não encontrado</h1><p>Confirme o link que recebeu pelo WhatsApp. Se o problema continuar, responda à mensagem da equipa Memories.</p></div></div>`; return; }
  const est=estadoContrato(p);
  const estado={assinado:['ok','Contrato assinado. A equipa Memories vai validá-lo e entrar em contacto consigo.'],
    papel:['ok','Escolheu assinar em papel. A equipa Memories vai combinar consigo o dia para a assinatura.'],
    validado:['ok','Contrato validado pela Memories. Obrigado pela confiança!']}[est];
  m.innerHTML=barra+`<div class="dc-papel">
    ${estado?`<div class="ct-estado ${estado[0]}">${esc(estado[1])}</div>`:''}
    ${htmlDocumento(p)}
    ${est==='enviado'?`<section class="ct-assinar" aria-labelledby="ctAssTit">
      <h2 id="ctAssTit">Assinar o contrato</h2>
      <p>Leia o contrato acima. Para assinar, confirme o seu nome e desenhe a assinatura com o dedo ou com o rato.</p>
      <label class="field"><span>Nome completo (igual ao do contrato)</span><input id="ctNome" maxlength="120" autocomplete="name" value="${esc(p.nome)}"></label>
      <div class="ct-pad-rot"><span>Assinatura</span><button type="button" class="lp-link-txt" onclick="ctLimparPad()">Limpar</button></div>
      <canvas id="ctPad" class="ct-pad" width="900" height="300" aria-label="Área para desenhar a assinatura"></canvas>
      <label class="ct-aceito"><input type="checkbox" id="ctAceito"><span>Li o contrato e aceito os serviços, os valores e as condições.</span></label>
      <div class="ct-acoes-cli">
        <button type="button" class="btn" onclick="assinarContrato('digital')">Assinar digitalmente</button>
        <button type="button" class="btn ghost" onclick="assinarContrato('papel')">Prefiro assinar em papel</button>
      </div>
      <p class="ct-ajuda">Ao assinar digitalmente, ficam registados o seu nome, a assinatura, a data e hora e um código de verificação do contrato.
        Se escolher assinar em papel, a equipa Memories vai ter consigo.</p>
    </section>`:''}
  </div>`;
  if(est==='enviado') ctPrepararPad();
}
function ctPrepararPad(){
  const cv=document.getElementById('ctPad'); if(!cv||!cv.getContext) return;
  const ctx=cv.getContext('2d'); if(!ctx) return;
  ctx.lineWidth=4; ctx.lineCap='round'; ctx.lineJoin='round'; ctx.strokeStyle='#1E2A4A'; ctTraco=0;
  let a=false, u=null;
  const pos=e=>{const r=cv.getBoundingClientRect(); return [(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]};
  cv.addEventListener('pointerdown',e=>{a=true; u=pos(e); try{cv.setPointerCapture(e.pointerId)}catch(_){} e.preventDefault();});
  cv.addEventListener('pointermove',e=>{ if(!a) return; const q=pos(e); ctx.beginPath(); ctx.moveTo(u[0],u[1]); ctx.lineTo(q[0],q[1]); ctx.stroke(); ctTraco+=Math.hypot(q[0]-u[0],q[1]-u[1]); u=q; });
  ['pointerup','pointercancel','pointerleave'].forEach(t=>cv.addEventListener(t,()=>{a=false}));
}
function ctLimparPad(){const cv=document.getElementById('ctPad'); const ctx=cv&&cv.getContext&&cv.getContext('2d'); if(ctx) ctx.clearRect(0,0,cv.width,cv.height); ctTraco=0;}
const normNome=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
async function assinarContrato(modo){
  const p=ctCliente; if(!p) return;
  const nome=val('ctNome');
  if(normNome(nome)!==normNome(p.nome)){toast('O nome tem de ser igual ao do contrato: '+p.nome+'. Se estiver errado, responda à mensagem do WhatsApp.');return}
  if(!document.getElementById('ctAceito').checked){toast('Confirme que leu e aceita o contrato.');return}
  let imagem=null;
  if(modo==='digital'){
    const cv=document.getElementById('ctPad');
    if(ctTraco<120||!cv||!cv.toDataURL){toast('Desenhe a sua assinatura no quadro.');return}
    imagem=cv.toDataURL('image/png');
  }
  try{
    if(NUVEM){ const r=await NUVEM.rpc('contrato_assinar',{p_token:ctToken,p_nome:nome,p_modo:modo,p_imagem:imagem}); if(r.error) throw r.error; ctCliente=r.data; }
    else{
      const agora=new Date().toISOString();
      const codigo=codigoLocal(p);
      p.assinatura={modo,nome,imagem,codigo,em:agora}; p.assinado_em=agora; p.contrato_estado=modo==='digital'?'assinado':'papel'; p.codigo=codigo;
      try{ localStorage.setItem(CHAVE_PEDIDOS,JSON.stringify(PEDIDOS)); }catch(e){}
    }
  }catch(e){ toast(e&&e.code==='P0001'?e.message:'Não foi possível registar a assinatura. Tente de novo.'); return; }
  toast(modo==='digital'?'Contrato assinado. Obrigado!':'Registámos que prefere assinar em papel.');
  ctPintarCliente();
  const t=document.querySelector('#contrato .ct-estado'); if(t&&t.scrollIntoView) t.scrollIntoView({behavior:'smooth'});
}
/* demonstração: código de verificação calculado no navegador (no servidor é md5 do conteúdo) */
function codigoLocal(p){
  const s=JSON.stringify([p.nome,p.contacto,p.tipo_evento,p.data_evento,p.detalhes,p.cotacao]);
  let h=0x811c9dc5; for(let i=0;i<s.length;i++){h^=s.charCodeAt(i); h=Math.imul(h,0x01000193)>>>0}
  return ('00000000'+h.toString(16)).slice(-8).toUpperCase()+String(s.length%10000).padStart(4,'0');
}
function fecharContrato(semIr){
  const m=document.getElementById('contrato'); if(m&&m.classList.contains('on')){ m.className='dc'; m.innerHTML=''; document.body.classList.remove('com-documento','sem-scroll'); }
  ctCliente=null;
  if(!semIr&&typeof ir==='function') ir('inicio');
}
