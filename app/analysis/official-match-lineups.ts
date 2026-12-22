import {sameTeam} from "./fixtures";
import type {Candidate} from "./fixtures";

type OfficialLineup={
  league:string;home:string;away:string;kickoff:string;publishedAt:string;checkedAt:string;source:string;
  starters:[string[],string[]];bench:[string[],string[]];
};

// Public club match-centre evidence, checked after its official XI announcement.
// Names are not ESPN athlete IDs and must never be joined to shot records by
// guessing an identity. No player statistics or probabilities live here.
const lineups:readonly OfficialLineup[]=[{
  league:"UEFA_1_europa-league",home:"Beşiktaş",away:"H. Beer-Sheva",kickoff:"2026-11-26T17:45:00Z",
  publishedAt:"2026-11-26T17:04:00Z",checkedAt:"2026-11-26T17:45:08Z",
  source:"https://www.bjk.com.tr/tr/mac_merkezi/canli/27167",
  starters:[
    ["Doğan Alemdar","Kassoum Ouattara","Taylan Bulut","Tiago Djalo","Emirhan Topçu","Wilfred Ndidi","Salih Özcan","Orkun Kökçü","Vaclav Cerny","Hyeongyu Oh","İlhan Fakılı"],
    ["Marco Wolff","Guy Mizrachi","Miguel Vitor","Pedro Amador","Djibril Diop","Yonas Malede","Forson Amankwah","Niv Yehoshua","Mohamad Abu Rumi","Zahi Ahmed","Igor Zlatanovic"],
  ],
  bench:[
    ["Alexander Nübel","Rıdvan Yılmaz","Yasin Özcan","Amir Murillo","Kartal Yılmaz","Junior Olaitan","Ernest Poku","Fabio Miretti","Leandro Trossard","Dusan Vlahovic","Ahmet Sami Bircan","Semih Kılıçsoy"],
    ["Yonatan Shani","Itay Rotman","Ofir Davidzada","Idan Nachmias","Matan Baltaksa","Eliel Peretz","Mohammad Kanaan","Adrian Ugarriza","Amir Ganah","Javon Romario East","Joao Victor"],
  ],
}];

export function officialMatchLineup(candidate:Candidate,now:number):OfficialLineup|null {
  if(!Number.isFinite(now))return null;
  const {fixture,feed}=candidate;
  const found=lineups.filter(row=>row.league===feed.league.slug&&Date.parse(row.kickoff)===Date.parse(fixture.kickoff)&&
    Date.parse(row.publishedAt)<=now&&Date.parse(row.checkedAt)<=now&&sameTeam(row.home,fixture.home)&&sameTeam(row.away,fixture.away));
  return found.length===1?found[0]:null;
}
