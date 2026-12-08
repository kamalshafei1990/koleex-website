import { createHmac } from "node:crypto";

/** Called on the server after the Hub read (and preview-ticket validation).
 * Ordinary links carry no secret; Hub rechecks the live publication on every read.
 * Draft links are individually signed, expire with the ten-minute preview window,
 * and cannot grant access to a different asset.
 */
export function resolveAssetLinks<T>(value:T,hubOrigin:string,key:string,draft=false,now=Date.now(),previewExpiry?:number):T {
  function visit(v:unknown,field=""):unknown {
    if(["url","fileUrl","coverUrl","logoUrl"].includes(field)&&typeof v==="string"&&/^asset:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)) {
      const id=v.slice(6),url=new URL("/api/website/media",hubOrigin);url.searchParams.set("asset",id);
      if(draft){
        const exp=Math.min(Math.floor(now/1000)+600,previewExpiry??Infinity);
        url.searchParams.set("exp",String(exp));
        url.searchParams.set("sig",createHmac("sha256",key).update(`asset-preview-v1:${id}:${exp}`).digest("hex"));
      }
      return url.toString();
    }
    if(Array.isArray(v))return v.map(item=>visit(item));
    if(v&&typeof v==="object")return Object.fromEntries(Object.entries(v).map(([k,item])=>[k,visit(item,k)]));
    return v;
  }
  return visit(value) as T;
}
