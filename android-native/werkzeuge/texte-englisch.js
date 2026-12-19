// Englische Texte erzeugen: node android-native/werkzeuge/texte-englisch.js (im Repo-Hauptordner).
// Nimmt zu jedem deutschen Text aus values/strings.xml den englischen aus js/core/i18n.js; was dort fehlt, steht unten in "hand".
const fs=require('fs');
const src=fs.readFileSync('js/core/i18n.js','utf8');
const body=src.slice(src.indexOf('const de = {'), src.indexOf('const dicts'));
const de={},en={};
eval(body.replace('const de =','Object.assign(de,').replace(/\n};\s*\nconst en = \{/, '\n});\nObject.assign(en,{').replace(/\n};\s*$/,'\n});'));
const norm=s=>s.replace(/\{[a-z]+\}/gi,'#').replace(/[’']/g,"'").replace(/\s+/g,' ').trim().toLowerCase();
const byDe=new Map();for(const k in de) if(en[k]) byDe.set(norm(de[k]),k);
const xml=fs.readFileSync('android-native/app/src/main/res/values/strings.xml','utf8');
const unx=s=>s.replace(/\\'/g,"'").replace(/\\"/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/'/g,"\\'").replace(/"/g,'\\"').replace(/\n/g,'\\n');
const hand={
group_lead_one:'Just you, live on the map',
meet_hint:'Find a hut or lift in the Route tab and tap “Meet here”.',
ops_exported:'Log created as CSV', school_msg_as_sms:'Open as SMS to %1$d parents instead', school_msg_no_sms:'There is no SMS app on this device.',
recap_making:'Creating video … %1$d %%', film_failed:'The video could not be created.',
route_lead:'Search for a hut, a lift or a piste. The app shows you the way with lift names and piste numbers.', search_sg_down_via:'To %1$s',
login_resort:'KitzSki, Tyrol', login_error_locked:'Too many attempts. Please wait a few minutes.', role_teacher:'Ski instructor',
role_soon_title:'Coming next', role_soon_text:'The view for %1$s follows in the next step. Until then you will find everything in the browser app.',
role_hello:'Hello %1$s', lifts_closed:'Lifts closed', day_coach_later:'Later, top right via your chip', group_far:'far away',
chip_rental:'Rented at %1$s', chip_menu:'Chip menu', sos_distance:'%1$s to go', ops_me:'me', ops_chips_filter:'Chip no. or rental receipt',
ops_chips_show:'On the map', ops_sample_data:'Sample data. Later, incidents, chips and lifts come from the lift company\'s server.',
school_beeped:'%1$s\'s chip vibrates and beeps', school_show_group:'Show group', school_alarm_search:'Lift company is searching',
school_msg_last:'Last sent %1$s: “%2$s”', school_attendance:'Share attendance list',
route_run_hint:'Line the children up at the orange start and start the follow run. Each child is scored from start to finish.',
route_rank_sub:'%1$d %% in the corridor · %2$s', route_rank_riding:'on the way · %1$d %%', route_track_hint:'Tap to show the track on the map.',
office_test_reset:'Test: reset ski school', login_board_temp:'Mountain', login_board_snow:'Snow up top', lang_other:'Deutsch', group_filter_all:'All', group_filter_kids:'Children', mode_solo_short:'My day and weather, no group', mode_group_short:'Group first, my day next to it',
mode_all_what:'My day, group and weather at once. More buttons, more features.',
};
const re=/<string name="([^"]+)"([^>]*)>([\s\S]*?)<\/string>/g;let m;const out=[];const fehlt=[];
while((m=re.exec(xml))){ if(/translatable="false"/.test(m[2]))continue;
  const name=m[1], txt=unx(m[3]);
  if(hand[name]!=null){out.push([name,hand[name]]);continue;}
  const key=byDe.get(norm(txt.replace(/%\d\$[sd]/g,'{x}')));
  if(!key){fehlt.push(name);continue;}
  const ph=[...txt.matchAll(/%\d\$[sd]/g)].map(x=>x[0]);
  const deNames=[...de[key].matchAll(/\{([a-z]+)\}/gi)].map(x=>x[1]);
  const map={};deNames.forEach((n,i)=>{ if(map[n]==null) map[n]=ph[i]; });
  let e=en[key].replace(/\{([a-z]+)\}/gi,(_,n)=>map[n]??'');
  if(txt.includes('%%')) e=e.replace(/(\d|\$[sd]) ?%(?!%|\d)/g,'$1 %%');
  out.push([name,e]);
}
let res='<?xml version="1.0" encoding="utf-8"?>\n<!-- Englisch, aus js/core/i18n.js übernommen (gleicher deutscher Text → englischer Text) -->\n<resources>\n';
for(const [k,v] of out) res+=`    <string name="${k}">${esc(v)}</string>\n`;
res+='</resources>\n';
fs.mkdirSync('android-native/app/src/main/res/values-en',{recursive:true});
fs.writeFileSync('android-native/app/src/main/res/values-en/strings.xml',res);
console.log(out.length,'fehlt',fehlt);
