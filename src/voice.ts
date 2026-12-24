const words='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const tens='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
function number(text:string){
  if(/^\d{1,4}$/.test(text))return Number(text)
  if(text==='a'||text==='an')return 1
  if(words.includes(text))return words.indexOf(text)
  const [ten,unit,extra]=text.split(' ')
  if(extra||tens.indexOf(ten)<2||unit && !words.slice(1,10).includes(unit))return 0
  return tens.indexOf(ten)*10+(unit?words.indexOf(unit):0)
}
export function command(transcript:string){
  const value=transcript.toLowerCase().trim().replace(/[.?!,]+$/,'').replace(/-/g,' ').replace(/\s+/g,' ').replace(/^please /,'')
  if(/^(next|next step|go forward)$/.test(value))return 'next'
  if(/^(previous|previous step|go back|back)$/.test(value))return 'back'
  if(/^(repeat|repeat step|repeat that)$/.test(value))return 'repeat'
  if(/^(stop listening|turn off voice)$/.test(value))return 'stop'
  if(/^(?:start|set) (?:a |the )?timer$/.test(value))return 'timer'
  const match=value.match(/^(?:(?:start|set) (?:a |the )?)?(?:timer (?:for )?)?([a-z0-9 ]{1,25}) (seconds?|minutes?|hours?)(?: timer)?$/)
  if(!match || !value.includes('timer'))return
  const amount=number(match[1])
  const seconds=amount*(match[2][0]==='h'?3600:match[2][0]==='m'?60:1)
  if(seconds>0 && seconds<=86400)return {seconds,label:amount+' '+match[2]}
}
