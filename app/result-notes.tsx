import type {Result} from "./data/records";

export function ResultNotes({result,hit}:{result?:Result;hit:boolean|null}) {
  return <>
    <p>{result?.reason?.trim()||(result?.status===undefined||result.status==="pending"?"Sonuç bekleniyor":"Doğrulama notu eklenmedi.")}</p>
    {hit===false&&<div className="prediction-error-note"><strong>Hata nedeni</strong><p>Tahminin yanılma nedeni henüz incelenmedi.</p></div>}
  </>;
}
