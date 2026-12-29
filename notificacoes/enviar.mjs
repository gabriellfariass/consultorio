// Lembretes do app do paciente (roda no GitHub Actions, de graça).
// Água: no intervalo de cada paciente (2, 3 ou 4 h), das 8h às 20h (Brasília). Retorno: 7 e 2 dias antes, no primeiro disparo do dia a partir das 8h.
// O GitHub pula e atrasa agendamentos, então nada depende da hora exata: avisos/<pid> = {a:último aviso de água, r:dia do último aviso de retorno}
// diz o que já saiu, e cada disparo manda só o que venceu.
// Avisos do Gabriel (consulta, recado, plano): u/<uid>/av, montado pela Central. Os textos vêm trancados e só o aparelho dele abre; aqui só se veem
// os horários. avisos/_<uid> = {c:{id: enviado em}, n: hora do último recado avisado}. Das 6h às 22h.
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
const api=async(p,o={},x='')=>{const r=await fetch(U(p,x),{...o,headers:H});if(!r.ok)throw new Error(p+' '+r.status);return r.json()};
// VAPID derivado do segredo
const b64u=b=>Buffer.from(b).toString('base64url');
const ec=crypto.createECDH('prime256v1');ec.setPrivateKey(crypto.createHash('sha256').update('gf-vapid|'+SEG).digest());
const VPUB=b64u(ec.getPublicKey()),VPRIV=b64u(ec.getPrivateKey());
if((await api('config/vapid'))!==VPUB&&!DRY)await api('config/vapid',{method:'PUT',body:JSON.stringify(VPUB)});
webpush.setVapidDetails('https://gabriellfariass.github.io/consultorio/paciente/',VPUB,VPRIV);
const T=arg('agora')?Date.parse(arg('agora')):Date.now(),agora=new Date(T-3*3600e3);// Brasília (UTC-3)
const hora=agora.getUTCHours(),dia=hora>=8&&hora<=20;const hoje=agora.toISOString().slice(0,10);
const AGUA=['Hora da água 💧','Bora um copo de água? 💧','Lembrete: beba água agora 💧','Já bebeu água nas últimas horas? 💧'];
// só envia para serviços de notificação conhecidos (Google/Chrome, Apple, Mozilla, Microsoft)
const PUSH_OK=/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
let env=0,rem=0;const log=[];
const chaves=async p=>Object.keys((await api(p,{},'shallow=true&'))||{});
async function enviar(push,base,m,nome,TTL,urgency='normal'){let n=0;for(const[k,s]of Object.entries(push)){if(!PUSH_OK.test(s?.endpoint||''))continue;log.push(nome);if(DRY){env++;n++;continue}
  try{await webpush.sendNotification({endpoint:s.endpoint,keys:s.keys},JSON.stringify(m),{TTL,urgency});env++;n++}
  catch(e){if(e.statusCode===404||e.statusCode===410){await api(`${base}/${k}`,{method:'DELETE'});rem++}else console.error('falha',e.statusCode||e.message)}}return n}
const pac={};for(const pid of await chaves('pac')){const le=k=>api(`pac/${pid}/${k}`),[ativo,push,agua,retorno]=await Promise.all(['ativo','push','agua','retorno'].map(le));pac[pid]={ativo,push,agua,retorno}}
const antes=(await api('avisos'))||{},depois=Object.fromEntries(Object.entries(antes).filter(([k])=>k[0]==='_'));
for(const[pid,p]of Object.entries(pac)){if(!p||p.ativo!==true||!p.push)continue;const msgs=[],av=depois[pid]={...antes[pid]};if(!dia)continue;
  const cada=p.agua===false?0:+p.agua>1?+p.agua:2;// 10 min de folga: um disparo adiantado não perde a vez
  if(cada&&T-(av.a||0)>=cada*3600e3-600e3){av.a=T;msgs.push({titulo:AGUA[hora%AGUA.length],texto:'Seu corpo agradece. Toque para ver sua próxima refeição.',tag:'agua'})}
  if(p.retorno&&av.r!==hoje){const d=Math.round((Date.parse(p.retorno+'T12:00:00Z')-Date.parse(hoje+'T12:00:00Z'))/864e5);const dt=p.retorno.slice(8,10)+'/'+p.retorno.slice(5,7);
    if(d===7||d===2){av.r=hoje;msgs.push({titulo:`Faltam ${d} dias para o seu retorno`,texto:`Sua consulta é em ${dt}. Anote no app como foi a semana para o Gabriel.`,tag:'retorno'})}}
  for(const m of msgs)await enviar(p.push,`pac/${pid}/push`,m,pid.slice(0,6)+'… '+m.tag,3600)}
// avisos do Gabriel
const tsChave=k=>[...k.slice(0,8)].reduce((n,c)=>n*64+'-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz'.indexOf(c),0);// hora em que o Firebase criou a anotação
if(hora>=6&&hora<=22)for(const uid of await chaves('u')){const av=await api(`u/${uid}/av`);if(!av?.push||!av.msg)continue;
  const base=`u/${uid}/av/push`,fila=av.msg.fila||{},f=antes['_'+uid]||{},feitos=Object.fromEntries(Object.entries(f.c||{}).filter(([k])=>fila[k]));
  const novo=depois['_'+uid]={c:feitos,n:f.n??Math.min(...Object.values(av.push).map(s=>s.em||T))};
  for(const[k,q]of Object.entries(fila))if(!feitos[k]&&T>=q.de&&T<q.ate&&await enviar(av.push,base,{k,iv:q.iv,ct:q.ct},'gabriel fila',Math.ceil((q.ate-T)/1000),'high'))feitos[k]=T;
  let ult=novo.n,falhou=false;for(const[pid,q]of Object.entries(av.msg.nomes||{})){const t=Math.max(0,...(await chaves(`pac/${pid}/notas`)).map(tsChave));if(t<=novo.n)continue;
    if(await enviar(av.push,base,{k:'r'+pid.slice(0,8),iv:q.iv,ct:q.ct},'gabriel recado',86400))ult=Math.max(ult,t);else falhou=true}
  if(!falhou)novo.n=ult}
if(!DRY)await api('avisos',{method:'PUT',body:JSON.stringify(depois)});
console.log(`hora ${hora}h · enviados ${env} · inscrições vencidas removidas ${rem}`);if(DRY)console.log(log.join('\n'));
