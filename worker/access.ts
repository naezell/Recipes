import type { D1Database } from '@cloudflare/workers-types'
import {
  generateRegistrationOptions, generateAuthenticationOptions, verifyRegistrationResponse, verifyAuthenticationResponse,
  type RegistrationResponseJSON, type AuthenticationResponseJSON,
} from '@simplewebauthn/server'
import { cookie, digest, matches, ownerToken, randomToken, rateLimit, sessionHash, sessionSeconds } from './auth'
import { HttpError, json, readJson } from './http'

const giftId = 'christmas-2026'
const expired = () => new HttpError(410,'This gift has already been opened, expired or been revoked. Sign in with a passkey or the cookbook passphrase.')
const failed = () => new HttpError(400,'Passkey verification did not finish. Try again or use the cookbook passphrase.')
const sessionResponse = (token:string) => json({signedIn:true},200,{'Set-Cookie':cookie(token,sessionSeconds)})

export async function access(request: Request, db: D1Database, key?: string) {
  if (!key || key.length < 24) throw new HttpError(503,'Sign-in is unavailable.')
  const {pathname,origin,hostname}=new URL(request.url)
  const route=pathname.slice('/api/access/'.length)
  if (origin!=='https://joyencore.com' && origin!=='https://recipe-box.vvgdg8b5dc.workers.dev' && !['127.0.0.1','localhost'].includes(hostname)) throw failed()
  const now=Date.now()
  const scope=await digest('passkeys:'+key)
  const hash=await sessionHash(ownerToken(request) ?? '',key)
  const owner=await db.prepare(`SELECT s.expires_at AS expires, a.gift AS gift FROM owner_sessions s
    LEFT JOIN access_sessions a ON a.session=s.token_hash WHERE s.token_hash=? AND s.expires_at>?`)
    .bind(hash,now).first<{expires:number;gift:string|null}>()
  if (route==='settings' && request.method==='GET' && owner) {
    const [gift,keys]=await db.batch([
      db.prepare('SELECT expires,claimed,revoked FROM gift_access WHERE id=?').bind(giftId),
      db.prepare('SELECT id,label,created FROM cookbook_passkeys WHERE key_scope=? ORDER BY created DESC').bind(scope),
    ])
    return json({gift:gift.results[0],keys:keys.results})
  }
  if(request.method!=='POST') throw new HttpError(404,'Page not found.')
  const address=request.headers.get('CF-Connecting-IP') ?? 'local'
  await rateLimit(db,'access:'+address,45,300000)
  const body=await readJson(request,64000)
  if(route==='open'){
    if(typeof body.code!=='string'||!/^[a-f0-9]{64}$/.test(body.code)) throw expired()
    const token=randomToken()
    const next=await sessionHash(token,key)
    // Only the request that consumes the unclaimed code can insert a session.
    const results=await db.batch([
      db.prepare('UPDATE gift_access SET claimed=?,claim_session=? WHERE id=? AND token_hash=? AND claimed IS NULL AND revoked IS NULL AND expires>?')
        .bind(now,next,giftId,await digest(body.code),now),
      db.prepare('INSERT INTO owner_sessions SELECT ?,? FROM gift_access WHERE id=? AND claim_session=?').bind(next,now+sessionSeconds*1000,giftId,next),
      db.prepare('INSERT INTO access_sessions(session,gift) SELECT ?,? FROM owner_sessions WHERE token_hash=?').bind(next,giftId,next),
    ])
    if(!results[2].meta.changes) throw expired()
    return sessionResponse(token)
  }
  if(route==='revoke' && owner){
    await rateLimit(db,'manage:'+address,8,600000)
    await rateLimit(db,'manage-global',50,600000)
    if(typeof body.passphrase!=='string'||!await matches(body.passphrase,key)) throw new HttpError(403,'Check the cookbook passphrase.')
    if(body.gift===true){
      await db.batch([
        db.prepare('UPDATE gift_access SET revoked=? WHERE id=?').bind(now,giftId),
        db.prepare('DELETE FROM owner_sessions WHERE token_hash IN (SELECT session FROM access_sessions WHERE gift=?)').bind(giftId),
        db.prepare('DELETE FROM cookbook_passkeys WHERE gift=?').bind(giftId),
      ])
    }else if(typeof body.id==='string'){
      await db.batch([
        db.prepare('DELETE FROM owner_sessions WHERE token_hash IN (SELECT session FROM access_sessions WHERE credential=?)').bind(body.id),
        db.prepare('DELETE FROM cookbook_passkeys WHERE id=?').bind(body.id),
      ])
    }else throw failed()
    return json({ok:true})
  }
  const register=route.startsWith('register/')
  if(!register && !route.startsWith('login/')) throw failed()
  if(register && (!owner || owner.expires < now+sessionSeconds*1000-900000))
    throw new HttpError(401,'For security, sign out and sign in again before adding a passkey.')
  const binding=register?hash:''
  const purpose=register?'register':'login'
  if(route===purpose+'/start'){
    const options=register ? await generateRegistrationOptions({
      rpName:'Abby’s Recipes',rpID:hostname,userName:'Family cookbook',
      userID:new TextEncoder().encode(scope.slice(0,32)),
      supportedAlgorithmIDs:[-7,-257],
      authenticatorSelection:{residentKey:'required',userVerification:'required',authenticatorAttachment:'platform'},
      excludeCredentials:(await db.prepare('SELECT id FROM cookbook_passkeys WHERE key_scope=?').bind(scope).all<{id:string}>()).results,
    }) : await generateAuthenticationOptions({rpID:hostname,userVerification:'required'})
    const ticket=randomToken()
    await db.batch([
      db.prepare('DELETE FROM passkey_challenges WHERE expires<=?').bind(now),
      db.prepare('INSERT INTO passkey_challenges VALUES(?,?,?,?,?)').bind(await digest(ticket),options.challenge,purpose,now+180000,binding),
    ])
    return json(options,200,{'Set-Cookie':'__Host-recipe_challenge='+ticket+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=180'})
  }
  const ticket=request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-recipe_challenge=([a-f0-9]{64})(?=;|$)/)?.[1]
  if(!ticket || route!==purpose+'/finish') throw failed()
  const challenge=await db.prepare('DELETE FROM passkey_challenges WHERE ticket=? AND expires>? AND purpose=? AND session=? RETURNING challenge')
    .bind(await digest(ticket),now,purpose,binding).first<string>('challenge')
  if(!challenge) throw failed()
  const expected={expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:hostname,requireUserVerification:true}
  if(register && owner){
    const result=await verifyRegistrationResponse({...expected,response:body.response as RegistrationResponseJSON,supportedAlgorithmIDs:[-7,-257]}).catch(()=>null)
    if(!result?.verified) throw failed()
    const cred=result.registrationInfo.credential
    const label=String(body.label||'My device').trim().slice(0,48) || 'My device'
    const write=await db.prepare(`INSERT INTO cookbook_passkeys(id,public_key,counter,label,created,key_scope,gift)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM owner_sessions WHERE token_hash=? AND expires_at>?)`)
      .bind(cred.id,cred.publicKey,cred.counter,label,now,scope,owner.gift,hash,Date.now()).run()
    if(!write.meta.changes) throw failed()
    return json({registered:true})
  }
  const response=body.response as AuthenticationResponseJSON
  if(typeof response?.id!=='string') throw failed()
  const row=await db.prepare('SELECT public_key,counter FROM cookbook_passkeys WHERE id=? AND key_scope=?')
    .bind(response.id,scope).first<{public_key:number[];counter:number}>()
  if(!row) throw failed()
  const result=await verifyAuthenticationResponse({...expected,response,
    credential:{id:response.id,publicKey:Uint8Array.from(row.public_key),counter:row.counter}}).catch(()=>null)
  if(!result?.verified) throw failed()
  const token=randomToken()
  const next=await sessionHash(token,key)
  const writes=await db.batch([
    db.prepare('UPDATE cookbook_passkeys SET counter=?,last_session=? WHERE id=? AND key_scope=? AND counter=?')
      .bind(result.authenticationInfo.newCounter,next,response.id,scope,row.counter),
    db.prepare('INSERT INTO owner_sessions SELECT ?,? FROM cookbook_passkeys WHERE id=? AND last_session=?').bind(next,now+sessionSeconds*1000,response.id,next),
    db.prepare('INSERT INTO access_sessions SELECT ?,gift,id FROM cookbook_passkeys WHERE id=? AND last_session=?').bind(next,response.id,next),
  ])
  if(!writes[2].meta.changes) throw failed()
  return sessionResponse(token)
}
