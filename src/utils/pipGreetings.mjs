// All greetings are local, free and independent of the model provider.
const greeting=(text,action,to)=>({text,action,to});
export const GREETINGS={
 morning:[
 greeting("Good morning, sunshine! A brand-new adventure awaits. What sounds good for breakfast?",'Find breakfast','/maps'),
 greeting("Rise and shine! Did I make a cameo in your dreams? Let’s find somewhere lovely to explore.",'Explore nearby','/attractions'),
 greeting("Morning, traveler! Coffee, pancakes, or a little adventure?","Find a bite","/maps"),
 greeting("Hello, sleepyhead! Today is a fresh page. Shall we make a little plan?",'Plan my day','/trip'),
 greeting("The world is waking up. Shall we see what the sky has planned for us?",'Check the weather','/weather')],
 lunch:[
 greeting("Psst… it’s lunchtime! Have you had something delicious yet?",'Find lunch','/maps'),
 greeting("Little lunch break? Your adventures deserve a tasty pit stop.",'Explore food','/maps'),
 greeting("Hello, sunshine! How about a cozy café and a little afternoon adventure?",'Find a café','/maps'),
 greeting("Any fun plans for the rest of today? Let’s find a little inspiration.",'Explore nearby','/attractions')],
 afternoon:[
 greeting("A little afternoon hello! Time for a snack, a sip of water, or a new adventure?",'Find a treat','/maps'),
 greeting("Hey, explorer! What little wonder shall we discover next?",'Things to do','/attractions'),
 greeting("Tea break? Take a moment to enjoy the little things. ♡",'Find a café','/maps'),
 greeting("Still up for an adventure? Let’s see what’s happening nearby.",'Find events','/events')],
 dinner:[
 greeting("Good evening! Have you had dinner yet? Something yummy sounds lovely.",'Find dinner','/maps'),
 greeting("The evening is here! A cozy meal or a little sunset adventure?",'Explore food','/maps'),
 greeting("How was your day, explorer? Any new adventures you’d like to dream up?",'Plan another trip','/trip'),
 greeting("Dinner first, adventures second? Let’s find something tasty.",'Find dinner','/maps')],
 night:[
 greeting("Hello, night owl! Fancy a little stroll? Check the weather and your way back first.",'Check the weather','/weather'),
 greeting("Time to unwind. Shall we save a little adventure for tomorrow?",'Plan tomorrow','/trip'),
 greeting("The stars are out! Hope you found something lovely today. ♡",'My trip','/trip'),
 greeting("Out exploring tonight? Stick to well-lit places and plan a safe journey back.",'Explore your plans','/trip')],
 late:[
 greeting("It’s getting late, little explorer. If you’re out, please travel safely and head home when you can.",'My trip','/trip'),
 greeting("The moon is on duty! Take care, get some rest, and enjoy tomorrow’s adventures.",null,null),
 greeting("Sleep well when you’re ready. Here’s to another lovely adventure tomorrow. ♡",null,null),
 greeting("Still awake, night owl? Have some water and make time for a good rest.",null,null)]
};
export function greetingPeriod(hour){return hour>=5&&hour<11?'morning':hour>=11&&hour<14?'lunch':hour>=14&&hour<17?'afternoon':hour>=17&&hour<21?'dinner':hour>=21&&hour<23?'night':'late';}
export function greetingFor(date=new Date(),index=0){const period=greetingPeriod(date.getHours()),list=GREETINGS[period];return {...list[((index%list.length)+list.length)%list.length],period};}
export const GREETING_GAP=5*60*1000;
export const GREETING_DURATION=12000;
export function bubblePosition(rect,viewport,width,height,margin=10){
 const maxX=Math.max(margin,viewport.width-width-margin),maxY=Math.max(margin,viewport.height-height-margin);
 const above=rect.top-height-12,below=rect.bottom+12;
 return {x:Math.max(margin,Math.min(maxX,rect.left+rect.width/2-width/2)),y:Math.max(margin,Math.min(maxY,above>=margin?above:below<=maxY?below:rect.top))};
}
