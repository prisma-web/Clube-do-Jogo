export const reviewJs = String.raw`(()=>{
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const safeUrl=value=>{try{const url=new URL(String(value));return url.protocol==='https:'?url.href:'#'}catch{return '#'}};
const safeHost=value=>{try{const url=new URL(String(value));return url.protocol==='https:'?url.hostname:'URL inválida'}catch{return 'URL inválida'}};
const token=()=>sessionStorage.getItem('catalog-token')||'';
const request=async(path,options={})=>{const response=await fetch(path,{...options,headers:{'content-type':'application/json','authorization':'Bearer '+token()}});const result=await response.json();if(!response.ok)throw Error(result.error||'Falha');return result};
async function enhance(gameId){
  const detail=await request('/api/games/'+gameId);
  await new Promise(resolve=>setTimeout(resolve,80));
  const panels=document.querySelectorAll('#content .panel');
  const editor=panels[1];
  if(!editor)return;
  if(detail.candidate&&!detail.candidate.human_decision&&detail.game.state==='manual_review'){
    const box=document.createElement('div');box.className='toolbar';
    box.innerHTML='<button id="review-approve">Aprovar após revisão</button><button id="review-reject" class="danger">Rejeitar candidato</button>';
    editor.append(box);
    box.querySelector('#review-approve').onclick=()=>decide(detail.candidate.id,'approved');
    box.querySelector('#review-reject').onclick=()=>decide(detail.candidate.id,'rejected');
  }
  const review=detail.candidate?.review;
  const reviewPanel=document.createElement('section');reviewPanel.className='panel';reviewPanel.style.marginTop='18px';
  reviewPanel.innerHTML='<h2>Parecer adversarial</h2><p><strong>'+esc(review?.approved?'Aprovado tecnicamente':'Requer correções')+'</strong></p><p>'+esc((review?.issues||[]).join(' · ')||'Nenhum problema registrado.')+'</p><p class="muted">URLs verificadas: '+esc((review?.checkedUrls||[]).length)+'</p>';
  document.querySelector('#content').append(reviewPanel);
  const payload=detail.candidate?.payload;
  const candidateMedia=payload?.game?.details?.mediaCandidates||[];
  const media=detail.media.length?detail.media:candidateMedia.map(item=>({role:item.role,source_url:item.sourceUrl,source_provider:item.sourceProvider,rights_status:item.rightsStatus,state:'candidate'}));
  const assertions=detail.assertions.length?detail.assertions:(payload?.evidence||[]).map(item=>({field_path:item.field,source_url:item.url,source_name:safeHost(item.url),confidence:item.confidence}));
  const mediaPanel=document.createElement('section');mediaPanel.className='panel';mediaPanel.style.marginTop='18px';
  mediaPanel.innerHTML='<h2>Mídia e direitos <small>('+media.length+' candidatos)</small></h2><div class="table-wrap"><table><thead><tr><th>Papel</th><th>Origem</th><th>Independência</th><th>Direitos/licença</th><th>Estado</th></tr></thead><tbody>'+media.map(item=>'<tr><td>'+esc(item.role)+'</td><td><a href="'+esc(safeUrl(item.source_url))+'" target="_blank" rel="noreferrer">'+esc(item.source_provider)+'</a></td><td>'+esc(item.independence_basis||'Registrada no payload')+'</td><td>'+esc(item.rights_status)+(item.rights_url?' · <a href="'+esc(safeUrl(item.rights_url))+'" target="_blank" rel="noreferrer">'+esc(item.license||'base de uso')+'</a>':' · '+esc(item.license||'sem licença'))+'</td><td>'+esc(item.state)+'</td></tr>').join('')+'</tbody></table></div>';
  document.querySelector('#content').append(mediaPanel);
  const evidencePanel=document.createElement('section');evidencePanel.className='panel';evidencePanel.style.marginTop='18px';
  evidencePanel.innerHTML='<h2>Proveniência por campo <small>('+assertions.length+' afirmações)</small></h2><div class="table-wrap"><table><thead><tr><th>Campo</th><th>Fonte</th><th>Confiança</th></tr></thead><tbody>'+assertions.slice(0,100).map(item=>'<tr><td>'+esc(item.field_path)+'</td><td><a href="'+esc(safeUrl(item.source_url))+'" target="_blank" rel="noreferrer">'+esc(item.source_name)+'</a></td><td>'+esc(item.confidence)+'</td></tr>').join('')+'</tbody></table></div>';
  document.querySelector('#content').append(evidencePanel);
}
async function decide(id,decision){const notes=prompt('Notas da decisão (opcional):','')||'';try{await request('/api/candidates/'+id+'/decision',{method:'POST',body:JSON.stringify({decision,notes})});location.reload()}catch(error){alert(error.message)}}
async function enhanceAgent(){
  if(document.querySelector('#source-fetches'))return;
  const data=await request('/api/agent');
  const panel=document.createElement('section');panel.id='source-fetches';panel.className='panel';panel.style.marginTop='18px';
  panel.innerHTML='<h2>Coletas oficiais recentes</h2><div class="table-wrap"><table><thead><tr><th>Jogo</th><th>Host</th><th>Estado</th><th>HTTP</th><th>Horário</th></tr></thead><tbody>'+data.fetches.map(item=>'<tr><td>'+esc(item.title||'—')+'</td><td><a href="'+esc(safeUrl(item.url))+'" target="_blank" rel="noreferrer">'+esc(item.host)+'</a></td><td>'+esc(item.status)+'</td><td>'+esc(item.http_status||'—')+'</td><td>'+esc(new Date(item.started_at).toLocaleString('pt-BR'))+'</td></tr>').join('')+'</tbody></table></div>';
  document.querySelector('#content').append(panel);
}
async function enhanceOverview(){
  if(document.querySelector('#daily-metrics'))return;
  const data=await request('/api/overview');
  const panel=document.createElement('section');panel.id='daily-metrics';panel.className='panel';panel.style.marginTop='18px';
  const rows=data.metrics.slice().reverse().filter(item=>Number(item.backlog_added)||Number(item.researched)||Number(item.published)||Number(item.failed)||Number(item.source_fetches));
  panel.innerHTML='<h2>Atividade diária (30 dias)</h2><div class="table-wrap"><table><thead><tr><th>Dia</th><th>Backlog novo</th><th>Pesquisados</th><th>Coletas de fonte</th><th>Publicados</th><th>Falhas</th></tr></thead><tbody>'+rows.map(item=>'<tr><td>'+esc(new Date(item.day).toLocaleDateString('pt-BR'))+'</td><td>'+esc(item.backlog_added)+'</td><td>'+esc(item.researched)+'</td><td>'+esc(item.source_fetches)+'</td><td>'+esc(item.published)+'</td><td>'+esc(item.failed)+'</td></tr>').join('')+'</tbody></table></div>';
  document.querySelector('#content').append(panel);
}
document.addEventListener('click',event=>{const gameButton=event.target.closest('[data-review-game],[data-game]');if(gameButton)setTimeout(()=>enhance(gameButton.dataset.reviewGame||gameButton.dataset.game).catch(()=>{}),0);const view=event.target.closest('[data-view]')?.dataset.view;if(view==='agent')setTimeout(()=>enhanceAgent().catch(()=>{}),150);if(view==='overview')setTimeout(()=>enhanceOverview().catch(()=>{}),150)},true);
setTimeout(()=>{if(document.querySelector('[data-view="overview"][aria-current="page"]'))enhanceOverview().catch(()=>{})},400);
})();`;
