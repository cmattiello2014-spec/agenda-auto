'use strict';

const quoteStatuses=['Em aberto','Aprovado','Recusado'];
const paymentStatuses=['Pendente','Pago'];
const methods=['Pix','Dinheiro','Cartão','Transferência','Outro'];
const movementTypes=['Entrada','Consumo'];
const kinds=['Antes','Depois'];
let revision=null, saving=false, importing=false, historySearch='', lastSync=0;
const existingLocal = data;
const pick=(list,id)=>list.find(record=>record.id===id);
const bookingLabel=id=>{
 const booking=pick(data.agenda,id);
 return booking ? booking.customer+' · '+booking.vehicle+' · '+day(booking.date) : 'Atendimento removido';
};
const stock=(id,exclude='')=>data.movements.filter(record=>record.material===id&&record.id!==exclude)
 .reduce((qty,record)=>qty+(record.type==='Entrada'?record.quantity:-record.quantity),0);
const received=(id,exclude='')=>data.cash.filter(record=>record.appointment===id).reduce((total,record)=>total+record.amount,0)+
 data.payments.filter(record=>record.booking===id&&record.id!==exclude&&record.status==='Pago').reduce((total,record)=>total+record.amount,0);
const pendingFor=(id,exclude='')=>data.payments.filter(record=>record.booking===id&&record.id!==exclude&&record.status==='Pendente').reduce((total,record)=>total+record.amount,0);
const openBalance=booking=>Math.max(0,booking.amount-received(booking.id));
groups.agenda.fields.push(['plate','Placa (para o histórico)','text'],['returnDate','Retorno recomendado','date'],['notes','Observações','text']);
Object.assign(groups,{
 clients:{title:'Clientes',singular:'cliente',add:'Novo cliente',cols:['Nome','Cidade','Telefone'],
  fields:[['name','Nome','text',true],['city','Cidade','text',true],['phone','Telefone com DDD','tel',true]],
  row:r=>[r.name,r.city,r.phone]},

 quotes:{title:'Orçamentos',singular:'orçamento',add:'Novo orçamento',cols:['Data','Cliente','Veículo','Serviço','Valor','Status'],
  fields:[['date','Data','date',true],['clientId','Cliente cadastrado','select'],['customer','Nome para o orçamento','text',true],['phone','Telefone alternativo (com DDD)','tel'],['vehicle','Veículo / placa','text',true],['service','Serviço','select',true],['amount','Valor (R$)','money',true],['status','Status','select',true],['notes','Descrição / condições','text']],
  row:r=>[day(r.date),r.customer,r.vehicle,r.service,money(r.amount),r.status]},
 payments:{title:'Pagamentos',singular:'pagamento',add:'Nova parcela ou sinal',cols:['Atendimento','Descrição','Vencimento','Valor','Status','Recebido em'],
  fields:[['booking','Atendimento','select',true],['description','Descrição (ex. sinal ou parcela 1)','text',true],['date','Vencimento','date',true],['amount','Valor (R$)','money',true],['status','Status','select',true],['paidDate','Data do recebimento','date'],['method','Forma de pagamento','select',true]],
  row:r=>[bookingLabel(r.booking),r.description,day(r.date),money(r.amount),r.status,r.paidDate?day(r.paidDate)+' · '+r.method:'—']},
 materials:{title:'Estoque',singular:'insumo',add:'Novo insumo',cols:['Insumo','Unidade','Saldo','Estoque mínimo','Fornecedor','Reposição'],
  fields:[['name','Insumo','text',true],['unit','Unidade (ex. frasco, ml)','text',true],['minimum','Estoque mínimo','number',true],['vendor','Fornecedor','select']],
  row:r=>[r.name,r.unit,stock(r.id),r.minimum,r.vendor||'—',stock(r.id)<=r.minimum?'Repor':'Em estoque']},
 movements:{title:'Movimentações de estoque',singular:'movimentação',add:'Nova movimentação',cols:['Data','Insumo','Tipo','Quantidade','Referência'],
  fields:[['date','Data','date',true],['material','Insumo','select',true],['type','Tipo','select',true],['quantity','Quantidade','number',true],['description','Referência ou observação','text']],
  row:r=>[day(r.date),pick(data.materials,r.material)?.name||'—',r.type,r.quantity,r.description||'—']}
});

