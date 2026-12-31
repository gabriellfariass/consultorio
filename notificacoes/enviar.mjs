// Lembretes do app do paciente (roda no GitHub Actions, de graça).
// Água: no intervalo de cada paciente (2, 3 ou 4 h), das 8h às 20h (Brasília). Consulta: 2 dias antes, na véspera (só quem não confirmou) e no dia, no primeiro disparo a partir das 8h. Quarta, 18h: como foi a semana.
// Refeições: até 30 min depois do horário (atrasou mais que isso, não vai). Plano: uma vez alguns dias antes e uma no dia, a partir das 9h. O paciente escolhe quais quer em pac/<pid>/lemb = {r:"07:00,12:30"|false,c,s,p}; sem o nó, tudo menos refeições.
// pac/<pid>/retorno = "AAAA-MM-DDTHH:MM;online;ok" (online ou presencial; ok = confirmada) (sem hora marcada, nada depois do T); a Central atualiza sozinha quando a consulta é marcada, remarcada ou cancelada.
// O GitHub pula e atrasa agendamentos, então nada depende da hora exata: avisos/<pid> = {a:último aviso de água, r:dia e consulta do último aviso de consulta, s:última pergunta de quarta, f:última refeição avisada, p:último aviso do plano, ft:último lembrete das fotos}
// diz o que já saiu, e cada disparo manda só o que venceu.
// Avisos do Gabriel (consulta, tarefa, plano, recado, pedido para remarcar): u/<uid>/av, montado pela Central. Os textos vêm trancados e só o aparelho dele abre; aqui só se veem
// os horários. avisos/_<uid> = {c:{id: enviado em}, n: hora do último recado avisado, m:{pid: hora do último pedido para remarcar avisado}}. Das 6h às 22h.
// Leituras pequenas (shallow) de propósito: o plano grátis do Firebase tem limite de download e isto roda muitas vezes por dia.
// Única senha: FIREBASE_SECRET (segredo do banco, colado pelo Gabriel nos "Secrets" do GitHub).
// As chaves das notificações (VAPID) são derivadas desse segredo e a pública é publicada em config/vapid.
// Testes: --dry (não envia), --agora=2026-12-29T11:00:00Z, --db=URL, --ns=namespace (emulador), FIREBASE_SECRET=owner no emulador.
import webpush from 'web-push';import crypto from 'node:crypto';
const arg=k=>(process.argv.find(a=>a.startsWith('--'+k+'='))||'').split('=').slice(1).join('=');
const DRY=process.argv.includes('--dry');const DB=arg('db')||process.env.FIREBASE_DB;const NS=arg('ns');const SEG=process.env.FIREBASE_SECRET;
if(!DB||!SEG){console.log('Lembretes ainda desligados: falta o secret FIREBASE_SECRET no GitHub.');process.exit(0)}
const U=(p,x='')=>`${DB}/${p}.json?${x}`+(NS?`ns=${NS}&`:'')+(SEG==='owner'?'':`auth=${encodeURIComponent(SEG)}`);
const H=SEG==='owner'?{Authorization:'Bearer owner'}:{};
const api=async(p,o={},x='')=>{for(let i=0;;i++)try{const r=await fetch(U(p,x),{...o,headers:H});if(!r.ok)throw new Error(p.split('/').map(k=>k.slice(0,6)).join('/')+' '+r.status);return await r.json()}catch(e){if(i>1)throw e;await new Promise(r=>setTimeout(r,500*(i+1)))}};
// VAPID derivado do segredo
const b64u=b=>Buffer.from(b).toString('base64url');
const ec=crypto.createECDH('prime256v1');ec.setPrivateKey(crypto.createHash('sha256').update('gf-vapid|'+SEG).digest());
const VPUB=b64u(ec.getPublicKey()),VPRIV=b64u(ec.getPrivateKey());
if((await api('config/vapid'))!==VPUB&&!DRY)await api('config/vapid',{method:'PUT',body:JSON.stringify(VPUB)});
webpush.setVapidDetails('https://gabriellfariass.github.io/consultorio/paciente/',VPUB,VPRIV);
const T=arg('agora')?Date.parse(arg('agora')):Date.now(),agora=new Date(T-3*3600e3);// Brasília (UTC-3)
const hora=agora.getUTCHours(),dia=hora>=8&&hora<=20;const hoje=agora.toISOString().slice(0,10);
const AGUA=['Hora da água 💧','Que tal um copo de água? 💧','Lembrete: beba água agora 💧','Já bebeu água nas últimas horas? 💧'];
// só envia para serviços de notificação conhecidos (Google/Chrome, Apple, Mozilla, Microsoft)
const PUSH_OK=/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
let env=0,rem=0;const log=[];
const chaves=async p=>Object.keys((await api(p,{},'shallow=true&'))||{});
async function enviar(push,base,m,nome,TTL,urgency='normal'){let n=0;for(const[k,s]of Object.entries(push)){if(!PUSH_OK.test(s?.endpoint||''))continue;log.push(nome);if(DRY){env++;n++;continue}
  try{await webpush.sendNotification({endpoint:s.endpoint,keys:s.keys},JSON.stringify(m),{TTL,urgency});env++;n++}
  catch(e){if(e.statusCode===404||e.statusCode===410){await api(`${base}/${k}`,{method:'DELETE'});rem++}else console.error('falha',e.statusCode||e.message)}}return n}
