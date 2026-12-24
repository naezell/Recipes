// Local only. Keep photos out of localStorage and never save draft data to the server.
let connection: Promise<IDBDatabase> | undefined
function connect() {
  return connection ??= new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('cookbook-drafts',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('drafts')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
  })
}
export async function readDraft<T>(key:string) {
  const db=await connect()
  return new Promise<T|undefined>((resolve,reject)=>{
    const request=db.transaction('drafts').objectStore('drafts').get(key)
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
export async function writeDraft(key:string,value?:unknown) {
  const db=await connect()
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('drafts','readwrite')
    const store=tx.objectStore('drafts')
    if(value===undefined) store.delete(key)
    else store.put(value,key)
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
  })
}
