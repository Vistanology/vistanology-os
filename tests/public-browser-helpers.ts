import {expect,type Page} from '@playwright/test';
export async function selectPublicDay(page:Page,day:string){
 const calendar=page.locator('.patient-calendar'),target=day.slice(0,7)+'-01';
 for(let count=0;count<13;count++){
  const month=await calendar.getAttribute('data-month');if(month===target)break;
  await calendar.getByRole('button',{name:month&&month>target?'Mês anterior':'Próximo mês',exact:true}).click();
 }
 await expect(calendar).toHaveAttribute('data-month',target);
 await calendar.getByRole('button',{name:day.split('-').reverse().join('/')+' · Disponível',exact:true}).click();
}
