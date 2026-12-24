import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {HttpError,badInput} from '../errors.js';
import {config} from '../config.js';
import {scan} from '../models/business/documents.js';
import * as v from '../validation.js';

export const maxBytes=8*1024*1024;
export const maxDocuments=50;
const root=fileURLToPath(new URL('../../',import.meta.url));
const runtime=fileURLToPath(new URL('../../.brain-cache/python',import.meta.url));
const messages={
  INVALID_DOCUMENT:'This file could not be read. Check the format or export a fresh copy.',
  UNSUPPORTED_TYPE:'Choose a PDF, DOCX, XLSX, CSV or TXT file.',
  UNSAFE_DOCUMENT:'Remove macros, external references or active content and try again.',
  ENCRYPTED_DOCUMENT:'Export an unlocked copy of the document first.',
  DOCUMENT_TOO_LARGE:'Split this document into smaller files and try again.',
  NO_EXTRACTABLE_TEXT:'No readable text found. Use a searchable document or run OCR first.'
};
const failed=code=>new HttpError(422,code,messages[code]);
const unavailable=()=>new HttpError(503,'DOCUMENT_READER_UNAVAILABLE','The document reader is unavailable. No file was stored.');

export function decodeSource(input) {
  v.body(input,['name','category','content']);
  const name=v.text(input.name,'file name',180);
  if(/[\\/\u202a-\u202e\u2066-\u2069]/u.test(name))throw badInput('Choose a file name without a path.');
  const category=v.choice(input.category,['manual','datasheet','installation','standard','other'],'document category');
  const format=name.match(/^.+\.(pdf|docx|xlsx|csv|txt)$/i)?.[1].toLowerCase();
  if(!format)throw failed('UNSUPPORTED_TYPE');
  if(typeof input.content!=='string'||!input.content||input.content.length>Math.ceil(maxBytes/3)*4)
    throw badInput('Choose a non-empty document up to 8 MB.');
  const bytes=Buffer.from(input.content,'base64');
  if(bytes.length>maxBytes||bytes.toString('base64')!==input.content)throw badInput('Invalid file encoding or size.');
  return {name,category,format,bytes,sha256:createHash('sha256').update(bytes).digest('hex')};
}

// No raw file download or original storage. The deployed service and any
// configured environment require the existing approved scanner.
function localTextImport(req){
  const loopback=host=>['localhost','127.0.0.1','[::1]','::1','::ffff:127.0.0.1'].includes(host);
  return ['test','development'].includes(process.env.NODE_ENV)&&!config.production&&
    !config.fileScanUrl&&!config.fileScanKey&&loopback(new URL(config.origin).hostname)&&
    loopback(new URL(config.databaseUrl).hostname)&&loopback(req.socket.remoteAddress);
}

let readers=0;
export async function readSource(req,file){
  if(readers>=2)throw new HttpError(429,'DOCUMENT_READER_BUSY','The document reader is busy. Try again shortly.',5);
  readers++;
  try{
    if(!localTextImport(req))await scan(file);
    return await new Promise((resolve,reject)=>{
      const reader=spawn(process.env.UMMUKULSU_PYTHON||'python3',['-B','-s','-m','brain.document_worker',file.format],{
        cwd:root,stdio:['pipe','pipe','ignore'],windowsHide:true,timeout:10000,killSignal:'SIGKILL',
        env:{PATH:process.env.PATH,SYSTEMROOT:process.env.SYSTEMROOT,PYTHONPATH:runtime,PYTHONUTF8:'1',LANG:'C.UTF-8'}
      });
      const chunks=[];
      let size=0;
      reader.on('error',()=>reject(unavailable()));
      reader.stdin.on('error',()=>{}); // close reports an early parser exit
      reader.stdout.on('error',()=>reject(unavailable()));
      reader.stdout.on('data',chunk=>{
        size+=chunk.length;
        if(size>8*1024*1024)reader.kill('SIGKILL');
        else chunks.push(chunk);
      });
      reader.on('close',(code,signal)=>{
        if(signal)return reject(failed('DOCUMENT_TOO_LARGE'));
        if(code!==0)return reject(unavailable());
        try{
          const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if(Object.hasOwn(messages,result.error))return reject(failed(result.error));
          const rows=result.sections;
          if(!Array.isArray(rows)||!rows.length||rows.length>25000||
             rows.some(r=>typeof r.location!=='string'||typeof r.text!=='string'||!r.text.trim()))
            return reject(failed('INVALID_DOCUMENT'));
          resolve(rows);
        }catch{reject(unavailable());}
      });
      reader.stdin.end(file.bytes);
    });
  }finally{readers--;}
}