const pac={};for(const pid of await chaves('pac')){const le=k=>api(`pac/${pid}/${k}`),[ativo,push,agua,retorno]=await Promise.all(['ativo','push','agua','retorno'].map(le));pac[pid]={ativo,push,agua,retorno}}
const antes=(await api('avisos'))||{},depois=Object.fromEntries(Object.entries(antes).filter(([k])=>k[0]==='_'));
const quarta=agora.getUTCDay()===3&&hora>=18&&hora<=21;
const SEM=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
// um erro num paciente não pode parar os outros nem perder o registro do que já saiu (senão o próximo disparo repete tudo)
let erros=0;const erro=e=>{erros++;console.error('erro',e.message)};
for(const[pid,p]of Object.entries(pac))try{if(!p||p.ativo!==true||!p.push)continue;const av=depois[pid]={...antes[pid]},manda=(m,TTL,urg)=>enviar(p.push,`pac/${pid}/push`,m,pid.slice(0,6)+'… '+m.tag,TTL,urg);
  const cada=p.agua===false?0:+p.agua>1?+p.agua:2;// 10 min de folga: um disparo adiantado não perde a vez
  if(dia&&cada&&T-(av.a||0)>=cada*3600e3-600e3){av.a=T;await manda({titulo:AGUA[hora%AGUA.length],texto:'Toque para ver a próxima refeição.',tag:'agua'},3600)}
  const lb={r:false,c:true,s:true,p:true,...await api(`pac/${pid}/lemb`)},min=hora*60+agora.getUTCMinutes();
  const ref=String(lb.r||'').split(',').filter(h=>{const d=min-(+h.slice(0,2)*60+ +h.slice(3));return h&&d>=0&&d<30}).at(-1);
  if(ref&&av.f!==`${hoje} ${ref}`&&await manda({titulo:'Hora da refeição',texto:`Está na hora da sua refeição das ${ref}. Toque para ver as opções.`,tag:'refeicao'},1800,'high'))av.f=`${hoje} ${ref}`;
  if(lb.p&&hora>=9&&hora<=20){const[v,n]=((await api(`pac/${pid}/vence`))||'').split(';'),d=v?Math.round((Date.parse(v)-Date.parse(hoje))/864e5):-1,k=v+(d?'':' hoje');
    if(d>=0&&d<=+n&&av.p!==k&&await manda({titulo:d?`Seu plano vence em ${d} dia${d>1?'s':''}`:'Seu plano vence hoje',texto:'Para continuar o acompanhamento, fale comigo sobre a renovação.',tag:'plano'},12*3600))av.p=k}
  if(quarta&&lb.s&&av.s!==hoje&&!(await api(`pac/${pid}/quieto`))&&(await api(`pac/${pid}/semana`))?.q!==hoje&&await manda({titulo:'Como foi a dieta nesta semana?',texto:'Responda no app em um toque. Se algo não funcionou, nós ajustamos.',tag:'semana'},4*3600))av.s=hoje;
  // fotos da consulta online: uma vez por dia, das 10h às 20h, enquanto faltar alguma. pede = "data;ângulos que faltam;a partir de;refazer"
  if(lb.c&&hora>=10&&hora<=20&&av.ft!==hoje){const[d,angs='',de]=((await api(`pac/${pid}/pede`))||'').split(';'),dias=de?(Date.parse(hoje)-Date.parse(de))/864e5:-1;
    if(dias>=0&&dias<=4){const ja=await chaves(`fotosenv/${pid}`),n=[...angs].filter(a=>!ja.includes(a)).length;if(n&&await manda({titulo:n===4?'Envie as suas fotos':n===1?'Falta 1 foto':`Faltam ${n} fotos`,texto:'Leva poucos minutos, e o app mostra a posição de cada uma.',tag:'fotos'},8*3600))av.ft=hoje}}
  if(!p.retorno||!lb.c)continue;
  const[q,mod,ok]=p.retorno.split(';'),[data,h]=q.split('T'),on={online:' online',presencial:' presencial'}[mod]||'',d=Math.round((Date.parse(data+'T12:00:00Z')-Date.parse(hoje+'T12:00:00Z'))/864e5),fim=Date.parse(`${data}T${h||'21:00'}:00-03:00`);
  const ini=d===0&&h?Math.max(6,Math.min(8,+h.slice(0,2)-2)):8;// consulta cedo: avisa até 2 h antes, nunca antes das 6h
  // pediu outro horário no app e o Gabriel aceitou: conta uma vez
  const cf=await api(`pac/${pid}/conf`);if(cf?.s==='remarcar'&&cf.n===q&&ok==='ok'&&d>=0&&hora>=8&&hora<=20&&av.n!==q&&await manda({titulo:'Novo horário confirmado',texto:`${SEM[new Date(data+'T12:00:00Z').getUTCDay()]}, ${data.slice(8)}/${data.slice(5,7)}${h?', às '+h:''}.`,tag:'retorno'},12*3600,'high')){av.n=q;continue}
  if(d<0||d>2||hora<ini||hora>20||T>=fim||av.r===`${hoje} ${q};${mod}`)continue;
  const sim=ok==='ok'||(cf?.s==='ok'&&cf.c===q);if((cf?.s==='remarcar'&&cf.c===q)||(d===1&&sim))continue;// pediu para remarcar: quem resolve é o Gabriel. Véspera: só quem não confirmou
  const as=h?', às '+h:'',link=d===0&&mod==='online'&&!!(await api(`pac/${pid}/link`));
  const m=d===2?{titulo:`Faltam 2 dias para a sua consulta${on}`,texto:`${SEM[new Date(data+'T12:00:00Z').getUTCDay()]}, ${data.slice(8)}/${data.slice(5,7)}${as}. ${sim?'Presença confirmada. Até lá!':'Confirme a sua presença no app.'}`}
    :d===1?{titulo:`Sua consulta${on} é amanhã${as}`,texto:'Confirme a sua presença no app. Leva um toque.'}
    :{titulo:`Sua consulta${on} é hoje${as}`,texto:link?'No horário, abra o app e toque em Entrar no Meet.':sim?'Presença confirmada. Até logo!':'Confirme a sua presença no app.'};
  if(await manda({...m,tag:'retorno'},d?12*3600:Math.ceil((fim-T)/1000),'high'))av.r=`${hoje} ${q};${mod}`}catch(e){erro(e)}
