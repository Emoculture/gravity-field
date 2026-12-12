import {tr} from './common.js';
import {GRAVITY_FEATURES} from '../lib/gravity-entitlements.js';

const html=`<section id="stage" style="height:280px;display:grid;place-items:center">
  <button style="background:none;color:white;border:0;padding:16px 36px">
    Pulse
  </button>
</section>`;
const module=`import { createGravity } from 'gravity-field/sdk';

const root = document.querySelector('#stage');
const field = createGravity({ root, quality: 'auto' });
const surface = field.attach(root.querySelector('button'), {
  kind: 'button', shape: 'capsule'
});
surface.move(16, 0);

// On unmount: field.destroy();`;
const react=`import { useGravity, useGravitySurface } from 'gravity-field/sdk/react';

export default function Sample() {
  const { rootRef, gravity } = useGravity({ quality: 'auto' });
  const button = useGravitySurface(gravity, {
    kind: 'button', shape: 'capsule'
  });
  return (
    <section ref={rootRef} style={{ height: 260, display: 'grid', placeItems: 'center' }}>
      <button ref={button} style={{ background: 'none', border: 0,
        padding: '16px 36px', color: 'white' }}>Pulse</button>
    </section>
  );
}`;
const features={
  glass:tr('Стекло','Glass'),components:tr('Базовые компоненты','Core components'),motion:'Motion',idle:'Idle',ripple:'Ripple',sdk:'SDK',
  themes:tr('Темы','Themes'),studio:tr('Базовая Studio','Basic Studio'),fusion:'Fusion',depth:'Depth',advancedLight:tr('Расширенное освещение','Advanced lighting'),
  advancedMorph:'Advanced Morph',audio:'Audio',desktop:'Desktop',particles:'Particles',fullStudio:tr('Полная Studio','Full Studio'),
  customMaterials:tr('Свои материалы','Custom materials'),advancedInspector:tr('Расширенный инспектор','Advanced inspector')
};
const plan=tier=>Object.entries(GRAVITY_FEATURES).filter(([,v])=>v===tier).map(([k])=>features[k]??k).join(', ')+'.';
export const chapters=[
  {id:'start',title:tr('Быстрый старт','Quick Start'),name:'Gravity Field SDK',
    intro:tr('Подключите стекло к HTML-элементу. Перетащите линзу и посмотрите, как она преломляет линии на холсте.','Attach glass to an HTML element. Drag a lens to refract the lines on the canvas.'),
    play:true,blocks:[
      ['link','#playground',tr('Настроить физику и получить код','Tune physics and get the code')],
      ['h',tr('От кнопки до живой поверхности','From button to surface')],
      ['p',tr('Оставьте подпись, фокус и обработчики у обычной кнопки. Выделите для неё область ненулевой высоты.','Keep the label, focus and handlers on a native button. Place it inside a stage with nonzero height.')],
      ['code','HTML',html],['p',tr('Этот пример использует локальный пакет и сборщик. Сначала установите архив по инструкции в следующем разделе.','This example uses a local package and a bundler. Install the tarball described in the next section first.')],
      ['code','JavaScript',module],['link','../examples/sdk/',tr('Открыть работающий пример SDK','Open the running SDK sample')]
    ]},
  {id:'installation',title:tr('Установка','Installation'),
    intro:tr('Для запуска из репозитория не нужны ключи или реестр npm.','Run from the checkout without API keys or a registry.'),
    blocks:[
      ['h',tr('Без сборщика','No bundler')],
      ['p',tr('Нужны Node.js, npm и Python 3. Из корня репозитория запустите локальный сервер, затем откройте указанный адрес.','Use Node.js, npm and Python 3. Start the server at the repository root, then open the address below.')],
      ['code','Shell','npm start\n# http://127.0.0.1:4173/examples/sdk/'],
      ['p',tr('В HTML в корне проекта подключите ES-модуль через script type="module". Сохраните соседние каталоги sdk и lib.','From an HTML file at the project root, use a script with type="module". Keep the sdk and lib directories together.')],
      ['code','ESM',"import { createGravity } from './sdk/index.js';"],
      ['h',tr('В другом проекте','In another app')],
      ['p',tr('Соберите локальный архив, затем укажите его фактический путь в проекте-потребителе. Публичная установка не требуется.','Pack the checkout and install the resulting file in your app. Replace the path with the actual archive name. No public install is needed.')],
      ['code','Shell','npm pack\n# In your app:\nnpm install /path/to/gravity-field-0.5.0.tgz'],
      ['p',tr('React-адаптер использует React из вашего приложения. Для обычного JavaScript он не нужен.','The React adapter uses the host application’s React. Vanilla JavaScript needs no React installation.')]
    ]},
  {id:'api',title:tr('Справочник API','API Reference'),
    intro:tr('Одна сессия управляет одной сценой. Объект поверхности отвечает только за свой HTML-элемент.','A session owns one stage. Each surface handle controls one HTML element.'),
    blocks:[
      ['h','createGravity({ root, … })'],
      ['dl',[
        ['root',tr('Видимый HTMLElement. Повторный запуск SDK на той же сцене до destroy() вызовет ошибку.','A visible HTMLElement. Mounting a second SDK on the same stage before destroy() throws.')],
        ['quality',tr('auto, ultra, balanced, eco или static. Системное ограничение движения имеет приоритет.','auto, ultra, balanced, eco or static. Reduced motion takes precedence.')],
        ['backdrop',tr('Локальный холст или доступное изображение. Для изменившейся текстуры вызовите engine.setBackdrop(source).','A local canvas or accessible image. Call engine.setBackdrop(source) when its pixels change.')],
        ['signal',tr('AbortSignal. Вызов abort() уничтожит сессию.','AbortSignal. Calling abort() destroys the session.')],
        ['onStats',tr('Функция получает renderer, quality, fps и frameMs. Это время работы сцены, а не всего компьютера.','Callback receives renderer, quality, fps and frameMs for this stage, not system-wide performance.')]
      ]],
      ['link','../developer/',tr('Инспектор сцены и тактильный отклик','Scene Inspector and haptic feedback')],
      ['h',tr('Сессия и поверхность','Session and surface')],
      ['dl',[
        ['attach(el, options)',tr('Регистрирует потомка root с уникальным id. Возвращает поверхность.','Bind a descendant of root with a unique id. Returns a surface.')],
        ['configure(patch)',tr('Меняет материал, качество, физику или оптику без перезагрузки.','Change material, quality, physics or optics without remounting.')],
        ['surface.move(x, y)',tr('Сдвиг от исходной позиции в CSS-пикселях, не приращение.','Absolute offset from the DOM anchor in CSS pixels, not a delta.')],
        ['surface.update(patch)',tr('Обновляет радиус, форму, группу и возможность перетаскивания.','Change radius, shape, group and drag behavior.')],
        ['surface.detach()',tr('Удаляет одну привязку и возвращает стили.','Release one binding and restore its styles.')],
        ['own(dispose)',tr('Регистрирует синхронную очистку; вызовите результат для досрочного освобождения.','Register synchronous cleanup. Invoke the returned function to release early.')],
        ['destroy()',tr('Освобождает все привязки и ресурсы сцены. Повторный вызов безопасен.','Release all bindings and rendering resources. Safe to call twice.')]
      ]],
      ['code','JavaScript',`const controller = new AbortController();
const field = createGravity({ root, signal: controller.signal });
const tile = field.attach(root.querySelector('article'), {
  kind: 'card', radius: 24
});
tile.update({ radius: 32 });
field.configure({ quality: 'eco' });
// On unmount:
controller.abort();`]
    ]},
  {id:'components',title:tr('Компоненты','Components'),
    intro:tr('Стекло меняет оптику и движение, а доступные имена, значения и клавиши остаются в DOM.','The material controls optics and movement. Accessible names, values and keyboard behavior stay in the DOM.'),
    blocks:[
      ['dl',[
        ['button, card',tr('Кнопка или карточка. Для круглых торцов используйте shape: "capsule".','Button or card. Use shape: "capsule" for fully rounded ends.')],
        ['switchControl, slider',tr('Нативный переключатель или ползунок. События change и input обновляют геометрию.','Native switch or range. The change and input events invalidate geometry.')],
        ['navigation, menu',tr('Панель навигации и меню. Управление открытием и клавишами остаётся в приложении.','Navigation and menus. The host manages open state and keyboard behavior.')],
        ['modal, container',tr('Диалог или произвольная область. После showModal() обновите геометрию; верхнему слою нужен свой холст.','Dialog or custom surface. After showModal() refresh geometry; a top-layer dialog needs its own canvas.')]
      ]],
      ['h','React'],['p',tr('Хуки подключаются к родителю и дочернему элементу. При размонтировании они сами освобождают ресурсы.','Attach the hooks to the parent and its child. They clean up automatically on unmount.')],
      ['code','JSX',react],['link','../desktop/',tr('Окна и интерактивные компоненты','Windows and interactive components')]
    ]},
  {id:'materials',title:tr('Материалы','Materials'),
    intro:tr('Смените базовый материал, затем задайте собственные оптические параметры.','Select a base material first, then apply optical overrides.'),
    blocks:[
      ['dl',[
        ['glass',tr('Прозрачная поверхность с заметным преломлением.','A clear surface with pronounced refraction.')],
        ['ferrofluid',tr('Сильное притяжение и металлическая кромка.','Strong attraction and a metallic rim.')],
        ['elastic-gel',tr('Быстрый упругий отклик и слабое затухание.','A springy response with less damping.')]
      ]],
      ['code','JavaScript',`field.configure({
  material: 'glass',
  optics: { refraction: 0.85, dispersion: 0.32, opacity: 0.8 }
});`],
      ['h',tr('Что видно в стекле','What the glass can see')],
      ['p',tr('WebGL2 преломляет текстуру. Передайте canvas или изображение с разрешённым CORS. Произвольные пиксели DOM и рабочего стола недоступны. Canvas 2D сохраняет управление, но упрощает блики и искажения.','WebGL2 refracts a texture. Supply a canvas or a CORS-enabled image. Arbitrary DOM and desktop pixels are not available. Canvas 2D preserves interaction but simplifies highlights and distortion.')],
      ['link','../marketplace/',tr('Сравнить материалы в каталоге','Compare samples in the library')]
    ]},
  {id:'physics',title:tr('Физика','Physics'),
    intro:tr('Сравните, как быстро соседние поверхности возвращаются к покою при разной массе и вязкости.','Compare how adjacent surfaces settle as mass and viscosity change.'),
    blocks:[
      ['dl',[
        ['mass',tr('От 0,25 до 4. Чем больше масса, тем дольше меняется скорость.','0.25 to 4. More mass resists changes of velocity.')],
        ['viscosity',tr('От 0 до 1. Большая вязкость быстрее гасит колебания.','0 to 1. Higher viscosity damps oscillation sooner.')],
        ['elasticity',tr('От 0 до 1. Управляет возвратом после деформации.','0 to 1. Controls recovery after deformation.')],
        ['attraction',tr('От 0 до 1. Элементы одной группы притягиваются при сближении.','0 to 1. Surfaces in the same group attract at close range.')]
      ]],
      ['code','JavaScript',`field.configure({
  physics: { mass: 1.4, viscosity: 0.58, elasticity: 0.83, attraction: 0.72 }
});
field.engine.pulse(root.clientWidth / 2, root.clientHeight / 2, 0.9);`],
      ['p',tr('Для жидкой перемычки подключите Fusion и задайте обеим поверхностям одну неотрицательную группу. Группа −1 изолирует элемент. Даже с перемычкой зоны нажатия остаются раздельными.','For liquid bridges, enable Fusion and assign both surfaces the same nonnegative group. Group −1 isolates a surface. A bridge does not merge the DOM hit targets.')],
      ['link','#playground',tr('Попробовать настройки','Try the controls')]
    ]},
  {id:'windows',title:tr('Интеграция с Windows','Windows Integration'),
    intro:tr('Браузерная сцена и нативный захват Windows работают по-разному.','A browser scene and native Windows capture are separate paths.'),
    blocks:[
      ['h','WebView2'],['p',tr('Раздавайте локальные модули из одного источника. Подключите SDK внутри WebView2, как в обычной странице. Не считайте WebGL2 гарантированным: проверяйте field.stats.renderer.','Serve local modules from one origin. Mount the SDK in WebView2 as on a regular web page. Check field.stats.renderer rather than assuming WebGL2.')],
      ['h','Win32 / Direct3D 11'],['p',tr('Для отдельного прототипа Windows 11 нужны Visual Studio 2022, MSVC C++20, Windows 11 SDK, C++/WinRT и FXC. В x64 Native Tools Command Prompt из корня проекта:','The standalone Windows 11 prototype needs Visual Studio 2022, MSVC C++20, Windows 11 SDK, C++/WinRT and FXC. In the x64 Native Tools Command Prompt at the repository root:')],
      ['code','Windows',String.raw`cd native\desktop
build.cmd
build\GravityDesktop.exe`],
      ['p',tr('Экспериментальный пример начинает с локальной текстуры. Сначала закройте личные данные. P открывает системный выбор источника, Enter подтверждает предпросмотр, Esc останавливает его. Это не фильтр всех окон Windows.','The experimental sample starts with a local texture. Hide sensitive content first. P opens the system picker, Enter confirms the preview and Esc stops it. This is not a system-wide Windows filter.')],
      ['link','../desktop/',tr('Рабочий стол в браузере без захвата','Simulated desktop without capture')]
    ]},
  {id:'plans',title:tr('Free и Pro','Free vs Pro'),
    intro:tr('Это предварительное разделение функций. На сайте нет платежей, покупки или выдачи лицензий.','This is a proposed feature split. The site does not take payments, sell or issue licenses.'),
    blocks:[
      ['dl',[['Free',plan('free')],['Pro',plan('pro')]]],
      ['h',tr('Как устроен просмотр','How preview works')],
      ['p',tr('Демонстрации показывают возможности библиотеки. Режим предпросмотра позволяет изучать Pro, но не подтверждает лицензию. В реальном приложении сервер должен независимо проверять доступ к защищённым операциям.','Demos showcase the library. Preview mode lets you explore Pro without granting a license. A real application must authorize protected operations independently on a trusted server.')],
      ['link','../studio/',tr('Открыть Studio','Open Studio')]
    ]},
  {id:'playground',title:tr('Песочница','Playground'),name:tr('Интерактивная песочница','Interactive Playground'),play:true,
    intro:tr('Меняйте форму и параметры. Код ниже обновляется сразу.','Adjust the shape and parameters. The code below updates as you work.'),
    blocks:[
      ['h',tr('Подключение SDK','SDK integration')],
      ['p',tr('Разместите в сцене два элемента с data-sample для линз или один для карточки и кнопки. В примере используется стандартная текстура вместо фона песочницы.','Use two data-sample elements for lenses, one for a button or card. This snippet uses the default texture instead of the playground backdrop.')],
      ['code','HTML','', 'markup'],['code','JavaScript','', 'snippet'],
      ['link','../studio/',tr('Слои, свет и шкала движения в Studio','Edit layers, light and timeline in Studio')]
    ]}
];
