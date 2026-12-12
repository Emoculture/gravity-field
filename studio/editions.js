// Display taxonomy, not an authorization check.
const labels = {
  ru: [
    ['Стекло и основные компоненты','Liquid Glass, базовые элементы управления','То же ядро, без дублирования'],
    ['Движение и обратная связь','Motion, Idle, Ripple и Haptics','То же ядро'],
    ['Свет и формы','Базовые Light и Morph','Расширенные Light и Morph, Fusion и Depth'],
    ['Темы и разработка','Базовые темы и SDK','Свои материалы и расширенный Inspector'],
    ['Редактор и экспорт','Studio: настройка стекла, базовый экспорт JSON','Полная Studio, таймлайн, экспорт JS, TS и React'],
    ['Дополнительные эффекты','—','Audio и Particles'],
    ['Windows','Веб-компоненты через WebView2','Gravity Desktop, экспериментальный захват']
  ],
  en: [
    ['Glass and essential components','Liquid Glass and core controls','The same shared core'],
    ['Motion and feedback','Motion, Idle, Ripple and Haptics','The same shared core'],
    ['Light and shapes','Basic Light and Morph','Advanced Light and Morph, Fusion and Depth'],
    ['Themes and development','Basic themes and SDK','Custom materials and advanced Inspector'],
    ['Editor and export','Studio: glass controls, basic JSON export','Full Studio, timeline, JS, TS and React exports'],
    ['Additional effects','—','Audio and Particles'],
    ['Windows','Web components through WebView2','Gravity Desktop, experimental capture']
  ]
};
for(const edition of Object.values(labels)){for(const row of edition)Object.freeze(row);Object.freeze(edition);}
export const editionRows = Object.freeze(labels);
