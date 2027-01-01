const A='https://graph.facebook.com/v21.0',T=process.env.FACEBOOK_PAGE_TOKEN,P=process.env.FACEBOOK_PAGE_ID;
const g=async(u)=>{const r=await fetch(u,{headers:{Authorization:`Bearer ${T}`}});const d=await r.json().catch(()=>({}));return r.ok?d:{erreur:`${d.error?.code} ${d.error?.message}`}};
let u=`${A}/${P}/posts?limit=50&since=1797544800&fields=id,created_time,message,permalink_url,application,status_type,is_published`;
let d=await g(u); if(d.erreur){console.log('LU application refusee:',d.erreur);d=await g(u.replace(',application',''))}
if(d.erreur)console.log('LU erreur',d.erreur);
for(let n=0;n<6&&d.data;n++){for(const p of d.data)console.log('LU',p.created_time.slice(0,19),'|',p.application?.name??'(application absente)','|',p.status_type,'|',p.permalink_url,'|',(p.message||'(sans texte)').replace(/\n+/g,' / ').slice(0,130));if(!d.paging?.next)break;d=await g(`${u}&after=${d.paging.cursors?.after}`)}
for(const id of ['2762907777482125','1671025930611261']){const v=await g(`${A}/${id}?fields=id,created_time,title,description,permalink_url,length,views,post_id`);console.log('LU VIDEO',JSON.stringify(v).slice(0,900))}
