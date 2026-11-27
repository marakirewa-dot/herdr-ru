# Herdr RU

Русификатор и дополнительные вкладки для Herdr Desktop **0.1.18** на Windows.

- **Интерфейс.** Пространства, вкладки, настройки, проводник, изменения Git, подключение машин и палитра Herdr.
- **Команды.** Кнопка «Команды» рядом с вкладками и сочетание **Ctrl+Shift+A**. Выберите терминал Codex, OpenCode, Antigravity или ZCode, затем введите русскую команду в палитре. Например, `/статус` в Codex отправит `/status`, а `/лимиты` в Antigravity отправит `/usage`. Палитра также показывает подсказки к экрану обновления Codex и ошибке авторизации OpenCode.
- **Моды.** Список установленных модов, открытие их папок и переход в галерею. Здесь же можно переключить раскладку.
- **Лимиты.** Отдельная вкладка с остатками по Codex, Antigravity, ZCode и балансом DeepSeek Harness. Выберите машину, чтобы увидеть квоты её терминальных клиентов. Время сброса отображается в часовом поясе ПК.

## Установка

Установите официальный Herdr Desktop 0.1.18. Для чтения баланса DeepSeek Harness и ПК-квоты Codex нужен Node.js на Windows, для квоты Codex на Linux-сервере нужен Python 3. [Herdr Desktop 0.1.18](https://github.com/herdrdev/herdr-app/releases/tag/v0.1.18)

Клонируйте репозиторий и запустите установку в PowerShell.

```powershell
git clone https://github.com/marakirewa-dot/herdr-ru.git
Set-Location herdr-ru
.\Install.cmd
```

Можно также взять ZIP из [релизов](https://github.com/marakirewa-dot/herdr-ru/releases) и запустить `Install.cmd` из распакованной папки. Для следующих запусков используйте ярлык **Herdr RU** на рабочем столе или в меню «Пуск». Он применяет перевод при открытии Herdr. Если Herdr установлен в нестандартную папку, передайте путь до `herdr-app.exe` в параметре `-HerdrExe`.

После установки выбирайте машину и рабочую папку в боковой панели Herdr. Новые терминальные агенты запускаются в выбранном пространстве. «Команды», «Моды» и «Лимиты» также доступны через штатную палитру Herdr по **Ctrl+Shift+P**.

## Подключения

| Клиент | Данные и способ входа |
| --- | --- |
| Codex | Вкладка читает данные аккаунта через `account/rateLimits/read` запущенного на выбранной машине Codex CLI. Показывает каждое окно, которое вернул провайдер. [Протокол Codex](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md) |
| Antigravity | Использует `agy --print /usage --output-format json` на выбранной машине. Показывает остаток и сброс за 5 часов и неделю для каждой группы моделей, которая пришла в ответе. [Справка Antigravity](https://antigravity.google/docs/cli/commands/usage) |
| ZCode | На сервере использует личную подписку Z.ai Coding Plan и запускает GLM-5.4 во вкладке Herdr. В «Лимитах» отображаются остатки за 5 часов и неделю. Пункт на ПК открывает установленное приложение ZCode. [Вход по подписке](https://zcode.z.ai/en/docs/configuration) |
| DeepSeek Harness | Пункт в меню `+` открывает установленный Harness на ПК. Его штатная служба аккаунта читает основной и бонусный балансы в USD и CNY. При отсутствии сеанса войдите в Harness через браузер, затем обновите «Лимиты». [Сервис аккаунта Harness](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/account/deepseek-account/README.md) |

Остаток квоты Codex, Antigravity и ZCode показан в процентах. Русские команды и подсказки отображаются в палитре Herdr. Встроенные экраны CLI, системные окна входа и сторонние моды используют собственный язык.

## GLM-5.4 на Linux-сервере

Для сервера Linux x86_64 используйте скрипт `scripts/zcode-server/install.sh`. Он собирает официальный ZCode 4.0.0 в домашней папке пользователя. Для сборки нужны `curl`, `tar` с поддержкой xz, Python 3, компилятор C++ и `make`.

```powershell
scp -r .\scripts\zcode-server home-server:
ssh home-server 'sh ~/zcode-server/install.sh'
```

Укажите свой SSH-алиас вместо `home-server`. Если в ZCode на сервере ещё нет входа, запустите там `~/.local/bin/herdr-zcode login zai --no-browser` и подтвердите вход по ссылке Z.ai. ZCode использует сохранённый аккаунт и его подписку. Ключ API для этого подключения вводить не нужно.

В Herdr выберите пространство на сервере, нажмите **+** и откройте **ZCode · GLM-5.4**. Для остатков откройте «Лимиты» и выберите тот же сервер. Если провайдер указал дату сброса, она появится рядом с остатком. [Исходники ZCode 4.0.0](https://github.com/zai-org/ZCode/tree/v4.0.0), [документация по квотам](https://zcode.z.ai/en/docs/usage-stats)

## Сборка и перевод

Словарь находится в `locale/ru.tsv`, описания действий Herdr — в `locale/commands.json`, команды агентов — в `pack/mods/ru-agent/commands.js`. Измените нужные строки, затем соберите пакет из чистой копии Herdr Desktop 0.1.18.

```powershell
git clone --depth 1 --branch v0.1.18 https://github.com/herdrdev/herdr-app.git ..\herdr-app-v0.1.18
npm ci
npm run build -- ..\herdr-app-v0.1.18
npm test
```

Сборка записывает контрольные суммы оригинальных и переведённых модулей. Установщик сверяет версию клиента и эти суммы, чтобы сохранить сторонние правки. Архив содержит перевод и скрипты. Учётные записи и конфигурация машин хранятся локально в установленных клиентах.

Пакет использует модифицированные модули [Herdr Desktop v0.1.18](https://github.com/herdrdev/herdr-app/tree/v0.1.18) по лицензии Apache-2.0. Исходные модули принадлежат авторам Herdr Desktop. [Лицензия](LICENSE)
