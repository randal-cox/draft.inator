// One registered scientific renderer. Source blocks carry data, never programs.
import {DEFAULTS,validate,mixture,simulatePoint} from './model.mjs';
import {plotRange} from './chart-ranges.mjs';
import {figureBlockRanges} from './audience-text.mjs';
export const FIGURE_DEFAULTS=Object.freeze({renderer:'contamination',src:'js:contamination',id:'figure-1',label:'fig:figure-1',alt:'Group comparison across incoming infiltration levels, with and without screening.',caption:'',credit:'',licence:'',source:'',align:'centre',width:'full',wrap:false,chart:'difference',settings:Object.freeze({...DEFAULTS})});
export const FIGURE_LIMITS=Object.freeze({blocks:4,records:100000000,levels:51});
const charts=new Set(['difference','pvalue','positive','negative']);
const textFields=new Set(['alt','caption','credit','licence','source']);
const metadata=new Set(['label','chart','alt','caption','credit','licence','source','align','width','wrap']);
const settingKeys=Object.keys(DEFAULTS);
// Draft Figure strings use backslash-escaped characters, rather than JSON
// control escapes. Escaping braces keeps the released editor's recognizer valid.
const quoteFigure=value=>'"'+value.replace(/["\\{}]/g,c=>'\\'+c)+'"';
function unquoteFigure(value){
  if(value.startsWith('"')){
    if(!/^"(?:\\.|[^"\\])*"$/.test(value))throw new Error('Close the quoted Figure text.');
    value=value.slice(1,-1);
  }
  return value.replace(/\\(.)/g,'$1');
}
export function validateFigureSpec(candidate={}){
  if(!candidate||typeof candidate!=='object'||Array.isArray(candidate))throw new Error('Supply a Figure specification.');
  for(const key of Object.keys(candidate))if(!['renderer','src','id','label','chart','alt','caption','credit','licence','source','align','width','wrap','settings'].includes(key))throw new Error('Unknown Figure field: '+key+'.');
  const spec={...FIGURE_DEFAULTS,...candidate,settings:{...DEFAULTS,...candidate.settings}};
  if(candidate.id!==undefined&&candidate.label===undefined)spec.label='fig:'+candidate.id;
  if(typeof spec.src!=='string')throw new Error('Supply the Figure source.');
  if(spec.src==='js:contamination')spec.renderer='contamination';
  else if(/^data:image\/(?:png|jpeg);base64,[a-z0-9+/=]+$/i.test(spec.src)&&spec.src.length<=400000)spec.renderer='image';
  else throw new Error('Choose js:contamination or an embedded PNG/JPEG image no larger than 400,000 source characters.');
  if(candidate.renderer!==undefined&&candidate.renderer!==spec.renderer)throw new Error('The Figure renderer must match its source.');
  if(spec.renderer==='image'&&candidate.alt===undefined)spec.alt='';
  if(spec.renderer==='image'&&candidate.label===undefined&&candidate.id===undefined)spec.label='';
  if(typeof spec.label!=='string'||!(spec.renderer==='image'&&spec.label===''||/^fig:[a-z0-9][a-z0-9_-]{0,63}$/.test(spec.label)))throw new Error('Figure labels start with fig: and contain up to 64 lowercase letters, digits, underscores or hyphens.');
  spec.id=spec.label?spec.label.slice(4):'image';
  if(candidate.id!==undefined&&candidate.id!==spec.id)throw new Error('The figure ID must match its label.');
  if(!['left','right','centre','wide','full'].includes(spec.align))throw new Error('Choose a supported Figure alignment.');
  if(!['third','half','two-thirds','full'].includes(spec.width))throw new Error('Choose a supported Figure width.');
  if(typeof spec.wrap!=='boolean')throw new Error('Figure wrap must be true or false.');
  for(const key of textFields)if(typeof spec[key]!=='string'||spec[key].length>2000||/[\r\n\t]/.test(spec[key]))throw new Error('Figure '+key+' must be one line of at most 2,000 text characters.');
  if(spec.renderer==='image'){
    if(candidate.chart!==undefined||candidate.settings&&Object.keys(candidate.settings).length)throw new Error('Image Figures do not have simulation chart parameters.');
    delete spec.chart;delete spec.settings;return spec;
  }
  if(!charts.has(spec.chart))throw new Error('Choose difference, pvalue, positive or negative for the figure chart.');
  if(candidate.settings!==undefined&&(!candidate.settings||typeof candidate.settings!=='object'||Array.isArray(candidate.settings)))throw new Error('Figure settings must be named numeric parameters.');
  for(const [key,value] of Object.entries(spec.settings))if(!settingKeys.includes(key)||typeof value!=='number'||!Number.isFinite(value))throw new Error('Figure settings accept only known finite numeric parameters: '+key+'.');
  validate(spec.settings);
  if(spec.settings.N*spec.settings.reps*FIGURE_LIMITS.levels>FIGURE_LIMITS.records)throw new Error('This figure exceeds the current run limit. Reduce N or samples per point.');
  return spec;
}
function splitOptions(body){
  const parts=[];let start=0,quoted=false,escaped=false;
  for(let i=0;i<body.length;i++){
    const c=body[i];
    if(escaped){escaped=false;continue;}
    if(c==='\\'){escaped=true;continue;}
    if(c==='"')quoted=!quoted;
    if(c==='|'&&!quoted){parts.push(body.slice(start,i).trim());start=i+1;}
  }
  if(quoted)throw new Error('Close the quoted text in the Figure block.');
  parts.push(body.slice(start).trim());return parts;
}
export function parseFigureBlocks(source){
  if(typeof source!=='string')throw new Error('Figure source must be text.');
  const result=[],ids=new Set();
  for(const {start,end} of figureBlockRanges(source)){
    if(end-start>440000)throw new Error('A Figure block is too long.');
    const raw=source.slice(start,end),parts=splitOptions(raw.slice(1,-1)),header=/^figure\s+([\s\S]+)$/.exec(parts.shift());
    if(!header)throw new Error('Start a Figure block with {figure followed by its source.');
    let src=unquoteFigure(header[1].trim());
    const candidate={src,settings:{}},seen=new Set();
    for(const part of parts){
      const field=/^([a-zA-Z][a-zA-Z0-9]*)\s*:\s*([\s\S]*)$/.exec(part);
      if(!field)throw new Error('Use named fields separated by | in a Figure block.');
      const [,key,value]=field;if(seen.has(key))throw new Error('Repeated Figure field: '+key+'.');seen.add(key);
      if(metadata.has(key)){
        if(textFields.has(key)){
          candidate[key]=unquoteFigure(value);
        }else{
          const option=unquoteFigure(value);
          if(key==='wrap'){if(!['yes','no'].includes(option))throw new Error('Use wrap:yes or wrap:no.');candidate.wrap=option==='yes';}
          else candidate[key]=option;
        }
      }else if(settingKeys.includes(key)){
        if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value))throw new Error('Use a finite number for figure parameter '+key+'.');
        candidate.settings[key]=Number(value);
      }else throw new Error('Unknown Figure field: '+key+'.');
    }
    const spec=validateFigureSpec(candidate);
    if(spec.label&&ids.has(spec.label))throw new Error('Each Figure needs a unique label: '+spec.label+'.');if(spec.label)ids.add(spec.label);
    result.push({start,end,raw,spec});
    if(result.length>FIGURE_LIMITS.blocks)throw new Error('Use at most '+FIGURE_LIMITS.blocks+' Figures in one document.');
  }
  return result;
}
export function serializeFigureBlock(candidate){
  const spec=validateFigureSpec(candidate);
  const options=[...(spec.label?['label:'+spec.label]:[]),...[...textFields].filter(key=>spec[key]!=='').map(key=>key+':'+quoteFigure(spec[key])),'align:'+spec.align,'width:'+spec.width,'wrap:'+(spec.wrap?'yes':'no')];
  if(spec.renderer==='contamination')options.push('chart:'+spec.chart,...settingKeys.map(key=>key+':'+spec.settings[key]));
  return '{figure '+spec.src+' | '+options.join(' | ')+'}';
}
export function figureData(candidate,{cache=new Map()}={}){
  const spec=validateFigureSpec(candidate),p=spec.settings;
  if(spec.renderer!=='contamination')throw new Error('This Figure is an image and has no simulation parameters.');
  const titles={difference:'Group difference',pvalue:'Two-sided Fisher p-value',positive:'Significant result: men > women',negative:'Significant result: women > men'};
  let points=[];
  if(spec.chart!=='difference'){
    const key=JSON.stringify(settingKeys.map(name=>p[name]));
    if(!cache.has(key)){
      const fisherCache=new Map(),computed=[];
      for(let i=0;i<FIGURE_LIMITS.levels;i++)computed.push(simulatePoint(p,i/50,fisherCache));
      cache.set(key,computed);while(cache.size>2)cache.delete(cache.keys().next().value);
    }
    points=structuredClone(cache.get(key));
  }
  const data=Array.from({length:FIGURE_LIMITS.levels},(_,i)=>{
    const f=i/50;
    if(spec.chart==='difference')return [f*100,...[false,true].map(screened=>{const delta=mixture(p,f,screened).delta;return delta===null?null:delta*100;})];
    return [f*100,...points[i].results.map(result=>spec.chart==='pvalue'?result.p:result[spec.chart])];
  });
  const plot={type:spec.chart,title:titles[spec.chart],x:[0,100],y:plotRange(spec.chart,data.flatMap(row=>row.slice(1))),data};
  return {spec,plot,points};
}
