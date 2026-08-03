"use client";
export type TxState="idle"|"signing"|"confirming"|"success"|"error";
export function TransactionStatus({state,success="Transaction confirmed",error,onClose}:{state:TxState;success?:string;error?:string;onClose?():void}) {
  if(state==="idle") return null;
  const title={signing:"Approve in your wallet",confirming:"Confirming on Solana",success,error:"Something went wrong"}[state];
  return <div className={`tx ${state}`} role="status"><span className="tx-icon">{state==="success"?"✓":state==="error"?"!":""}</span><div><strong>{title}</strong><small>{state==="signing"?"Review the instruction before signing.":state==="confirming"?"This usually takes a few seconds.":state==="success"?success:error}</small></div>{(state==="success"||state==="error")&&<button onClick={onClose} aria-label="Dismiss">×</button>}</div>;
}
