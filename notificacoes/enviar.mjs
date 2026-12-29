// Lembretes do app do paciente (roda no GitHub Actions, de graça).
// Água: no intervalo de cada paciente (2, 3 ou 4 h), das 8h às 20h (Brasília). Retorno: 7 e 2 dias antes, no primeiro disparo do dia a partir das 8h.
// O GitHub pula e atrasa agendamentos, então nada depende da hora exata: avisos/<pid> = {a:último aviso de água, r:dia do último aviso de retorno}
// diz o que já saiu, e cada disparo manda só o que venceu.
// Única senha: FIREBASE_SECRET (segredo do banco, colado pelo Gabriel nos "Secrets" do GitHub).
// As chaves das notificações (VAPID) são derivadas desse segredo e a pública é publicada em config/vapid.
// Testes: --dry (não envia), --agora=2026-12-29T11:00:00Z, --db=URL, --ns=namespace (emulador), FIREBASE_SECRET=owner no emulador.
import webpush from 'web-push';import crypto from 'node:crypto';
const arg=k=>(process.argv.find(a=>a.startsWith('--'+k+'='))||'').split('=').slice(1).join('=');
const DRY=process.argv.includes('--dry');const DB=arg('db')||process.env.FIREBASE_DB;const NS=arg('ns');const SEG=process.env.FIREBASE_SECRET;
if(!DB||!SEG){console.log('Lembretes ainda desligados: falta o secret FIREBASE_SECRET no GitHub.');process.exit(0)}
const U=p=>`${DB}/${p}.json?`+(NS?`ns=${NS}&`:'')+(SEG==='owner'?'':`auth=${encodeURIComponent(SEG)}`);
const H=SEG==='owner'?{Authorization:'Bearer owner'}:{};
const api=async(p,o={})=>{const r=await fetch(U(p),{...o,headers:H});if(!r.ok)throw new Error(p+' '+r.status);return r.json()};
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
const pac=(await api('pac'))||{},antes=(await api('avisos'))||{},depois={};let env=0,rem=0;const log=[];
for(const[pid,p]of Object.entries(pac)){if(!p||p.ativo!==true||!p.push)continue;const msgs=[],av=depois[pid]={...antes[pid]};if(!dia)continue;
  const cada=p.agua===false?0:+p.agua>1?+p.agua:2;// 10 min de folga: um disparo adiantado não perde a vez
  if(cada&&T-(av.a||0)>=cada*3600e3-600e3){av.a=T;msgs.push({titulo:AGUA[hora%AGUA.length],texto:'Seu corpo agradece. Toque para ver sua próxima refeição.',tag:'agua'})}
  if(p.retorno&&av.r!==hoje){const d=Math.round((Date.parse(p.retorno+'T12:00:00Z')-Date.parse(hoje+'T12:00:00Z'))/864e5);const dt=p.retorno.slice(8,10)+'/'+p.retorno.slice(5,7);
    if(d===7||d===2){av.r=hoje;msgs.push({titulo:`Faltam ${d} dias para o seu retorno`,texto:`Sua consulta é em ${dt}. Anote no app como foi a semana para o Gabriel.`,tag:'retorno'})}}
  for(const m of msgs)for(const[k,s]of Object.entries(p.push)){if(!PUSH_OK.test(s?.endpoint||''))continue;log.push(`${pid.slice(0,6)}… ${m.tag}`);if(DRY){env++;continue}
    try{await webpush.sendNotification({endpoint:s.endpoint,keys:s.keys},JSON.stringify(m),{TTL:3600});env++}
    catch(e){if(e.statusCode===404||e.statusCode===410){await api(`pac/${pid}/push/${k}`,{method:'DELETE'});rem++}else console.error('falha',e.statusCode||e.message)}}}
if(!DRY)await api('avisos',{method:'PUT',body:JSON.stringify(depois)});
console.log(`hora ${hora}h · enviados ${env} · inscrições vencidas removidas ${rem}`);if(DRY)console.log(log.join('\n'));
