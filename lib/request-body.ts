export type LimitedBody={kind:"ready";text:string}|{kind:"oversized"}|{kind:"unreadable"};

/** Bound memory before decoding or parsing an incoming JSON body. Content-Length
 * can be missing or inaccurate, so every streamed byte is checked as well. */
export async function readLimitedBody(request:Request,maxBytes:number):Promise<LimitedBody>{
  const length=Number(request.headers.get("content-length"));
  if(Number.isFinite(length)&&length>maxBytes)return {kind:"oversized"};
  if(!request.body)return {kind:"ready",text:""};
  const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0,text="";
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)return {kind:"ready",text:text+decoder.decode()};
      bytes+=value.byteLength;
      if(bytes>maxBytes){await reader.cancel();return {kind:"oversized"};}
      text+=decoder.decode(value,{stream:true});
    }
  }catch{try{await reader.cancel();}catch{}return {kind:"unreadable"};}
  finally{reader.releaseLock();}
}