function optionsFor(section,name){
 if(name==='clientId')return data.clients.map(r=>({label:r.name+' · '+r.city,value:r.id}));
 if(name==='booking')return data.agenda.filter(r=>r.status!=='Cancelado'||r.id===draft.booking).map(r=>({label:bookingLabel(r.id),value:r.id}));
 if(name==='material')return data.materials.map(r=>({label:r.name,value:r.id}));
 const lists={service:data.services.map(r=>r.name),vendor:['',...data.vendors.map(r=>r.name)],
  status:section==='quotes'?quoteStatuses:section==='payments'?paymentStatuses:statuses,
  type:section==='movements'?movementTypes:types,method:methods};
 return (lists[name]||[]).filter(Boolean).map(value=>({label:value,value}));
}

function configureEditor(section,form){
 if(section!=='quotes')return;
 const {clientId,customer,phone,service,amount}=form.elements;
 clientId.onchange=()=>{
  const client=pick(data.clients,clientId.value);
  if(!client)return;
  customer.value=client.name;
  phone.value='';
 };
 service.onchange=()=>{
  const selected=data.services.find(r=>r.name===service.value);
  if(selected)amount.value=(selected.amount/100).toFixed(2);
 };
}
function cashRecords(){
 const paid=data.payments.filter(r=>r.status==='Pago').map(r=>({
  id:r.id,type:'Entrada',date:r.paidDate,amount:r.amount,fromPayment:true,
  description:r.description+' · '+bookingLabel(r.booking),vendor:''
 }));
 return [...data.cash,...paid];
}

function validateBusinessRow(section,row){
 if(section==='clients'&&!whatsNumber(row.phone))throw Error('Informe um telefone válido com DDD.');
 if(section==='quotes'&&row.phone&&!whatsNumber(row.phone))throw Error('Informe um telefone válido com DDD.');
 if(section==='agenda'&&row.amount<received(row.id)+pendingFor(row.id))throw Error('O valor precisa cobrir os pagamentos lançados.');
 if(section==='cash'&&row.appointment){
  const booking=pick(data.agenda,row.appointment);
  const previous=pick(data.cash,row.id)?.amount||0;
  if(booking&&received(booking.id)-previous+pendingFor(booking.id)+row.amount>booking.amount)throw Error('O recebimento ultrapassa o total do atendimento.');
 }
 if(section==='payments'){
  const booking=pick(data.agenda,row.booking);
  if(!booking||!row.amount)throw Error('Selecione um atendimento e informe um valor maior que zero.');
  if(row.amount+received(row.booking,row.id)+pendingFor(row.booking,row.id)>booking.amount)throw Error('Os pagamentos já cadastrados e este valor ultrapassam o total do atendimento.');
  if(row.status==='Pago'&&!row.paidDate)throw Error('Informe a data em que o pagamento foi recebido.');
  if(row.status==='Pendente')row.paidDate='';
  if(!paymentStatuses.includes(row.status)||!methods.includes(row.method))throw Error('Pagamento inválido.');
 }
 if(section==='materials'){
  row.minimum=Number(row.minimum);
  if(data.materials.some(r=>r.id!==row.id&&r.name.toLowerCase()===row.name.toLowerCase()))throw Error('Já existe um insumo com esse nome.');
 }
 if(section==='movements'){
  row.quantity=Number(row.quantity);
  if(!pick(data.materials,row.material)||!movementTypes.includes(row.type))throw Error('Selecione um insumo e o tipo de movimentação.');
  const old=pick(data.movements,row.id);
  if(stock(row.material,row.id)+(row.type==='Entrada'?row.quantity:-row.quantity)<0||
     (old&&old.material!==row.material&&stock(old.material,row.id)<0))throw Error('O saldo do insumo ficaria negativo.');
 }
}

function deleteBlock(section,row){
 if(section==='clients'&&data.quotes.some(r=>r.clientId===row.id))return 'Este cliente tem orçamentos vinculados. Edite os orçamentos para desvincular o cliente antes de excluir.';
 if(section==='agenda'&&(data.payments.some(r=>r.booking===row.id)||data.photos.some(r=>r.booking===row.id)))return 'Remova os pagamentos e as fotos vinculados antes de excluir o atendimento.';
 if(section==='materials'&&data.movements.some(r=>r.material===row.id))return 'Este insumo possui movimentações vinculadas.';
 if(section==='movements'&&stock(row.material,row.id)<0)return 'O saldo do insumo ficaria negativo.';
 return '';
}

