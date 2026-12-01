/* Montra de convites electrónicos (secção Serviços da página inicial).
   Catálogo: o Crimson Rose (ficheiro original) + os modelos do motor (convites/temas.js → convites/convite.html#<slug>).
   Mostra-se um só telemóvel de cada vez (o modelo escolhido), para não carregar vários convites ao mesmo tempo. */
const TIPOS_CONVITE={casamento:'Casamento', lobolo:'Lobolo', aniversario:'Aniversário', baptizado:'Baptizado', gala:'Gala e homenagem'};
const CONVITE_CRIMSON={slug:'crimson-rose', nome:'Crimson Rose', tipo:'casamento', src:'convites/crimson-rose.html',
  desc:'Romântico, em rosa e vinho: moldura em coração com laço e rosa na capa, molduras em losango e ramos de rosas.',
  cores:['#FBF6F4','#F6DEDF','#E7B4BA','#8A5A60','#8E1B2B'], letras:'Cormorant Garamond + Jost',
  titulo:'Cormorant Garamond', fundo:'#FBF6F4', tinta:'#3A1218', pri:'#8E1B2B', italico:true, amostra:'Félix & Gilda', real:true,
  ornamento:'coracao', sec:'#E7B4BA', ace:'#8A5A60', fundo2:'#F6DEDF', etiqueta:'Convite de casamento', data:'2026-12-25T10:00'};

/* ===== faixa de modelos na página inicial: os cartões passam da esquerda para a direita ===== */
/* miniatura = imagem real da capa do convite (assets/img/convites/<slug>.webp, 390×700, gerada a partir do próprio convite) */
const capaImg=c=>'assets/img/convites/'+c.slug+'.webp';
function capaMini(c){
  return `<span class="cvf-capa" style="background:${c.fundo}"><img src="${esc(capaImg(c))}" alt="" width="390" height="700" loading="lazy" decoding="async"></span>`;
}
function htmlFaixaConvites(id){
  const lista=listaConvites();
  const cartao=(c,dup)=>`<button type="button" class="cvf-cartao" onclick="abrirConvites('${esc(c.slug)}')" ${dup?'tabindex="-1" aria-hidden="true"':''}
      aria-label="Ver o modelo ${esc(c.nome)} (${esc(TIPOS_CONVITE[c.tipo]||'')})">${capaMini(c)}
      <span class="cvf-rot"><b>${esc(c.nome)}</b><small>${esc(TIPOS_CONVITE[c.tipo]||'')}</small></span></button>`;
  return `<section class="cvf ${id==='lpd-convites'?'cvf-pc':''}" id="${id}" aria-labelledby="${id}-tit">
    <div class="cvf-topo">
      <div><div class="${id==='lpd-convites'?'lpd-eb':'lp-eyebrow'}">Convites electrónicos</div>
        <h2 id="${id}-tit">Escolha o modelo do seu convite</h2>
        <p>${lista.length} modelos para casamento, lobolo, aniversário, baptizado e gala. Toque num modelo para o ver a funcionar.</p></div>
      <button type="button" class="${id==='lpd-convites'?'lpd-btn':'lp-btn'}" onclick="abrirConvites()">Ver todos os modelos ${ico('seta')}</button>
    </div>
    <div class="cvf-pista" tabindex="0" aria-label="Modelos de convite (passe para o lado para ver mais)">
      <div class="cvf-fita" style="animation-duration:${lista.length*6}s">${lista.map(c=>cartao(c)).join('')}${lista.map(c=>cartao(c,true)).join('')}</div>
    </div>
  </section>`;
}
function listaConvites(){
  const motor=(typeof TEMAS_CONVITE!=='undefined'?TEMAS_CONVITE:[]).map(t=>({slug:t.slug, nome:t.nome, tipo:t.tipo, src:'convites/convite.html#'+t.slug, desc:t.desc,
    cores:[t.paleta.fundo,t.paleta.fundo2,t.paleta.secundaria,t.paleta.primaria,t.paleta.acento], letras:t.letras.titulo+' + '+t.letras.corpo,
    titulo:t.letras.titulo, fundo:t.paleta.fundo, tinta:t.paleta.tinta, pri:t.paleta.primaria, italico:!!t.letras.italico, amostra:t.exemplo.nomes.join(' & '),
    ornamento:t.ornamento, sec:t.paleta.secundaria, ace:t.paleta.acento, fundo2:t.paleta.fundo2, etiqueta:t.exemplo.etiqueta, data:t.exemplo.data}));
  return [CONVITE_CRIMSON,...motor];
}
/* o que cada convite traz — existe tanto no Crimson Rose como no motor */
const CONVITE_TRAZ=['Abertura com envelope ou cortina','Contagem decrescente e calendário','Local com mapa e dress code',
  'Programa do dia','Galeria de fotografias','Confirmação de presença por WhatsApp','Presentes'];
let cvFiltro='todos', cvSel='crimson-rose';

