import type {Pair, Scenarios} from "./scenarios";

const percent=new Intl.NumberFormat("tr-TR",{style:"percent",minimumFractionDigits:1,maximumFractionDigits:1});
const format=(p:number)=>p>0&&p<.0005?"<%0,1":p<1&&p>.9995?">%99,9":percent.format(p);

function Row({title,pair}:{title:string;pair:Pair}){
 return <tr><th scope="row">{title}</th><td>{format(pair[0])}</td><td>{format(pair[1])}</td></tr>;
}

export function ScenarioTable({home,away,data}:{home:string;away:string;data:Scenarios}){
 const {half,margin,total}=data;
 return <details className="nba-scenarios">
  <summary>Devre, galip ve fark tahminleri</summary>
  <p>Sütunlar maçın kazananını gösterir. Her yüzde, satır ve sütunun birlikte gerçekleşme olasılığıdır.</p>
  <table>
   <caption className="sr-only">{home} – {away} maç önü olasılıkları</caption>
   <thead><tr><th scope="col">Maç galibi</th><th scope="col">{home}</th><th scope="col">{away}</th></tr></thead>
   <tbody>
    <tr><th colSpan={3} scope="rowgroup">İlk yarı sonucu</th></tr>
    <Row title={home+" önde"} pair={half[0]}/>
    <Row title="Berabere" pair={half[1]}/>
    <Row title={away+" önde"} pair={half[2]}/>
   </tbody>
   <tbody>
    <tr><th colSpan={3} scope="rowgroup">Maçtaki toplam sayı</th></tr>
    <Row title="220,5 Alt" pair={total[0]}/>
    <Row title="220,5 Üst" pair={total[1]}/>
   </tbody>
   <tbody>
    <tr><th colSpan={3} scope="rowgroup">Galibiyet farkı</th></tr>
    <Row title="1–10 sayı" pair={margin[0]}/>
    <Row title="11+ sayı" pair={margin[1]}/>
   </tbody>
  </table>
  <p>Devreyi geride bitiren takımın maçı kazanması <strong>{format(half[0][1]+half[2][0])}</strong></p>
  <p>Kazanan kim olursa olsun 11+ sayı fark <strong>{format(margin[1][0]+margin[1][1])}</strong></p>
  <p>Maç sonuna uzatmalar dahil. Her grup ayrı hesaplanır.</p>
 </details>;
}