let clientSearch='';
function filterRows(section,rows,controls){
 if(section==='clients'){
  const label=node('label','Buscar cliente');
  const input=node('input');
  input.type='search';input.value=clientSearch;
  input.onchange=()=>{clientSearch=input.value;render();};
  label.append(input);controls.append(label);
  if(clientSearch)controls.append(button('Limpar busca',()=>{clientSearch='';render();}));
  return rows.filter(r=>[r.name,r.city,r.phone].some(value=>normalize(value).includes(normalize(clientSearch))));
 }
 if(section==='agenda'){
  const label=node('label','Buscar cliente ou placa');
  const search=node('input');
  search.type='search';search.value=historySearch;
  search.onchange=()=>{historySearch=search.value;render();};
  label.append(search);controls.append(label);
  if(historySearch)controls.append(button('Limpar busca',()=>{historySearch='';render();}));
  controls.append(button('Retornos recomendados',showReturns));
  return rows.filter(r=>!historySearch||normalize(r.customer+' '+r.vehicle+' '+(r.plate||'')).includes(normalize(historySearch)));
 }
 if(section==='payments'){
  const unpaid=data.agenda.filter(r=>r.status!=='Cancelado').reduce((sum,r)=>sum+openBalance(r),0);
  controls.append(node('strong','Saldo a receber: '+money(unpaid)));
 }
 if(section==='materials')controls.append(button('Itens para repor',showReorder));
 return rows;
}

function normalize(value){return value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]/g,'');}
function bookingReady(booking,status){
 active='payments';render();
 const amount=Math.max(0,openBalance(booking)-pendingFor(booking.id));
 if(!amount){$('notice').textContent='O valor do atendimento já está coberto por pagamentos lançados.';return;}
 openEditor(null,{booking:booking.id,amount,status,paidDate:status==='Pago'?dateNow():''});
}
function addRowActions(section,record,actions){
 if(section==='clients')actions.append(button('Novo orçamento',()=>{
  active='quotes';render();openEditor(null,{clientId:record.id,customer:record.name});
 }));
 if(section==='agenda'){
  actions.append(button('Histórico e fotos',()=>showHistory(record)));
  if(record.status!=='Cancelado'){
   actions.append(node('span','A receber '+money(openBalance(record))));
   if(openBalance(record)>pendingFor(record.id))actions.append(button('Lançar pagamento',()=>bookingReady(record,'Pendente')));
   if(record.phone)actions.append(button('WhatsApp',()=>confirmMessage(record)));
  }
 }
 if(section==='payments'&&record.status==='Pendente')actions.append(button('Marcar recebido',()=>openEditor({...record,status:'Pago',paidDate:dateNow()})));
 if(section==='materials')actions.append(button('Movimentar',()=>{
  active='movements';render();openEditor(null,{material:record.id});
 }));
 if(section==='quotes')actions.append(button('Enviar pelo WhatsApp',()=>showQuoteShare(record)));
 if(section==='quotes'&&record.status==='Aprovado')actions.append(button('Agendar serviço',()=>{
  active='agenda';render();openEditor(null,{customer:record.customer,phone:quotePhone(record),vehicle:record.vehicle,service:record.service,amount:record.amount,notes:record.notes});
 }));
}

function showDetail(title){
 $('detailTitle').textContent=title;
 const body=$('detailBody');body.replaceChildren();
 if(!$('detail').open)$('detail').showModal();
 return body;
}

function whatsNumber(value){
 let phone=(value||'').replace(/\D/g,'');
 if(phone.length===10||phone.length===11)phone='55'+phone;
 return /^[1-9]\d{9,14}$/.test(phone)?phone:'';
}
function quotePhone(record){
 if(record.phone)return record.phone;
 const linked=pick(data.clients,record.clientId);
 if(linked)return linked.phone;
 return '';
}
function whatsLink(phone,message,label){
 const link=node('a',label);
 link.href='https://wa.me/'+phone+'?text='+encodeURIComponent(message);
 link.target='_blank';link.rel='noopener noreferrer';
 return link;
}
function showQuoteShare(record){
 const body=showDetail('Enviar orçamento pelo WhatsApp');
 const text=['Olá, '+record.customer+'!', 'Segue o orçamento da estética automotiva:',
  'Veículo: '+record.vehicle,'Serviço: '+record.service,'Valor: '+money(record.amount),
  ...(record.notes?['Condições: '+record.notes]:[]),'Se quiser agendar, é só me avisar.'].join('\n');
 const preview=node('div');
 preview.style.whiteSpace='pre-wrap';
 preview.textContent=text;
 const label=node('label','Telefone do cliente');
 const input=node('input');input.type='tel';input.value=quotePhone(record);input.placeholder='DDD + número';
 label.append(input);
 const sendTarget=node('div');
 const update=()=>{
  const phone=whatsNumber(input.value);
  sendTarget.replaceChildren(phone?whatsLink(phone,text,'Abrir orçamento no WhatsApp'):node('p','Informe o telefone com DDD para abrir o WhatsApp.'));
 };
 input.oninput=update;
 update();
 body.append(label,preview,sendTarget);
}
function confirmMessage(record){
 let phone=record.phone.replace(/\D/g,'');
 if(phone.length===10||phone.length===11)phone='55'+phone;
 if(!/^[1-9]\d{9,14}$/.test(phone)){
  $('notice').textContent='Informe um telefone válido com DDD, ou com código do país.';return;
 }
 const text='Olá, '+record.customer+'! Podemos confirmar seu atendimento de '+record.service+' para '+day(record.date)+' às '+record.time+'? O valor é '+money(record.amount)+'.';
 const body=showDetail('Confirmar pelo WhatsApp');
 const link=node('a','Abrir mensagem no WhatsApp');
 link.href='https://wa.me/'+phone+'?text='+encodeURIComponent(text);
 link.target='_blank';link.rel='noopener noreferrer';
 body.append(node('p',text),link);
}

