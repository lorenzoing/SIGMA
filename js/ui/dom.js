export const $=id=>document.getElementById(id);
export function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
export function button(text,cls,handler){const b=el('button',text,cls);b.type='button';b.addEventListener('click',handler);return b;}
