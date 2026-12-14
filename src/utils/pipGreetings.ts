// All greetings are local, free and independent of the model provider.
const greeting=(text: string,action: string | null,to: string | null)=>({text,action,to});
export const GREETINGS={
 morning:[
 greeting("Good morning, traveler! Ready to begin a new journey today?",'Things to do','/attractions'),
 greeting("Rise and shine, traveler! Where shall we go today?",'Explore nearby','/attractions'),
 greeting("Morning, traveler! Coffee, pancakes, or a little adventure?","Find a bite","/attractions?view=food"),
 greeting("Good morning, traveler! A new day, a new journey. Shall we find somewhere lovely to visit?",'My trip','/trip'),
 greeting("Good morning, traveler! Shall we check the weather for your next journey?",'Check the weather','/weather')],
 lunch:[
 greeting("Happy lunchtime, traveler! Have you had something delicious yet?",'Find lunch','/attractions?view=food'),
 greeting("Little lunch break? Your adventures deserve a tasty pit stop.",'Explore food','/attractions?view=food'),
 greeting("Hello, sunshine! How about a cozy café and a little afternoon adventure?",'Find a café','/attractions?view=food'),
 greeting("Any fun plans for the rest of today? Let’s find a little inspiration.",'Explore nearby','/attractions')],
 afternoon:[
 greeting("Good afternoon, traveler! Time for a little break or another adventure?",'Find a treat','/attractions?view=food'),
 greeting("Hey, traveler! What little wonder shall we discover next?",'Things to do','/attractions'),
 greeting("Tea break? Take a moment to enjoy the little things. ♡",'Find a café','/attractions?view=food'),
 greeting("Still up for an adventure? Let’s see what’s happening nearby.",'Find events','/events')],
 dinner:[
 greeting("Good evening, traveler! Have you had dinner yet? Let’s find something delicious.",'Find dinner','/attractions?view=food'),
 greeting("The evening is here! A cozy meal or a little sunset adventure?",'Explore food','/attractions?view=food'),
 greeting("How was your day, traveler? Any new adventures you’d like to dream up?",'My trip','/trip'),
 greeting("Dinner first, adventures second? Let’s find something tasty.",'Find dinner','/attractions?view=food')],
 night:[
 greeting("Good evening, traveler! Out for a little stroll? Check the weather and your way back first.",'Check the weather','/weather'),
 greeting("Time to unwind. Shall we save a little adventure for tomorrow?",'My trip','/trip'),
 greeting("The stars are out! Hope you found something lovely today. ♡",'My trip','/trip'),
 greeting("Out exploring tonight? Stick to well-lit places and plan a safe journey back.",'Explore your plans','/trip')],
 late:[
 greeting("It’s getting late, little traveler. If you’re out, please travel safely and head home when you can.",'My trip','/trip'),
 greeting("The moon is on duty! Take care, get some rest, and enjoy tomorrow’s adventures.",null,null),
 greeting("Sleep well when you’re ready. Here’s to another lovely adventure tomorrow. ♡",null,null),
 greeting("Still awake, traveler? Rest well for tomorrow’s journey.",null,null)]
};
export function greetingPeriod(hour: number){return hour>=5&&hour<11?'morning':hour>=11&&hour<14?'lunch':hour>=14&&hour<17?'afternoon':hour>=17&&hour<21?'dinner':hour>=21&&hour<23?'night':'late';}
export function greetingFor(date=new Date(),index=0){const period=greetingPeriod(date.getHours()),list=GREETINGS[period];return {...list[((index%list.length)+list.length)%list.length],period};}
export const GREETING_GAP=5*60*1000;
export const GREETING_DURATION=12000;
export function bubblePosition(rect: Pick<DOMRect,'left'|'top'|'bottom'|'width'>,viewport: {width: number; height: number},width: number,height: number,margin=10){
 const maxX=Math.max(margin,viewport.width-width-margin),maxY=Math.max(margin,viewport.height-height-margin);
 const above=rect.top-height-12,below=rect.bottom+12;
 return {x:Math.max(margin,Math.min(maxX,rect.left+rect.width/2-width/2)),y:Math.max(margin,Math.min(maxY,above>=margin?above:below<=maxY?below:rect.top))};
}
