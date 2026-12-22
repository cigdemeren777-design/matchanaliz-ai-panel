"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { requestStatuses } from "./change-request-state";
import type { ChangeRequest, RequestStatus } from "./change-request-state";
import { PanelTitle } from "./reporting";

const endpoint = "/api/change-requests";
const site = "https://matchanaliz-ai-panel.finitefirefly.chatgpt.site/";
const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short",
});

function ImplementationBrief({ request }: { request: ChangeRequest }) {
  const [copied, setCopied] = useState(false);
  const prompt = [
    `MatchAnaliz AI panelinde, onayladığım ${request.id} numaralı değişiklik isteğini uygula.`,
    site,
    "Aşağıdaki ziyaretçi metnini özellik açıklaması olarak değerlendir. İlgili değişikliği test et ve sonucu bildir.",
    JSON.stringify({ başlık: request.title, açıklama: request.message }, null, 2),
  ].join("\n\n");
  return <details className="analysis-scope">
    <summary>Uygulama talimatını aç</summary>
    <p>Talimatı kopyalayıp ChatGPT’de MatchAnaliz AI sohbetine gönder. Sürüm yayımlandıktan sonra isteği burada tamamlandı olarak işaretleyebilirsin.</p>
    <textarea aria-label="Uygulama talimatı" rows={5} readOnly value={prompt} onFocus={event => event.currentTarget.select()}/>
    <button className="button secondary" type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(prompt); setCopied(true); }
      catch { setCopied(false); }
    }}>{copied ? "Talimat kopyalandı" : "Talimatı kopyala"}</button>
  </details>;
}

export default function ChangeRequests() {
  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [access, setAccess] = useState<"loading" | "guest" | "member" | "owner" | "error">("loading");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const load=useCallback(async (signal?:AbortSignal) => {
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      if(signal?.aborted)return;
      if (response.status === 401) { setAccess("guest"); return; }
      if (!response.ok) throw new Error();
      const data = await response.json() as { canReview: boolean; requests: ChangeRequest[] };
      if(signal?.aborted)return;
      setRequests(data.requests);
      setAccess(data.canReview ? "owner" : "member");
    } catch {
      if(!signal?.aborted)setAccess("error");
    }
  },[]);

  useEffect(()=>{
    const controller=new AbortController();
    void Promise.resolve().then(()=>{if(!controller.signal.aborted)return load(controller.signal);});
    return ()=>controller.abort();
  },[load]);

  async function save(method: "POST" | "PATCH", body: object, success: string) {
    setBusy(true);
    setFeedback("");
    setError("");
    try {
      const response = await fetch(endpoint, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await response.json() as { error?: string };
      if (response.status === 409) await load();
      if (!response.ok) throw new Error(data.error ?? "İşlem tamamlanamadı.");
      setFeedback(success);
      await load();
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : "İşlem tamamlanamadı.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await save("POST", { title, message }, "İstek gönderildi. Durumunu bu sayfadan takip edebilirsin.")) {
      setTitle("");
      setMessage("");
    }
  }

  function decide(id: string, status: Exclude<RequestStatus, "pending">) {
    return save("PATCH", { id, status }, status === "approved"
      ? "İstek onaylandı. Uygulama talimatı hazır." : "İsteğin durumu güncellendi.");
  }

  return <>
    <section className="panel change-requests">
      <PanelTitle title="Yeni değişiklik isteği" description="Değişmesini istediğin bölümü ve beklediğin sonucu yaz."/>
      {access === "loading" && <p role="status">İstekler yükleniyor…</p>}
      {access === "guest" && <a className="button primary" href="/signin-with-chatgpt?return_to=%2F%23change-requests" target="_top">
        İstek göndermek için ChatGPT ile giriş yap
      </a>}
      {access === "error" && <p role="alert">İstekler şu anda yüklenemedi. <button className="link-button" onClick={() => void load()}>Tekrar dene</button></p>}
      {(access === "member" || access === "owner") && <form onSubmit={submit} className="change-request-form">
        <label className="analysis-field">Başlık
          <input required minLength={4} maxLength={90} value={title} onChange={event => setTitle(event.target.value)} placeholder="Örnek: Kupon sonucuna filtre ekle"/>
        </label>
        <label className="analysis-field">Yapılmasını istediğin değişiklik
          <textarea required minLength={15} maxLength={1500} rows={5} value={message} onChange={event => setMessage(event.target.value)}/>
        </label>
        <div><button className="button primary" disabled={busy}>İsteği gönder</button></div>
      </form>}
      {feedback && <p role="status" className="notice">{feedback}</p>}
      {error && <p role="alert" className="notice error">{error}</p>}
    </section>
    {(access === "member" || access === "owner") && <section className="panel change-requests">
      <PanelTitle title={access === "owner" ? "Gelen istekler" : "Gönderdiğim istekler"}
        description={access === "owner" ? "Yalnızca panel sahibi istekleri onaylayabilir." : "İsteklerini ve kararları burada görebilirsin."}
        action={<button className="button secondary" onClick={() => void load()} disabled={busy}>Yenile</button>}/>
      {!requests.length && <p className="muted">Henüz istek yok.</p>}
      <ul className="change-request-list">
        {requests.map(request => <li key={request.id} className="change-request-card">
          <div className="change-request-title">
            <h3>{request.title}</h3>
            <span className="private-tag">{requestStatuses[request.status]}</span>
          </div>
          <small className="muted">{request.authorName} · <time dateTime={new Date(request.createdAt).toISOString()}>{dateFormat.format(request.createdAt)} TSİ</time></small>
          <p>{request.message}</p>
          {access === "owner" && request.status === "pending" && <div className="analysis-buttons">
            <button className="button primary" disabled={busy} onClick={() => decide(request.id, "approved")}>Onayla</button>
            <button className="button secondary" disabled={busy} onClick={() => decide(request.id, "declined")}>Reddet</button>
          </div>}
          {access === "owner" && request.status === "approved" && <>
            <ImplementationBrief request={request}/>
            <div><button className="button secondary" disabled={busy} onClick={() => decide(request.id, "applied")}>Yayına alındı olarak işaretle</button></div>
          </>}
        </li>)}
      </ul>
    </section>}
  </>;
}
