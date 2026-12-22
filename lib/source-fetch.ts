import {readStoredSource,SourceReadError,validSourcePath} from "./source-store";
/** Server-only fetch adapter for fixture endpoints; never persist arbitrary URLs. */
export function storedFixtureFetch(request:typeof fetch=fetch):typeof fetch {
 return async(input,init)=>{
  const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);
  const base="https://site.api.espn.com/apis/site/v2/sports/soccer/";
  if(!url.href.startsWith(base))return request(input,init);
  const path=url.href.slice(base.length);if(!validSourcePath(path))return request(input,init);
  try {
   const result=await readStoredSource(path,300000,false,async()=>{
   const response=await request(input,init);
   if(!response.ok){try{await response.body?.cancel();}catch{}throw new SourceReadError("http",response.status);}
   try{
    const text=await response.text();if(text.length>8000000)throw new SourceReadError("invalid-response");
    const data=JSON.parse(text);if(!data||!Array.isArray(data.events))throw new SourceReadError("invalid-response");return data;
   }catch(error){if(error instanceof Error&&["TimeoutError","AbortError"].includes(error.name))throw error;throw new SourceReadError("invalid-response");}
   });
   return Response.json(result.data);
  }catch(error){
   if(error instanceof SourceReadError&&error.reason==="http"&&error.status!==undefined&&error.status>=400&&error.status<=599){
    return new Response(null,{status:error.status});
   }
   throw error;
  }
 };
}
