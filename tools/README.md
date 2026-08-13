# Скрипты проверки

Не входят в сайт — нужны только для проверки страницы перед публикацией.
Требуют Python 3, Node 22+ и установленный Chrome.

## Проверка ссылок на файлы

Ищет ссылки на несуществующие картинки и видео, а также файлы на диске,
на которые никто не ссылается.

```powershell
python tools\check_refs.py "$env:USERPROFILE\Desktop\grant-maruhyan-sommelier"
```

Работает без браузера и без сервера.

## Проверки в браузере

Всем остальным скриптам нужен запущенный сервер и Chrome с отладочным портом.

Сначала поднимите сервер в папке сайта:

```powershell
python -m http.server 8910
```

Затем в другом окне запустите Chrome в фоновом режиме:

```powershell
$tmp = "$env:TEMP\chrome-debug"
Start-Process "C:\Program Files\Google\Chrome\Application\chrome.exe" `
  -ArgumentList "--headless=new","--disable-gpu","--remote-debugging-port=9222",
                "--user-data-dir=$tmp","--no-first-run","about:blank"
```

После этого можно запускать любой из скриптов:

```powershell
# ошибки в консоли, упавшие запросы, состояние видео и картинок
node tools\cdp.mjs http://127.0.0.1:8910/index.html

# анимации при скролле, счётчики, лайтбокс, форма, мобильное меню
node tools\interact.mjs http://127.0.0.1:8910/index.html

# раскладка и переполнение на 12 ширинах экрана
node tools\responsive.mjs http://127.0.0.1:8910/index.html

# поиск элементов, вылезающих за правый край
node tools\overflow.mjs http://127.0.0.1:8910/index.html

# размеры и положение элементов первого экрана (по умолчанию 390px)
node tools\hero-geom.mjs http://127.0.0.1:8910/index.html 390

# скриншоты: мобильный, планшет, открытое меню, лайтбокс
node tools\shots.mjs http://127.0.0.1:8910/index.html "C:\путь\для\скриншотов"
```

Chrome не закрывается сам — остановите его через «Диспетчер задач» или:

```powershell
Get-Process chrome | Where-Object { $_.MainWindowTitle -eq '' } | Stop-Process
```

## На что смотреть в выводе

`cdp.mjs` — в разделах ошибок и упавших запросов должно быть `none`,
у обоих видео `readyState: 4` (загружено), список `imgBroken` пустой
(значение `null` там нормально — это картинка лайтбокса без адреса до открытия).

`responsive.mjs` — в столбцах `overflow` и `navFits` на всех ширинах должно быть `ok`.
Внизу вывода все элементы с анимацией должны быть показаны: `revealed` равно `rvTotal`.

`overflow.mjs` — остаётся три элемента бегущей строки (`marquee-track`, `span`, `i`).
Это нормально: строка едет за пределами экрана, обрезка задана в стилях.
Всё остальное в списке — повод разобраться.
