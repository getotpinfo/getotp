import pg from 'pg';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
const { Pool } = pg;
function key(raw, name) { if (!raw) throw new Error(`${name} is required`); const k = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw,'hex') : Buffer.from(raw,'base64'); if(k.length!==32) throw new Error(`${name} must encode 32 bytes`); return k; }
function decrypt(value, previous, current) { const [v,iv,tag,data]=value.split(':'); const k=v==='v1'||v==='v2'?previous:v==='v3'?current:null; if(!k||!iv||!tag||!data) throw new Error('Unsupported encrypted field'); const d=createDecipheriv('aes-256-gcm',k,Buffer.from(iv,'base64url')); d.setAuthTag(Buffer.from(tag,'base64url')); return Buffer.concat([d.update(Buffer.from(data,'base64url')),d.final()]).toString('utf8'); }
function encrypt(value, current) { const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',current,iv), data=Buffer.concat([c.update(value,'utf8'),c.final()]); return `v3:${iv.toString('base64url')}:${c.getAuthTag().toString('base64url')}:${data.toString('base64url')}`; }
if(!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const previous=key(process.env.ENCRYPTION_KEY_PREVIOUS,'ENCRYPTION_KEY_PREVIOUS'), current=key(process.env.ENCRYPTION_KEY,'ENCRYPTION_KEY');
if(previous.equals(current)) throw new Error('Current and previous keys must differ');
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='disable'?false:{rejectUnauthorized:true}});
try { const client=await pool.connect(); try { await client.query('BEGIN'); let updated=0;
  for (const [table,column] of [['orders','phone_number_ciphertext'],['sms_messages','message_body_ciphertext']]) {
    const rows=await client.query(`SELECT id, ${column} AS value FROM ${table} WHERE ${column} IS NOT NULL FOR UPDATE`);
    for(const row of rows.rows){ if(row.value.startsWith('v3:')) continue; const value=encrypt(decrypt(row.value,previous,current),current); await client.query(`UPDATE ${table} SET ${column}=$2 WHERE id=$1`,[row.id,value]); updated++; }
  }
  await client.query('COMMIT'); console.log(`Rotated ${updated} encrypted fields. Keep ENCRYPTION_KEY_PREVIOUS configured until backup/restore validation is complete.`);
 } catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;} finally{client.release();} } finally {await pool.end();}
