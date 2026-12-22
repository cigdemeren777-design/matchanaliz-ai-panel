import type {SourceStorageUsage} from "./source-data-types";
import {formatKickoff} from "./fixtures";
export function SourceStorageNotice({usage}:{usage?:SourceStorageUsage}){
 if(!usage?.enabled)return null;
 return <div className="analysis-hint">
  {usage.staleUses>0?<p>Sağlayıcı yanıt vermedi. {usage.staleUses} tamamlanmış maç yanıtı, daha önce kaydedilen veriden kullanıldı. {usage.oldestSnapshotAt!==undefined&&<>En eski kaynak gözlemi: {formatKickoff(new Date(usage.oldestSnapshotAt).toISOString())} TSİ.</>} Güncel kadro ve oran bu eski kayıtlardan üretilmedi.</p>:
   <p>Kalıcı depodan {usage.persistentHits}, bellekten {usage.memoryHits??0} yanıt kullanıldı; {usage.stored} kaynak yanıtı kaydedildi.</p>}
  {usage.backoffSkips>0&&<p>Başarısız kaynak istekleri kontrollü beklemeyle yeniden denenecek; art arda tekrar gönderilmedi.</p>}
  {usage.persistenceFailures>0&&<p>Veri deposundaki işlemlerin bir bölümü tamamlanamadı. Yeni verinin kalıcı kaydı doğrulanmadı.</p>}
 </div>;
}