function htmlCartaoConvites(cls){
  const n=listaConvites().length, mob=/\blp-serv\b/.test(cls);
  const txt=mob?`<span class="lp-serv-txt">${ico('email')}<span>Convites electrónicos</span><small>${n} modelos · veja como são</small></span>`
               :`<span>${ico('email')}<b>Convites electrónicos</b><small>${n} modelos para casamento, lobolo, aniversário e mais ${ico('seta')}</small></span>`;
  return `<button class="${cls}" onclick="abrirConvites()">${imgTag('assets/img/convites/crimson-rose-capa.jpg','')}${txt}</button>`;
}
function abrirConvites(slug){
  if(typeof lpMenu==='function') lpMenu(false);
  if(slug) cvSel=slug;
  let m=document.getElementById('montraConvites'); if(!m){ m=document.createElement('div'); m.id='montraConvites'; document.body.appendChild(m); }
  m.className='lp-folha on cv-montra';
  m.innerHTML=`<div class="lp-folha-fundo" onclick="fecharConvites()"></div>
  <div class="lp-folha-caixa cv-caixa" role="dialog" aria-modal="true" aria-labelledby="cvTit">
    <button type="button" class="lp-menu-btn" onclick="fecharConvites()" aria-label="Fechar">${ico('fechar')}</button>
    <div class="lp-eyebrow">Convites electrónicos</div>
    <h2 id="cvTit">Os nossos convites</h2>
    <p class="lp-p">Convites para abrir no telemóvel e partilhar por link. Escolha um modelo e percorra-o no telemóvel: é o convite a funcionar.</p>
    <div class="cv-filtros" aria-label="Tipo de evento" id="cvFiltros"></div>
    <div class="cv-corpo">
      <div class="cv-lista" id="cvLista"></div>
      <div class="cv-palco"><div class="cv-tel"><div class="cv-tel-ecra"><iframe id="cvIframe" title="Convite de exemplo"></iframe></div></div></div>
      <div class="cv-info" id="cvInfo"></div>
    </div>
  </div>`;
  document.body.classList.add('sem-scroll');
  cvPintar();
  setTimeout(()=>{const b=m.querySelector('.lp-menu-btn'); if(b) b.focus()},50);
}
function cvPintar(){
  const todos=listaConvites(), tipos=['todos',...Object.keys(TIPOS_CONVITE).filter(k=>todos.some(c=>c.tipo===k))];
  const vis=todos.filter(c=>cvFiltro==='todos'||c.tipo===cvFiltro);
  if(!vis.some(c=>c.slug===cvSel)) cvSel=(vis[0]||todos[0]).slug;
  const c=todos.find(x=>x.slug===cvSel);
  document.getElementById('cvFiltros').innerHTML=tipos.map(k=>`<button type="button" aria-pressed="${k===cvFiltro}" class="${k===cvFiltro?'on':''}" onclick="cvFiltrar('${k}')">${k==='todos'?'Todos':esc(TIPOS_CONVITE[k])} <small>${k==='todos'?todos.length:todos.filter(x=>x.tipo===k).length}</small></button>`).join('');
  document.getElementById('cvLista').innerHTML=vis.map(x=>`<button type="button" class="cv-cartao ${x.slug===cvSel?'on':''}" onclick="cvEscolher('${esc(x.slug)}')" aria-pressed="${x.slug===cvSel}">
      <span class="cv-mini" style="background:${x.fundo}"><img src="${esc(capaImg(x))}" alt="" width="390" height="700" loading="lazy" decoding="async"></span>
      <span class="cv-cartao-txt"><b>${esc(x.nome)}</b><small>${esc(TIPOS_CONVITE[x.tipo]||'')}</small>
        <span class="cv-pontos">${x.cores.map(h=>`<i style="background:${h}"></i>`).join('')}</span></span></button>`).join('');
  const f=document.getElementById('cvIframe'); if(f&&f.getAttribute('src')!==c.src){ f.setAttribute('src',c.src); f.title='Convite '+c.nome+' (exemplo)'; }
  document.getElementById('cvInfo').innerHTML=`<span class="cv-eti">${esc(TIPOS_CONVITE[c.tipo]||'Convite')}</span>
    <h3>${esc(c.nome)}</h3><p>${esc(c.desc)}</p>
    <div class="cv-paleta" aria-label="Cores do convite">${c.cores.map(h=>`<i style="background:${h}" title="${h}"></i>`).join('')}</div>
    <p class="cv-letras">Letras: ${esc(c.letras)}</p>
    <span class="cv-eti">O convite traz</span>
    <ul class="cv-traz">${CONVITE_TRAZ.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>
    <div class="cv-acoes"><button class="lp-btn" type="button" onclick="pedirConvite('${esc(c.slug)}')">Pedir este convite ${ico('seta')}</button>
      <a class="cv-abrir" href="${esc(c.src)}" target="_blank" rel="noopener">Abrir em ecrã inteiro</a></div>
    <p class="tiny muted">${c.real?'Exemplo com os dados de um casamento real.':'Modelo com nomes e dados fictícios.'} No seu convite entram os seus nomes, datas, fotografias e textos; as cores e as letras podem ser ajustadas.</p>`;
}
function cvFiltrar(k){cvFiltro=k; cvPintar();}
function cvEscolher(slug){
  cvSel=slug; cvPintar();
  if(window.matchMedia('(max-width:760px)').matches){const p=document.querySelector('.cv-palco'); if(p&&p.scrollIntoView) p.scrollIntoView({behavior:'smooth',block:'start'});}
}
function fecharConvites(){const m=document.getElementById('montraConvites'); if(m){ m.className='lp-folha'; m.innerHTML=''; } if(!document.querySelector('#pedido.on')) document.body.classList.remove('sem-scroll')}
function pedirConvite(slug){
  fecharConvites();
  abrirServico();
  const c=document.querySelector('input[name="sv"][value="convite"]'); if(c) c.checked=true;
  const s=document.getElementById('svConvIdent'); if(s) s.value=slug;
  svMostrar();
}
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&document.querySelector('#montraConvites.on')) fecharConvites(); });
