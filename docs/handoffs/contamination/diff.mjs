// Read-only line comparison. Large inputs use a bounded changed-region fallback.
export function lineDiff(before,after,{maxCells=400000}={}){
  const oldLines=String(before).split('\n'),newLines=String(after).split('\n');
  let prefix=0;while(prefix<oldLines.length&&prefix<newLines.length&&oldLines[prefix]===newLines[prefix])prefix++;
  let suffix=0;while(suffix<oldLines.length-prefix&&suffix<newLines.length-prefix&&oldLines[oldLines.length-1-suffix]===newLines[newLines.length-1-suffix])suffix++;
  const oldPart=oldLines.slice(prefix,oldLines.length-suffix),newPart=newLines.slice(prefix,newLines.length-suffix),rows=[];
  const push=(kind,line)=>rows.push({kind,line});
  oldLines.slice(0,prefix).forEach(line=>push('same',line));
  let simplified=false;
  if((oldPart.length+1)*(newPart.length+1)>maxCells){simplified=true;oldPart.forEach(line=>push('remove',line));newPart.forEach(line=>push('add',line));}
  else{
    const width=newPart.length+1,table=new Uint32Array((oldPart.length+1)*width);
    for(let i=oldPart.length-1;i>=0;i--)for(let j=newPart.length-1;j>=0;j--)table[i*width+j]=oldPart[i]===newPart[j]?table[(i+1)*width+j+1]+1:Math.max(table[(i+1)*width+j],table[i*width+j+1]);
    let i=0,j=0;while(i<oldPart.length||j<newPart.length){
      if(i<oldPart.length&&j<newPart.length&&oldPart[i]===newPart[j]){push('same',oldPart[i]);i++;j++;}
      else if(i<oldPart.length&&(j===newPart.length||table[(i+1)*width+j]>=table[i*width+j+1]))push('remove',oldPart[i++]);
      else push('add',newPart[j++]);
    }
  }
  oldLines.slice(oldLines.length-suffix).forEach(line=>push('same',line));
  return {rows,added:rows.filter(row=>row.kind==='add').length,removed:rows.filter(row=>row.kind==='remove').length,simplified};
}
