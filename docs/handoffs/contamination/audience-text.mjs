// Audience wording is source text, selected before Markdown/citation rendering.
// Fenced and inline code remain literal examples rather than instructions.
function fenceEnd(source,start){
  const newline=source.indexOf('\n',start),line=source.slice(start,newline<0?source.length:newline);
  const opening=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if(!opening||opening[1][0]==='`'&&opening[2].includes('`'))return null;
  const closing=new RegExp('^ {0,3}'+opening[1][0]+'{'+opening[1].length+',}[ \\t]*\\r?$');
  let cursor=newline<0?source.length:newline+1;
  while(cursor<source.length){
    const next=source.indexOf('\n',cursor),end=next<0?source.length:next;
    if(closing.test(source.slice(cursor,end)))return next<0?end:end+1;
    cursor=next<0?source.length:next+1;
  }
  return source.length;
}
function codeSpanEnd(source,start){
  let end=start;while(source[end]==='`')end++;
  const length=end-start;let cursor=end;
  while(cursor<source.length){
    const next=source.indexOf('`',cursor);if(next<0)break;
    cursor=next;while(source[cursor]==='`')cursor++;
    if(cursor-next===length)return cursor;
  }
  return end; // An unmatched backtick run is ordinary Markdown text.
}
const audienceStart=(source,at)=>source.startsWith('{anonymous',at)&&!/\w/.test(source[at+10]||'');
function assertNoAudience(source,start,end,context){
  for(let cursor=start;cursor<end;cursor++){
    if(source[cursor]==='\\'){cursor++;continue;}
    if(audienceStart(source,cursor))throw new Error('Move audience wording outside the '+context+'; wrap the whole construct in an audience variant.');
  }
}
function authoringTagEnd(source,start){
  const tag=source.slice(start).match(/^\{(figure|cite|ref)(?=\s|\})/);if(!tag)return null;
  let quoted=false,escaped=false;
  for(let cursor=start+tag[0].length;cursor<source.length;cursor++){
    const character=source[cursor];
    if(escaped){escaped=false;continue;}
    if(character==='\\'){escaped=true;continue;}
    if(character==='"'){quoted=!quoted;continue;}
    if(character==='}'&&!quoted){assertNoAudience(source,start,cursor+1,tag[1]+' tag');return cursor+1;}
    if(character==='{'&&!quoted){assertNoAudience(source,start,cursor+1,tag[1]+' tag');throw new Error('Close the '+tag[1]+' tag before starting another authoring block.');}
  }
  throw new Error('Close the '+tag[1]+' tag and any quoted fields before continuing.');
}
function mathEnd(source,start){
  // Same inline/display delimiter rules as the vendored draft findTeX scanner.
  const display=source.startsWith('$$',start),match=source.slice(start).match(display?/^\$\$([\s\S]+?)\$\$[ \t]*(?:\{#[a-z][a-z0-9]*:[a-z0-9][a-z0-9_-]*\})?/:/^\$(?![\s$])((?:[^$\n\\]|\\[^\n])+?)(?<![\s\\])\$(?!\d)/);
  if(!match||display&&/\n[ \t]*\n/.test(match[1])||!display&&source[start-1]==='$')return null;
  return start+match[0].length;
}

export function audienceBlocks(source,{figureRanges}={}){
  if(typeof source!=='string')throw new TypeError('Audience source must be text.');
  const blocks=[];let index=0;
  while(index<source.length){
    if(index===0||source[index-1]==='\n'){const end=fenceEnd(source,index);if(end!==null){index=end;continue;}}
    if(source[index]==='\\'){index+=2;continue;}
    if(source.startsWith('<!--',index)){
      const close=source.indexOf('-->',index+4),end=close<0?source.length:close+3;
      assertNoAudience(source,index,end,'comment');index=end;continue;
    }
    if(source[index]==='$'){
      const end=mathEnd(source,index);if(end!==null){assertNoAudience(source,index,end,'equation');index=end;continue;}
    }
    if(source[index]==='{'){
      if(/^\{js_figure(?=\s|\})/.test(source.slice(index)))throw new Error('Use the shared Figure block: {figure js:contamination | ...}.');
      const end=authoringTagEnd(source,index);
      if(end!==null){if(figureRanges&&/^\{figure(?=\s|\})/.test(source.slice(index)))figureRanges.push({start:index,end});index=end;continue;}
    }
    if(source[index]==='`'){index=codeSpanEnd(source,index);continue;}
    if(!audienceStart(source,index)){index++;continue;}
    // Consume both JSON fields as one opaque unit. Their backticks never
    // establish Markdown code spans or fences in the surrounding source.
    const start=index;let cursor=start+10;const values={},fields={};
    const fail=message=>{const line=source.slice(0,start).split('\n').length;throw new Error('Audience wording at line '+line+': '+message);};
    const space=()=>{while(/\s/.test(source[cursor]||'')&&cursor<source.length)cursor++;};
    if(!/\s/.test(source[cursor]||''))fail('Use {anonymous public:"..." | review:"..."}.');
    for(;;){
      space();const key=source.slice(cursor).match(/^[a-zA-Z][\w-]*/)?.[0];
      if(key!=='public'&&key!=='review')fail('Use exactly the public and review fields.');
      if(Object.hasOwn(values,key))fail('Use each audience field once.');
      cursor+=key.length;space();if(source[cursor++]!==':')fail('Put a colon after each audience field.');
      space();if(source[cursor]!=='"')fail('Put each wording in a JSON-quoted string.');
      const quoted=cursor++;let escaped=false,closed=false;
      for(;cursor<source.length;cursor++){
        const character=source[cursor];
        if(!escaped&&character==='"'){cursor++;closed=true;break;}
        if(!escaped&&character==='\\')escaped=true;else escaped=false;
      }
      if(!closed)fail('Close each quoted wording and the audience block.');
      try{values[key]=JSON.parse(source.slice(quoted,cursor));}catch{fail('Use valid JSON strings; write paragraph breaks as \\n.');}
      fields[key]={start:quoted,end:cursor};
      if(/\{anonymous\b/.test(values[key]))fail('Audience blocks cannot be nested.');
      space();if(source[cursor]==='|'){cursor++;continue;}
      if(source[cursor]!=='}')fail('Separate the fields with | and close the block with }.');
      cursor++;break;
    }
    if(!Object.hasOwn(values,'public')||!Object.hasOwn(values,'review'))fail('Supply both public and review wording.');
    blocks.push({start,end:cursor,values,fields});index=cursor;
  }
  return blocks;
}

export function figureBlockRanges(source){
  const figureRanges=[];audienceBlocks(source,{figureRanges});return figureRanges;
}

export function selectAudience(source,audience='public'){
  const blocks=audienceBlocks(source);
  if(audience!=='public'&&audience!=='review')throw new TypeError('Choose the public or review audience.');
  let result=source;for(const block of blocks.reverse())result=result.slice(0,block.start)+block.values[audience]+result.slice(block.end);return result;
}