function showReturns(){
 const body=showDetail('Retornos recomendados');
 const rows=data.agenda.filter(r=>r.returnDate&&r.status!=='Cancelado').sort((a,b)=>a.returnDate.localeCompare(b.returnDate));
 if(!rows.length)body.append(node('p','Nenhum retorno cadastrado. Informe a data ao editar um atendimento.'));
 for(const row of rows){
  const item=node('article');
  item.append(node('strong',day(row.returnDate)+' · '+row.customer),node('p',row.vehicle+' · '+row.service));
  body.append(item);
 }
}
function showReorder(){
 const body=showDetail('Itens para repor');
 const rows=data.materials.filter(r=>stock(r.id)<=r.minimum);
 if(!rows.length)body.append(node('p','Nenhum insumo atingiu o estoque mínimo.'));
 for(const row of rows){
  const item=node('article');
  item.append(node('strong',row.name),node('p','Saldo '+stock(row.id)+' '+row.unit+' · mínimo '+row.minimum+' · '+(row.vendor||'Sem fornecedor')));
  body.append(item);
 }
}
function showHistory(booking){
 const body=showDetail('Histórico · '+booking.vehicle);
 const plate=normalize(booking.plate||'');
 const rows=data.agenda.filter(r=>plate?normalize(r.plate||'')===plate:normalize(r.vehicle)===normalize(booking.vehicle)&&normalize(r.customer)===normalize(booking.customer)).sort((a,b)=>b.date.localeCompare(a.date));
 for(const row of rows){
  const item=node('article');
  item.append(node('strong',day(row.date)+' · '+row.service),node('p',row.customer+' · '+row.status+' · '+money(row.amount)));
  if(row.returnDate)item.append(node('p','Retorno recomendado em '+day(row.returnDate)));
  if(row.notes)item.append(node('p',row.notes));
  const grid=node('div',undefined,'photo-grid');
  for(const photo of data.photos.filter(p=>p.booking===row.id)){
   const figure=node('div');
   const img=node('img');
   img.src='/api/fotos/'+photo.id;img.alt=photo.kind+' · '+row.vehicle;img.loading='lazy';
   figure.append(node('strong',photo.kind),img,button('Remover foto',async()=>{
    if(!confirm('Remover esta foto do histórico?'))return;
    try{await persist({...data,photos:data.photos.filter(p=>p.id!==photo.id)});showHistory(booking);}
    catch(error){body.prepend(node('p',error.message,'error'));}
   }));
   grid.append(figure);
  }
  item.append(grid);
  if(row.id===booking.id){
   const select=node('select');
   for(const kind of kinds)select.append(new Option(kind,kind));
   const kindLabel=node('label','Tipo de foto');kindLabel.append(select);
   const file=node('input');file.type='file';file.accept='image/*';
   const fileLabel=node('label','Selecionar imagem');fileLabel.append(file);
   file.onchange=async()=>{
    if(!file.files[0])return;
    file.disabled=true;
    try{
     const image=await compressPhoto(file.files[0]);
     const saved=await api('/api/fotos',{method:'POST',body:image});
     await persist({...data,photos:[...data.photos,{id:saved.id,booking:row.id,kind:select.value}]});
     showHistory(booking);
    }catch(error){body.prepend(node('p',error.message,'error'));file.disabled=false;file.value='';}
   };
   item.append(kindLabel,fileLabel);
  }
  body.append(item);
 }
}
async function compressPhoto(file){
 if(file.size>20000000)throw Error('Selecione uma imagem de até 20 MB.');
 const bitmap=await createImageBitmap(file);
 const canvas=node('canvas');
 let scale=Math.min(1,1100/Math.max(bitmap.width,bitmap.height));
 try{
  for(let i=0;i<5;i++){
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const context=canvas.getContext('2d');
   context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
   context.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.76));
   if(jpeg&&jpeg.size<=280000)return jpeg;
   scale*=0.75;
  }
 }finally{bitmap.close();}
 throw Error('Não foi possível compactar esta foto.');
}

