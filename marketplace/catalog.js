import {makePreset, readPreset} from '../studio/presets.js';

// The only handoff to Studio is a local identifier. No remote URL, patch or
// executable source can be supplied through the query string.
export const categories={
  materials:['Материалы','Materials'],themes:['Темы','Themes'],
  components:['Компоненты','Components'],animation:['Анимация','Animation'],
  physics:['Физика','Physics presets']
};
const lighting=(warm,cool)=>[
  {angle:228,temperature:warm,intensity:1.75,followPointer:true},
  {angle:44,temperature:cool,intensity:1.15,followPointer:false}
];
export const items=[
  {id:'amber-lens',name:'Amber Lens',category:'materials',material:'glass',ink:'amber',
    desc:['Плотная линза с тёплым боковым светом. Перетащите её через линию фокуса.','A thick lens in warm side light. Drag it across the focal line.'],
    patch:{refraction:.92,dispersion:.63,thickness:34,parallax:1.15,lights:lighting(2100,4500)}},
  {id:'tide-pool',name:'Tide Pool',category:'materials',material:'elastic-gel',ink:'sea',
    desc:['Прозрачный гель с медленной волной. Нажмите на стекло и проследите за кромкой.','Clear gel with a slow ripple. Tap the glass and watch the rim.'],
    patch:{refraction:.78,amplitude:1.85,damping:.55,speed:130,lights:lighting(5200,10200)}},
  {id:'polar',name:'Polar',category:'themes',material:'glass',theme:'polar',ink:'ice',
    desc:['Светлая тема с холодными бликами и тонким оптическим слоем.','A light theme with cool highlights and a thin optical layer.'],
    patch:{thickness:8,transparency:.22,lights:lighting(8000,10400)}},
  {id:'midnight',name:'Midnight',category:'themes',material:'glass',theme:'midnight',ink:'night',
    desc:['Тёмная тема с узким контровым светом.','A dark theme with a narrow rim light.'],
    patch:{thickness:24,dispersion:.27,lights:lighting(6300,10200)}},
  {id:'ember',name:'Ember',category:'themes',material:'elastic-gel',theme:'ember',ink:'amber',
    desc:['Тёплый гель для тёмной поверхности.','Warm gel on a dark surface.'],
    patch:{thickness:36,dispersion:.52,lights:lighting(1800,3900)}},
  {id:'aurora',name:'Aurora',category:'themes',material:'glass',theme:'aurora',ink:'sea',
    desc:['Спектральный ободок и более глубокое преломление.','A spectral rim with stronger refraction.'],
    patch:{thickness:37,refraction:.91,dispersion:.8,lights:lighting(6800,10700)}},
  {id:'gel-key',name:'Gel Key',category:'components',material:'elastic-gel',shape:'capsule',ink:'rose',
    desc:['Мягкая кнопка. Нажмите для импульса. В Studio переносится материал без разметки кнопки.','Press this soft button to send a pulse. Studio receives its material, not the button markup.'],
    patch:{mass:.5,elasticity:.91,viscosity:.23,amplitude:1.8,fusion:false}},
  {id:'prism-tile',name:'Prism Tile',category:'components',material:'glass',shape:'rect',ink:'ice',
    desc:['Карточка с выраженной дисперсией. Studio импортирует только материал карточки.','A high-dispersion card. Studio imports the material only, not the card layout.'],
    patch:{thickness:29,dispersion:.96,parallax:1.3,elasticity:.51,viscosity:.76,fusion:false}},
  {id:'rendezvous',name:'Rendezvous',category:'animation',material:'ferrofluid',ink:'night',
    desc:['Долгое сближение, короткая пауза и быстрый отрыв. Запустите шкалу движения.','A slow approach, short hold and quick release. Play the timeline.'],
    patch:{duration:8,keys:[[0,5],[545,99],[696,99],[810,4],[1000,5]],viscosity:.37,tension:.34}},
  {id:'echo',name:'Echo',category:'animation',material:'elastic-gel',ink:'rose',
    desc:['Повторное сближение с меньшей амплитудой за четыре секунды.','A second, smaller approach within a four-second loop.'],
    patch:{duration:4,keys:[[0,12],[272,99],[470,5],[700,63],[1000,12]],elasticity:.88,viscosity:.36}},
  {id:'iron-pull',name:'Iron Pull',category:'physics',material:'ferrofluid',ink:'sea',
    desc:['Сильное притяжение и низкое поверхностное натяжение. Сведите линзы вместе.','Strong attraction and low surface tension. Pull the lenses together.'],
    patch:{attraction:.99,tension:.11,mass:2.55,viscosity:.38,elasticity:.59}},
  {id:'ballast',name:'Ballast',category:'physics',material:'glass',ink:'amber',
    desc:['Инертное стекло. Сравните время торможения с Iron Pull.','A heavy glass surface. Compare the settling time with Iron Pull.'],
    patch:{attraction:.21,mass:3.85,viscosity:.93,elasticity:.26,tension:.92}}
];
export function getPreset(id){
  const item=items.find(v=>v.id===id);
  if(!item)return null;
  return readPreset({...makePreset(item.material),name:item.name,...item.patch});
}
