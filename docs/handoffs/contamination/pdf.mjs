import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
const execute=promisify(execFile);
const candidates=()=>[process.env.WRITING_DESK_CHROMIUM,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser',
  process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe'),
  process.env.PROGRAMFILES&&path.join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe')].filter(Boolean);
async function executable(){for(const filename of candidates()){try{await fs.access(filename,fs.constants.X_OK);return filename;}catch{}}return null;}
export async function pdfCapability(){return await executable()?{available:true,engine:'Local Chrome/Chromium'}:{available:false,reason:'Print / PDF is available in your browser. Direct download also needs a local Chrome or Chromium installation.'};}
export async function createPDF(html){
  if(typeof html!=='string'||!html.includes('<!doctype html>'))throw new Error('The letter could not be prepared for PDF.');
  const browser=await executable();if(!browser)throw new Error('Use Print / PDF, or install Chrome/Chromium for direct download.');
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'writing-desk-pdf-'));
  let processResult,failure;
  try{
    const input=path.join(directory,'letter.html'),output=path.join(directory,'letter.pdf');
    const policy="default-src 'none'; script-src 'none'; style-src 'unsafe-inline' data:; img-src data:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
    // Equations and citations are already static markup. The PDF needs none of
    // the reader's interactive inspector or service-preference controls.
    const prepared=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'').replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="'+policy+'"><style>@page{size:Letter;margin:.75in}p{orphans:3;widows:3}h1,h2,h3{break-after:avoid}.di-equation{break-inside:avoid}[data-citation-part~="note-actions"],[data-citation-part~="access-help"]{display:none!important}</style>');
    await fs.writeFile(input,prepared,{mode:0o600});
    const args=['--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-sync','--disable-background-networking','--disable-component-update','--disable-breakpad','--no-pdf-header-footer','--print-to-pdf='+output,'--user-data-dir='+path.join(directory,'profile'),'--timeout=10000','--virtual-time-budget=1500',pathToFileURL(input).href];
    if(process.env.CI==='true')args.unshift('--no-sandbox');
    processResult=await execute(browser,args,{timeout:30000,maxBuffer:65536,windowsHide:true});
    const buffer=await fs.readFile(output);if(!buffer.subarray(0,5).equals(Buffer.from('%PDF-')))throw new Error('Invalid PDF');return buffer;
  }catch(cause){
    const error=new Error('The PDF could not be created. Try Print / PDF instead.',{cause});
    // Chrome can exit successfully without writing a PDF. Retain its output for
    // callers' internal diagnostics in that case too; the HTTP API redacts it.
    if(processResult){error.stdout=processResult.stdout;error.stderr=processResult.stderr;}
    error.executable=browser;failure=error;
    throw error;
  }
  finally{
    try{await fs.rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
    catch(cause){
      // A late profile write can race directory removal. Keep a failed export's
      // original diagnostic if bounded cleanup also fails.
      if(failure)failure.cleanupCause=cause;
      else throw new Error('The PDF could not be created. Try Print / PDF instead.',{cause});
    }
  }
}
