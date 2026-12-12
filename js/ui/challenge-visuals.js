import { el } from './dom.js';

// Version-pinned demo illustration; does not change answers or scoring.
const pesos = new Intl.NumberFormat('es-CO', {maximumFractionDigits:0});
export function offerData(question) {
    const p=question.parameters;
    if (!p || !['precio_a','descuento_a','precio_b','descuento_b'].every(key=>Number.isFinite(p[key]))) return null;
    return [['Tienda A',p.precio_a,p.descuento_a],['Tienda B',p.precio_b,p.descuento_b]];
}
function renderOffers(question) {
    const rows=offerData(question);
    if(!rows)return null;
    const figure=el('figure',undefined,'challenge-offers');
    figure.setAttribute('aria-label','Datos de las dos ofertas');
    for(const [name,price,discount] of rows){
        const card=el('div',undefined,'challenge-offer');
        card.append(el('span',name,'offer-name'),el('strong','$'+pesos.format(price),'offer-price'),el('span','−'+discount+' %','offer-discount'));
        figure.append(card);
    }
    return figure;
}
function renderEquation(question) {
    const {a,b,c}=question.parameters??{};
    if(![a,b,c].every(Number.isFinite))return null;
    const figure=el('figure',undefined,'equation-visual');
    const expression=String(a)+'x '+(b<0?'− ':'+ ')+Math.abs(b);
    figure.setAttribute('aria-label',expression+' = '+c);
    figure.append(el('span',expression,'equation-side'),el('strong','=','equation-equals'),el('span',String(c),'equation-side'));
    return figure;
}
export function functionTableData(question) {
    const {x,y}=question.parameters??{};
    if(!Array.isArray(x)||!Array.isArray(y)||!x.length||x.length!==y.length||
        !x.every(Number.isFinite)||!y.every(Number.isFinite))return null;
    return [x,y];
}
function renderFunctionTable(question) {
    const data=functionTableData(question);
    if(!data)return null;
    const table=el('table',undefined,'function-table');
    const caption=el('caption','Valores de entrada y salida');
    table.append(caption);
    const body=el('tbody');
    for(const [index,values] of data.entries()){
        const row=el('tr');
        const header=el('th',index===0?'x':'y');header.scope='row';
        row.append(header,...values.map(value=>el('td',String(value))));
        body.append(row);
    }
    table.append(body);return table;
}
// Geometry uses only dimensions supplied by the question.
export function geometryData(question) {
    const {largo,ancho,base,altura}=question.parameters??{};
    const positive=n=>Number.isFinite(n)&&n>0;
    if(['magnitudes','perimetro'].includes(question.content)&&[largo,ancho].every(positive))
        return {shape:'rect',width:largo,height:ancho};
    if(question.content==='area-triangulo'&&[base,altura].every(positive))
        return {shape:'triangle',width:base,height:altura};
    return null;
}
function renderGeometry(question) {
    const data=geometryData(question);
    if(!data)return null;
    const {shape,width,height}=data;
    const scale=Math.min(220/width,92/height);
    const w=width*scale,h=height*scale,x=(300-w)/2,y=12;
    const figure=el('figure',undefined,'geometry-visual');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 330 132');
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label',(shape==='rect'?'Rectángulo':'Triángulo de base y altura perpendicular')+' de '+width+' cm por '+height+' cm');
    const add=(tag,attrs,label)=>{
        const node=document.createElementNS(svg.namespaceURI,tag);
        for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
        if(label)node.textContent=label;
        svg.append(node);
    };
    if(shape==='rect')add('rect',{x,y,width:w,height:h,class:'geometry-shape'});
    else {
        add('path',{d:'M '+x+' '+(y+h)+' L '+(x+w)+' '+(y+h)+' L '+(x+w/2)+' '+y+' Z',class:'geometry-shape'});
        add('line',{x1:x+w/2,y1:y,x2:x+w/2,y2:y+h,class:'geometry-altitude'});
        add('path',{d:'M '+(x+w/2)+' '+(y+h-8)+' h 8 v 8',class:'geometry-altitude'});
    }
    add('text',{x:x+w/2,y:y+h+17,'text-anchor':'middle'},width+' cm');
    add('text',{x:shape==='rect'?x+w+7:x+w/2+7,y:y+h/2+4},height+' cm');
    figure.append(svg);return figure;
}
// Display the observed values without computing a statistic or marking a correct choice.
export function statisticsChartData(question) {
    const values=question.parameters?.datos;
    if(!['lectura-barras','media-aritmetica'].includes(question.content)||
        !Array.isArray(values)||!values.length||values.length>5||
        !values.every(value=>Number.isFinite(value)&&value>=0))return null;
    return values.map((value,index)=>['Ronda '+(index+1),value]);
}
function renderStatisticsChart(question) {
    const data=statisticsChartData(question);
    if(!data)return null;
    const figure=el('figure',undefined,'challenge-chart statistics-chart');
    figure.setAttribute('role','img');
    figure.setAttribute('aria-label','Puntos por ronda: '+data.map(([label,value])=>label+', '+value).join('; '));
    const max=Math.max(1,...data.map(([,value])=>value));
    for(const [label,value] of data){
        const group=el('div',undefined,'challenge-bar-group');
        const bar=el('span',undefined,'challenge-bar');
        bar.style.height=(value/max*72)+'px';
        group.append(el('strong',String(value)),bar,el('span',label));
        figure.append(group);
    }
    return figure;
}
export function renderChallengeVisual(challenge, question) {
    if(question.bankId==='demo-m5-statistics') return renderStatisticsChart(question);
    if(question.bankId==='demo-m4-geometry') return renderGeometry(question);
    if(question.bankId==='demo-m3-functions' && ['lectura-tabla','regla-desde-tabla'].includes(question.content)) return renderFunctionTable(question);
    if(question.bankId==='demo-m2-equations' && question.content==='ecuacion-dos-pasos') return renderEquation(question);
    if(question.content==='comparar-ofertas' && question.bankId==='demo-m1-offers') return renderOffers(question);
    if (challenge.id !== 'ch-demo-01' || (question.version ?? challenge.version) !== 1 ||
        question.id !== 'demo-q1' || (question.variantId && question.variantId !== 'original')) return null;
    const figure = el('figure', undefined, 'challenge-chart');
    figure.setAttribute('aria-label', 'Minutos de estudio: lunes 20, martes 35, miércoles 25.');
    for (const [label, minutes] of [['Lun', 20], ['Mar', 35], ['Mié', 25]]) {
        const group = el('div', undefined, 'challenge-bar-group');
        const bar = el('span', undefined, 'challenge-bar');
        bar.style.height = (minutes / 35 * 72) + 'px';
        group.append(el('strong', String(minutes)), bar, el('span', label));
        figure.append(group);
    }
    return figure;
}