async function api(path,options={}){
 const request=await fetch(path,{...options,cache:'no-store',credentials:'same-origin'});
 if(request.status===401||request.status===403||request.redirected)throw Error('Sessão expirada. Abra o app novamente e entre para continuar.');
 if(!request.ok){
  const failure=await request.json().catch(()=>({}));
  throw Error(failure.error||'Falha no servidor. Tente novamente.');
 }
 return request.json();
}

async function persist(next){
 if(revision===null)throw Error('Conecte-se à internet e atualize os dados antes de salvar.');
 if(saving)throw Error('Aguarde o salvamento em andamento.');
 if(importing)throw Error('Importe ou descarte os dados locais primeiro.');
 saving=true;
 try{
  const saved=await api('/api/dados',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,data:next})});
  revision=saved.revision;data=next;lastSync=Date.now();
  $('syncStatus').textContent='Dados sincronizados.';
 }finally{saving=false;}
}
async function refresh(force=false){
 if(saving||$('editor').open||$('detail').open)return;
 try{
  const current=await api('/api/dados');
  if(saving||$('editor').open||$('detail').open||current.revision<(revision??0))return;
  const changed=force||current.revision!==revision;
  revision=current.revision;lastSync=Date.now();
  if(!current.data&&Object.values(existingLocal).some(v=>Array.isArray(v)&&v.length)&&!importing){
   importing=true;
   const dialog=showDetail('Importar registros deste navegador');
   dialog.append(node('p','Encontramos registros do Agenda Auto neste navegador. Importe-os para acessar a mesma agenda em outros aparelhos.'));
   dialog.append(button('Importar para a nuvem',async()=>{
    importing=false;
    try{
     await persist({...blank(),...existingLocal});
     $('detail').close();render();
    }catch(error){importing=true;dialog.prepend(node('p',error.message,'error'));}
   }),button('Usar a agenda vazia',async()=>{
    importing=false;
    try{await persist(blank());$('detail').close();render();}
    catch(error){importing=true;dialog.prepend(node('p',error.message,'error'));}
   }));
   $('add').disabled=true;
   return;
  }
  if(importing&&!current.data)return;
  importing=false;
  if(changed){data={...blank(),...current.data};render();}
  $('add').disabled=false;
  $('syncStatus').textContent='Dados sincronizados.';
 }catch(error){
  $('syncStatus').textContent=error.message;
 }
}
$('refreshData').onclick=()=>refresh(true);
$('cloudBackups').onclick=async()=>{
 const body=showDetail('Cópias automáticas');
 try{
  const rows=await api('/api/copias');
  body.append(node('p','O sistema guarda a versão anterior ao primeiro salvamento de cada dia. São exibidas as últimas 30 cópias diárias.'));
  if(!rows.length)body.append(node('p','Nenhuma cópia diária está disponível ainda.'));
  for(const row of rows){
   const item=node('article');
   item.append(node('strong',day(row.day)),button('Restaurar esta cópia',async()=>{
    if(!confirm('Substituir os registros atuais pela cópia de '+day(row.day)+'?'))return;
    try{
     const backup=await api('/api/copias/'+row.day);
     await persist({...blank(),...backup});$('detail').close();render();
     $('notice').textContent='Cópia restaurada.';
    }catch(error){body.prepend(node('p',error.message,'error'));}
   }));
   body.append(item);
  }
 }catch(error){body.append(node('p',error.message,'error'));}
};
$('add').disabled=true;
$('detail').addEventListener('close',()=>{if(importing){importing=false;refresh(true);}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(()=>{if(!document.hidden&&Date.now()-lastSync>20000)refresh();},30000);
refresh(true);
if(Object.values(existingLocal).some(rows=>Array.isArray(rows)&&rows.length)){
 const localBackup=button('Baixar dados antigos deste aparelho',()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,...existingLocal},null,2)],{type:'application/json'}));
  const link=node('a');link.href=url;link.download='agenda-auto-dados-locais.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 $('restore').after(localBackup);
}