// avisos do Gabriel
const tsChave=k=>[...k.slice(0,8)].reduce((n,c)=>n*64+'-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz'.indexOf(c),0);// hora em que o Firebase criou a anotação
if(hora>=6&&hora<=22)for(const uid of await chaves('u').catch(e=>(erro(e),[])))try{const av=await api(`u/${uid}/av`);if(!av?.push||!av.msg)continue;
  const base=`u/${uid}/av/push`,fila=av.msg.fila||{},f=antes['_'+uid]||{},feitos=Object.fromEntries(Object.entries(f.c||{}).filter(([k])=>fila[k]));
  const novo=depois['_'+uid]={c:feitos,n:f.n??Math.min(...Object.values(av.push).map(s=>s.em||T)),...(f.p?{p:{...f.p}}:{}),m:{...f.m}};// p: recados avisados antes de um erro, por paciente
  for(const[k,q]of Object.entries(fila))if(!feitos[k]&&T>=q.de&&T<q.ate&&await enviar(av.push,base,{k,iv:q.iv,ct:q.ct},'gabriel fila',Math.ceil((q.ate-T)/1000),'high'))feitos[k]=T;
  let ult=novo.n,falhou=false;for(const[pid,q]of Object.entries(av.msg.nomes||{}))try{const t=Math.max(0,...(await chaves(`pac/${pid}/notas`)).map(tsChave)),ja=Math.max(novo.n,novo.p?.[pid]||0);if(t<=ja){ult=Math.max(ult,novo.p?.[pid]||0);continue}
    if(await enviar(av.push,base,{k:'r'+pid.slice(0,8),iv:q.iv,ct:q.ct},'gabriel recado',86400)){ult=Math.max(ult,t);(novo.p??={})[pid]=t}else falhou=true}catch(e){falhou=true;erro(e)}
  if(!falhou){novo.n=ult;delete novo.p}
  // só pedido das últimas 24 h, de quem tem acesso e cuja consulta ainda está no horário antigo
  const desde=Math.max(T-864e5,Math.min(...Object.values(av.push).map(s=>s.em||T)));
  for(const[pid,q]of Object.entries(av.msg.remarca||{}))try{const p=pac[pid];if(p?.ativo!==true||!p.retorno)continue;const cf=await api(`pac/${pid}/conf`);
    if(cf?.s!=='remarcar'||cf.em<=Math.max(desde,novo.m[pid]||0)||p.retorno.split(';')[0]!==cf.c)continue;
    if(await enviar(av.push,base,{k:'m'+pid.slice(0,8),iv:q.iv,ct:q.ct,...(cf.n?{n:cf.n}:{})},'gabriel remarcar',86400,'high'))novo.m[pid]=cf.em}catch(e){erro(e)}}catch(e){erro(e)}
if(!DRY)for(let i=0;;i++)try{await api('avisos',{method:'PUT',body:JSON.stringify(depois)});break}catch(e){if(i>4)throw e;await new Promise(r=>setTimeout(r,2000*2**i))}
console.log(`hora ${hora}h · enviados ${env} · inscrições vencidas removidas ${rem}`);if(DRY)console.log(log.join('\n'));
if(erros)process.exitCode=1;
