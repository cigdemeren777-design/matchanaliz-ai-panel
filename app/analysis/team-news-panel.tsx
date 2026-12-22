"use client";

import {useState} from "react";
import type {FormEvent} from "react";
import {LinkOut} from "../reporting";
import {normalize} from "./fixtures";
import type {Candidate} from "./fixtures";
import {eventProbability,formatNumber,formatProbability} from "./model";
import type {Forecast} from "./model";
import {emptyTeamNews,sourceDate,sourceTime,sourceUrl} from "./team-news";
import type {Absence,MatchNews,TeamNews,squadScenario} from "./team-news";

type Scenario = NonNullable<ReturnType<typeof squadScenario>>;

export function TeamNewsPanel({candidate,news,base,scenario,useScenario,toggle,save}:{
  candidate:Candidate;news:MatchNews|null;base:Forecast|null;scenario:Scenario|null;
  useScenario:boolean;toggle:()=>void;save:(side:"home"|"away",news:TeamNews)=>void;
}) {
  const {fixture} = candidate;
  return <section className="team-news" aria-label="Kadro ve eksikler">
    <h3>Kadro ve eksikler</h3>
    {news ? <div className="team-news-grid">
      <TeamDetails team={fixture.home} news={news.home}/>
      <TeamDetails team={fixture.away} news={news.away}/>
    </div> : <p>Bu maç için kaynaklı kadro veya eksik kaydı bekleniyor. Bir kaynak bulduğunda aşağıdan ekleyebilirsin.</p>}
    {scenario&&base&&<div className="team-news-scenario">
      <strong>Kadro senaryosu · deneysel</strong>
      <p>Hesaba giren eksik sayısı {scenario.homeOut} ev sahibi, {scenario.awayOut} deplasman. Belirsiz oyuncular sayılmaz.</p>
      {[scenario.homeChanges,scenario.awayChanges].map((names,i)=>names.length>0&&<p key={i}>{i?fixture.away:fixture.home} · Beklenen kadroda olup ilk 11’de yer almayanlar (kesin eksikler hariç) {names.join(", ")}. Yedek olabilirler. İsim yazımlarını kontrol et.</p>)}
      <div className="scroll-table">
        <table className="team-news-comparison">
          <thead><tr><th>Ölçüm</th><th>Temel</th><th>Kadro senaryosu</th></tr></thead>
          <tbody>
            <tr><th>Gol beklentisi</th><td>{goals(base)}</td><td>{goals(scenario.forecast)}</td></tr>
            {(["home","draw","away"] as const).map((market,index)=><tr key={market}>
              <th>{["Ev sahibi","Beraberlik","Deplasman"][index]}</th>
              <td>{formatProbability(eventProbability(base,[market]))}</td>
              <td>{formatProbability(eventProbability(scenario.forecast,[market]))}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p>Her kesin eksik, takımın gol beklentisine −%1,5 ve rakibin beklentisine +%1,5 olarak yansır. Daha önceki muhtemel 11 ile açıklanan kadro arasındaki her ek değişiklik için aynı yönlerde %0,5 uygulanır. Takım başına sınır %6. Bu varsayımlar kalibre edilmedi. Maç öncesi kaynakla 2 maçta eksik, 1 takımda muhtemel ve açıklanan kadro doğrulandı. Genel bakışta FPL sakatlık ve ceza işaretleri ile geçmiş ilk 11’ler ayrı deneylerde incelenir.</p>
      <button className="button secondary" type="button" aria-pressed={useScenario} onClick={toggle}>
        {useScenario?"Temel tahmine dön":"Kadro senaryosunu analizde kullan"}
      </button>
    </div>}
    <details className="analysis-scope">
      <summary>Kaynaklı kadro veya eksik ekle</summary>
      <NewsForm home={fixture.home} away={fixture.away} save={save}/>
    </details>
  </section>;
}

function goals(forecast:Forecast) {
  return formatNumber(forecast.homeGoals)+" – "+formatNumber(forecast.awayGoals);
}

function TeamDetails({team,news}:{team:string;news:TeamNews}) {
  const lineup = news.lineup;
  return <details className="team-news-side" open>
    <summary>{team}</summary>
    <div>
      {news.expected&&<p>Önceki muhtemel 11 · {news.expected.players.join(", ")}<br/><small><LinkOut href={news.expected.source.url}>{news.expected.source.name}</LinkOut> · {sourceDate(news.expected.source.date)}</small></p>}
      {lineup?<><strong>{lineup.status==="confirmed"?"İlk 11 · kaynakta açıklandı":"Muhtemel 11"}</strong>
        <p>{lineup.players.join(", ")}</p>
        <small><LinkOut href={lineup.source.url}>{lineup.source.name}</LinkOut> · {sourceDate(lineup.source.date)}</small>
      </>:<p>İlk 11 bilgisi bekleniyor.</p>}
      {news.absences.length?<ul>{news.absences.map(item=><li key={item.name}>
        <strong>{item.name}</strong> · {item.status==="out"?"Eksik":"Durumu belirsiz"} · {item.reason}
        <small><LinkOut href={item.source.url}>{item.source.name}</LinkOut> · {sourceDate(item.source.date)}</small>
      </li>)}</ul>:<p>Kaynaklı eksik kaydı yok. Eksik sayısı bilinmiyor.</p>}
    </div>
  </details>;
}

function names(text:string) {
  return [...new Map(text.split(/[,\n]/).map(value=>value.trim()).filter(Boolean).map(name=>[normalize(name),name])).values()];
}

function NewsForm({home,away,save}:{home:string;away:string;save:(side:"home"|"away",news:TeamNews)=>void}) {
  const [message,setMessage] = useState("");
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (key:string)=>String(form.get(key)??"").trim();
    const players = names(get("players"));
    const absent = names(get("absent"));
    const doubtful = names(get("doubtful")).filter(name=>!absent.some(item=>normalize(item)===normalize(name)));
    const url = sourceUrl(get("source"));
    const date = get("date")+"+03:00";
    if (!url || !Number.isFinite(sourceTime(date)) || sourceTime(date)>Date.now()) {
      setMessage("Geçerli bir HTTPS kaynak bağlantısı ve geçmiş bir yayın zamanı gir.");
      return;
    }
    if (players.length!==0 && players.length!==11) {
      setMessage("İlk 11 için birbirinden farklı 11 isim gir. Yalnız eksik ekliyorsan bu alanı boş bırak.");
      return;
    }
    if (!players.length&&!absent.length&&!doubtful.length) {
      setMessage("En az bir kadro veya eksik bilgisi gir.");
      return;
    }
    const confirmed = get("lineup")==="confirmed";
    if (confirmed&&players.some(name=>absent.some(item=>normalize(item)===normalize(name)))) {
      setMessage("Açıklanan ilk 11’deki bir oyuncu aynı kayıtta eksik olarak girilemez.");
      return;
    }
    const source = {name:"Eklediğin kaynak",url,date};
    const absences:Absence[] = [
      ...absent.map(name=>({name,status:"out" as const,reason:"Kaynağa göre oynayamayacak",source})),
      ...doubtful.map(name=>({name,status:"doubtful" as const,reason:"Kaynağa göre oynaması belirsiz",source})),
    ];
    save(get("side")==="away"?"away":"home",{
      ...(players.length?{lineup:{players,status:confirmed?"confirmed":"probable",source}}:{}),absences,
    });
    setMessage("Bilgi bu oturumda maç kartına eklendi.");
  }
  return <form className="team-news-form" onSubmit={submit}>
    <p className="team-news-wide">Önce muhtemel 11’i, ardından daha yeni bir kaynaktan açıklanan 11’i aynı isim yazımlarıyla ekle. Yalnız maç öncesi kayıtlar hesaplanır.</p>
    <label className="analysis-field">Takım<select name="side"><option value="home">{home}</option><option value="away">{away}</option></select></label>
    <label className="analysis-field">Kaynak bağlantısı<input name="source" type="url" maxLength={500} required placeholder="https://…"/></label>
    <label className="analysis-field">Yayın zamanı (TSİ)<input name="date" type="datetime-local" required/></label>
    <label className="analysis-field">Kadro türü<select name="lineup"><option value="probable">Muhtemel 11</option><option value="confirmed">Açıklanan ilk 11</option></select></label>
    <label className="analysis-field team-news-wide">İlk 11 (virgülle ayır)<textarea name="players" rows={2} maxLength={500}/></label>
    <label className="analysis-field">Oynamayacak oyuncular<textarea name="absent" rows={2} maxLength={300} placeholder="Oyuncu adı, diğer oyuncu"/></label>
    <label className="analysis-field">Durumu belirsiz oyuncular<textarea name="doubtful" rows={2} maxLength={300}/></label>
    <div className="team-news-wide"><button className="button secondary" type="submit">Maça ekle</button>{message&&<p role="status">{message}</p>}</div>
  </form>;
}

export function mergeTeamNews(news:MatchNews|null,side:"home"|"away",added:TeamNews):MatchNews {
  const current = news ?? {home:emptyTeamNews,away:emptyTeamNews};
  const team = current[side];
  const absences = [...new Map([...team.absences,...added.absences].map(item=>[normalize(item.name),item])).values()];
  const entries=[team.lineup,added.lineup].filter((v):v is NonNullable<TeamNews["lineup"]>=>!!v)
    .sort((a,b)=>sourceTime(b.source.date)-sourceTime(a.source.date));
  const lineup=entries.find(x=>x.status==="confirmed")??entries[0];
  const expected=lineup?.status==="confirmed"?[...entries.filter(x=>x.status==="probable"),team.expected]
    .filter((x):x is NonNullable<TeamNews["expected"]>=>!!x&&sourceTime(x.source.date)<sourceTime(lineup.source.date))
    .sort((a,b)=>sourceTime(b.source.date)-sourceTime(a.source.date))[0]:undefined;
  return {...current,[side]:{lineup,expected,absences}};
}
