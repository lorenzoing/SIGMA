import { $, el } from './dom.js';
import { describeLearningSession } from '../core/learning-sessions.js';
const dimensions={goal_setting:'Establecimiento de objetivos',time_management:'Gestión del tiempo',learning_evaluation:'Evaluación del aprendizaje',self_reflection:'Autorreflexión'};
export function mountLearningJournal({service,legacy,modules}) {
    let closed=false,revision=0;
    const root=$('autonomy-journal'),status=$('autonomy-status');
    function entry(title,prompt,value,pending) {
        const card=el('article',undefined,'journal-entry');
        card.append(el('small',title),el('p',prompt),el('strong',value));
        if(pending)card.append(el('small','Respaldo local · pendiente'));
        return card;
    }
    return {
        async open(refresh=true){
            const version=++revision;
            root.replaceChildren();status.textContent='Consultando tu aprendizaje…';
            try {
                const [records,old]=await Promise.all([service?.journal()??[],legacy?.list()??[]]);
                if(closed||revision!==version)return;
                for(const module of modules){
                    const items=records.filter(({record})=>record.moduleId===module.id).sort((a,b)=>a.record.order-b.record.order);
                    const plans=old.filter(item=>item.moduleId===module.id);
                    if(!items.length&&!plans.length)continue;
                    const section=el('section',undefined,'journal-module');section.append(el('h2',module.title));
                    for(const {record,definition,declared} of items){
                        const labels=declared?.optionIds.map(id=>definition?.options.find(o=>o.id===id)?.label??id);
                        section.append(entry(dimensions[record.dimension],definition?.prompt??record.definitionId,labels?.join(' · ')??'Omitida',record.pending));
                    }
                    for(const plan of plans){
                        const d=describeLearningSession(plan).declared;
                        section.append(entry('Plan anterior','Meta',d.goal??'Sin meta',plan.events.some(e=>e.pending)));
                        if(d.reflection)section.append(entry('Reflexión anterior','Reflexión',d.reflection,plan.events.some(e=>e.pending)));
                    }
                    root.append(section);
                }
                if(!root.children.length)root.append(el('p','Tu diario aparecerá aquí cuando respondas u omitas una pausa de aprendizaje durante tu ruta.'));
                status.textContent='';
                if(refresh&&service) void service.sync().then(result=>{
                    if(!closed&&revision===version&&result==='synced') void this.open(false);
                });
            }catch{if(!closed&&revision===version)status.textContent='No se pudo consultar el diario.';}
        },
        close(){closed=true;revision++;root.replaceChildren();status.textContent='';},
    };
}
